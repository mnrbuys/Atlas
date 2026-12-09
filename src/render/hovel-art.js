import { project } from '../world/grid.js';
import { structureSurface, buildingBounds } from './building-art.js';

const ROOFS=['#9a7b45','#b29a60','#77603c','#aa8950','#877247'];
const LOGS=['#69503a','#7c5e43','#554434','#896b4b','#62513e'];
const MORTAR=['#3d342b','#4b3b2e','#302b27','#514132','#42372d'];
const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const up=(p,h)=>[p[0],p[1]-h];
function poly(c,points,fill,stroke){c.beginPath();points.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));c.closePath();c.fillStyle=fill;c.fill();if(stroke){c.strokeStyle=stroke;c.lineWidth=.7;c.stroke();}}
function line(c,a,b,color,width=1){c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=color;c.lineWidth=width;c.stroke();}
function rand(seed,n){let x=Math.imul((seed|0)+n*127,1664525)+1013904223;x^=x>>>16;return (x>>>0)/4294967296;}
export function hovelAppearance(id){const seed=Math.imul(id|0,2654435761)>>>0;return {variant:Math.floor(rand(seed,1)*5),roof:Math.floor(rand(seed,2)*ROOFS.length),wall:Math.floor(rand(seed,3)*MORTAR.length),timber:Math.floor(rand(seed,4)*LOGS.length),detail:Math.floor(rand(seed,5)*5),seed};}

export function makeHovelSurface(building,frozen,lod=0){
  const appearance=building.appearanceSeed??hovelAppearance(building.id??1),seed=appearance.seed,effects={};
  const surface=structureSurface(buildingBounds(building),ctx=>{
    const scale=.5;ctx.scale(scale,scale);
    const u=(building.u1-building.u0)/scale,v=(building.v1-building.v0)/scale;
    const pad=Math.min(.03,Math.min(u,v)*.1);
    const ground=[project(pad,pad),project(u-pad,pad),project(u-pad,v-pad),project(pad,v-pad)];
    const height=12.2+appearance.variant*.85;
    const rise=3.3+appearance.variant*.25; // shallower pitch, measured above the eaves
    const eaves=ground.map(p=>up(p,height));
    const axis=building.rotation%2!==0;
    // Ridge endpoints lie above the midpoints of the two opposing gable edges.
    const gableEdges=axis?[[0,1],[3,2]]:[[0,3],[1,2]];
    const ridge=gableEdges.map(([a,b])=>up(mix(eaves[a],eaves[b],.5),rise));
    const roof=ROOFS[appearance.roof],wood=LOGS[appearance.timber],mortar=MORTAR[appearance.wall];
    // Draw back walls first. Gables and roof will overlap wall tops cleanly.
    for(const [a,b] of [[3,2],[2,1]]){
      const topA=eaves[a],topB=eaves[b],bottomA=ground[a],bottomB=ground[b];
      poly(ctx,[topA,topB,bottomB,bottomA],frozen?'#92968f':mortar,wood);
      for(let j=0;j<(lod===0?9:5);j++){
        const t=(j+.5)/(lod===0?9:5);
        line(ctx,mix(topA,bottomA,t),mix(topB,bottomB,t),j%3===0?'#9d7a53':wood,1.15);
      }
    }
    // Solid triangular gable end walls. These use the exact roof ridge vertices.
    for(let i=0;i<2;i++){
      const [a,b]=gableEdges[i],peak=ridge[i];
      poly(ctx,[eaves[a],eaves[b],peak],frozen?'#8e948d':mortar,wood);
      if(lod===0)for(let j=1;j<=6;j++){
        const t=j/7;
        line(ctx,mix(peak,eaves[a],t),mix(peak,eaves[b],t),j%2?'#8f6c4b':wood,.9);
      }
    }
    // Doors and windows follow the selected visible wall and rotation.
    const doorEdge=building.rotation%2===0?[3,2]:[2,1];
    const windowEdge=building.rotation%2===0?[2,1]:[3,2];
    const [da,db]=doorEdge.map(i=>ground[i]);
    const a=mix(da,db,.37),b=mix(da,db,.63),doorHeight=height*.68;
    poly(ctx,[up(a,doorHeight),up(b,doorHeight),b,a],'#382d25','#a0805b');
    line(ctx,up(mix(a,b,.5),doorHeight),mix(a,b,.5),'#8b7050',.65);
    if(lod===0){const knob=mix(a,b,.75);ctx.fillStyle='#bd9e71';ctx.fillRect(knob[0],knob[1]-doorHeight*.4,.65,.65);}
    const [wa,wb]=windowEdge.map(i=>ground[i]);
    const windows=lod===0?2:lod===1?1:0;
    for(let i=0;i<windows;i++){
      const t=windows===1?.55:.35+i*.32;
      const left=mix(wa,wb,t-.065),right=mix(wa,wb,t+.065);
      poly(ctx,[up(left,height*.65),up(right,height*.65),up(right,height*.43),up(left,height*.43)],'#24251f','#aa9067');
      if(lod===0){line(ctx,up(mix(left,right,.5),height*.65),up(mix(left,right,.5),height*.43),'#a48a63',.5);
        line(ctx,up(left,height*.43),up(right,height*.43),'#b2986c',.7);}
    }
    // Both roof planes share the ridge and the exact eave endpoints.
    const [a0,b0]=gableEdges[0],[a1,b1]=gableEdges[1];
    const roofFaces=[[eaves[a0],eaves[a1],ridge[1],ridge[0]],[eaves[b0],eaves[b1],ridge[1],ridge[0]]];
    for(const [i,face] of roofFaces.entries()){
      poly(ctx,face,frozen?(i?'#bfc8c8':'#e4e9e7'):roof,wood);
      if(lod===0&&!frozen)for(let j=1;j<10;j++){
        const t=j/10;
        line(ctx,mix(face[0],face[3],t),mix(face[1],face[2],t),j%2?'#685336':'#c3a46d',.5+rand(seed,j+i*20)*.7);
      }
    }
    line(ctx,ridge[0],ridge[1],frozen?'#f0f0e8':'#c3a16b',1.6);
    // Small timber smoke vent, rather than smoke apparently emerging from solid thatch.
    if(lod<2){
      const vent=mix(ridge[0],ridge[1],.38);
      poly(ctx,[[vent[0]-1.4,vent[1]+1],[vent[0]+1.4,vent[1]+1],[vent[0]+1.1,vent[1]-3.1],[vent[0]-1.1,vent[1]-3.1]],'#5a4632','#3b3027');
      line(ctx,[vent[0]-2,vent[1]-3.1],[vent[0]+2,vent[1]-3.1],'#a38a64',1);
      effects.smoke=[vent[0]*scale,(vent[1]-3.2)*scale];
    }
    if(lod===0){
      const p=mix(ground[2],ground[3],.15);
      if(appearance.detail===0||appearance.detail===3)for(let i=0;i<4;i++)line(ctx,[p[0]+i*1.5,p[1]],[p[0]+i*1.5+3,p[1]-2],'#735539',1.4);
      if(appearance.detail===1||appearance.detail===4){ctx.fillStyle='#735638';ctx.fillRect(p[0]-1,p[1]-4,3.5,4);}
      if(appearance.detail===2)for(let i=0;i<4;i++)line(ctx,[p[0]+i*2,p[1]],[p[0]+i*2,p[1]-3.4],'#806443',.65);
    }
  },lod===0?4:lod===1?2:1);
  return {...surface,effects};
}
