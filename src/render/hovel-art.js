import { project } from '../world/grid.js';
import { structureSurface, buildingBounds } from './building-art.js';
import { roofTiles, snowRoof, timberWall } from './settlement.js';

const ROOFS=['#a58953','#947648','#b19a68','#796442','#a18b56'];
const WALLS=['#a99679','#b4a185','#97866c','#bba88d','#a69478'];
const WOOD=['#604a36','#73543c','#594633','#826044','#6b523b'];
const at=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const lift=(p,h)=>[p[0],p[1]-h];
function polygon(ctx,pts,fill,stroke){ctx.beginPath();pts.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));ctx.closePath();ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=.7;ctx.stroke();}}
function line(ctx,a,b,color,width=1){ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();}
function random(seed,n){let x=Math.imul((seed|0)+n*127,1664525)+1013904223;x^=x>>>16;return (x>>>0)/4294967296;}
export function hovelAppearance(id){const seed=Math.imul(id|0,2654435761)>>>0;return {variant:Math.floor(random(seed,1)*5),roof:Math.floor(random(seed,2)*ROOFS.length),wall:Math.floor(random(seed,3)*WALLS.length),timber:Math.floor(random(seed,4)*WOOD.length),detail:Math.floor(random(seed,5)*5),seed};}

function castShadow(ctx,ground,height){
  // Draw before the house so the shadow never darkens its walls or roof.
  // Match the neighbouring building artwork's soft, down-right cast shadow.
  const centre=at(ground[0],ground[2],.5);
  const width=Math.max(5,Math.abs(ground[1][0]-ground[3][0])*.64);
  ctx.save();
  ctx.translate(centre[0]+height*.67,centre[1]+height*.24);
  ctx.rotate(.19);
  ctx.scale(width,width*.36);
  const gradient=ctx.createRadialGradient(0,0,.30,0,0,1);
  gradient.addColorStop(0,'rgba(23,33,26,.53)');
  gradient.addColorStop(.57,'rgba(23,33,26,.35)');
  gradient.addColorStop(1,'rgba(23,33,26,0)');
  ctx.fillStyle=gradient;
  ctx.fillRect(-1,-1,2,2);
  ctx.restore();
  // A small contact shadow anchors the walls to the ground.
  ctx.save();
  ctx.beginPath();ground.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));ctx.closePath();
  ctx.fillStyle='rgba(25,29,21,.18)';ctx.fill();
  ctx.restore();
}

export function makeHovelSurface(building,frozen,lod=0){
  const appearance=building.appearanceSeed??hovelAppearance(building.id??1),effects={};
  const surface=structureSurface(buildingBounds(building),ctx=>{
    const scale=.5;ctx.scale(scale,scale);
    const u=(building.u1-building.u0)/scale,v=(building.v1-building.v0)/scale;
    const inset=Math.min(.09,Math.min(u,v)*.1);
    const ground=[project(inset,inset),project(u-inset,inset),project(u-inset,v-inset),project(inset,v-inset)];
    const height=12.5+appearance.variant*.35;
    const ridgeHeight=18+appearance.variant*.5;
    if(!frozen)castShadow(ctx,ground,height);
    const eaves=ground.map(p=>lift(p,height));
    const ridgeAlongV=building.rotation%2!==0;
    const ridgeA=lift(at(eaves[0],eaves[ridgeAlongV?1:3],.5),ridgeHeight);
    const ridgeB=lift(at(eaves[2],eaves[ridgeAlongV?3:1],.5),ridgeHeight);
    const roofBase=ROOFS[appearance.roof],wallBase=WALLS[appearance.wall],wood=WOOD[appearance.timber];
    for(const [index,[a,b]] of [[3,2],[2,1]].entries()){
      const footingA=lift(ground[a],2),footingB=lift(ground[b],2);
      polygon(ctx,[footingA,footingB,ground[b],ground[a]],'#756b5b','#594b3d');
      polygon(ctx,[eaves[a],eaves[b],footingB,footingA],index?'#8e7d65':wallBase,'#594633');
      if(lod<2){
        timberWall(ctx,eaves[a],eaves[b],footingA,footingB,false,false);
        for(let row=1;row<5;row++){
          const t=row/5;
          line(ctx,at(eaves[a],footingA,t),at(eaves[b],footingB,t),wood,.6);
        }
      }
    }
    const gable=ridgeAlongV?[eaves[3],eaves[2],ridgeB]:[eaves[2],eaves[1],ridgeB];
    polygon(ctx,gable,'#9d8b70','#504332');
    if(lod===0){
      const mid=at(gable[0],gable[1],.5);
      line(ctx,gable[2],mid,wood,1.05);
      line(ctx,at(gable[0],mid,.2),at(gable[2],mid,.58),wood,.8);
    }
    const doorEdge=building.rotation%2===0?[3,2]:[2,1];
    const [da,db]=doorEdge.map(i=>ground[i]);
    const doorA=at(da,db,.39),doorB=at(da,db,.62);
    polygon(ctx,[lift(doorA,8),lift(doorB,8),doorB,doorA],'#463426','#947654');
    if(lod===0)line(ctx,lift(at(doorA,doorB,.5),8),at(doorA,doorB,.5),'#ad8b62',.6);
    const windowEdge=building.rotation%2===0?[2,1]:[3,2];
    if(lod<2){
      const [wa,wb]=windowEdge.map(i=>ground[i]);
      for(let i=0;i<(lod===0?2:1);i++){
        const t=lod===0?.33+i*.35:.55;
        const left=at(wa,wb,t-.065),right=at(wa,wb,t+.065);
        polygon(ctx,[lift(left,8),lift(right,8),lift(right,5),lift(left,5)],'#3b352d','#a18c6d');
      }
    }
    const roofFaces=ridgeAlongV?
      [[eaves[0],eaves[3],ridgeB,ridgeA],[eaves[1],eaves[2],ridgeB,ridgeA]]:
      [[eaves[0],eaves[1],ridgeB,ridgeA],[eaves[3],eaves[2],ridgeB,ridgeA]];
    for(const [i,face] of roofFaces.entries()){
      const lit=i===(ridgeAlongV?0:1);
      polygon(ctx,face,frozen?(lit?'#e5edf1':'#bac8cd'):lit?roofBase:'#796440','#4c4133');
      if(lod===0){
        if(frozen)snowRoof(ctx,face[0],face[1],face[3],face[2],!lit,appearance.seed+i);
        else roofTiles(ctx,face,true,appearance.seed+i,!lit);
      }
    }
    if(lod===0)line(ctx,ridgeA,ridgeB,frozen?'#edf0f0':'#bd9f6d',1.25);
    if(lod===0){
      const p=at(ridgeA,ridgeB,.4);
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
