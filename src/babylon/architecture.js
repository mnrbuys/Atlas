import { BUILDINGS, entranceEdge, buildingCells, constructionPhase } from "../systems/BuildingManager.js";
import { hash } from "../math.js";
import { Surface,WINDOW_PANE } from "./building-textures.js";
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
function wallQuad(batch,frame,w,d,y,side,t0,t1,h0,h1,color,offset=.001,tile) {
  batch.face([wallPoint(frame,w,d,y,side,t0,h0,offset),wallPoint(frame,w,d,y,side,t1,h0,offset),
    wallPoint(frame,w,d,y,side,t1,h1,offset),wallPoint(frame,w,d,y,side,t0,h1,offset)],color,tile);
}
function wallBeam(batch,frame,w,d,y,side,t0,h0,t1,h1,width,color) {
  // A narrow diagonal brace on the wall. The proportions are local to the
  // existing building footprint; decorative beams never change placement.
  const half=width/2;
  batch.face([wallPoint(frame,w,d,y,side,t0-half,h0,.0015),wallPoint(frame,w,d,y,side,t1-half,h1,.0015),
    wallPoint(frame,w,d,y,side,t1+half,h1,.0015),wallPoint(frame,w,d,y,side,t0+half,h0,.0015)],color);
}

function timberWalls(batch,frame,w,d,y,h,doorSide,color,stone,detail,barn,church) {
  const material=stone?Surface.STONE:barn?Surface.BOARD:Surface.PLASTER;
  for(let side=0;side<4;side++){
    const length=side%2?d:w;
    const panel=(a,b,lo,hi,col,offset=.001,tile)=>wallQuad(batch,frame,w,d,y,side,a,b,lo*h,hi*h,col,offset,tile);
    panel(0,1,0,1,[tint(color,.76),tint(color,.76),color,color],0,material);
    const wood=stone?[102,93,78]:WOOD;
    const trim=Math.min(.046,.009/length);
    panel(0,1,0,.09,stone?[102,101,91]:wood);
    panel(0,1,.9,1,wood);
    if(!stone){
      for(const t of [0,.5,1])panel(Math.max(0,t-trim),Math.min(1,t+trim),0,1,wood);
      if(detail){
        wallBeam(batch,frame,w,d,y,side,.06,h*.09,.39,h*.90,trim*1.8,WOOD);
        wallBeam(batch,frame,w,d,y,side,.94,h*.09,.61,h*.90,trim*1.8,WOOD);
      }
    }else if(detail){
      for(let j=0;j<5;j++)for(const t of [0,1]){
        const size=(j%2?.056:.091);
        panel(t?1-size:0,t?1:size,j/5,j/5+.18,tint(color,.77+j%2*.16),.002);
      }
    }
    if(side===doorSide){
      const a=barn?.215:.346,b=1-a,top=barn?.89:.71;
      panel(a-.031,b+.031,0,top+.06,wood,.003);
      panel(a,b,0,top,barn?[131,92,56]:[111,78,52],.004,Surface.BOARD);
      if(detail){
        if(barn)panel(.49,.51,0,top,DARK,.005);
        for(const f of [.18,.82])panel(a,b,top*f,top*f+.045,DARK,.005);
        panel(b-.05,b-.025,.31,.36,[224,172,84],.006);
      }
      const step=(t,off,dy=.016)=>wallPoint(frame,w,d,y,side,t,dy,off);
      const out=(side%2?w:d)*.098;
      const l=a-.04,r=b+.04;
      batch.face([step(l,out),step(r,out),step(r,0),step(l,0)],STONE);
      batch.face([step(l,out,-.01),step(r,out,-.01),step(r,out),step(l,out)],tint(STONE,.76));
    } else if(church){
      for(const t of side%2?[.21,.5,.79]:[.5]){
        const r=side%2?.063:.095;
        panel(t-r,t+r,.26,.68,DARK,.003);
        const head=(u,dy)=>wallPoint(frame,w,d,y,side,u,h*dy,.003);
        batch.face([head(t-r,.68),head(t+r,.68),head(t,.83)],DARK);
        if(detail){
          panel(t-.01,t+.01,.26,.79,STONE,.004);
          panel(t-r,t+r,.51,.54,STONE,.004);
          panel(t-r-.018,t+r+.018,.22,.26,STONE,.004);
        }
      }
    } else {
      const windows=detail&&length>w*1.13?[.26,.74]:[.5];
      for(const t of windows){
        const r=barn?.06:windows.length>1?.077:.117;
        panel(t-r-.025,t+r+.025,.37,.78,wood,.003);
        panel(t-r,t+r,.42,.73,barn?DARK:[45,54,55],.004,barn?Surface.PLAIN:WINDOW_PANE);
        if(detail){
          panel(t-.014,t+.014,.42,.73,[160,126,83],.005);
          panel(t-r-.04,t+r+.04,.36,.41,[138,102,66],.006);
          if(!barn){
            panel(t-r,t+r,.57,.6,wood,.005);
            for(const s of [-1,1]){
              const center=t+s*(r+.066);
              panel(center-.036,center+.036,.41,.74,[113,99,63],.004,Surface.BOARD);
            }
          }
        }
      }
    }
  }
}

const hipInset=(w,d)=>Math.min(w*.47,d*.32);
function roof(batch,frame,w,d,y,h,col,gable,detail,seed,tile=Surface.SHINGLE,hip=false) {
  const at=(x,z,f)=>frame.point(x,z,y+h*f);
  const thatch=tile===Surface.THATCH;
  const inset=hip?hipInset(w,d):0;
  const run=t=>d/2-inset*t;
  const edge=t=>w/2*(1-t);
  // Slightly bellied thatch with darker, thick eaves. UVs span a whole
  // slope so the fibres and coursed shingles meet across adjacent faces.
  const rows=detail&&thatch?5:1;
  const rise=t=>t+(thatch?.06*Math.sin(t*Math.PI):0);
  for(const side of [-1,1]){
    for(let k=0;k<rows;k++){
      const a=k/rows,b=(k+1)/rows;
      const corner=(t,end)=>at(side*edge(t),end*run(t),rise(t));
      const q=[corner(a,-1),corner(a,1),corner(b,1),corner(b,-1)];
      const uv=[[0,a],[1,a],[1,b],[0,b]];
      const tone=tint(col,.91+.12*b+hash(seed,side,2)*.045);
      batch.face(side<0?q.reverse():q,tone,tile,side<0?uv.reverse():uv);
    }
    const x=side*w/2;
    const lip=[at(x,-d/2,0),at(x,d/2,0),at(x,d/2,-.09),at(x,-d/2,-.09)];
    batch.face(side>0?lip.reverse():lip,tint(col,.6));
  }
  for(const end of [-1,1]){
    const z=end*d/2;
    if(hip){
      const q=[at(-w/2,z,0),at(w/2,z,0),at(0,end*run(1),1)];
      const uv=[[0,0],[1,0],[.5,1]];
      batch.face(end===1?q.reverse():q,col,tile,end===1?uv.reverse():uv);
      continue;
    }
    const front=q=>end===1?q.reverse():q;
    batch.face(front([at(-w/2,z,0),at(w/2,z,0),at(0,z,1)]),gable,Surface.BOARD,front([[0,0],[1,0],[.5,1]]));
    if(!detail)continue;
    for(const side of [-1,1])for(let j=0;j<rows;j++){
      const dz=z+end*.001,a=j/rows,b=(j+1)/rows;
      const rim=(t,lower)=>at(side*edge(t),dz,rise(t)-(lower?.12:0));
      const board=[rim(a,false),rim(b,false),rim(b,true),rim(a,true)];
      batch.face(side===end?board.reverse():board,thatch?tint(col,.72):WOOD);
    }
    const panel=(l,r,b,t,c,dz=.002)=>batch.face(front([at(l*w,z+end*dz,b),at(r*w,z+end*dz,b),
      at(r*w,z+end*dz,t),at(l*w,z+end*dz,t)]),c);
    panel(-.5,.5,-.04,.045,WOOD);
    panel(-.023,.023,0,.94,WOOD);
    panel(-.105,.105,.14,.48,WOOD,.003);
    panel(-.074,.074,.18,.43,DARK,.004);
    panel(-.009,.009,.18,.43,[150,115,70],.005);
  }
  const ridge=w*(thatch?.066:.033),z=run(1)+.002;
  for(const side of [-1,1]){
    const x=ridge*side,q=[at(x,-z,.94),at(x,z,.94),at(0,z,1.053),at(0,-z,1.053)];
    batch.face(side<0?q.reverse():q,tint(col,.72));
  }
}

// Show the manager's three phases. The scaffold uses the same local axes
// as the final model, including diagonal sites and rotated longhouses.
function constructionSite(batch,site,height,frame,w,d,y,h,angle,def,detail,pitch){
  const phase=constructionPhase(site);
  for(const [u,v] of buildingCells(site)){
    batch.face([[u,v],[u+CELL,v],[u+CELL,v+CELL],[u,v+CELL]]
      .map(([x,z])=>toScene(x,z,height(x,z)+.017)),[145,119,83]);
  }
  const box=(x,z,base,width,depth,rise,color)=>batch.box(...frame.world(x,z),base,width,depth,rise,color,angle);
  const open=def.category==="harbour"||["quarry","pasture","pond","kiln","yard"].includes(def.appearance);
  const post=Math.min(.019,w*.067),base=y+.016,wall=open?.11:h-.016;
  const halfRidge=def.architecture==="hip-barn"?d*.55-hipInset(w*1.13,d*1.10):d*.46;
  const peak=y+h+h*pitch*.95;
  const timber=[148,104,59];
  for(const sign of [-1,1]){
    box(sign*w*.46,0,base,w*.08,d,.022,phase===1?WOOD:STONE);
    box(0,sign*d*.46,base,w*.87,d*.08,.022,phase===1?WOOD:STONE);
  }
  for(let k=0;k<3;k++){
    box(-w*.18,d*.2,base+.013*k,w*.42,d*.14,.012,tint(timber,1+k*.1));
    if(detail)box(w*.21,-d*.22+k*d*.15,base,w*.22,d*.13,.027,STONE);
  }
  const bays=Math.max(2,Math.ceil(d/.24));
  for(let i=0;i<=bays;i++){
    const z=d*.92*(i/bays-.5);
    for(const side of [-1,1]){
      const [u,v]=frame.world(side*w*.46,z),bottom=height(u,v)+.012;
      const top=base+(phase===1?.064:wall);
      box(side*w*.46,z,bottom,post,post,Math.max(post,top-bottom),WOOD);
    }
    if(phase<2)continue;
    box(0,z,base+wall-post,w*.96,post,post,timber);
    if(phase<3||open)continue;
    for(const side of [-1,1]){
      const x=w*.51*side;
      const a=base+wall,topZ=Math.max(-halfRidge,Math.min(halfRidge,z));
      const face=dz=>[frame.point(x,z+dz,a),frame.point(0,topZ+dz,peak),
        frame.point(0,topZ+dz,peak-post),frame.point(x,z+dz,a-post)];
      const front=face(-post/2),back=face(post/2);
      batch.face(front,timber);batch.face(back.slice().reverse(),timber);
      batch.face([front[0],back[0],back[1],front[1]],WOOD);
    }
  }
  if(phase>=2)for(const side of [-1,1])
    box(side*w*.46,0,base+wall-post,post,d,post,WOOD);
  if(phase===3&&!open){
    box(0,0,peak-post*.8,post,halfRidge*2,post,WOOD);
    for(const side of [1,3])wallQuad(batch,frame,w*.9,d*.9,base,side,0,1,0,h*.46,
      site.type.includes("stone")?STONE:[190,163,119],0,site.type.includes("stone")?Surface.STONE:Surface.BOARD);
  }else if(phase===3){
    for(const side of [-1,1])box(side*w*.23,0,base+wall,w*.42,d,.014,timber);
  }
}

function marketStall(batch,site,frame,w,d,y,h,angle,detail){
  const box=(x,z,b,width,depth,rise,col)=>batch.box(...frame.world(x,z),b,width,depth,rise,col,angle);
  box(0,0,y,w,d,.017,[124,92,56]);
  const eave=y+h*1.47;
  for(const x of [-w*.42,w*.42])for(const z of [-d*.42,d*.42])
    box(x,z,y,.012,.012,eave-y+.008,WOOD);
  const style=site.stallCanopy??"madder";
  const dye=({madder:[177,63,48],woad:[66,108,151],moss:[94,131,68],ochre:[211,147,49]})[style]??[177,63,48];
  const linen=[237,218,173],indigo=[51,71,109];
  const n=8,rows=style==="moss"?4:2;
  for(let i=0;i<n;i++){
    const l=w*1.11*(i/n-.5),r=l+w*1.11/n;
    for(const side of [-1,1]){
      const at=(x,t)=>frame.point(x,side*d*.56*(1-t),eave+h*.39*t);
      for(let j=0;j<rows;j++){
        const col=style==="ochre"?dye:style==="woad"?(j===0?dye:linen):
          (i+(style==="moss"?j:0))%2?linen:dye;
        const a=j/rows,b=(j+1)/rows;
        const q=[at(l,a),at(r,a),at(r,b),at(l,b)];
        batch.face(side>0?q.reverse():q,col,Surface.LINEN);
      }
      const z=side*d*.56;
      const hem=[at(l,0),at(r,0),frame.point(r,z,eave-.016),frame.point((l+r)/2,z,eave-.024),frame.point(l,z,eave-.016)];
      batch.face(side<0?hem.reverse():hem,style==="ochre"?indigo:style==="woad"?dye:i%2?linen:dye);
    }
  }
  box(0,d*.28,y+.018,w*.9,d*.31,h*.42,[136,97,60]);
  if(detail)for(let k=0;k<3;k++){
    const x=(k-1)*w*.28;
    box(x,d*.28,y+.018+h*.42,w*.26,d*.26,.009,[175,128,75]);
    const col=[[169,65,41],[152,158,70],[222,169,77]][k];
    for(let j=0;j<3;j++){
      const [a,b]=frame.world(x+(j-1)*w*.071,d*(.24+.08*hash(site.stallSeed??1,j,k)));
      batch.canopy(a,b,y+.03+h*.42,.011,.012,.013,col,j,5,2);
    }
  }
}

function workYard(batch,site,frame,w,d,y,h,angle,detail,seed){
  const box=(x,z,b,width,depth,rise,col)=>batch.box(...frame.world(x,z),b,width,depth,rise,col,angle);
  box(0,0,y-.01,w,d,.019,[141,120,87]);
  const top=y+h*.74;
  for(const x of [-w*.43,w*.43])for(const z of [-d*.41,-d*.04])
    box(x,z,y,.022,.022,top-y,WOOD);
  const shed=localFrame(...frame.world(0,-d*.23),angle);
  wallQuad(batch,shed,w*.9,d*.41,y,0,0,1,.01,top-y,[153,109,64],0,Surface.BOARD);
  roof(batch,shed,w*.99,d*.52,top,h*.43,[123,95,62],[151,122,78],false,seed);
  if(!detail)return;
  const stone=site.type==="mason";
  const rack=site.type==="tannery"||site.type==="fishery";
  if(rack){
    for(const z of [d*.10,d*.35]){
      for(const x of [-w*.36,w*.36])box(x,z,y,.015,.015,h*.57,WOOD);
      box(0,z,y+h*.53,w*.8,.021,.015,WOOD);
      for(let j=-1;j<=1;j++)box(j*w*.24,z,y+h*.21,w*.2,.008,h*.33,
        site.type==="fishery"?[142,153,140]:[171,119,72]);
    }
  }else{
    for(const side of [-1,1])for(let j=0;j<3;j++){
      const width=w*(.31-.028*j);
      box(side*w*.27,d*.27,y+.011+j*.032,width,d*.29,.03,
        tint(stone?STONE:[165,123,76],.83+.2*hash(seed,j,side)));
    }
  }
}

export function buildArchitecture(batch,site,height,step,rotor=null) {
  const def=BUILDINGS[site.type];if(!def)return;
  const u=(site.u0+site.u1)/2,v=(site.v0+site.v1)/2;
  let w=(site.diagonal?site.modelU:site.u1-site.u0)*.82;
  let d=(site.diagonal?site.modelV:site.v1-site.v0)*.82;
  // Keep the model in its canonical axes even when a square plot turns.
  // A mill's drive shaft runs perpendicular to its surveyed wet edge.
  const water=Number.isInteger(site.waterEdge)&&site.waterEdge>=0&&site.waterEdge<4;
  const turn=site.type==="water-mill"&&water?(site.waterEdge+3)%4:(site.rotation??0)&3;
  if(turn%2)[w,d]=[d,w];
  const angle=(site.diagonal?-Math.PI/4:0)+turn*Math.PI/2;
  const door=((entranceEdge(site)??2)+4-turn)%4;
  const frame=localFrame(u,v,angle),detail=step<=.25;
  const appearance=site.appearanceSeed,seed=appearance?.seed??site.id??Math.round(u*251+v*149);
  const stone=site.type.includes("stone"),church=def.architecture==="church",barn=def.appearance==="barn";
  const domestic=def.appearance==="hovel"||def.appearance==="cottage";
  const roofTile=church||stone?Surface.SLATE:domestic?Surface.THATCH:Surface.SHINGLE;
  const straw=[[186,143,81],[158,116,74],[147,107,62],[201,159,93],[162,127,83]];
  const roofCol=church?[91,97,106]:barn?[132,99,64]:stone?[109,109,103]:
    straw[appearance?.roof]??straw[Math.floor(hash(seed,3,11)*straw.length)];
  const wall=stone?tint([178,170,147],.94+hash(seed,5,9)*.11):barn?[151,107,70]:
    tint([218,199,162],.93+hash(seed,5,9)*.12);
  const samples=[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2],[0,0]].map(([x,z])=>height(...frame.world(x,z)));
  const low=Math.min(...samples),y=Math.max(...samples)+.008;
  const h=Math.min(w,d)*(church?.72:barn?.50:.55)*(1+((appearance?.variant??2)-2)*.032);
  const pitch=def.architecture==="hip-barn"?.75:domestic?.99:.89;
  if(site.construction){
    constructionSite(batch,site,height,frame,w,d,y,h,angle,def,detail,pitch);
    return;
  }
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
    const coal=site.type==="charcoal-burner",r=w*.33;
    const brick=coal?[88,79,62]:[166,112,76];
    const profile=coal?[[1,0],[.93,.42],[.55,.67],[.22,.72]]:
      [[1,0],[.93,.46],[.5,.85],[.42,1.18],[.51,1.18],[.51,1.26]];
    const count=detail?14:8;
    const lip=profile.at(-1);
    const point=(i,[radius,level])=>frame.point(Math.sin(i*2*Math.PI/count)*radius*r,
      Math.cos(i*2*Math.PI/count)*radius*r,y+level*h);
    for(let i=0;i<count;i++){
      for(let j=1;j<profile.length;j++){
        const a=profile[j-1],b=profile[j];
        batch.face([point(i+1,a),point(i,a),point(i,b),point(i+1,b)],tint(brick,.87+hash(i,j,seed)*.19),
          Surface.STONE,[[0,0],[.26,0],[.26,.45],[0,.45]]);
      }
      batch.face([point(i,lip),point(i+1,lip),frame.point(0,0,y+lip[1]*h-.01)],DARK);
    }
    const [a,b]=frame.world(0,r);
    batch.box(a,b,y+.01,w*.26,d*.17,h*.36,brick,angle);
    wallQuad(batch,frame,w,d,y,2,.41,.59,.013,h*.28,DARK,r+d*.085-d/2+.001);
    return;
  }
  if(site.type==="market-stall")return marketStall(batch,site,frame,w,d,y,h,angle,detail);
  if(def.appearance==="yard")return workYard(batch,site,frame,w,d,y,h,angle,detail,seed);
  batch.box(u,v,low-.005,w*1.02,d*1.02,y-low+.018,STONE,angle);
  timberWalls(batch,frame,w,d,y,h,door,wall,stone,detail,barn,church);
  roof(batch,frame,w*1.13,d*1.10,y+h,h*pitch,roofCol,wall,detail,seed,roofTile,def.architecture==="hip-barn");
  if(church){
    // Compact western tower with a steep timber roof; visibly different
    // from domestic longhouses. Keeps its original church footprint.
    const [a,b]=frame.world(0,-d*.27),tw=w*.60,td=d*.28,th=h*2.11;
    const tower=localFrame(a,b,angle);
    if(stone&&detail)for(const sign of [-1,1])for(const t of [-.36,-.15,.15,.36]){
      const [x,z]=frame.world(sign*w*.515,d*t);
      batch.box(x,z,y,w*.096,d*.063,h*.74,wall,angle);
      batch.box(x,z,y+h*.74,w*.103,d*.075,h*.048,STONE,angle);
    }
    for(let side=0;side<4;side++){
      wallQuad(batch,tower,tw,td,y+h*.25,side,0,1,0,th,stone?[160,155,138]:[172,150,113],
        0,stone?Surface.STONE:Surface.BOARD);
      if(detail)for(let j=0;j<3;j++)wallQuad(batch,tower,tw,td,y+h*.25,side,.34,.66,
        th*(.72+j*.05),th*(.734+j*.05),WOOD,.004);
    }
    batch.box(a,b,y+h*.25+th*.91,tw*1.06,td*1.08,.017,WOOD,angle);
    for(let side=0;side<4;side++)wallQuad(batch,tower,tw,td,y+h*.25,side,.35,.65,th*.70,th*.87,DARK,.002);
    roof(batch,tower,tw*1.11,td*1.12,y+h*.25+th,tw*.71,[87,95,104],wall,detail,seed,Surface.SLATE,true);
  }
  if(site.type==="windmill"){
    const radius=w*.63,hub=y+h*1.48,z=-d*.59;
    const sails=rotor?.(site,frame.point(0,z,hub),[Math.sin(angle),0,Math.cos(angle)])??batch;
    for(let i=0;i<4;i++){
      const a=Math.PI/4+i*Math.PI/2,dx=Math.cos(a),dy=Math.sin(a);
      const p=(x,t)=>frame.point(x,z,hub+t);
      const blade=(r,b)=>p(radius*(dx*r-dy*b),radius*(dy*r+dx*b));
      sails.face([blade(0,-.028),blade(1,-.028),blade(1,.028),blade(0,.028)],WOOD);
      sails.face([blade(.23,.024),blade(1,.024),blade(1,.25),blade(.23,.16)],[219,204,160]);
      if(detail)for(let j=1;j<=5;j++){
        const r=.23+.15*j;
        const rib=(r,b)=>frame.point(radius*(dx*r-dy*b),z-.002,hub+radius*(dy*r+dx*b));
        sails.face([rib(r,0),rib(r+.015,0),rib(r+.015,.15+.1*r),rib(r,.15+.1*r)],[135,104,68]);
      }
    }
    const [a,b]=frame.world(0,z);batch.box(a,b,hub-.018,.04,.04,.036,WOOD,angle);
  }
  if(site.type==="water-mill"){
    const radius=Math.min(w,d)*.31,x=w*.57,hub=y+radius+.015;
    const axle=frame.world(w*.54,0);
    batch.box(...axle,hub-.016,w*.15,.032,.032,[148,104,68],angle);
    const wheel=rotor?.(site,frame.point(x,0,hub),[Math.cos(angle),0,-Math.sin(angle)])??batch;
    const p=(a,r,offset=0)=>frame.point(x+offset,Math.cos(a)*r,hub+Math.sin(a)*r);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6,b=(i+1)*Math.PI/6;
      for(const side of [-.012,.012])wheel.face([p(a,radius,side),p(b,radius,side),p(b,radius*.76,side),p(a,radius*.76,side)],WOOD);
      wheel.face([p(a,radius,-.012),p(a,radius,.012),p(b,radius,.012),p(b,radius,-.012)],[124,91,57]);
      if(detail)wheel.face([p(a,radius*.96,-.019),p(a,radius*.96,.019),
        p(a,radius*1.10,.019),p(a,radius*1.10,-.019)],[156,120,75]);
      wheel.face([p(a,radius*.83),p(a+.09,radius*.83),p(a+.09,.012),p(a,.012)],WOOD);
    }
  }
  if(["bakery","blacksmith","tavern","brew-house","malthouse"].includes(site.type)){
    const [a,b]=frame.world(w*.26,d*.22),r=w*.16;
    const stack=localFrame(a,b,angle),top=y+h*2.17;
    for(let side=0;side<4;side++)wallQuad(batch,stack,r,r,y+h,side,0,1,0,h*1.17,
      [163,139,112],0,Surface.STONE);
    batch.box(a,b,top-.012,r*1.26,r*1.26,.018,[119,104,89],angle);
    batch.box(a,b,top+.006,r*.72,r*.72,.003,DARK,angle);
  }
}
