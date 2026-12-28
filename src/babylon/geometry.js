import { MAP_WIDTH, MAP_HEIGHT, TERRAIN_WIDTH, TERRAIN_TILE_SPAN, TILE_HEIGHT, WOODLAND_BIOMES, Biome } from "../config.js";
import { clamp, hash, mix, perlin } from "../math.js";
import { riverHalfWidth } from "../world/channel-width.js";
import { project, unproject, PLACEMENT_CELL_SIZE } from "../world/grid.js";
import { fieldCells, fieldPoly } from "../systems/field-shape.js";
import { buildArchitecture } from "./architecture.js";
import { toScene, heightAt, sampleAt, meshHeightAt } from "./terrain-data.js";

const rgba = color => [...color.map(c=>c/255),1];
const inside = (bounds,u,v)=>u>=bounds.u0 && u<bounds.u1 && v>=bounds.v0 && v<bounds.v1;
const center = site => [(site.u0+site.u1)/2,(site.v0+site.v1)/2];

export class Batch {
  positions=[]; indices=[]; colors=[];
  face(points,color) {
    const n=this.positions.length/3;
    for(const [i,p] of points.entries()) { this.positions.push(...p); this.colors.push(...rgba(Array.isArray(color[0])?color[i]:color)); }
    for(let i=1;i<points.length-1;i++) this.indices.push(n,n+i+1,n+i);
  }
  box(u,v,y,w,d,h,col,angle=0) {
    const at=(x,z,dy)=>toScene(u+x*Math.cos(angle)-z*Math.sin(angle),v+x*Math.sin(angle)+z*Math.cos(angle),y+dy);
    const a=at(-w/2,-d/2,0),b=at(w/2,-d/2,0),c=at(w/2,d/2,0),e=at(-w/2,d/2,0);
    const A=at(-w/2,-d/2,h),B=at(w/2,-d/2,h),C=at(w/2,d/2,h),E=at(-w/2,d/2,h);
    this.face([a,b,B,A],col);this.face([b,c,C,B],col);this.face([c,e,E,C],col);this.face([e,a,A,E],col);
    this.face([A,B,C,E],col);
  }
  roof(u,v,y,w,d,h,col,angle=0) {
    const at=(x,z,dy)=>toScene(u+x*Math.cos(angle)-z*Math.sin(angle),v+x*Math.sin(angle)+z*Math.cos(angle),y+dy);
    const a=at(-w/2,-d/2,0),b=at(w/2,-d/2,0),c=at(w/2,d/2,0),e=at(-w/2,d/2,0);
    const p=at(0,-d/2,h),q=at(0,d/2,h);
    this.face([a,p,q,e],col);this.face([b,c,q,p],col);this.face([a,b,p],[166,151,119]);this.face([e,q,c],[166,151,119]);
  }
  cone(u,v,y,r,h,col,segments=7) {
    const top=toScene(u,v,y+h);
    for(let i=0;i<segments;i++) {
      const a=i*2*Math.PI/segments,b=(i+1)*2*Math.PI/segments;
      this.face([toScene(u+Math.cos(a)*r,v+Math.sin(a)*r,y),toScene(u+Math.cos(b)*r,v+Math.sin(b)*r,y),top],col);
    }
  }
  append(other) {
    const n=this.positions.length/3;
    for(const p of other.positions)this.positions.push(p);
    for(const c of other.colors)this.colors.push(c);
    for(const index of other.indices)this.indices.push(index+n);
    return this;
  }
  canopy(u,v,y,rx,rz,ry,col,seed=0,segments=7,rings=3) {
    const at=(i,j)=>{
      const phi=Math.PI*j/rings,a=Math.PI*2*(i%segments)/segments;
      const r=Math.sin(phi)*(1+(hash(i%segments,j,seed)-.5)*.18);
      return toScene(u+Math.cos(a)*rx*r,v+Math.sin(a)*rz*r,y+Math.cos(phi)*ry);
    };
    for(let j=0;j<rings;j++)for(let i=0;i<segments;i++){
      const c=col.map(x=>Math.round(x*(.89+hash(i,j,seed+3)*.19)));
      if(j===0)this.face([at(i,j),at(i+1,j+1),at(i,j+1)].reverse(),c);
      else if(j===rings-1)this.face([at(i,j),at(i+1,j),at(i,j+1)].reverse(),c);
      else this.face([at(i,j),at(i+1,j),at(i+1,j+1),at(i,j+1)].reverse(),c);
    }
  }
}

// Joined, miter-limited strip. Shared vertices at each bend prevent the
// triangular holes that were visible in the first preview.
export function joinedRibbon(batch,height,points,width,color,offset=.012,shallows=null) {
  if(points.length<2)return batch;
  const ends=[];
  for(let i=0;i<points.length;i++){
    const a=points[Math.max(0,i-1)],p=points[i],b=points[Math.min(points.length-1,i+1)];
    const normal=(a,b)=>{const du=b[0]-a[0],dv=b[1]-a[1],d=Math.hypot(du,dv)||1;return [-dv/d,du/d];};
    const n0=normal(i===0?p:a,i===0?b:p),n1=normal(i===points.length-1?a:p,i===points.length-1?p:b);
    const sx=n0[0]+n1[0],sy=n0[1]+n1[1],length=Math.hypot(sx,sy)||1;
    const nx=sx/length,ny=sy/length;
    const half=typeof width==="function"?width(i):width;
    const miter=Math.min(2.2,1/Math.max(.45,nx*n1[0]+ny*n1[1]));
    ends.push([-1,1].map(sign=>{
      const u=p[0]+nx*half*miter*sign,v=p[1]+ny*half*miter*sign;
      return toScene(u,v,height(u,v)+offset);
    }));
  }
  for(let i=1;i<ends.length;i++){
    const [a,b]=ends[i-1],[c,d]=ends[i];
    if(!shallows){batch.face([a,c,d,b],color);continue;}
    // Interpolate across the same cross section so banks cannot drift off the survey.
    const mid=(x,y)=>x.map((n,k)=>mix(n,y[k],.5));
    const m=mid(a,b),n=mid(c,d);
    const dx=n[0]-m[0],dz=n[2]-m[2],length=Math.hypot(dx,dz)||1;
    const speed=.09+Math.min(.41,Math.max(0,m[1]-n[1])/length*2.8);
    batch.uvs??=[];
    for(let k=0;k<8;k++)batch.uvs.push(dx*speed/length,dz*speed/length);
    batch.face([a,c,n,m],[shallows,shallows,color,color]);
    batch.face([m,n,d,b],[color,color,shallows,shallows]);
  }
  return batch;
}
function curvePoints(curve) {
  return Array.from({length:13},(_,i)=>{
    const t=i/12,r=1-t;
    return [0,1].map(k=>r**3*curve[0][k]+3*r*r*t*curve[1][k]+3*r*t*t*curve[2][k]+t**3*curve[3][k]);
  });
}

export function buildRivers(terrain,bounds,world={},height=(u,v)=>heightAt(terrain,u,v),banks=null) {
  const batch=new Batch();
  if(bounds.step>2)return batch;
  const surface=(u,v)=>meshHeightAt(height,u,v,bounds.step);
  const a=Math.ceil(bounds.u0/TERRAIN_TILE_SPAN-.5), b=Math.ceil(bounds.v0/TERRAIN_TILE_SPAN-.5);
  const c=Math.min(TERRAIN_WIDTH,Math.ceil(bounds.u1/TERRAIN_TILE_SPAN-.5));
  const d=Math.min(MAP_HEIGHT/TERRAIN_TILE_SPAN,Math.ceil(bounds.v1/TERRAIN_TILE_SPAN-.5));
  for(let v=Math.max(0,b);v<d;v++)for(let u=Math.max(0,a);u<c;u++) {
    const i=v*TERRAIN_WIDTH+u,next=terrain.downstream[i];
    if(!terrain.channel[i]||next<0||(terrain.lake[i]&&terrain.lake[next]))continue;
    const line=world.waterways?.centerline(i);
    let points,width;
    if(line?.length>1){
      points=line.map(p=>unproject(p.x,p.y));
      // Convert the actual projected normal displacement to the 3D grid.
      const widths=line.map((p,j)=>{const a=points[j],b=unproject(p.x+p.nx*p.width,p.y+p.ny*p.width);return Math.max(.019,Math.hypot(a[0]-b[0],a[1]-b[1]));});
      width=j=>widths[j];
    }else{
      points=curvePoints(terrain.channelCurve(i));
      const w=Math.max(.027,riverHalfWidth(terrain.flow[i])*TERRAIN_TILE_SPAN/TILE_HEIGHT);
      const end=Math.max(.027,riverHalfWidth(terrain.channel[next]?terrain.flow[next]:terrain.flow[i])*TERRAIN_TILE_SPAN/TILE_HEIGHT);
      width=j=>mix(w,end,j/(points.length-1));
    }
    if(banks)joinedRibbon(banks,surface,points,j=>width(j)+Math.max(.018,width(j)*.14),[157,145,101],.009);
    const channel=[44,98,111],edge=[78,135,128];
    joinedRibbon(batch,surface,points,width,channel,.024,edge);
    // A small disc hides mismatched normals between adjacent original reaches.
    const [eu,ev]=points.at(-1),r=width(points.length-1)*.94;
    const ring=Array.from({length:10},(_,j)=>{const t=j*Math.PI*2/10,x=eu+Math.cos(t)*r,y=ev+Math.sin(t)*r;return toScene(x,y,surface(x,y)+.021);});
    // Keep the join below the river. Shade by lateral distance, so the
    // deep centre continues across the join instead of forming a bright arc.
    const centre=toScene(eu,ev,surface(eu,ev)+.021);
    const [pu,pv]=points.at(-2),heading=Math.atan2(ev-pv,eu-pu);
    const shades=ring.map((_,k)=>{
      const across=Math.abs(Math.sin(k*2*Math.PI/ring.length-heading));
      return channel.map((value,index)=>mix(value,edge[index],across));
    });
    for(let k=0;k<ring.length;k++){
      const nextK=(k+1)%ring.length;
      for(let j=0;j<3;j++)batch.uvs.push(Math.cos(heading)*.09,-Math.sin(heading)*.09);
      batch.face([centre,ring[k],ring[nextK]],[channel,shades[k],shades[nextK]]);
    }
  }
  return batch;
}

function fieldGeometry(batch,props,field,height,detail,bounds,growthStep) {
  const pasture=field.pastureType,crop=field.crop,s=PLACEMENT_CELL_SIZE;
  const alongU=field.u1-field.u0>=field.v1-field.v0;
  const soil=(corners,color)=>batch.face(alongU?corners:corners.reverse(),color);
  // Rows keep the simulation's alternating direction and gaps.
  const done=new Set();
  if(field.pass)for(const row of field.rows??[]){
    for(let j=0;j<Math.floor(row.done);j++)done.add(row.cells[j].join(","));
  }
  for(const [x,z] of fieldCells(field)){
    if(!inside(bounds,x+s/2,z+s/2))continue;
    const stage=field.pass?(done.has([x,z].join(","))?field.pass.to:field.pass.from):field.stage;
    const idle=stage==="Unplowed"||crop==="fallow";
    const growing=stage==="Growing",ripe=stage==="Ripe",stubble=stage==="Stubble";
    const garden=pasture==="garden";
    const base=garden?[113,130,76]:pasture?[126,143,87]:idle?[132,129,92]:stubble?[163,134,86]:
      growing?[112,130,67]:ripe?crop==="flax"?[126,144,90]:[168,139,77]:[135,108,76];
    const seed=hash(Math.round(x*8),Math.round(z*8),42);
    const color=base.map(c=>Math.round(c*(.93+seed*.12)));
    const point=(a,b,h)=>{
      const u=x+(alongU?a:b)*s,v=z+(alongU?b:a)*s;
      return toScene(u,v,height(u,v)+h);
    };
    soil([point(0,0,.009),point(1,0,.009),point(1,1,.009),point(0,1,.009)],color);
    if(!garden&&(pasture||idle))continue;
    const rows=detail?3:1;
    for(let j=0;j<rows;j++){
      const r=(j+.5)/rows;
      soil([point(0,r-.1,.012),point(1,r-.1,.012),point(1,r,.012),point(0,r,.012)],color.map(c=>c*.72));
      if(!detail)continue;
      if(!garden&&!growing&&!ripe&&!stubble){
        if(stage==="Sown")soil([point(.32,r,.014),point(.37,r,.014),point(.34,r+.04,.015)],[224,187,121]);
        continue;
      }
      const growth=stubble?.12:garden?.48:ripe?1:.24+.72*growthStep/5;
      const tint=garden?[79,121,55]:stubble?[187,150,83]:ripe?
        crop==="flax"?[146,159,77]:crop==="rye"?[185,154,77]:[222,182,81]:[134,162,66];
      for(let k=0;k<4;k++){
        const a=(k+.2+seed*.6)*.25,h=.014+growth*(.043+.024*hash(k,j,seed*211));
        const lean=.026+.062*hash(k,j,seed*477);
        const top=point(a+lean,r+.016,h);
        const stem=[point(a-.024,r,.012),point(a+.024,r,.012),top];
        props.face(alongU?stem.reverse():stem,tint);
        if(ripe||garden)props.face([point(a+lean-.025,r-.021,h-.009),point(a+lean+.045,r,h+.006),point(a+lean,r+.056,h-.01)],
          garden?[128,162,72]:crop==="flax"?[142,158,213]:[244,209,128]);
      }
    }
  }
  if(detail&&field.produce>0&&field.pile&&inside(bounds,...field.pile)){
    const [u,v]=field.pile;
    for(let i=0;i<Math.min(4,Math.ceil(field.produce/3));i++){
      const a=u+(i%2-.5)*.038,b=v+((i>>1)-.5)*.038,y=height(a,b);
      props.cone(a,b,y+.011,.025,.073,[210,166,85]);
      props.box(a,b,y+.041,.029,.029,.007,[107,78,43]);
    }
  }
  // Simple wooden paddock fencing, following the real plot outline.
  if(pasture&&detail) {
    const poly=fieldPoly(field);
    for(let i=0;i<poly.length;i++){
      const a=poly[i],b=poly[(i+1)%poly.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]),count=Math.max(1,Math.ceil(len/.23));
      for(let j=0;j<count;j++){
        const t=j/count,u=mix(a[0],b[0],t),v=mix(a[1],b[1],t);
        const nu=mix(a[0],b[0],(j+1)/count),nv=mix(a[1],b[1],(j+1)/count);
        if(!inside(bounds,(u+nu)/2,(v+nv)/2))continue;
        props.box(u,v,height(u,v),.015,.015,.065,[111,84,54]);
        for(const h of [.025,.050])props.face([toScene(u,v,height(u,v)+h),toScene(nu,nv,height(nu,nv)+h),toScene(nu,nv,height(nu,nv)+h+.01),toScene(u,v,height(u,v)+h+.01)],[120,91,59]);
      }
    }
  }
}

function tree(batch,u,v,y,biome,i,j,detail,leaves) {
  const r=hash(i,j,15),h=.09+Math.sqrt(r)*.25,seed=Math.floor(hash(i,j,21)*100000);
  const pine=biome===Biome.PINEWOOD||biome===Biome.UPLAND_BIRCH&&r<.30;
  const palette=pine?[63,101,70]:biome===Biome.BEECH_WOODLAND?[105,133,66]:biome===Biome.WET_WOODLAND?[70,119,73]:[78,119,63];
  const sunlit=hash(i,j,88),warmth=hash(i,j,87);
  const base=palette.map((c,k)=>Math.round(c*(.83+.32*sunlit)+(k===0?27:k===1?12:-9)*warmth));
  const birch=biome===Biome.UPLAND_BIRCH||(!pine&&hash(i,j,68)<.12);
  const willow=biome===Biome.WET_WOODLAND&&!birch;
  const width=h*(birch?.056:.088);
  batch.box(u,v,y,width,width,h*.69,birch?[202,194,164]:[105,77,48]);
  if(pine){
    batch.cone(u,v,y+h*.26,h*.35,h*.72,base,detail?8:5);
    batch.cone(u,v,y+h*.58,h*.25,h*.56,base.map(x=>x+9),detail?8:5);
  }else {
    batch=leaves;
    batch.canopy(u,v,y+h*.8,h*(birch?.27:.46),h*(birch?.26:.43),h*(birch?.56:.43),base,seed,detail?8:5,detail?4:2);
    if(willow&&detail)for(let k=0;k<6;k++){
      const a=k*Math.PI/3;
      batch.canopy(u+h*.34*Math.sin(a),v+h*.34*Math.cos(a),y+h*.56,h*.14,h*.14,h*.38,base,seed+k,5,2);
    }
    if(detail&&!birch&&!willow){
      batch.canopy(u+h*.22,v-h*.14,y+h*.77,h*.30,h*.29,h*.31,base.map(x=>x+8),seed+1,6,3);
      batch.canopy(u-h*.21,v+h*.16,y+h*.70,h*.28,h*.31,h*.30,base.map(x=>x-7),seed+2,6,3);
    }
  }
}

export function buildDecorationLayers(terrain,bounds,world,baseHeight=(u,v)=>heightAt(terrain,u,v),layers=null) {
  const ground=new Batch(),props=new Batch(),leaves=layers?.leaves??props;
  if(bounds.step>2)return {ground,props};
  const height=(u,v)=>meshHeightAt(baseHeight,u,v,bounds.step);
  const {buildings,fields}=world,detail=bounds.step<=.25;

  if(bounds.step<=1){
    for(const site of buildings.buildings) {
      const [u,v]=center(site);if(inside(bounds,u,v))buildArchitecture(layers?.architecture??props,site,height,bounds.step,layers?.rotor,layers?.lod?.(site));
    }
    for(const field of fields.fields) {
      if(field.u1>=bounds.u0&&field.u0<=bounds.u1&&field.v1>=bounds.v0&&field.v0<=bounds.v1)fieldGeometry(ground,props,field,height,detail,bounds,world.growth?.get(field)??2);
    }
    for(const segment of world.roadSegments) {
      const {a,b,color}=segment;if(!inside(bounds,(a[0]+b[0])/2,(a[1]+b[1])/2))continue;
      const len=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.max(1,Math.ceil(len/.14));
      const points=Array.from({length:n+1},(_,i)=>[mix(a[0],b[0],i/n),mix(a[1],b[1],i/n)]);
      if(!segment.bridge){
        joinedRibbon(ground,height,points,PLACEMENT_CELL_SIZE*.63,color.map(x=>Math.round(x*.78)),.011);
        joinedRibbon(ground,height,points,PLACEMENT_CELL_SIZE*.48,color,.016);
        if(detail&&len&&segment.surface!==1){
          const mud=segment.surface===3;
          const dx=(b[0]-a[0])/len,dy=(b[1]-a[1])/len;
          for(const side of [-1,1]){
            const path=points.map(([u,v])=>{
              const d=side*.032+perlin(u*4,v*4,6)*.008;
              return [u-dy*d,v+dx*d];
            });
            joinedRibbon(ground,height,path,i=>.005+(mud?.008:.002)*(.5+perlin(path[i][0]*5,path[i][1]*5,2)),
              mud?[106,78,55]:[140,117,87],.018);
          }
          for(const [u,v] of points.slice(1)){
            const wet=perlin(u*3,v*3,11);
            if(mud&&wet>.16)ground.canopy(u,v,height(u,v)+.016,.038,.024,.004,[112,90,71],11,6,2);
            else if(!mud&&wet>.1)props.canopy(u+.02,v,height(u,v)+.016,.009,.007,.005,[179,164,131],7,5,2);
          }
        }
      }
      if(segment.bridge){
        const [u,v]=[(a[0]+b[0])/2,(a[1]+b[1])/2],deck=Math.max(...points.map(p=>height(...p)))+.026;
        const angle=Math.atan2(b[1]-a[1],b[0]-a[0]),width=PLACEMENT_CELL_SIZE*1.45;
        props.box(u,v,deck,len,width,.024,[132,99,65],angle);
        if(detail){
          for(const side of [-1,1]){
            const x=u-Math.sin(angle)*width*.47*side,z=v+Math.cos(angle)*width*.47*side;
            props.box(x,z,deck+.052,len,.012,.012,[101,77,49],angle);
            for(let i=0;i<=n;i+=Math.max(1,Math.ceil(n/5))){
              const t=i/n,px=mix(a[0],b[0],t)-Math.sin(angle)*width*.47*side,pz=mix(a[1],b[1],t)+Math.cos(angle)*width*.47*side;
              props.box(px,pz,deck,.014,.014,.067,[101,77,49]);
            }
          }
        }
      }
    }
  }
  // Dense broadleaf and conifer silhouettes in the original habitats. Use
  // progressively sparser batches as the camera zooms out, plus occasional
  // scrub in open grassland. Never plant visuals over existing game sites.
  const stride=detail?.27:bounds.step<=.5?.44:bounds.step<=1?.80:1.3;
  for(let j=Math.ceil(bounds.v0/stride)-1;j*stride<bounds.v1;j++)for(let i=Math.ceil(bounds.u0/stride)-1;i*stride<bounds.u1;i++){
    const u=(i+.12+hash(i,j,1)*.75)*stride,v=(j+.12+hash(i,j,2)*.75)*stride;
    if(!inside(bounds,u,v)||u<0||v<0||u>=MAP_WIDTH||v>=MAP_HEIGHT)continue;
    const id=sampleAt(terrain,u,v),biome=terrain.biome[id],wood=WOODLAND_BIOMES.has(biome);
    if(!terrain.land[id]||terrain.lake[id]||terrain.estuary[id])continue;
    const patch=perlin(u*.48,v*.48,37);
    const crag=biome===Biome.MOUNTAIN||biome===Biome.CRAG;
    if(wood ? hash(i,j,3)<.21+patch*.56 : !detail||hash(i,j,5)<.85+patch*.15)continue;
    if(buildings.buildingAt(u,v)||fields.fieldAt(u,v)||world.nearRoad(u,v))continue;
    if((terrain.streamDistance?.[id]??100)<35 || (terrain.coast?.[id]??100)<35 || (terrain.lakeDistance?.[id]??100)<35){
      if(world.waterways){const [x,y]=project(u,v);if(world.waterways.waterDistance(x,y)<7)continue;}
      else if(terrain.channel[id])continue;
    }
    const y=height(u,v);
    if(wood)tree(props,u,v,y,biome,i,j,detail,leaves);
    else if(crag||hash(i,j,28)<.115){
      const r=.019+hash(i,j,29)*(crag?.095:.032);
      props.canopy(u,v,y+.005,r,r*.79,r*.62,[137,132,112],i+j,6,3);
    }
    else if(hash(i,j,31)<.11)ground.canopy(u,v,y,.067,.051,.006,[143,119,81],i-j,7,2);
    else if(hash(i,j,5)>.991)leaves.canopy(u,v,y+.022,.04,.038,.037,[94,121,67],i+j,6,3);
    else if(biome===Biome.GRASSLAND||biome===Biome.HAY_MEADOW){
      const straw=patch>.06?[183,165,92]:[121,147,72];
      for(let k=-1;k<=1;k++){
        const x=u+k*.014,z=v+hash(i,j,30+k)*.03;
        if(patch<.12&&hash(i,j,74)<.27){
          const h=y+.036+hash(i,j,k+13)*.012;
          props.face([toScene(x-.008,z,h),toScene(x+.008,z,h),toScene(x,z+.007,h+.009)],
            hash(i,j,66)<.46?[235,201,92]:[235,226,204]);
        }
        props.face([toScene(x-.009,z,y+.004),toScene(x+.009,z,y+.004),
          toScene(x+k*.018,z+.01,y+.025+hash(i,j,51+k)*.027)],straw);
      }
    }
  }
  return {ground,props};
}

export function buildDetails(terrain,bounds,world) {
  const {ground,props}=buildDecorationLayers(terrain,bounds,world);
  return ground.append(props);
}

export function snapshotRoads(roadManager) {
  const roadSegments=[];
  const buckets = new Map();
  // Cut long segments into smaller pieces so chunk ownership never leaves a
  // long road invisible when its centre happens to lie outside the camera.
  for(const section of roadManager.sections) for(let i=1;i<section.points.length;i++) {
    const a=unproject(...section.points[i-1]), b=unproject(...section.points[i]);
    const steps=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/1.0));
    const color=section.road.surface===1?[157,153,138]:[159,133,96];
    for(let j=0;j<steps;j++) {
      const point=t=>[mix(a[0],b[0],t),mix(a[1],b[1],t)];
      const p=point(j/steps),q=point((j+1)/steps);
      const bridge=section.bridges?.some(c=>{const x=unproject(...c.start),y=unproject(...c.end);const du=y[0]-x[0],dv=y[1]-x[1],len=du*du+dv*dv;const t=len?(((p[0]+q[0])/2-x[0])*du+((p[1]+q[1])/2-x[1])*dv)/len:0;return t>=0&&t<=1&&Math.hypot((p[0]+q[0])/2-x[0]-t*du,(p[1]+q[1])/2-x[1]-t*dv)<.12;});
      const segment={a:p,b:q,color,surface:section.road.surface,bridge:Boolean(bridge)};
      roadSegments.push(segment);
      const key=(Math.floor((p[0]+q[0])/2))+","+(Math.floor((p[1]+q[1])/2));
      if(!buckets.has(key)) buckets.set(key,[]);
      buckets.get(key).push(segment);
    }
  }
  const nearRoad=(u,v)=>{
    for(let y=Math.floor(v)-1;y<=Math.floor(v)+1;y++) for(let x=Math.floor(u)-1;x<=Math.floor(u)+1;x++) {
      for(const {a,b} of buckets.get(x+","+y)??[]) {
        const dx=b[0]-a[0],dy=b[1]-a[1],len=dx*dx+dy*dy;
        const t=len?Math.max(0,Math.min(1,((u-a[0])*dx+(v-a[1])*dy)/len)):0;
        if(Math.hypot(u-a[0]-t*dx,v-a[1]-t*dy)<.12) return true;
      }
    }
    return false;
  };
  return {roadSegments,nearRoad};
}
