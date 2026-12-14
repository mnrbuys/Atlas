import { clamp, hash, mix } from "../math.js";
import { BUILDINGS } from "../systems/BuildingManager.js";
import { fieldCorners } from "../systems/FieldManager.js";
import { project } from "../world/grid.js";
import { path, polygon } from "./chunk-surface.js";
import { drawHouse, roofTiles, snowRoof, timberWall } from "./settlement.js";
import { buildingTextureResolution } from "./building-texture-density.js";

const BUILDING_ART_SCALE = .5;
const at = (a,b,t) => [mix(a[0],b[0],t),mix(a[1],b[1],t)];
const lift = ([x,y],h) => [x,y-h];
const edges = [[3,2],[2,1]];
const roofs = {
  cottage: ["#a58953",true], barn: ["#8f7547",true], mill: ["#6f6659",false],
  workshop: ["#75695b",false], yard: ["#9a7d4d",true], kiln: ["#796554",false],
  quarry: ["#847054",false], market: ["#8b7857",false],
};
// Rotate model-space corners, not the canvas: light and vertical lines stay fixed.
const orient = (corners, turn) => corners.map((_,i)=>corners[(i+turn)&3]);
const frontEdge = turn => (2+turn)&3;
const edgeNumber = (a,b) => ((a+1)&3)===b ? a : b;

function line(context,points,color,width=1) {
  path(context,points);
  context.strokeStyle=color;context.lineWidth=width;context.stroke();
}

export function buildingBounds(building) {
  const {u0,v0,u1,v1}=building;
  return [project(u0,v1)[0]-14*BUILDING_ART_SCALE,project(u0,v0)[1]-68*BUILDING_ART_SCALE,
    project(u1,v0)[0]+23*BUILDING_ART_SCALE,project(u1,v1)[1]+10*BUILDING_ART_SCALE];
}

function footprint(building,inset) {
  const {u0,v0,u1,v1}=building;
  return fieldCorners({u0:u0+inset,v0:v0+inset,u1:u1-inset,v1:v1-inset});
}

function drawYard(context,building,style,seed,detailed,turn) {
  const points=footprint(building,.08);
  const [top,right,bottom,left]=orient(points,turn);
  polygon(context,points,style==="pond"?"#3f6b69":"#626d40","#534a34");
  if(style==="pond") {
    polygon(context,footprint(building,.24),"#4e7f83","#708d76");
    for(let i=0;detailed&&i<20;i++) {
      const t=.2+hash(i,seed,800)*.6;
      const [x,y]=at(at(top,right,t),at(left,bottom,t),.2+hash(i,seed,801)*.6);
      line(context,[[x,y],[x+3,y]],"#b8c9a478",.55);
    }
  }
  if(style==="pasture"&&detailed) {
    const animal=building.type==="horse-pasture"?"#81634a":building.type==="cow-pasture"?"#aa916c":"#d6ceb0";
    for(let i=0;i<5;i++) {
      const t=.28+hash(i,seed,809)*.45;
      const [x,y]=at(at(left,bottom,t),at(top,right,t),.25+hash(i,seed,810)*.47);
      line(context,[[x-1,y],[x-1,y+2]],"#43382a",.8);
      line(context,[[x+2,y],[x+2,y+2]],"#43382a",.8);
      line(context,[[x-1,y-1],[x+2.4,y-.6]],animal,2.6);
      context.fillStyle="#534331";context.fillRect(x+2.4,y-1.1,1.3,1.5);
    }
  }
  const color=style==="pond"?"#8f8c73":"#8b7550";
  for(let i=0;i<4;i++) {
    const p=points[i],q=points[(i+1)&3],gate=i===frontEdge(turn);
    const spans=gate?[[0,.40],[.60,1]]:[[0,1]];
    for(const [a,b] of spans) {
      const from=at(p,q,a),to=at(p,q,b);
      line(context,[lift(from,2),lift(to,2)],"#49392a",detailed?2.4:1.35);
      if(!detailed)continue;
      line(context,[lift(from,2.8),lift(to,2.8)],color,.85);
      const count=Math.max(1,Math.ceil(Math.hypot(to[0]-from[0],to[1]-from[1])/10));
      for(let j=0;j<=count;j++) {
        const post=at(from,to,j/count);
        line(context,[post,lift(post,style==="pasture"?6:3.5)],color,1.6);
      }
    }
  }
}

function shade(hex,factor) {
  return "#"+hex.slice(1).match(/../g).map(channel=>
    Math.round(clamp(parseInt(channel,16)*factor,0,255)).toString(16).padStart(2,"0")).join("");
}

function softShadow(context,floor,height) {
  const [x,y]=at(floor[0],floor[2],.5),width=(floor[1][0]-floor[3][0])*.64;
  context.save();context.translate(x+height*.67,y+height*.24);context.rotate(.19);context.scale(width,width*.36);
  const gradient=context.createRadialGradient(0,0,.30,0,0,1);
  gradient.addColorStop(0,"#17211a86");gradient.addColorStop(.57,"#17211a59");gradient.addColorStop(1,"#17211a00");
  context.fillStyle=gradient;context.fillRect(-1,-1,2,2);context.restore();
}

function postShed(context,floor,detailed,forge) {
  const [n,e,s,w]=floor;
  const [en,ee,es,ew]=[lift(n,20),lift(e,13),lift(s,12),lift(w,19)];
  polygon(context,[n,e,s,w],forge?"#685848":"#665542");
  if(forge)polygon(context,[ew,en,n,w],"#898174","#4d4940");
  else polygon(context,[at(n,w,.26),at(n,e,.60),at(e,s,.67),at(w,s,.39)],"#332d26","#745a3c");
  for(const [top,ground] of [[en,n],[ee,e],[es,s],[ew,w]].sort((a,b)=>a[1][1]-b[1][1])) {
    line(context,[top,ground],"#544032",1.8);
    if(detailed)line(context,[lift(ground,3),at(top,ground,.5)],"#9b774a",.62);
  }
  polygon(context,[en,ee,es,ew],shade("#826c4d",1.15),"#544233");
  if(detailed)roofTiles(context,[ew,es,ee,en],!forge,42,false);
}

function drawHeadgear(context,floor,detailed,seed) {
  const [n,e,s,w]=floor;
  polygon(context,[n,e,s,w],"#6d7167","#595649");
  const [x,y]=at(n,s,.52);
  polygon(context,[[x-11,y+6],[x-13,y],[x-8,y-6],[x+4,y-6],[x+11,y+4],[x+4,y+8]],"#514e45");
  polygon(context,[[x-6,y+5],[x-7,y-3],[x+4,y-4],[x+6,y+4]],"#252523","#897456");
  const a=lift(at(n,e,.55),22),b=lift(at(w,s,.59),22);
  for(const [p,q,r] of [[n,a,e],[w,b,s]].sort((a,b)=>a[1][1]-b[1][1])) {
    line(context,[p,q,r],"#584333",2.65);
    if(detailed)line(context,[at(p,q,.48),at(r,q,.48)],"#a27b50",1.3);
  }
  line(context,[a,b],"#856446",2.7);
  if(!detailed)return;
  line(context,[b,[x,y+4]],"#c2a580",.68);
  drawWorkyard(context,"quarry",at(s,e,.46),seed);
}

function oven(context,[x,y],detailed) {
  polygon(context,[[x-8,y+2],[x-7,y-4],[x-3,y-9],[x+4,y-9],[x+9,y-3],[x+8,y+3],[x+1,y+5]],"#9c9280","#5c5143");
  polygon(context,[[x-4,y+3],[x-4,y],[x-1,y-2],[x+2,y-1],[x+3,y+4]],"#43352d");
  if(detailed) {
    line(context,[[x-6,y-4],[x-1,y-5],[x+5,y-4],[x+8,y-1]],"#c8ba9f",.85);
    line(context,[[x-6,y-1],[x-4,y-1],[x-1,y-3]],"#6d665c",.6);
  }
}

function drawWorkyard(context,kind,[x,y],seed) {
  if(kind==="quarry") {
    polygon(context,[[x-7,y],[x-3,y-5],[x+3,y-6],[x+8,y-2],[x+4,y+3]],"#54554d","#403e36");
    polygon(context,[[x-3,y],[x-3,y-4],[x+2,y-5],[x+3,y+1]],"#302c26","#99836b");
    for(let i=0;i<5;i++) {
      const dx=(hash(i,seed,623)-.5)*15,dy=hash(i,seed,624)*4;
      line(context,[[x+dx,y+dy],[x+dx+2,y+dy]],"#afa996",1.25);
    }
  } else if(kind==="kiln") {
    polygon(context,[[x-4,y],[x-5,y-3],[x-3,y-8],[x,y-10],[x+3,y-7],[x+5,y-2],[x+3,y+1]],"#8d6148","#5b4332");
    polygon(context,[[x-1,y],[x-1,y-3],[x+1,y-4],[x+3,y-3],[x+3,y]],"#483229");
  } else if(kind==="yard") {
    for(let row=0;row<2;row++)for(let i=0;i<4-row;i++) {
      const dx=i*2.5-4;
      line(context,[[x+dx,y-row*2],[x+dx+7,y-row*2-3.5]],"#635039",2.6);
      line(context,[[x+dx,y-row*2],[x+dx+.2,y-row*2]],"#c09e68",1.9);
    }
  }
}

function drawDoor(context,a,b,height,light) {
  const p=at(a,b,.44),q=at(a,b,.60);
  polygon(context,[lift(p,height),lift(q,height),q,p],shade("#634a33",light),"#473629");
  const center=at(p,q,.5);
  line(context,[center,lift(center,height)],shade("#a78655",light),.65);
}

function drawPlaced(context,building,frozen,seed,detailed,effects) {
  const {appearance:kind,architecture:style}=BUILDINGS[building.type];
  const turn=(building.rotation??0)&3;
  if(kind==="pasture"||kind==="pond") {
    drawYard(context,building,kind,seed,detailed,turn);return;
  }
  const bounds=footprint(building,.08),localBounds=orient(bounds,turn);
  const compact=["yard","quarry","kiln","market"].includes(kind);
  const floor=footprint(building,compact?.26:.18),localFloor=orient(floor,turn);
  const height=style==="mill"?24:style==="hip-barn"?9:style==="forge"?16:compact?9:13;
  const gable=style==="longhouse"?19:style==="hip-barn"?15:compact?9:13;
  if(!frozen)softShadow(context,floor,height);
  if(style==="saw-shed"||style==="mine-headgear") {
    if(style==="saw-shed") {
      if(detailed&&!frozen&&turn>=2)drawWorkyard(context,"yard",at(localBounds[2],localBounds[1],.25),seed);
      postShed(context,localFloor,detailed,false);
      if(detailed&&!frozen&&turn<2)drawWorkyard(context,"yard",at(localBounds[2],localBounds[1],.25),seed);
    } else drawHeadgear(context,localFloor,detailed,seed);
    return;
  }
  if(style==="mill"&&[0,3].includes(building.waterEdge))effects.wheelBehind=true;
  if(compact||style==="hip-barn")polygon(context,bounds,frozen?"#b4babe":"#74644892");

  const eaves=floor.map(p=>lift(p,height)),ridgeAlongV=Boolean(turn&1);
  let ridgeA=lift(at(eaves[0],eaves[ridgeAlongV?1:3],.5),gable);
  let ridgeB=lift(at(eaves[2],eaves[ridgeAlongV?3:1],.5),gable);
  if(style==="hip-barn")[ridgeA,ridgeB]=[at(ridgeA,ridgeB,.23),at(ridgeA,ridgeB,.77)];

  const fieldstone=style==="forge";
  const timber=!fieldstone&&(style==="longhouse"||!["barn","yard","quarry"].includes(kind));
  const wallBase=fieldstone?"#9c9484":style==="bakery"?"#dfd7bf":timber?"#b7a587":"#8a7150";
  const [roofBase,thatch]=style==="longhouse"||style==="hip-barn"?roofs.barn:roofs[kind];
  const drawAnnex=()=>{
    if(style==="forge") {
      const shed=[at(localFloor[3],localFloor[2],.38),at(localFloor[2],localFloor[1],.43),localBounds[2],at(localBounds[2],localBounds[3],.62)];
      postShed(context,shed,detailed,true);
      if(detailed) {
        const [x,y]=at(shed[3],shed[2],.44);
        polygon(context,[[x-6,y],[x-5,y-5],[x+3,y-5],[x+5,y]],"#4a3730");
        effects.forge=[x,y-2.2];
      }
    } else if(style==="bakery")oven(context,at(localBounds[2],localBounds[3],.60),detailed);
    else if(detailed&&style==="longhouse")drawWorkyard(context,"yard",at(localBounds[2],localBounds[3],.6),seed);
    else if(detailed&&compact)drawWorkyard(context,kind,at(localBounds[2],localBounds[1],.25),seed);
  };
  const annexEdge=style==="forge"||style==="bakery"||style==="longhouse"?frontEdge(turn):(1+turn)&3;
  const annexBehind=annexEdge===0||annexEdge===3;
  if(annexBehind)drawAnnex();

  context.lineWidth=.7;
  for(const [face,[a,b]] of edges.entries()) {
    const heightBase=style==="mill"?5:2.4,light=face?.75:1.15;
    const footingA=lift(floor[a],heightBase),footingB=lift(floor[b],heightBase);
    const front=edgeNumber(a,b)===frontEdge(turn);
    polygon(context,[footingA,footingB,floor[b],floor[a]],shade("#8d8775",light));
    polygon(context,[eaves[a],eaves[b],footingB,footingA],shade(wallBase,light),"#594633");
    if(detailed) {
      for(let t=.06;t<1;t+=.13)line(context,[at(floor[a],floor[b],t),at(footingA,footingB,t)],"#514e468f",.6);
      if(fieldstone) {
        for(let row=1;row<5;row++) {
          const p=at(eaves[a],footingA,row/5),q=at(eaves[b],footingB,row/5);
          line(context,[p,q],"#574e426d",.55);
          for(let k=1;k<7;k++) {
            const stone=at(p,q,(k+(row%2)*.37)/7);
            line(context,[stone,lift(stone,1.8)],"#554d414e",.49);
          }
        }
      } else {
        timberWall(context,eaves[a],eaves[b],footingA,footingB,timber,front&&style!=="hip-barn");
        if(timber) {
          const p=at(eaves[a],eaves[b],.22),q=at(eaves[a],eaves[b],.76);
          line(context,[at(footingA,footingB,.08),at(p,at(footingA,footingB,.22),.18)],"#5a4333",1.1);
          line(context,[at(q,at(footingA,footingB,.76),.18),at(footingA,footingB,.93)],"#5a4333",1.1);
        }
        if(style==="mill")line(context,[at(eaves[a],footingA,.42),at(eaves[b],footingB,.42)],"#5b4637",1.35);
      }
    }
    if(front&&(!detailed||fieldstone||style==="hip-barn"))drawDoor(context,footingA,footingB,style==="hip-barn"?7:Math.min(8,(height-heightBase)*.66),light);
  }

  const faceA=ridgeAlongV?[eaves[0],eaves[3],ridgeB,ridgeA]:[eaves[0],eaves[1],ridgeB,ridgeA];
  const faceB=ridgeAlongV?[eaves[1],eaves[2],ridgeB,ridgeA]:[eaves[3],eaves[2],ridgeB,ridgeA];
  const gableFace=ridgeAlongV?[eaves[3],eaves[2],ridgeB]:[eaves[2],eaves[1],ridgeB];
  polygon(context,gableFace,style==="hip-barn"?shade(roofBase,.92):shade(wallBase,.94),"#504332");
  if(detailed&&style!=="hip-barn") {
    const middle=at(gableFace[0],gableFace[1],.5);
    line(context,[ridgeB,middle],"#594734",1.1);
    line(context,[at(gableFace[0],middle,.2),at(ridgeB,middle,.58),at(middle,gableFace[1],.8)],"#72533a",.86);
  }
  for(const [i,face] of [faceA,faceB].entries()) {
    const lit=i===(ridgeAlongV?0:1);
    polygon(context,face,frozen?(lit?"#e5edf1":"#bac8cd"):shade(roofBase,lit?1.15:.75),"#4c4133");
    if(!detailed)continue;
    if(frozen)snowRoof(context,face[0],face[1],face[3],face[2],!lit,seed+i);
    else roofTiles(context,face,thatch,seed+i,!lit);
  }
  if(detailed)line(context,[ridgeA,ridgeB],frozen?"#edf0f0":"#bd9f6d",1.25);

  if(building.type==="school") {
    // Timber bellcote and bronze school bell at the centre of the ridge.
    const [x,y]=at(ridgeA,ridgeB,.5);
    for(const dx of [-3,3])line(context,[[x+dx,y+1],[x+dx,y-8]],"#493324",1.4);
    polygon(context,[[x-5,y-7],[x,y-12],[x+5,y-7]],frozen?"#dce5e6":"#7f4837","#473627");
    polygon(context,[[x-1,y-6],[x+1,y-6],[x+2.3,y-2],[x-2.3,y-2]],"#d3a353","#573c20");
    line(context,[[x,y-2],[x,y-1]],"#543a21",1.3);
  } else if(["cottage","workshop","mill","kiln"].includes(kind)||fieldstone) {
    const [x,y]=at(ridgeA,ridgeB,turn<2?.25:.75);
    const top=y-(fieldstone?(building.type==="bloomery"?21:16):8);
    polygon(context,[[x-2,y+5],[x-2,top+2],[x+2,top],[x+5,top+2],[x+5,y+3],[x+1,y+6]],"#797164","#51463b");
    polygon(context,[[x+1,top+4],[x+5,top+2],[x+5,y+3],[x+1,y+6]],"#5f594f");
    if(detailed) {
      for(let row=top+6;row<y+2;row+=2.5)line(context,[[x-2,row],[x+1,row+1],[x+5,row-1]],"#aea18b82",.49);
      polygon(context,[[x-3,top+1],[x+2,top-1],[x+6,top+2],[x+1,top+4]],frozen?"#dce5e6":"#a79881");
      line(context,[[x,top+1],[x+3,top+2]],"#38352d",.8);effects.smoke=[x+1.6,top];
    }
  }
  if(style==="mill"&&detailed) {
    // The wheel is a site connection, not a decorative attachment.
    const edge=building.waterEdge??1;
    const [x,y]=at(bounds[edge],bounds[(edge+1)&3],.5),center=at(bounds[0],bounds[2],.5);
    const length=Math.hypot(x-center[0],y-center[1])||1;
    effects.wheel=[x+(x-center[0])*4/length,y+(y-center[1])*4/length-6];
    effects.wheelLean=edge%2?-.35:.35;
  }
  if(!annexBehind)drawAnnex();
  if(detailed&&style==="hip-barn") {
    for(const [a,b] of [[1,2],[2,3]]) {
      const gate=a===frontEdge(turn);
      for(let j=0;j<=5;j++) {
        if(gate&&(j===2||j===3))continue;
        const p=at(bounds[a],bounds[b],j/5);line(context,[p,lift(p,5)],"#816946",1.2);
      }
      for(const h of [1.8,3.6])for(const [start,end] of gate?[[0,.36],[.64,1]]:[[0,1]]) {
        line(context,[lift(at(bounds[a],bounds[b],start),h),lift(at(bounds[a],bounds[b],end),h)],"#8d734c",.8);
      }
    }
  }
}

export function structureSurface(bounds,painter,baseResolution=2) {
  const [left,top,right,bottom]=bounds.map((n,i)=>i<2?Math.floor(n):Math.ceil(n));
  const width=right-left,height=bottom-top;
  const resolution=buildingTextureResolution(baseResolution);
  const canvas=document.createElement("canvas");
  canvas.width=Math.ceil(width*resolution);canvas.height=Math.ceil(height*resolution);
  const context=canvas.getContext("2d",{willReadFrequently:true});
  // Match the exact canvas-to-sprite mapping even for fractional resolutions.
  const xResolution=canvas.width/width,yResolution=canvas.height/height;
  context.setTransform(xResolution,0,0,yResolution,-xResolution*left,-yResolution*top);painter(context);
  return {canvas,left,top,width,height,context,resolution};
}

export function makeBuildingSurface(building,frozen,lod=0) {
  const detailed=lod===0,effects={};
  const surface=structureSurface(buildingBounds(building),context=>{
    context.scale(BUILDING_ART_SCALE,BUILDING_ART_SCALE);
    const local={...building,u1:building.u1/BUILDING_ART_SCALE,v1:building.v1/BUILDING_ART_SCALE};
    drawPlaced(context,local,frozen,613,detailed,effects);
  },detailed?4:1);
  for(const key of ["smoke","forge","wheel"])if(effects[key])effects[key]=effects[key].map(value=>value*BUILDING_ART_SCALE);
  return {...surface,effects};
}

export function sceneryBounds({x,y,size,tower}) {
  return [x-size-2,y-size*(tower?1.93:1.38)-6,x+size*2.2+3,y+size*.77+3];
}

export function makeScenerySurface(site,frozen,tier) {
  return structureSurface(sceneryBounds(site),context=>drawHouse(context,site,tier===0?2:0,frozen?"winter":undefined),tier===0?2:1);
}
