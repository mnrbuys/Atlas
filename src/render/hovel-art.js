import { project } from '../world/grid.js';
import { structureSurface, buildingBounds } from './building-art.js';

const ROOFS = ['#9a7b45','#b29a60','#77603c','#aa8950','#877247'];
const WALLS = ['#b2a083','#9d927e','#c1b095','#a99b85','#b6a78d'];
const WOOD = ['#5c4835','#67503b','#4a3d30','#795b42','#574936'];
const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const lift=(p,h)=>[p[0],p[1]-h];
function poly(ctx,pts,fill,stroke) {ctx.beginPath();pts.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));ctx.closePath();ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=.7;ctx.stroke();}}
function line(ctx,a,b,color,width=1){ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();}
function rand(seed,n){let x=Math.imul((seed|0)+n*127,1664525)+1013904223;x^=x>>>16;return (x>>>0)/4294967296;}

export function hovelAppearance(id) {
  const seed=Math.imul(id|0,2654435761)>>>0;
  return {variant:Math.floor(rand(seed,1)*5),roof:Math.floor(rand(seed,2)*ROOFS.length),wall:Math.floor(rand(seed,3)*WALLS.length),timber:Math.floor(rand(seed,4)*WOOD.length),detail:Math.floor(rand(seed,5)*5),seed};
}
export function makeHovelSurface(building,frozen,lod=0) {
  const appearance=building.appearanceSeed ?? hovelAppearance(building.id ?? 1);
  const seed=appearance.seed;
  const effects={};
  const surface=structureSurface(buildingBounds(building),ctx=>{
    const scale=.5;
    ctx.scale(scale,scale);
    const u=(building.u1-building.u0)/scale,v=(building.v1-building.v0)/scale;
    const pad=Math.min(.03,Math.min(u,v)*.1);
    const points=[project(pad,pad),project(u-pad,pad),project(u-pad,v-pad),project(pad,v-pad)];
    const [n,e,s,w]=points;
    const height=5.8+appearance.variant*.6;
    const peak=7.2+appearance.variant*.9;
    const eaves=points.map(p=>lift(p,height));
    const axis=building.rotation%2!==0;
    const ridgeA=lift(lerp(eaves[0],eaves[axis?1:3],.5),peak);
    const ridgeB=lift(lerp(eaves[2],eaves[axis?3:1],.5),peak);
    const roof=ROOFS[appearance.roof],wall=WALLS[appearance.wall],wood=WOOD[appearance.timber];
    const front=[eaves[3],eaves[2],s,w],side=[eaves[2],eaves[1],e,s];
    poly(ctx,front,frozen?'#b9c0bc':wall,wood);
    poly(ctx,side,frozen?'#a9b2b1':wall,wood);
    for(const face of [front,side]) {
      const a=face[0],b=face[1],c=face[2],d=face[3];
      line(ctx,a,d,wood,1.7);line(ctx,b,c,wood,1.5);
      line(ctx,lerp(a,d,.55),lerp(b,c,.55),wood,.8);
      if(lod===0){
        for(let i=1;i<4;i++){
          const t=(i+rand(seed,i)*.25)/4;
          line(ctx,lerp(a,b,t),lerp(d,c,t),wood,.5+rand(seed,i+11)*.6);
        }
      }
    }
    const doorA=lerp(w,s,.37),doorB=lerp(w,s,.59);
    poly(ctx,[lift(doorA,5),lift(doorB,5),doorB,doorA],'#44382e',wood);
    line(ctx,lift(lerp(doorA,doorB,.5),4.8),lerp(doorA,doorB,.5),'#8b7050',.55);
    if(appearance.variant%2===0){const win=lerp(s,e,.62);poly(ctx,[[win[0]-1.1,win[1]-4],[win[0]+1.2,win[1]-4.5],[win[0]+1.2,win[1]-2.5],[win[0]-1.1,win[1]-2]],'#3e372d',wood);}
    const a=axis?[eaves[0],eaves[3],ridgeB,ridgeA]:[eaves[0],eaves[1],ridgeB,ridgeA];
    const b=axis?[eaves[1],eaves[2],ridgeB,ridgeA]:[eaves[3],eaves[2],ridgeB,ridgeA];
    for(const [i,face] of [a,b].entries()){
      poly(ctx,face,frozen?(i?'#bfc8c8':'#e4e9e7'):roof,wood);
      if(lod===0&&!frozen){
        for(let j=1;j<9;j++){
          const t=j/9;
          const p=lerp(face[0],face[3],t),q=lerp(face[1],face[2],t);
          line(ctx,p,q,j%2?'#685336':'#c3a46d',.5+rand(seed,j+i*20)*.7);
        }
      }
    }
    line(ctx,ridgeA,ridgeB,frozen?'#f0f0e8':'#c3a16b',1.6);
    if(lod===0){
      const p=lerp(s,w,.15);
      if(appearance.detail===0||appearance.detail===3){for(let i=0;i<4;i++)line(ctx,[p[0]+i*1.5,p[1]],[p[0]+i*1.5+3,p[1]-2],'#735539',1.4);}
      if(appearance.detail===1||appearance.detail===4){ctx.fillStyle='#735638';ctx.fillRect(p[0]-1,p[1]-4,3.5,4);line(ctx,[p[0]-2,p[1]-4],[p[0]+3,p[1]-4],'#c0a17b',.8);}
      if(appearance.detail===2){for(let i=0;i<4;i++)line(ctx,[p[0]+i*2,p[1]],[p[0]+i*2,p[1]-3.4],'#806443',.65);}
      // Smoke rises through the thatch rather than a masonry chimney.
      effects.smoke=[lerp(ridgeA,ridgeB,.35)[0]*scale,lerp(ridgeA,ridgeB,.35)[1]*scale];
    }
  },lod===0?4:1);
  return {...surface,effects};
}
