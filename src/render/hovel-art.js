import { project } from '../world/grid.js';
import { structureSurface, buildingBounds } from './building-art.js';
import { roofTiles, snowRoof } from './settlement.js';

const ROOFS=['#a58953','#947648','#b19a68','#796442','#a18b56'];
const WALLS=['#8a7150','#917656','#826a4e','#977c5a','#8e7455'];
const WOOD=['#604a36','#73543c','#594633','#826044','#6b523b'];
const faces=[[3,2],[2,1]];
const at=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const add=([x,y],dx,dy)=>[x+dx,y+dy];
const lift=(p,h)=>add(p,0,-h);
const shade=(hex,k)=>'#'+hex.slice(1).match(/../g).map(c=>Math.min(255,Math.round(parseInt(c,16)*k)).toString(16).padStart(2,'0')).join('');
function poly(c,p,fill,edge){c.beginPath();p.forEach((q,i)=>i?c.lineTo(...q):c.moveTo(...q));c.closePath();c.fillStyle=fill;c.fill();if(edge){c.strokeStyle=edge;c.lineWidth=.7;c.stroke();}}
function line(c,a,b,color,width=1){c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=color;c.lineWidth=width;c.stroke();}
function oval(c,p,x,y,color){c.beginPath();c.ellipse(...p,x,y,0,0,Math.PI*2);c.fillStyle=color;c.fill();}
function random(seed,n){let x=Math.imul((seed|0)+n*127,1664525)+1013904223;x^=x>>>16;return (x>>>0)/4294967296;}
function roll(seed,n){let x=seed^Math.imul(n+1,0x9e3779b9);x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b);return ((x^(x>>>16))>>>0)/4294967296;}
export function hovelAppearance(id){const seed=Math.imul(id|0,2654435761)>>>0;return {variant:Math.floor(random(seed,1)*5),roof:Math.floor(random(seed,2)*5),wall:Math.floor(random(seed,3)*5),timber:Math.floor(random(seed,4)*5),detail:Math.floor(random(seed,5)*5),seed};}
function patch(c,p,rx,ry,stops,angle=0){c.save();c.translate(...p);c.rotate(angle);c.scale(rx,ry);const g=c.createRadialGradient(0,0,0,0,0,1);for(const [t,color] of stops)g.addColorStop(t,color);c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();}
const sameEdge=([a,b],[x,y])=>(a===x&&b===y)||(a===y&&b===x);
const faceIndex=edge=>faces.findIndex(face=>sameEdge(face,edge));
const opposite=edge=>edge.map(i=>(i+2)&3);
function outside(g,[a,b],t,distance){
  const p=at(g[a],g[b],t),m=at(g[a],g[b],.5),centre=at(g[0],g[2],.5);
  const dx=m[0]-centre[0],dy=m[1]-centre[1],length=Math.hypot(dx,dy)||1;
  return add(p,dx*distance/length,dy*distance/length);
}
function apron(c,ground,sides,seed,lod){
  for(const [i,edge] of sides.entries())for(let j=0;j<5;j++){
    const t=(j+.25+roll(seed,i*8+j)*.5)/5;
    patch(c,outside(ground,edge,t,.9),2.3,1.35,[[0,'#70583c85'],[1,'#70583c00']]);
  }
  const p=outside(ground,sides[0],.5,2.2);
  patch(c,p,4.7,2.7,[[0,'#71513ae8'],[.46,'#795a3ab8'],[1,'#795a3a00']]);
  if(lod<2)for(let i=0;i<14;i++){
    const a=roll(seed,40+i*2)*Math.PI*2,r=Math.sqrt(roll(seed,41+i*2));
    oval(c,add(p,Math.cos(a)*r*3.9,Math.sin(a)*r*1.95),.26,.15,i%2?'#a1815966':'#4b38275c');
  }
}
function square(p,h){return [[-h,-h],[h,-h],[h,h],[-h,h]].map(([u,v])=>add(p,...project(u,v)));}
function chimney(c,p,frozen,lod){
  const cap=lift(p,3.2),top=square(cap,.0575),base=square(add(p,0,1.1),.0575);
  for(const [i,[a,b]] of faces.entries()){
    poly(c,[top[a],top[b],base[b],base[a]],i?'#635d50':'#928775');
    if(lod===0)for(const t of [.29,.58])line(c,at(top[a],base[a],t),at(top[b],base[b],t),'#554d41',.20);
  }
  poly(c,top,frozen?'#d2d7d2':'#ada18c');poly(c,square(cap,.0325),'#302b25');return cap;
}
function barrel(c,p){
  oval(c,p,1.9,.7,'#2c30264d');poly(c,[add(p,-1.55,-3.3),add(p,1.55,-3.3),add(p,1.85,-1.6),add(p,1.35,0),add(p,-1.35,0),add(p,-1.85,-1.6)],'#765737','#4b3929');
  for(const y of [-2.7,-.85])line(c,add(p,-1.55,y),add(p,1.55,y),'#423d34',.42);
  oval(c,lift(p,3.35),1.6,.68,'#b08c5f');oval(c,lift(p,3.35),1.18,.43,'#5d462e');
}
function chair(c,p){
  c.save();c.translate(...p);c.scale(.5,.5);
  const feet=square([0,0],.074),seat=feet.map(q=>lift(q,2));
  const under=seat.map(q=>add(q,0,.26));
  const back=seat.slice(0,2).map(q=>lift(add(q,0,-.16),2.19));
  oval(c,[.16,.22],1.8,.65,'#2c30264d');
  for(const i of [0,1,3,2])line(c,feet[i],under[i],i===2?'#795938':'#4b3928',.52);
  for(const [a,b] of faces)poly(c,[seat[a],seat[b],under[b],under[a]],'#63472e');
  poly(c,seat,'#967248');
  for(const t of [.33,.66])line(c,at(seat[0],seat[1],t),at(seat[3],seat[2],t),'#674c33',.18);
  for(const i of [0,1])line(c,seat[i],back[i],'#61472e',.58);
  for(const t of [.36,.66])line(c,at(seat[0],seat[1],t),at(back[0],back[1],t),'#775536',.38);
  const rail=back.map(q=>add(q,0,.42));poly(c,[...back,rail[1],rail[0]],'#a27b50');c.restore();
}
function woodpile(c,p){
  oval(c,p,3.1,.85,'#2c30264d');
  for(let row=0;row<3;row++)for(let col=0;col<4-row%2;col++){
    const q=add(p,(col-1.5+(row%2)*.5)*1.13,-.45-row*.8);
    line(c,add(q,1.65,-.88),q,'#765536',.87);oval(c,q,.5,.39,'#bb9667');oval(c,q,.19,.14,'#916943');
  }
}
function flowers(c,p,seed,frozen,lod){
  const color=['#e3cf91','#c59b9e','#ded9b9'][Math.floor(roll(seed,213)*3)];
  for(let i=0;i<(lod===0?7:4);i++){
    const root=add(p,(roll(seed,220+i)-.5)*3.3,(roll(seed,230+i)-.5)*.8);
    const tip=add(root,(roll(seed,240+i)-.5)*.55,-.65-roll(seed,250+i)*1.1);
    line(c,root,tip,frozen?'#737654':'#57683e',.24);
    oval(c,at(root,tip,.45),.34,.16,frozen?'#818260':'#758450');
    if(!frozen)oval(c,tip,.31,.25,color);
  }
}
function bush(c,p,seed,frozen,lod){
  oval(c,p,2.15,.72,'#2c30264d');oval(c,lift(p,.92),1.84,1.12,frozen?'#505c49':'#3e5135');
  for(let i=0;i<(lod===0?13:7);i++){
    const t=roll(seed,270+i)*Math.PI*2,r=Math.sqrt(roll(seed,285+i));
    oval(c,add(p,Math.cos(t)*r*1.47,-1.05+Math.sin(t)*r*.88),.46+roll(seed,300+i)*.31,.38,
      frozen?(i%3?'#71806a':'#a9b0a1'):(i%3?'#64764a':'#879358'));
  }
}
function ivy(c,g,side,height,seed,frozen,lod,hasOpenings){
  const face=faceIndex(side);
  if(lod===2||face<0||roll(seed,201)>=.46)return;
  const [a,b]=side,centre=hasOpenings?(roll(seed,202)<.5?.075:.925):(roll(seed,202)<.5?.24:.74);
  const spread=hasOpenings?.28:1;
  const count=lod===0?15:8,climb=height*(.57+roll(seed,203)*.24),light=face===0?1.06:.83;
  let previous=at(g[a],g[b],centre);
  for(let i=1;i<=count;i++){
    const t=i/count,along=centre+(Math.sin(t*7)*.055+(roll(seed,320+i)-.5)*.045)*spread;
    const p=lift(at(g[a],g[b],along),climb*t),leaf=lift(at(g[a],g[b],along+(i%2?.048:-.048)*spread),climb*t+.18);
    line(c,previous,p,shade('#53603d',light),.35);line(c,p,leaf,shade('#52643e',light),.22);
    oval(c,leaf,.43,.27,shade(frozen?'#6d765b':i%3?'#6d814a':'#879658',light));previous=p;
  }
}
function yard(c,g,sides,seed,frozen,lod,behind){
  if(lod===2)return;
  const items=[];
  for(const [i,edge] of sides.entries()){
    if((faceIndex(edge)<0)!==behind)continue;
    const sideSeed=(seed^Math.imul(i+1,0x85ebca6b))>>>0;
    for(let j=0;j<5;j++){
      const t=(j+roll(sideSeed,110+j))/5;if(i===0&&t>.29&&t<.71)continue;
      const p=outside(g,edge,t,1.65);
      for(const d of [-1,0,1])line(c,p,add(p,d*.55,-.75),frozen?'#777b56':'#68784a',.28);
    }
    if(roll(sideSeed,150)<.72){
      const options=[barrel,chair,woodpile,flowers,bush];
      const draw=options[Math.floor(roll(sideSeed,151)*options.length)];
      const t=i===0?(roll(sideSeed,152)<.5?.16:.84):.27+roll(sideSeed,152)*.46;
      items.push({draw,p:outside(g,edge,t,2.7),sideSeed});
    }
  }
  items.sort((a,b)=>a.p[1]-b.p[1]).forEach(({draw,p,sideSeed})=>draw(c,p,sideSeed,frozen,lod));
}
function openings(c,a,b,light,lod,door,windows){
  const p=(t,h)=>lift(at(a,b,t),h);
  const panel=(l,r,lo,hi,fill,edge)=>poly(c,[p(l,hi),p(r,hi),p(r,lo),p(l,lo)],shade(fill,light),shade(edge,light));
  if(door){
    panel(.38,.62,0,8,'#685039','#a2865e');
    if(lod===0){for(const t of [.425,.47,.525,.57])line(c,p(t,.45),p(t,7.55),shade('#49382b',light),.32);c.beginPath();c.arc(...p(.575,3.8),.42,0,Math.PI*2);c.strokeStyle=shade('#c0a376',light);c.lineWidth=.36;c.stroke();}
  }
  for(const x of windows){
    const l=x-.057,r=x+.057;panel(l,r,4.7,8.2,'#302b23','#a68a62');
    if(lod<2){panel(l-.047,l,4.65,8.2,'#745a40','#4b3b2d');panel(r,r+.047,4.65,8.2,'#745a40','#4b3b2d');}
    if(lod===0){for(const h of [5.4,7.4]){line(c,p(l-.045,h),p(l,h),shade('#b0946a',light),.38);line(c,p(r,h),p(r+.045,h),shade('#b0946a',light),.38);}line(c,p(l-.015,4.6),p(r+.015,4.6),shade('#ad936a',light),.48);}
  }
}
export function makeHovelSurface(building,frozen,lod=0){
  const {variant,roof,wall,timber,seed}=building.appearanceSeed??hovelAppearance(building.id??1),effects={};
  const [left,top,right,bottom]=buildingBounds(building);
  const surface=structureSurface([left-4,top-4,right+4,bottom+4],c=>{
    const scale=.5;c.scale(scale,scale);
    const u=(building.u1-building.u0)/scale,v=(building.v1-building.v0)/scale,d=Math.min(.09,Math.min(u,v)*.1);
    const g=[[d,d],[u-d,d],[u-d,v-d],[d,v-d]].map(p=>project(...p));
    const turn=(building.rotation??0)&3,odd=Boolean(turn&1);
    const baseAlongV=(odd?u:v)>(odd?v:u),alongV=baseAlongV!==odd;
    const rotate=edge=>edge.map(i=>(i+turn)&3);
    const front=rotate(faces[baseAlongV?1:0]),other=rotate(faces[baseAlongV?0:1]);
    const rear=opposite(front),sides=[front,other,rear,opposite(other)];
    const height=12.5+variant*.35,peak=21+variant*.5;
    const ends=alongV?[[0,1],[3,2]]:[[0,3],[1,2]];
    const e=g.map(p=>lift(p,height)),ridge=ends.map(([a,b])=>lift(at(e[a],e[b],.5),peak-height));
    apron(c,g,sides,seed,lod);
    if(!frozen){const p=add(at(g[0],g[2],.5),height*.67,height*.24),w=(g[1][0]-g[3][0])*.64;patch(c,p,w,w*.36,[[0,'#17211a86'],[.30,'#17211a86'],[.57,'#17211a59'],[1,'#17211a00']],.19);}
    yard(c,g,sides,seed,frozen,lod,true);
    for(const [i,[a,b]] of faces.entries()){
      const k=i?.75:1.15,fa=lift(g[a],2.4),fb=lift(g[b],2.4);
      poly(c,[fa,fb,g[b],g[a]],shade('#8d8775',k),'#594b3d');poly(c,[e[a],e[b],fb,fa],shade(WALLS[wall],k),'#594633');
      if(lod<2){const n=lod===0?6:4;for(let j=1;j<n;j++){const p=at(e[a],fa,j/n),q=at(e[b],fb,j/n);line(c,p,q,shade(WOOD[timber],k),.65);if(lod===0)line(c,lift(at(p,q,.05),.45),lift(at(p,q,.95),.45),shade(WALLS[wall],k*1.16),.32);}line(c,e[a],fa,shade(WOOD[timber],k),.85);line(c,e[b],fb,shade(WOOD[timber],k),.85);}
    }
    const [[a,b],[d0,d1]]=ends,k=alongV?1.15:.75;
    poly(c,[e[d0],e[d1],ridge[1]],shade(WALLS[wall],k*.94),'#504332');
    if(lod<2){const n=lod===0?6:3;for(let j=1;j<n;j++)line(c,at(ridge[1],e[d0],j/n),at(ridge[1],e[d1],j/n),shade(WOOD[timber],k),.6);}
    if(lod===0)for(const i of [d0,d1])line(c,e[i],ridge[1],shade(WOOD[timber],k),.9);
    for(const [i,edge] of sides.entries())ivy(c,g,edge,height,(seed^Math.imul(i+1,0x27d4eb2d))>>>0,frozen,lod,i%2===0);
    const frontFace=faceIndex(front),rearFace=faceIndex(rear);
    if(frontFace>=0)openings(c,...front.map(i=>g[i]),frontFace===0?1.15:.75,lod,true,[.20,.80]);
    if(rearFace>=0)openings(c,...rear.map(i=>g[i]),rearFace===0?1.15:.75,lod,false,building.type==='hovel-2x2'?[.5]:[.30,.70]);
    for(const [i,f] of [[e[a],e[d0],ridge[1],ridge[0]],[e[b],e[d1],ridge[1],ridge[0]]].entries()){
      const lit=i===(alongV?0:1);poly(c,f,frozen?(lit?'#e5edf1':'#bac8cd'):shade(ROOFS[roof],lit?1.15:.75),'#4c4133');
      if(lod===0){if(frozen)snowRoof(c,f[0],f[1],f[3],f[2],!lit,seed+i);else roofTiles(c,f,true,seed+i,!lit);}
    }
    if(lod===0)line(c,ridge[0],ridge[1],frozen?'#edf0f0':'#bd9f6d',1.25);
    const reverse=baseAlongV?turn===1||turn===2:turn>=2;
    const flue=chimney(c,at(ridge[0],ridge[1],reverse?.6:.4),frozen,lod);if(lod===0)effects.smoke=flue.map(n=>n*scale);
    yard(c,g,sides,seed,frozen,lod,false);
  },lod===0?4:lod===1?2:1);
  return {...surface,effects};
}
