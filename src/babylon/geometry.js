import { woodTube } from "./wood.js";
import { shadeCrown, leafSprays } from "./foliage.js";
import { buildHabitat } from "./habitat.js";
import { MAP_HEIGHT, TERRAIN_WIDTH, TERRAIN_TILE_SPAN, TILE_HEIGHT } from "../config.js";
import { hash, mix, perlin, clamp, fade } from "../math.js";
import { riverHalfWidth } from "../world/channel-width.js";
import { unproject, PLACEMENT_CELL_SIZE } from "../world/grid.js";
import { fieldCells, fieldPoly, signedArea } from "../systems/field-shape.js";
import { waterFace, waterColor } from "./water-geometry.js";
import { buildArchitecture } from "./architecture.js";
import { toScene, heightAt, meshHeightAt } from "./terrain-data.js";

const inside = (bounds,u,v)=>u>=bounds.u0 && u<bounds.u1 && v>=bounds.v0 && v<bounds.v1;
const center = site => [(site.u0+site.u1)/2,(site.v0+site.v1)/2];

export class Batch {
  positions=[]; indices=[]; colors=[];
  face(points,color) {
    const n=this.positions.length/3;
    const tinted=Array.isArray(color[0]);
    for(let i=0;i<points.length;i++){
      const p=points[i],c=tinted?color[i]:color;
      this.positions.push(p[0],p[1],p[2]);
      this.colors.push(c[0]/255,c[1]/255,c[2]/255,1);
    }
    for(let i=1;i<points.length-1;i++) this.indices.push(n,n+i+1,n+i);
  }
  wood(knots,col,seed,segments,birch=false,capBase=false){
    woodTube(this,knots,col,seed,segments,birch,capBase);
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
  canopy(u,v,y,rx,rz,ry,col,seed=0,segments=7,rings=3,shade=0,capOnly=false) {
    // Reuse ring coordinates while keeping separate vertices per face
    // for the faceted lighting and individual colour variation.
    const phase=hash(seed,12)*Math.PI*2;
    const ring=j=>{
      const phi=Math.PI*j/rings,points=[];
      for(let i=0;i<segments;i++){
        const a=phase+Math.PI*2*(i+.16*(j%2))/segments;
        const r=Math.sin(phi)*(1+(hash(i,j,seed)-.5)*.32);
        const rise=!capOnly&&j>0&&j<rings?(hash(i,j,seed+8)-.5)*.26:0;
        points.push(toScene(u+Math.cos(a)*rx*r,v+Math.sin(a)*rz*r,y+(Math.cos(phi)+rise)*ry));
      }
      points.push(points[0]);
      return points;
    };
    let top=ring(0);
    for(let j=0;j<(capOnly?1:rings);j++){
      const bottom=ring(j+1),light=1+shade*(.36-j/Math.max(1,rings-1));
      for(let i=0;i<segments;i++){
        const variation=.89+hash(i,j,seed+3)*.19;
        const c=[Math.round(col[0]*light*variation),Math.round(col[1]*light*variation),Math.round(col[2]*light*variation)];
        if(j===0)this.face([bottom[i],bottom[i+1],top[i]],c);
        else if(j===rings-1)this.face([bottom[i+1],top[i+1],top[i]],c);
        else this.face([bottom[i],bottom[i+1],top[i+1],top[i]],c);
      }
      top=bottom;
    }
  }
}

export const indexType=vertices=>vertices>65535?Uint32Array:Uint16Array;

// Woodland is by far the largest batch. Count the triangles of each crown
// first, then write the existing canopy geometry into exact-sized buffers.
// Keep double precision until normals have been calculated at map scale.
export class FoliageBatch extends Batch {
  crowns=[];
  vertices=0;
  triangles=0;
  canopy(u,v,y,rx,rz,ry,col,seed=0,segments=7,rings=3,shade=0,capOnly=false,sprays=0){
    this.crowns.push([u,v,y,rx,rz,ry,col,seed,segments,rings,shade,capOnly,sprays]);
    this.vertices+=4*sprays;
    this.triangles+=2*sprays;
    // The distant crown rests on the terrain. Its buried underside
    // contributes nothing to either the map or the shadow pass.
    if(capOnly){
      this.vertices+=3*segments;
      this.triangles+=segments;
      return;
    }
    // Two triangular caps, with quad strips between them.
    this.vertices+=segments*(6+4*(rings-2));
    this.triangles+=segments*(2+2*(rings-2));
  }
  pack(){
    this.positions=new Float64Array(this.vertices*3);
    this.colors=new Float32Array(this.vertices*4);
    this.indices=new (indexType(this.vertices))(this.triangles*3);
    this.vertex=0;this.index=0;
    this.normals=new Float32Array(this.vertices*3);
    this.uvs=new Float32Array(this.vertices*2);
    for(const args of this.crowns){
      const first=this.vertex;
      super.canopy(...args);
      shadeCrown(this,first,...args);
      if(args[12])leafSprays(this,args[12],...args);
    }
    this.crowns.length=0;
  }
  face(points,c){
    const first=this.vertex;
    for(let i=0;i<points.length;i++){
      const n=this.vertex++,p=points[i];
      this.positions[3*n]=p[0];this.positions[3*n+1]=p[1];this.positions[3*n+2]=p[2];
      this.colors[4*n]=c[0]/255;this.colors[4*n+1]=c[1]/255;this.colors[4*n+2]=c[2]/255;this.colors[4*n+3]=1;
    }
    for(let i=1;i<points.length-1;i++){
      this.indices[this.index++]=first;this.indices[this.index++]=first+i+1;this.indices[this.index++]=first+i;
    }
  }
}

// Keep UV buffers off the much larger vegetation batches.
export class BuildingBatch extends Batch {
  uvs=[];
}

// Joined, miter-limited strip. Shared vertices at each bend prevent the
// triangular holes that were visible in the first preview.
export function joinedRibbon(batch,height,points,width,color,offset=.012,shallows=null) {
  if(points.length<2)return batch;
  const ends=ribbonSections(points,width).map(({u,v,du,dv})=>
    [-1,1].map(sign=>toScene(u+sign*du,v+sign*dv,height(u+sign*du,v+sign*dv)+offset)));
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
function ribbonSections(points,width,before,after) {
  const ends=[];
  for(let i=0;i<points.length;i++){
    const p=points[i],a=points[i-1]??before,b=points[i+1]??after;
    const normal=(a,b)=>{const du=b[0]-a[0],dv=b[1]-a[1],d=Math.hypot(du,dv)||1;return [-dv/d,du/d];};
    const n0=a?normal(a,p):normal(p,b),n1=b?normal(p,b):n0;
    const sx=n0[0]+n1[0],sy=n0[1]+n1[1],length=Math.hypot(sx,sy)||1;
    const nx=sx/length,ny=sy/length;
    const half=typeof width==="function"?width(i):width;
    const miter=Math.min(2.2,1/Math.max(.45,nx*n1[0]+ny*n1[1]));
    ends.push({u:p[0],v:p[1],du:nx*half*miter,dv:ny*half*miter,half});
  }
  return ends;
}

// A bend can squeeze the channel even on level land. Cap the boost
// so a headwater taper cannot produce an arbitrarily fast wave.
export function currentSpeed(drop,upstream,half){
  const squeeze=Math.max(0,upstream/Math.max(.019,half)-1);
  return .09+Math.min(.41,Math.max(0,drop)*2.8+Math.min(.17,squeeze*.65));
}

// A broken grassy shoulder beyond the wet silt. Subdivide only the
// outside strip at village scale, keeping both survey joins.
function bankVerge(banks,surface,a,b,side){
  const spans=Math.max(1,Math.min(20,Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.085)));
  let last;
  for(let n=0;n<=spans;n++){
    const t=n/spans;
    const inner=a.outer.map((v,i)=>mix(v,b.outer[i],t));
    const x=mix(a.x,b.x,t),z=mix(a.z,b.z,t);
    const mound=perlin(x*5.6,z*5.6,139);
    const reach=Math.max(.25,1.08+mound*1.4);
    const [sx,,sz]=toScene(x,z);
    const u=x+(inner[0]-sx)*(1+reach);
    const v=z+(sz-inner[2])*(1+reach);
    const outer=toScene(u,v,surface(u,v)+.004);
    const dry=a.dry.map((v,i)=>mix(v,b.dry[i],t));
    const turf=[97,112,66].map(c=>c*(1+mound*.33));
    if(last){
      const quad=items=>side?items.reverse():items;
      banks.face(quad([last.outer,outer,inner,last.inner]),quad([last.turf,turf,dry,last.dry]));
    }
    last={inner,outer,turf,dry};
  }
}

// Fit the visible banks through the survey knots. The miter normal at
// each knot gives the same tangent on both sides of a chunk boundary.
// Limit changes in the two offsets so width extrema cannot overshoot.
export function riverBends(sections,step){
  if(step>.5||sections.length<3)return sections;
  const result=[sections[0]];
  const slope=(x,y)=>x*y<=0?0:2*x*y/(x+y);
  for(let j=1;j<sections.length;j++){
    const a=sections[j-1],b=sections[j],before=sections[j-2]??a,after=sections[j+1]??b;
    const length=Math.hypot(b.u-a.u,b.v-a.v);
    const count=Math.min(step<=.125?6:step<=.25?4:2,Math.ceil(length/(step*.43)));
    const tangent=s=>length/(Math.hypot(s.du,s.dv)||1);
    for(let k=1;k<count;k++){
      const t=k/count,r=1-t;
      const curve=(x,y,m,n)=>mix(x,y,t*t*(3-2*t))+r*t*(r*m-t*n);
      const offset=key=>{
        const delta=b[key]-a[key];
        return curve(a[key],b[key],slope(a[key]-before[key],delta),slope(delta,after[key]-b[key]));
      };
      result.push({
        u:curve(a.u,b.u,a.dv*tangent(a),b.dv*tangent(b)),
        v:curve(a.v,b.v,-a.du*tangent(a),-b.du*tangent(b)),
        du:offset("du"),dv:offset("dv"),half:offset("half"),
        bank:mix(a.bank,b.bank,t),speed:mix(a.speed,b.speed,t),distance:mix(a.distance,b.distance,t)
      });
    }
    result.push(b);
  }
  return result;
}

function surveyedSection(p){
  const [u,v]=unproject(p.x,p.y);
  const [x,z]=unproject(p.x+p.nx*p.width,p.y+p.ny*p.width);
  return {u,v,half:Math.max(.019,Math.hypot(x-u,z-v))};
}

// A tributary loses its two pale banks as it enters the main channel.
// At a lake or sea, blend each point across the section independently so
// oblique mouths follow the actual shoreline, even on the upstream side.
function riverVertex(surface,wetAt,x,z,color,join){
  const w=wetAt?.(x,z);
  const bed=surface(x,z);
  let y=bed+.024-.005*join;
  let moving=1-.76*join;
  if(w&&w.edge<.48){
    const blend=fade(clamp((.48-w.edge)/.61,0,1));
    const pool=waterColor(w);
    color=color.map((c,k)=>mix(c,pool[k],blend));
    // Cross the standing plane only after overlapping its clipped edge.
    const target=mix(w.y+.010,Math.min(w.y+.001,bed-.004),fade(clamp(-w.edge/.29,0,1)));
    y=mix(y,target,blend);
    if(w.edge>=0)y=Math.max(y,bed+.009);
    moving*=1-blend;
  }
  return {point:toScene(x,z,y),color:[...color,moving]};
}

function riverStrip(batch,banks,surface,sections,line,pigment,step,incoming,outgoing,wetAt,receiver) {
  let length=0;
  for(let j=0;j<sections.length;j++){
    const s=sections[j],prev=sections[j-1]??incoming??s,next=sections[j+1]??outgoing??s;
    if(j>0)length+=Math.hypot(s.u-prev.u,s.v-prev.v);
    s.distance=length;
    s.bank=line?.[j]?.bank??1;
    // Smooth velocity over the original survey spacing. Changing the
    // number of visible slices must not change the downstream speed.
    const span=Math.hypot(next.u-prev.u,next.v-prev.v)||1;
    const drop=Math.max(0,surface(prev.u,prev.v)-surface(next.u,next.v))/span;
    s.speed=currentSpeed(drop,prev.half,next.half);
  }
  const bends=riverBends(sections,step);
  // Complete a whole number of wave cycles at each reach boundary.
  const frequency=Math.max(1,Math.round(length*3))/Math.max(.001,length);
  const channel=[40,75,81],edge=[93,116,86];
  // Wide bends cross several terrain triangles. Reuse each transverse
  // sample for both adjacent strips, including the shore classification.
  const count=step<=.25?8:step<=.5?3:1;
  let previous;
  for(const s of bends){
    const {u,v,distance,speed}=s;
    const w=wetAt?.(u,v);
    const join=receiver&&length>0?fade(clamp(1-(length-distance)/Math.min(length,receiver.half*1.65+.19),0,1)):0;
    const mouth=w?fade(clamp((.55-w.edge)/.65,0,1)):0;
    // The survey already broadens to the downstream width. Keep the
    // tributary inside that envelope at the crossing, even on tight bends.
    const flare=(1+mouth*(w?.sea ? .24+.18*(w.tide??0):.16))*(1-.27*join);
    const du=s.du*flare,dv=s.dv*flare,half=s.half*flare;
    const bank=s.bank*(1-join)*(1-mouth);
    const phase=distance*frequency;
    const f=speed/(Math.hypot(du,dv)||1);
    const flow=[dv*f,du*f];
    if(receiver){
      flow[0]=mix(flow[0],receiver.dx*speed,join);
      flow[1]=mix(flow[1],receiver.dz*speed,join);
    }
    const nearPool=w&&w.edge<.55+Math.hypot(du,dv)*1.5?wetAt:null;
    const mid=riverVertex(surface,nearPool,u,v,channel,join);
    const sides=[-1,1].map(sign=>{
      const x=u+du*sign,z=v+dv*sign,y=surface(x,z);
      const patch=perlin(x*3.1,z*3.1,71);
      const sideWater=nearPool?.(x,z);
      const verge=sideWater?fade(clamp(sideWater.edge/.31,0,1)):1;
      const margin=verge*bank*(.038+Math.min(.075,half*.10))*Math.max(.42,1+1.04*patch);
      const a=x+du*sign*margin/half,b=z+dv*sign*margin/half;
      const dry=pigment.map((c,k)=>mix(c,[99,108,62][k],.39+patch*.38));
      const shoal=edge.map((c,k)=>mix(mix(c,dry[k],.28*bank),channel[k],join));
      const row=[mid];
      for(let k=1;k<=count;k++){
        const t=k/count;
        row.push(riverVertex(surface,nearPool,mix(u,x,t),mix(v,z,t),channel.map((c,n)=>mix(c,shoal[n],t)),join));
      }
      return {x,z,row,lip:toScene(x,z,y+.009),
        outer:banks?toScene(a,b,surface(a,b)+.009):null,
        dry,wet:dry.map(c=>c*.68)};
    });
    if(previous){
      for(let side=0;side<2;side++){
        const a=previous.sides[side],b=sides[side],across=side?1:-1;
        // Reverse the right strip for upward-facing ground normals.
        const quad=(items)=>side?items.reverse():items;
        if(banks&&(bank||previous.bank))banks.face(quad([a.outer,b.outer,b.lip,a.lip]),quad([a.dry,b.dry,b.wet,a.wet]));
        for(let k=1;k<=count;k++){
          const f=k/count,l=a.row[k],r=b.row[k],left=a.row[k-1],right=b.row[k-1];
          const outer=across*f-2,inner=across*(k-1)/count-2;
          waterFace(batch,quad([l.point,r.point,right.point,left.point]),quad([l.color,r.color,right.color,left.color]),
            quad([[previous.phase,outer],[phase,outer],[phase,inner],[previous.phase,inner]]),
            quad([previous.flow,flow,flow,previous.flow]));
        }
      }
      if(banks&&step<=.5&&(bank||previous.bank)){
        for(let side=0;side<2;side++)bankVerge(banks,surface,previous.sides[side],sides[side],side);
      }
    }
    previous={sides,phase,bank,flow};
  }
  return {channel,edge,phase:previous.phase};
}

function curvePoints(curve) {
  return Array.from({length:13},(_,i)=>{
    const t=i/12,r=1-t;
    return [0,1].map(k=>r**3*curve[0][k]+3*r*r*t*curve[1][k]+3*r*t*t*curve[2][k]+t**3*curve[3][k]);
  });
}

export function buildRivers(terrain,bounds,world={},height=(u,v)=>heightAt(terrain,u,v),banks=null,wetAt=null) {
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
      const survey=line.map(surveyedSection);
      points=survey.map(p=>[p.u,p.v]);
      width=j=>survey[j].half;
    }else{
      points=curvePoints(terrain.channelCurve(i));
      const w=Math.max(.027,riverHalfWidth(terrain.flow[i])*TERRAIN_TILE_SPAN/TILE_HEIGHT);
      const end=Math.max(.027,riverHalfWidth(terrain.channel[next]?terrain.flow[next]:terrain.flow[i])*TERRAIN_TILE_SPAN/TILE_HEIGHT);
      width=j=>mix(w,end,j/(points.length-1));
    }
    const pigment=world.waterways?.bankStyle?.(i)??[149,135,98];
    // Both chunks compute the same miter and width at a main-stem join.
    const upstream=world.waterways?.mainUpstream?.(i);
    const prior=upstream!=null&&upstream>=0?world.waterways.centerline(upstream)?.at(-2):null;
    const main=world.waterways?.mainUpstream?.(next);
    const downstream=main!=null&&main>=0?world.waterways.centerline(next):null;
    const outgoing=main===i?downstream:null;
    let receiver=null;
    if(main>=0&&main!==i&&downstream?.[1]){
      const a=surveyedSection(downstream[0]),b=surveyedSection(downstream[1]);
      const span=Math.hypot(b.u-a.u,b.v-a.v)||1;
      receiver={half:a.half,dx:(b.u-a.u)/span,dz:(a.v-b.v)/span};
    }
    const before=prior&&surveyedSection(prior),after=outgoing?.[1]&&surveyedSection(outgoing[1]);
    const sections=ribbonSections(points,width,before&&[before.u,before.v],after&&[after.u,after.v]);
    if(after){
      const end=sections.at(-1),{half}=surveyedSection(outgoing[0]);
      end.du*=half/end.half;end.dv*=half/end.half;end.half=half;
    }
    const {channel,edge,phase}=riverStrip(batch,banks,surface,sections,line,pigment,bounds.step,before,after,wetAt,receiver);
    if(upstream===-1&&line?.[0]?.bank>.5){
      // Round off the headwater rather than ending it in a square cut.
      const {u,v,du,dv,half}=sections[0];
      const center=toScene(u,v,surface(u,v)+.024);
      let last,outer;
      for(let j=0;j<=8;j++){
        const angle=j*Math.PI/8,x=du*Math.cos(angle)-dv*Math.sin(angle),z=dv*Math.cos(angle)+du*Math.sin(angle);
        const at=(k,dy)=>toScene(u+k*x,v+k*z,surface(u+k*x,v+k*z)+dy);
        const point=at(1,.024),rim=banks&&at(1.15+.047/half,.009);
        if(j){
          const coord=k=>[-3*half*Math.sin(k*Math.PI/8),Math.cos(k*Math.PI/8)-2];
          waterFace(batch,[center,last,point],[channel,edge,edge],[[0,-2],coord(j-1),coord(j)]);
          if(banks)banks.face([toScene(u,v,center[1]-.015),outer,rim],pigment);
        }
        last=point;outer=rim;
      }
    }
    if(after||receiver||wetAt?.(...points.at(-1))?.edge<=0)continue;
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
    const uv=ring.map((_,k)=>{
      const angle=k*2*Math.PI/ring.length-heading;
      return [phase+Math.cos(angle)*r*3,Math.sin(angle)-2];
    });
    for(let k=0;k<ring.length;k++){
      const nextK=(k+1)%ring.length;
      waterFace(batch,[centre,ring[k],ring[nextK]],[channel,shades[k],shades[nextK]],
        [[phase,-2],uv[k],uv[nextK]]);
    }
  }
  return batch;
}

// Run a broken hedge just inside each cultivated plot. Sampling the
// complete edge before chunk clipping keeps gaps fixed as the camera moves.
function fieldMargin(leaves,field,height,bounds){
  const poly=fieldPoly(field),side=Math.sign(signedArea(poly));
  for(let i=0;i<poly.length;i++){
    const [x,z]=poly[i],[endX,endZ]=poly[(i+1)%poly.length];
    const dx=endX-x,dz=endZ-z,length=Math.hypot(dx,dz);
    if(length<.25)continue;
    const n=Math.ceil(length/.09);
    for(let j=0;j<n;j++){
      const t=(j+.5)/n;
      if(i===0&&Math.abs(t-.5)*length<.14)continue;
      const u=x+t*dx-side*.04*dz/length,v=z+t*dz+side*.04*dx/length;
      if(!inside(bounds,u,v))continue;
      const a=Math.round(u*128),b=Math.round(v*128);
      const patch=perlin(u*2.3,v*2.3,802);
      if(hash(a,b,803)<.21-patch*.76)continue;
      const r=.035+.037*hash(a,b,804),h=r*(.63+hash(a,b,805)*.63);
      const tint=hash(a,b,806)<.33?[101,122,67]:[70,95,52];
      leaves.canopy(u,v,height(u,v)+h*.59,r,r*.89,h,tint,a+31*b,5,bounds.step<=.25?3:2,.31);
    }
  }
}

function fieldGeometry(batch,props,leaves,field,height,detail,bounds,growthStep) {
  if(bounds.step<=.5&&!field.pastureType&&Math.min(field.u1-field.u0,field.v1-field.v0)>=.5)fieldMargin(leaves,field,height,bounds);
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
    const base=garden?[113,130,76]:pasture?[104,131,82]:idle?[132,129,92]:stubble?[163,134,86]:
      growing?[100,108,62]:ripe?crop==="flax"?[126,144,90]:[168,139,77]:[108,78,55];
    const seed=hash(Math.round(x*8),Math.round(z*8),42);
    // Correlated strips of pasture instead of unrelated square tiles.
    const band=perlin(x*2.4,z*2.4,103)*.14+perlin(x*7,z*7,106)*.045;
    const color=base.map(c=>Math.round(c*(.98+band+seed*.045)));
    const point=(a,b,h)=>{
      const u=x+(alongU?a:b)*s,v=z+(alongU?b:a)*s;
      return toScene(u,v,height(u,v)+h);
    };
    soil([point(0,0,.009),point(1,0,.009),point(1,1,.009),point(0,1,.009)],color);
    if(!garden&&(pasture||idle))continue;
    const rows=detail?3:1;
    for(let j=0;j<rows;j++){
      const r=(j+.5)/rows;
      // A shaded trench and a raised, sun-facing ridge between crop rows.
      const trench=growing?[88,63,43]:color.map(c=>c*.68);
      soil([point(0,r-.13,.011),point(1,r-.13,.011),point(1,r,.011),point(0,r,.011)],trench);
      if(detail&&!stubble)soil([point(0,r,.011),point(1,r,.011),point(1,r+.105,.015),point(0,r+.105,.015)],color.map(c=>c*1.13));
      if(!detail)continue;
      if(!garden&&!growing&&!ripe&&!stubble){
        if(stage==="Sown")soil([point(.32,r,.014),point(.37,r,.014),point(.34,r+.04,.015)],[224,187,121]);
        continue;
      }
      const growth=stubble?.12:garden?.48:ripe?1:.24+.72*growthStep/5;
      const tint=garden?[79,121,55]:stubble?[187,150,83]:ripe?
        crop==="flax"?[146,159,77]:crop==="rye"?[185,154,77]:[222,182,81]:[120,151,72];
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
  if(pasture&&bounds.step<=.5) {
    const poly=fieldPoly(field);
    for(let i=0;i<poly.length;i++){
      const a=poly[i],b=poly[(i+1)%poly.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]),count=Math.max(1,Math.ceil(len/(detail?.23:.46)));
      for(let j=0;j<count;j++){
        const t=j/count,u=mix(a[0],b[0],t),v=mix(a[1],b[1],t);
        const nu=mix(a[0],b[0],(j+1)/count),nv=mix(a[1],b[1],(j+1)/count);
        if(!inside(bounds,(u+nu)/2,(v+nv)/2))continue;
        props.box(u,v,height(u,v),.015,.015,.065,[111,84,54]);
        for(const h of detail?[.025,.050]:[.05])props.face([toScene(u,v,height(u,v)+h),toScene(nu,nv,height(nu,nv)+h),toScene(nu,nv,height(nu,nv)+h+.01),toScene(u,v,height(u,v)+h+.01)],[120,91,59]);
      }
    }
  }
}

export function buildDecorationLayers(terrain,bounds,world,baseHeight=(u,v)=>heightAt(terrain,u,v),layers=null) {
  const ground=new Batch(),props=new Batch(),leaves=layers?.leaves??props;
  if(bounds.step>2)return {ground,props};
  const height=(u,v)=>meshHeightAt(baseHeight,u,v,bounds.step);
  const {buildings,fields}=world,detail=bounds.step<=.25;

  if(bounds.step<=2){
    for(const site of buildings.buildings) {
      const [u,v]=center(site);
      if(!inside(bounds,u,v))continue;
      const batch=layers?.architecture??props,first=batch.positions.length;
      // Keep a settlement visible on the regional map even after its
      // road network drops out. Use only the inexpensive roof silhouettes.
      buildArchitecture(batch,site,height,bounds.step,layers?.rotor,bounds.step>1?0:layers?.lod?.(site));
      if(layers?.silhouettes){
        const y=height(u,v);
        let top=y;
        for(let k=first+1;k<batch.positions.length;k+=3)top=Math.max(top,batch.positions[k]);
        if(top>y+.06)layers.silhouettes.push({u,v,y,h:top-y,rx:(site.u1-site.u0)/2,rz:(site.v1-site.v0)/2,type:255});
      }
    }
  }
  if(bounds.step<=1){
    for(const field of fields.fields) {
      if(field.u1>=bounds.u0&&field.u0<=bounds.u1&&field.v1>=bounds.v0&&field.v0<=bounds.v1)fieldGeometry(ground,props,leaves,field,height,detail,bounds,world.growth?.get(field)??2);
    }
    for(const segment of world.roadCandidates?.(bounds)??world.roadSegments) {
      const {a,b,color}=segment;if(!inside(bounds,(a[0]+b[0])/2,(a[1]+b[1])/2))continue;
      const len=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.max(1,Math.ceil(len/.14));
      const points=Array.from({length:n+1},(_,i)=>[mix(a[0],b[0],i/n),mix(a[1],b[1],i/n)]);
      if(!segment.bridge){
        const edge=i=>PLACEMENT_CELL_SIZE*(.65+.13*perlin(points[i][0]*6,points[i][1]*6,84));
        joinedRibbon(ground,height,points,edge,color.map(x=>Math.round(x*.78)),.011);
        joinedRibbon(ground,height,points,PLACEMENT_CELL_SIZE*.48,color,.016);
        if(detail&&len&&layers?.quality!=="performance"){
          // Broken shoulder stones and grass tufts, anchored independently
          // of chunk order and culled on the approach to bridge decks.
          const dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
          for(let i=1;i<points.length;i++){
            const [x,z]=points[i],j=Math.round(x*37),k=Math.round(z*37);
            const pick=hash(j,k,119);
            if(pick<.48)continue;
            const side=hash(j,k,91)<.5?-1:1;
            const offset=side*(edge(i)+.015*hash(j,k,90));
            const u=x-dz*offset,v=z+dx*offset,y=height(u,v);
            if(pick<.73){
              const r=.007+.009*hash(j,k,84);
              props.canopy(u,v,y+.012,r,r*.79,r*.56,[158,141,112],j+k,5,2,.23);
            }else{
              for(let blade=-1;blade<=1;blade++){
                const lean=blade*.017;
                props.face([toScene(u-.007,v,y+.008),toScene(u+.007,v+.004,y+.008),
                  toScene(u+lean,v+lean*.5,y+.022+.024*hash(j,k,72+blade))],[116,131,62]);
              }
            }
          }
        }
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
  buildHabitat(terrain,bounds,world,height,props,leaves,layers?.meadow,layers?.silhouettes,layers?.quality);
  return {ground,props};
}

export function buildDetails(terrain,bounds,world) {
  const {ground,props}=buildDecorationLayers(terrain,bounds,world);
  return ground.append(props);
}

export function snapshotRoads(roadManager) {
  const roadSegments=[];
  const buckets = new Map(),regions=new Map();
  // All road-bearing chunk sizes divide 32. Index once, retaining road
  // order at intersections. Keep the exact midpoint test in the builder.
  const region=(u,v)=>Math.floor(u/32)+","+Math.floor(v/32);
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
      const area=region((p[0]+q[0])/2,(p[1]+q[1])/2);
      if(!regions.has(area))regions.set(area,[]);
      regions.get(area).push(segment);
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
  const roadCandidates=({u0,v0,u1,v1})=>{
    if(u1>(Math.floor(u0/32)+1)*32||v1>(Math.floor(v0/32)+1)*32)return roadSegments;
    return regions.get(region(u0,v0))??[];
  };
  return {roadSegments,nearRoad,roadCandidates};
}
