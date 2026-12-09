import { project } from '../world/grid.js';
import { structureSurface, buildingBounds } from './building-art.js';

const ROOFS=['#9a7b45','#b29a60','#77603c','#aa8950','#877247'];
const LOGS=['#69503a','#7c5e43','#554434','#896b4b','#62513e'];
const MORTAR=['#3d342b','#4b3b2e','#302b27','#514132','#42372d'];
const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const lift=(p,h)=>[p[0],p[1]-h];
function poly(ctx,pts,fill,stroke){ctx.beginPath();pts.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));ctx.closePath();ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=.7;ctx.stroke();}}
function line(ctx,a,b,color,width=1){ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();}
function rand(seed,n){let x=Math.imul((seed|0)+n*127,1664525)+1013904223;x^=x>>>16;return (x>>>0)/4294967296;}
export function hovelAppearance(id){const seed=Math.imul(id|0,2654435761)>>>0;return {variant:Math.floor(rand(seed,1)*5),roof:Math.floor(rand(seed,2)*ROOFS.length),wall:Math.floor(rand(seed,3)*MORTAR.length),timber:Math.floor(rand(seed,4)*LOGS.length),detail:Math.floor(rand(seed,5)*5),seed};}

export function makeHovelSurface(building,frozen,lod=0){
  const appearance=building.appearanceSeed??hovelAppearance(building.id??1),seed=appearance.seed,effects={};
  const surface=structureSurface(buildingBounds(building),ctx=>{
    const scale=.5;ctx.scale(scale,scale);
    const u=(building.u1-building.u0)/scale,v=(building.v1-building.v0)/scale;
    const pad=Math.min(.03,Math.min(u,v)*.1);
    const [n,e,s,w]=[project(pad,pad),project(u-pad,pad),project(u-pad,v-pad),project(pad,v-pad)];
    // Nearly twice the original wall and roof height, without changing footprint.
    const height=12.2+appearance.variant*.85,peak=13.8+appearance.variant*1.15;
    const [en,ee,es,ew]=[n,e,s,w].map(p=>lift(p,height));
    const axis=building.rotation%2!==0;
    const ridgeA=lift(lerp(en,axis?ee:ew,.5),peak),ridgeB=lift(lerp(es,axis?ew:ee,.5),peak);
    const roof=ROOFS[appearance.roof],wood=LOGS[appearance.timber],mortar=MORTAR[appearance.wall];
    const faces=[{top:[ew,es],bottom:[w,s]},{top:[es,ee],bottom:[s,e]}];
    for(const [index,{top:[a,b],bottom:[c,d]}] of faces.entries()){
      poly(ctx,[a,b,d,c],frozen?'#92968f':mortar,wood);
      const rows=lod===0?9:6;
      for(let j=0;j<rows;j++){
        const t=(j+.5)/rows;
        const pa=lerp(a,c,t),pb=lerp(b,d,t);
        line(ctx,pa,pb,j%3===0?'#9d7a53':wood,Math.max(.85,height/rows*.66));
        if(lod===0){line(ctx,lerp(pa,pb,.04),lerp(pa,pb,.96),'#b08b61',.35);
          if(j%2===0)line(ctx,lerp(pa,pb,.38),lerp(pa,pb,.42),mortar,.65);}
      }
      line(ctx,a,c,wood,1.4);line(ctx,b,d,wood,1.4);
    }
    // Close both triangular gable ends with matching horizontal timber logs.
    const gables=axis?[[en,ee,ridgeA],[ew,es,ridgeB]]:[[en,ew,ridgeA],[ee,es,ridgeB]];
    for(const [a,b,top] of gables){
      poly(ctx,[a,b,top],frozen?'#8e948d':mortar,wood);
      for(let j=1;j<=6;j++){
        const t=j/7;
        const left=lerp(top,a,t),right=lerp(top,b,t);
        line(ctx,left,right,j%2?'#8f6c4b':wood,.9);
      }
    }
    // Door is attached to the visible wall selected by the building rotation.
    // It moves between south-west and south-east walls as the house rotates.
    const face=building.rotation%4;
    const doorEdge=face===0||face===2?[w,s]:[s,e];
    const [doorA,doorB]=doorEdge;
    const a=lerp(doorA,doorB,.37),b=lerp(doorA,doorB,.63);
    const doorHeight=height*.68;
    poly(ctx,[lift(a,doorHeight),lift(b,doorHeight),b,a],'#382d25','#a0805b');
    line(ctx,lift(lerp(a,b,.5),doorHeight),lerp(a,b,.5),'#8b7050',.65);
    if(lod===0){const knob=lerp(a,b,.75);ctx.fillStyle='#bd9e71';ctx.fillRect(knob[0],knob[1]-doorHeight*.4,.65,.65);}
    if(appearance.variant%2===0){
      const other=doorEdge[0]===w?[s,e]:[w,s],win=lerp(other[0],other[1],.63);
      poly(ctx,[lift([win[0]-1.1,win[1]],height*.62),lift([win[0]+1.1,win[1]],height*.62),lift([win[0]+1.1,win[1]],height*.40),lift([win[0]-1.1,win[1]],height*.40)],'#302c27',wood);
    }
    // Eaves meet the closed gables; no transparent triangle beneath the roof.
    const roofFaces=axis?[[en,ew,ridgeB,ridgeA],[ee,es,ridgeB,ridgeA]]:[[en,ee,ridgeB,ridgeA],[ew,es,ridgeB,ridgeA]];
    for(const [i,roofFace] of roofFaces.entries()){
      poly(ctx,roofFace,frozen?(i?'#bfc8c8':'#e4e9e7'):roof,wood);
      if(lod===0&&!frozen){for(let j=1;j<10;j++){
        const t=j/10,p=lerp(roofFace[0],roofFace[3],t),q=lerp(roofFace[1],roofFace[2],t);
        line(ctx,p,q,j%2?'#685336':'#c3a46d',.5+rand(seed,j+i*20)*.7);
      }}
    }
    line(ctx,ridgeA,ridgeB,frozen?'#f0f0e8':'#c3a16b',1.6);
    if(lod===0){
      const p=lerp(s,w,.15);
      if(appearance.detail===0||appearance.detail===3){for(let i=0;i<4;i++)line(ctx,[p[0]+i*1.5,p[1]],[p[0]+i*1.5+3,p[1]-2],'#735539',1.4);}
      if(appearance.detail===1||appearance.detail===4){ctx.fillStyle='#735638';ctx.fillRect(p[0]-1,p[1]-4,3.5,4);line(ctx,[p[0]-2,p[1]-4],[p[0]+3,p[1]-4],'#c0a17b',.8);}
      if(appearance.detail===2){for(let i=0;i<4;i++)line(ctx,[p[0]+i*2,p[1]],[p[0]+i*2,p[1]-3.4],'#806443',.65);}
      const smoke=lerp(ridgeA,ridgeB,.35);effects.smoke=[smoke[0]*scale,smoke[1]*scale];
    }
  },lod===0?4:1);
  return {...surface,effects};
}
