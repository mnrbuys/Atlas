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

// Match the Construct artwork's ground-shadow offset, spread and falloff.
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
export function makeHovelSurface(building,frozen,lod=0) {
  const appearance=building.appearanceSeed??hovelAppearance(building.id??1),effects={};
  const surface=structureSurface(buildingBounds(building),ctx=>{
    const scale=.5;ctx.scale(scale,scale);
    const u=(building.u1-building.u0)/scale,v=(building.v1-building.v0)/scale;
    const inset=Math.min(.09,Math.min(u,v)*.1);
    const ground=[project(inset,inset),project(u-inset,inset),project(u-inset,v-inset),project(inset,v-inset)];
    const height=12.5+appearance.variant*.35,ridgeHeight=21+appearance.variant*.5;
    if(!frozen)castShadow(ctx,ground,height);
    const eaves=ground.map(p=>lift(p,height)),alongV=building.rotation%2!==0;
    const ends=alongV?[[0,1],[3,2]]:[[0,3],[1,2]];
    const ridge=ends.map(([a,b])=>lift(at(eaves[a],eaves[b],.5),ridgeHeight-height));
    const roofBase=ROOFS[appearance.roof],wood=WOOD[appearance.timber],wallBase=WALLS[appearance.wall];
    // Match the lit west face and shaded east face of the other Construct buildings.
    for(const [index,[a,b]] of [[3,2],[2,1]].entries()){
      const light=index?.75:1.15;
      const fa=lift(ground[a],2.4),fb=lift(ground[b],2.4);
      polygon(ctx,[fa,fb,ground[b],ground[a]],shade('#8d8775',light),'#594b3d');
      drawWall(ctx,eaves[a],eaves[b],fa,fb,wallBase,wood,light,lod);
    }
    const [ga,gb]=ends[1];
    drawGable(ctx,eaves[ga],eaves[gb],ridge[1],wallBase,wood,alongV?1.15:.75,lod);
    const doorEdge=alongV?[2,1]:[3,2],doorLight=alongV?.75:1.15;
    const [da,db]=doorEdge.map(i=>ground[i]),doorA=at(da,db,.39),doorB=at(da,db,.62);
    polygon(ctx,[lift(doorA,8),lift(doorB,8),doorB,doorA],shade('#463426',doorLight),shade('#947654',doorLight));
    if(lod===0)line(ctx,lift(at(doorA,doorB,.5),8),at(doorA,doorB,.5),shade('#ad8b62',doorLight),.6);
    if(lod<2){
      const [wa,wb]=(alongV?[3,2]:[2,1]).map(i=>ground[i]),light=alongV?1.15:.75;
      for(let i=0;i<(lod===0?2:1);i++){
        const t=lod===0?.33+i*.35:.55,left=at(wa,wb,t-.065),right=at(wa,wb,t+.065);
        polygon(ctx,[lift(left,8),lift(right,8),lift(right,5),lift(left,5)],shade('#3b352d',light),shade('#a18c6d',light));
      }
    }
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
      const corner=at(ground[2],ground[3],.2);
      if(appearance.detail%2===0)for(let j=0;j<3;j++)line(ctx,[corner[0]+j*1.7,corner[1]],[corner[0]+j*1.7+3,corner[1]-1.5],wood,1);
      else{ctx.fillStyle='#735638';ctx.fillRect(corner[0],corner[1]-3,2.5,3);}
    }
  },lod===0?4:lod===1?2:1);
  return {...surface,effects};
}
