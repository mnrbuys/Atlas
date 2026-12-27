import { BUILDINGS, entranceEdge } from "../systems/BuildingManager.js";
import { hash } from "../math.js";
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
  // Thin weathered ridge cap.
  const ridge=w*.035;
  batch.face([at(-ridge,-d/2,1.005),at(ridge,-d/2,1.005),at(ridge,d/2,1.005),at(-ridge,d/2,1.005)],tint(col,.72));
}

export function buildArchitecture(batch,site,height,step) {
  const def=BUILDINGS[site.type];if(!def)return;
  const u=(site.u0+site.u1)/2,v=(site.v0+site.v1)/2;
  let w=(site.diagonal?site.modelU:site.u1-site.u0)*.82;
  let d=(site.diagonal?site.modelV:site.v1-site.v0)*.82;
  let angle=site.diagonal?-Math.PI/4:0,door=entranceEdge(site)??2;
  if(w>d){[w,d]=[d,w];angle+=Math.PI/2;door=(door+3)%4;}
  const frame=localFrame(u,v,angle), detail=step<=.25;
  const seed=site.id??Math.round(u*251+v*149);
  const stone=site.type.includes("stone"),church=def.architecture==="church",barn=def.appearance==="barn";
  const roofCol=church?[98,91,74]:barn?[125,101,62]:stone?[111,99,78]:
    [[143,115,70],[129,102,65],[114,91,66],[154,127,79]][Math.floor(hash(seed,3,11)*4)];
  const wall=stone?tint([174,169,147],.94+hash(seed,5,9)*.11):tint([211,191,151],.91+hash(seed,5,9)*.12);
  const samples=[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2],[0,0]].map(([x,z])=>height(...frame.world(x,z)));
  const low=Math.min(...samples),y=Math.max(...samples)+.008;
  const h=Math.min(w,d)*(church?.72:barn?.50:.55);
  if(def.category==="harbour"||def.appearance==="pond"||def.appearance==="pasture"){
    batch.box(u,v,low,w,d,.022,def.appearance==="pond"?[71,115,117]:[148,127,85],angle);return;
  }
  if(site.type==="market-stall"){
    batch.box(u,v,y,w,d,.025,[124,92,56],angle);
    for(const x of [-w*.42,w*.42])for(const z of [-d*.42,d*.42]){
      const [a,b]=frame.world(x,z);batch.box(a,b,y,.018,.018,h*1.5,WOOD,angle);
    }
    const canopy=hash(seed,4,3)<.5?[163,123,74]:[130,82,63];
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
  if(site.type==="bakery"||site.type==="blacksmith"){
    const [a,b]=frame.world(w*.31,d*.22);
    batch.box(a,b,y+h*.8,w*.15,d*.16,h*.9,[136,128,112],angle);
  }
}
