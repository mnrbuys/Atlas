import { BUILDINGS, entranceEdge, buildingCells, constructionPhase } from "../systems/BuildingManager.js";
import { hash } from "../math.js";
import { fieldPoly } from "../systems/field-shape.js";
import { PLACEMENT_CELL_SIZE as CELL } from "../world/grid.js";
import { toScene } from "./terrain-data.js";

const tint=(color,amount)=>color.map(c=>Math.max(0,Math.min(255,Math.round(c*amount))));
const WOOD=[91,65,45], DARK=[52,40,31], STONE=[139,136,119];
function localFrame(u,v,angle){
  const cos=Math.cos(angle),sin=Math.sin(angle);
  const world=(x,z)=>[u+x*cos-z*sin,v+x*sin+z*cos];
  return {world,point:(x,z,y)=>toScene(...world(x,z),y)};
}
function wallPoint(frame,w,d,y,side,t,h,offset=0) {
  if(side===0)return frame.point(-w/2+w*t,-d/2-offset,y+h);
  if(side===1)return frame.point(w/2+offset,-d/2+d*t,y+h);
  if(side===2)return frame.point(w/2-w*t,d/2+offset,y+h);
  return frame.point(-w/2-offset,d/2-d*t,y+h);
}
function wallQuad(batch,frame,w,d,y,side,t0,t1,h0,h1,color,offset=.001) {
  batch.face([wallPoint(frame,w,d,y,side,t0,h0,offset),wallPoint(frame,w,d,y,side,t1,h0,offset),
    wallPoint(frame,w,d,y,side,t1,h1,offset),wallPoint(frame,w,d,y,side,t0,h1,offset)],color);
}
function wallBeam(batch,frame,w,d,y,side,t0,h0,t1,h1,width,color) {
  // A narrow diagonal brace on the wall. The proportions are local to the
  // existing building footprint; decorative beams never change placement.
  const half=width/2;
  batch.face([wallPoint(frame,w,d,y,side,t0-half,h0,.0015),wallPoint(frame,w,d,y,side,t1-half,h1,.0015),
    wallPoint(frame,w,d,y,side,t1+half,h1,.0015),wallPoint(frame,w,d,y,side,t0+half,h0,.0015)],color);
}

function timberWalls(batch,frame,w,d,y,h,doorSide,color,stone,detail) {
  for(let side=0;side<4;side++){
    const length=side%2?d:w;
    wallQuad(batch,frame,w,d,y,side,0,1,0,h,color,0);
    const wood=stone?[102,93,78]:WOOD;
    const trim=Math.min(.055,.012/length);
    wallQuad(batch,frame,w,d,y,side,0,1,0,h*.09,stone?[102,101,91]:wood);
    wallQuad(batch,frame,w,d,y,side,0,1,h*.88,h,wood);
    if(!stone){
      for(const t of [0,.5,1])wallQuad(batch,frame,w,d,y,side,Math.max(0,t-trim),Math.min(1,t+trim),0,h,wood);
      if(detail){
        wallBeam(batch,frame,w,d,y,side,.07,h*.12,.43,h*.88,trim*1.8,WOOD);
        wallBeam(batch,frame,w,d,y,side,.93,h*.12,.57,h*.88,trim*1.8,WOOD);
      }
    }else if(detail) {
      for(let j=1;j<4;j++)wallQuad(batch,frame,w,d,y,side,.03,.97,h*j/4,h*j/4+.003,[120,117,104],.0012);
    }
    if(side===doorSide){
      wallQuad(batch,frame,w,d,y,side,.32,.68,.005,h*.72,WOOD,.003);
      wallQuad(batch,frame,w,d,y,side,.37,.63,0,h*.65,DARK,.004);
      if(detail)wallQuad(batch,frame,w,d,y,side,.60,.62,h*.26,h*.30,[185,147,76],.005);
    } else {
      wallQuad(batch,frame,w,d,y,side,.33,.67,h*.37,h*.75,WOOD,.003);
      wallQuad(batch,frame,w,d,y,side,.39,.61,h*.43,h*.69,[57,53,44],.004);
      if(detail)wallQuad(batch,frame,w,d,y,side,.48,.52,h*.43,h*.69,[151,123,83],.005);
    }
  }
}

function roof(batch,frame,w,d,y,h,col,gable,detail,seed) {
  const at=(x,z,f)=>frame.point(x,z,y+h*f);
  const rows=detail?7:3, sections=detail?Math.max(3,Math.ceil(d/.10)):1;
  for(const side of [-1,1])for(let k=0;k<rows;k++)for(let n=0;n<sections;n++) {
    const t0=k/rows,t1=(k+1)/rows,z0=-d/2+d*n/sections,z1=-d/2+d*(n+1)/sections;
    const x0=side*w/2*(1-t0),x1=side*w/2*(1-t1);
    const color=tint(col,.88+hash(seed,k*17+n,side+5)*.22);
    const q=[at(x0,z0,t0),at(x0,z1,t0),at(x1,z1,t1),at(x1,z0,t1)];
    batch.face(side<0?q.reverse():q,color);
  }
  batch.face([at(-w/2,-d/2,0),at(w/2,-d/2,0),at(0,-d/2,1)],gable);
  batch.face([at(-w/2,d/2,0),at(0,d/2,1),at(w/2,d/2,0)],gable);
  if(detail){
    // Bargeboards, king post and recessed loft opening on both gables.
    for(const end of [-1,1]){
      const z=end*(d/2+.002);
      for(const side of [-1,1]){
        const edge=side*w/2;
        batch.face([at(edge,z,0),at(0,z,1),at(0,z,.88),at(edge*.88,z,0)],WOOD);
      }
      const panel=(l,r,b,t,c,dz=0)=>batch.face([at(l*w,z+end*dz,b),at(r*w,z+end*dz,b),
        at(r*w,z+end*dz,t),at(l*w,z+end*dz,t)],c);
      panel(-.5,.5,-.04,.045,WOOD);
      panel(-.023,.023,0,.94,WOOD,.001);
      panel(-.105,.105,.14,.48,WOOD,.002);
      panel(-.074,.074,.18,.43,DARK,.003);
      panel(-.009,.009,.18,.43,[150,115,70],.004);
    }
    for(const side of [-1,1]){
      const x=side*w/2;
      batch.face([at(x,-d/2,0),at(x,d/2,0),at(x,d/2,-.07),at(x,-d/2,-.07)],tint(col,.64));
    }
  }
  // Thin weathered ridge cap.
  const ridge=w*.035;
  batch.face([at(-ridge,-d/2,1.005),at(ridge,-d/2,1.005),at(ridge,d/2,1.005),at(-ridge,d/2,1.005)],tint(col,.72));
}

// Reserved land is not a finished building. Use the same construction
// phase already exposed by the model; do not advance it from the renderer.
function constructionSite(batch,site,height) {
  const phase=constructionPhase(site), color=phase===1?[152,121,83]:[144,136,117];
  for(const [u,v] of buildingCells(site)) {
    batch.face([[u,v],[u+CELL,v],[u+CELL,v+CELL],[u,v+CELL]].map(([x,z])=>toScene(x,z,height(x,z)+.017)),color);
  }
  const poly=fieldPoly(site);
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const n=Math.max(1,Math.ceil(len/.19));
    for(let j=0;j<n;j++){
      const u=a[0]+(b[0]-a[0])*j/n,v=a[1]+(b[1]-a[1])*j/n;
      const y=height(u,v),h=phase===1?.075:phase===2?.18:.25;
      batch.box(u,v,y+.014,.018,.018,h,[97,72,42]);
      const x=a[0]+(b[0]-a[0])*(j+1)/n,z=a[1]+(b[1]-a[1])*(j+1)/n;
      batch.face([toScene(u,v,y+h*.55),toScene(x,z,height(x,z)+h*.55),
        toScene(x,z,height(x,z)+h*.55+.009),toScene(u,v,y+h*.55+.009)],[129,97,56]);
    }
  }
  const [u,v]=[(site.u0+site.u1)/2,(site.v0+site.v1)/2];
  batch.box(u,v,height(u,v)+.02,.09,.12,.035,[173,153,114]);
}
export function buildArchitecture(batch,site,height,step,rotor=null) {
  const def=BUILDINGS[site.type];if(!def)return;
  if(site.construction){constructionSite(batch,site,height);return;}
  const u=(site.u0+site.u1)/2,v=(site.v0+site.v1)/2;
  let w=(site.diagonal?site.modelU:site.u1-site.u0)*.82;
  let d=(site.diagonal?site.modelV:site.v1-site.v0)*.82;
  let angle=site.diagonal?-Math.PI/4:0,door=entranceEdge(site)??2;
  if(w>d){[w,d]=[d,w];angle+=Math.PI/2;door=(door+3)%4;}
  const frame=localFrame(u,v,angle), detail=step<=.25;
  const seed=site.id??Math.round(u*251+v*149);
  const stone=site.type.includes("stone"),church=def.architecture==="church",barn=def.appearance==="barn";
  const roofCol=church?[98,91,74]:barn?[125,101,62]:stone?[111,99,78]:
    [[161,124,70],[138,99,60],[119,88,58],[177,143,83]][Math.floor(hash(seed,3,11)*4)];
  const wall=stone?tint([174,169,147],.94+hash(seed,5,9)*.11):tint([211,191,151],.91+hash(seed,5,9)*.12);
  const samples=[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2],[0,0]].map(([x,z])=>height(...frame.world(x,z)));
  const low=Math.min(...samples),y=Math.max(...samples)+.008;
  const h=Math.min(w,d)*(church?.72:barn?.50:.55);
  if(def.category==="harbour"){
    const deck=Math.max(y,.035);
    for(const x of [-w*.39,w*.39])for(const z of [-d*.38,d*.38]){
      const [a,b]=frame.world(x,z);batch.box(a,b,height(a,b)-.04,.025,.025,Math.max(.06,deck-height(a,b)+.06),WOOD,angle);
    }
    for(let i=0;i<Math.max(2,Math.ceil(d/.032));i++){
      const n=Math.max(2,Math.ceil(d/.032)),[a,b]=frame.world(0,d*(i+.5)/n-d/2);
      batch.box(a,b,deck,w,d/n*.96,.025,tint([149,112,71],.9+hash(seed,i,2)*.2),angle);
    }
    return;
  }
  if(def.appearance==="pond"||def.appearance==="pasture"){
    batch.box(u,v,low,w,d,.022,def.appearance==="pond"?[71,115,117]:[148,127,85],angle);
    if(def.appearance==="pond"){
      const rim=.025;
      for(const x of [-w*.47,w*.47]){const [a,b]=frame.world(x,0);batch.box(a,b,y,rim,d,.025,[122,106,72],angle);}
      for(const z of [-d*.47,d*.47]){const [a,b]=frame.world(0,z);batch.box(a,b,y,w,rim,.025,[122,106,72],angle);}
      if(site.type==="saltern"){batch.box(u,v,y,w*.015,d,.028,[181,171,139],angle);}
    }
    return;
  }
  if(def.appearance==="quarry"){
    batch.box(u,v,low,w,d,y-low+.015,[126,116,100],angle);
    for(let i=0;i<5;i++){
      const [a,b]=frame.world(-w*.3+w*.15*i,d*.25);
      batch.box(a,b,y,w*.14,d*.3,.038+hash(seed,i,4)*.065,[153,145,126],angle);
    }
    if(site.type==="deep-mine"){
      for(const x of [-w*.23,w*.23])for(const z of [-d*.19,d*.19]){const [a,b]=frame.world(x,z);batch.box(a,b,y,.026,.026,h*1.5,WOOD,angle);}
      batch.box(u,v,y+h*1.4,w*.65,d*.45,.026,WOOD,angle);
      batch.roof(u,v,y+h*1.43,w*.68,d*.51,h*.43,roofCol,angle);
    }else{
      for(let i=0;i<4;i++){const [a,b]=frame.world(w*(hash(seed,i,5)-.5),d*(hash(seed,i,6)-.5));batch.box(a,b,y,.045,.045,.035,[105,101,94],angle);}
    }
    return;
  }
  if(def.appearance==="kiln"){
    batch.box(u,v,low,w,d,y-low+.014,[138,109,82],angle);
    const r=w*.28;
    batch.cone(u,v,y,r,h*.8,[146,105,77],12);
    batch.box(u,v,y+h*.62,r*.70,r*.7,h*.52,[127,98,75],angle);
    const [a,b]=frame.world(0,d*.27);batch.box(a,b,y,w*.27,d*.24,.038,DARK,angle);
    return;
  }
  if(site.type==="market-stall"){
    batch.box(u,v,y,w,d,.025,[124,92,56],angle);
    for(const x of [-w*.42,w*.42])for(const z of [-d*.42,d*.42]){
      const [a,b]=frame.world(x,z);batch.box(a,b,y,.018,.018,h*1.5,WOOD,angle);
    }
    const canopy=({madder:[158,79,67],woad:[76,116,152],moss:[107,137,79],ochre:[184,140,73]})[site.stallCanopy]??[158,79,67];
    roof(batch,frame,w*1.1,d*1.08,y+h*1.5,h*.35,canopy,canopy,detail,seed);
    return;
  }
  batch.box(u,v,low-.005,w*1.02,d*1.02,y-low+.018,STONE,angle);
  timberWalls(batch,frame,w,d,y,h,door,wall,stone,detail);
  roof(batch,frame,w*1.13,d*1.10,y+h,h*.9,roofCol,wall,detail,seed);
  if(church){
    // Compact western tower with a steep timber roof; visibly different
    // from domestic longhouses. Keeps its original church footprint.
    const [a,b]=frame.world(0,-d*.27),tw=w*.60,td=d*.28,th=h*1.7;
    const tower=localFrame(a,b,angle);
    batch.box(a,b,y+h*.25,tw,td,th,stone?[160,155,138]:[172,150,113],angle);
    for(let side=0;side<4;side++)wallQuad(batch,tower,tw,td,y+h*.25,side,.35,.65,th*.70,th*.87,DARK,.002);
    roof(batch,tower,tw*1.11,td*1.12,y+h*.25+th,tw*.62,[99,87,69],wall,detail,seed);
  }
  if(site.type==="windmill"){
    const radius=w*.63,hub=y+h*1.48,z=-d*.59;
    const sails=rotor?.(site,frame.point(0,z,hub),[Math.sin(angle),0,Math.cos(angle)])??batch;
    for(let i=0;i<4;i++){
      const a=Math.PI/4+i*Math.PI/2,dx=Math.cos(a),dy=Math.sin(a),nx=-dy*.035,ny=dx*.035;
      const p=(x,t)=>frame.point(x,z,hub+t);
      sails.face([p(nx,ny),p(dx*radius+nx,dy*radius+ny),p(dx*radius-nx,dy*radius-ny),p(-nx,-ny)],[190,175,136]);
    }
    const [a,b]=frame.world(0,z);batch.box(a,b,hub-.018,.04,.04,.036,WOOD,angle);
  }
  if(site.type==="water-mill"){
    const radius=Math.min(w,d)*.31,x=w*.57,hub=y+radius+.015;
    const wheel=rotor?.(site,frame.point(x,0,hub),[Math.cos(angle),0,-Math.sin(angle)])??batch;
    const p=(a,r,offset=0)=>frame.point(x+offset,Math.cos(a)*r,hub+Math.sin(a)*r);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6,b=(i+1)*Math.PI/6;
      for(const side of [-.012,.012])wheel.face([p(a,radius,side),p(b,radius,side),p(b,radius*.76,side),p(a,radius*.76,side)],WOOD);
      wheel.face([p(a,radius,-.012),p(a,radius,.012),p(b,radius,.012),p(b,radius,-.012)],[124,91,57]);
      wheel.face([p(a,radius*.83),p(a+.09,radius*.83),p(a+.09,.012),p(a,.012)],WOOD);
    }
  }
  if(site.type==="bakery"||site.type==="blacksmith"){
    const [a,b]=frame.world(w*.31,d*.22);
    batch.box(a,b,y+h*.8,w*.15,d*.16,h*.9,[136,128,112],angle);
  }
}
