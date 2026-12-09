import { project } from '../world/grid.js';
import { structureSurface, buildingBounds } from './building-art.js';
import { roofTiles, snowRoof } from './settlement.js';

const ROOFS = ['#a58953', '#947648', '#b19a68', '#796442', '#a18b56'];
const WALLS = ['#8a7150', '#917656', '#826a4e', '#977c5a', '#8e7455'];
const WOOD = ['#604a36', '#73543c', '#594633', '#826044', '#6b523b'];
const at = (a,b,t) => [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const lift = (p,h) => [p[0],p[1]-h];
const shade = (hex,factor) => '#' + hex.slice(1).match(/../g).map(channel =>
  Math.min(255,Math.round(parseInt(channel,16)*factor)).toString(16).padStart(2,'0')).join('');
function polygon(ctx,pts,fill,stroke) {
  ctx.beginPath(); pts.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p)); ctx.closePath();
  ctx.fillStyle=fill; ctx.fill();
  if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=.7;ctx.stroke();}
}
function line(ctx,a,b,color,width=1) {
  ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
}
function random(seed,n) {
  let x=Math.imul((seed|0)+n*127,1664525)+1013904223;x^=x>>>16;return (x>>>0)/4294967296;
}
export function hovelAppearance(id) {
  const seed=Math.imul(id|0,2654435761)>>>0;
  return {variant:Math.floor(random(seed,1)*5),roof:Math.floor(random(seed,2)*ROOFS.length),
    wall:Math.floor(random(seed,3)*WALLS.length),timber:Math.floor(random(seed,4)*WOOD.length),
    detail:Math.floor(random(seed,5)*5),seed};
}

function castShadow(ctx,floor,height) {
  const [x,y]=at(floor[0],floor[2],.5);
  const width=(floor[1][0]-floor[3][0])*.64;
  ctx.save();
  ctx.translate(x+height*.67,y+height*.24);ctx.rotate(.19);ctx.scale(width,width*.36);
  const gradient=ctx.createRadialGradient(0,0,.30,0,0,1);
  gradient.addColorStop(0,'#17211a86');gradient.addColorStop(.57,'#17211a59');gradient.addColorStop(1,'#17211a00');
  ctx.fillStyle=gradient;ctx.fillRect(-1,-1,2,2);ctx.restore();
}
function drawWall(ctx,a,b,fa,fb,wall,wood,light,lod) {
  polygon(ctx,[a,b,fb,fa],shade(wall,light),'#594633');
  if(lod===2)return;
  const rows=lod===0?6:4;
  for(let i=1;i<rows;i++){
    const t=i/rows,p=at(a,fa,t),q=at(b,fb,t);
    line(ctx,p,q,shade(wood,light),.65);
    if(lod===0)line(ctx,lift(at(p,q,.05),.45),lift(at(p,q,.95),.45),shade(wall,light*1.16),.32);
  }
  line(ctx,a,fa,shade(wood,light),.85);line(ctx,b,fb,shade(wood,light),.85);
}
function drawGable(ctx,left,right,peak,wall,wood,light,lod) {
  polygon(ctx,[left,right,peak],shade(wall,light*.94),'#504332');
  if(lod===2)return;
  const rows=lod===0?6:3;
  for(let i=1;i<rows;i++){
    const t=i/rows;
    line(ctx,at(peak,left,t),at(peak,right,t),shade(wood,light),.6);
  }
  if(lod===0){line(ctx,left,peak,shade(wood,light),.9);line(ctx,right,peak,shade(wood,light),.9);}
}

function drawEntrance(ctx,a,b,light,lod) {
  const point=(t,h)=>lift(at(a,b,t),h);
  const panel=(left,right,base,top,fill,edge)=>polygon(ctx,
    [point(left,top),point(right,top),point(right,base),point(left,base)],
    shade(fill,light),edge?shade(edge,light):undefined);

  // One continuous door leaf: off-centre plank seams and a single latch.
  panel(.38,.62,0,8,'#685039','#a2865e');
  if(lod===0){
    for(const t of [.425,.47,.525,.57]){
      line(ctx,point(t,.45),point(t,7.55),shade('#49382b',light),.32);
    }
    ctx.beginPath();ctx.arc(...point(.575,3.8),.42,0,Math.PI*2);
    ctx.strokeStyle=shade('#c0a376',light);ctx.lineWidth=.36;ctx.stroke();
  }

  // Keep the windows on the entrance wall at every detail level.
  for(const centre of [.20,.80]){
    const left=centre-.057,right=centre+.057;
    panel(left,right,4.7,8.2,'#302b23','#a68a62');
    if(lod<2){
      panel(left-.047,left,4.65,8.2,'#745a40','#4b3b2d');
      panel(right,right+.047,4.65,8.2,'#745a40','#4b3b2d');
    }
    if(lod===0){
      for(const h of [5.4,7.4]){
        line(ctx,point(left-.045,h),point(left,h),shade('#b0946a',light),.38);
        line(ctx,point(right,h),point(right+.045,h),shade('#b0946a',light),.38);
      }
      line(ctx,point(left-.015,4.6),point(right+.015,4.6),shade('#ad936a',light),.48);
    }
  }
}

export function makeHovelSurface(building,frozen,lod=0) {
  const appearance=building.appearanceSeed??hovelAppearance(building.id??1),effects={};
  const surface=structureSurface(buildingBounds(building),ctx=>{
    const scale=.5;ctx.scale(scale,scale);
    const u=(building.u1-building.u0)/scale,v=(building.v1-building.v0)/scale;
    const inset=Math.min(.09,Math.min(u,v)*.1);
    const ground=[project(inset,inset),project(u-inset,inset),project(u-inset,v-inset),project(inset,v-inset)];
    const height=12.5+appearance.variant*.35,ridgeHeight=21+appearance.variant*.5;
    if(!frozen)castShadow(ctx,ground,height);
    const eaves=ground.map(p=>lift(p,height));
    // Use the long wall for the entrance on rectangular footprints.
    const alongV=u===v?building.rotation%2!==0:v>u;
    const ends=alongV?[[0,1],[3,2]]:[[0,3],[1,2]];
    const ridge=ends.map(([a,b])=>lift(at(eaves[a],eaves[b],.5),ridgeHeight-height));
    const roofBase=ROOFS[appearance.roof],wood=WOOD[appearance.timber],wallBase=WALLS[appearance.wall];
    for(const [index,[a,b]] of [[3,2],[2,1]].entries()){
      const light=index?.75:1.15;
      const fa=lift(ground[a],2.4),fb=lift(ground[b],2.4);
      polygon(ctx,[fa,fb,ground[b],ground[a]],shade('#8d8775',light),'#594b3d');
      drawWall(ctx,eaves[a],eaves[b],fa,fb,wallBase,wood,light,lod);
    }
    const [ga,gb]=ends[1];
    drawGable(ctx,eaves[ga],eaves[gb],ridge[1],wallBase,wood,alongV?1.15:.75,lod);
    const entrance=alongV?[2,1]:[3,2];
    drawEntrance(ctx,ground[entrance[0]],ground[entrance[1]],alongV?.75:1.15,lod);
    const [[a,b],[c,d]]=ends;
    const roofFaces=[[eaves[a],eaves[c],ridge[1],ridge[0]],[eaves[b],eaves[d],ridge[1],ridge[0]]];
    for(const [i,face] of roofFaces.entries()){
      const lit=i===(alongV?0:1);
      polygon(ctx,face,frozen?(lit?'#e5edf1':'#bac8cd'):shade(roofBase,lit?1.15:.75),'#4c4133');
      if(lod===0){
        if(frozen)snowRoof(ctx,face[0],face[1],face[3],face[2],!lit,appearance.seed+i);
        else roofTiles(ctx,face,true,appearance.seed+i,!lit);
      }
    }
    if(lod===0){
      line(ctx,ridge[0],ridge[1],frozen?'#edf0f0':'#bd9f6d',1.25);
      const p=at(ridge[0],ridge[1],.4);
      polygon(ctx,[[p[0]-1.1,p[1]+2],[p[0]-1.1,p[1]-3],[p[0]+1.4,p[1]-3],[p[0]+1.4,p[1]+2]],'#746453','#493e34');
      line(ctx,[p[0]-1.5,p[1]-3],[p[0]+1.8,p[1]-3],'#b09a77',.7);
      effects.smoke=[(p[0]+.3)*scale,(p[1]-3)*scale];
      // Keep exterior props away from the door and both windows.
      const side=alongV?[3,2]:[2,1];
      const corner=at(ground[side[0]],ground[side[1]],.72);
      if(appearance.detail%2===0)for(let j=0;j<3;j++)line(ctx,[corner[0]+j*1.7,corner[1]],[corner[0]+j*1.7+3,corner[1]-1.5],wood,1);
      else{ctx.fillStyle='#735638';ctx.fillRect(corner[0],corner[1]-3,2.5,3);}
    }
  },lod===0?4:lod===1?2:1);
  return {...surface,effects};
}
