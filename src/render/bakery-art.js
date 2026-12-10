import { hash } from '../math.js';
import { project } from '../world/grid.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { thatchGrain, wallGrain } from './farm-materials.js';
import { snowRoof } from './settlement.js';
import { castShadow } from './building-shadow.js';

const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const up=([x,y],z)=>[x,y-z];
function poly(c,points,color){c.beginPath();points.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));c.closePath();c.fillStyle=color;c.fill();}
function line(c,a,b,color,width){c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=color;c.lineWidth=width;c.stroke();}
function oval(c,[x,y],rx,ry,color){c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fillStyle=color;c.fill();}
function shadow(c,[x,y],rx,ry){
  c.save();c.translate(x+.65,y+.32);c.scale(rx,ry);
  const g=c.createRadialGradient(0,0,.12,0,0,1);g.addColorStop(0,'#1c271c78');g.addColorStop(.58,'#1c271c48');g.addColorStop(1,'#1c271c00');
  c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
}
function box(c,g,z,h,turn,colors){
  const e=g.map(p=>up(p,z+h)),b=g.map(p=>up(p,z));
  for(let i=0;i<4;i++){const face=(i+turn)&3,j=(i+1)&3;if(face===1||face===2)poly(c,[b[i],b[j],e[j],e[i]],colors[face-1]);}
  poly(c,e,colors[2]);return e;
}

function drawOven(c,point,quad,turn,frozen,lod,seed){
  const base=quad(.61,.60,.96,.91);
  box(c,base,0,1.35,turn,['#665f53','#8e8170','#a29781']);
  for(let i=0;i<4;i++){
    const face=(i+turn)&3;if(face!==1&&face!==2)continue;
    const a=base[i],b=base[(i+1)&3];
    line(c,up(a,.68),up(b,.68),'#51483d',.19);
    if(lod<2)for(const t of [.14,.32,.49,.66,.84])line(c,up(mix(a,b,t),(t*7)%1>.5?.68:0),up(mix(a,b,t),(t*7)%1>.5?1.35:.68),'#51483d',.16);
  }
  const p=point(.785,.741);
  const rx=Math.max(1.6,Math.abs(point(.94,.59)[0]-point(.63,.89)[0])*.48);
  const dome=c.createRadialGradient(p[0]-.58,p[1]-3.2,.12,p[0],p[1]-2.05,rx*1.16);
  dome.addColorStop(0,frozen?'#d9e0db':'#bc9470');dome.addColorStop(.57,frozen?'#a7ada2':'#9b7153');dome.addColorStop(1,'#655044');
  oval(c,up(p,2.38),rx,1.76,dome);
  if(lod<2)for(let i=0;i<(lod===0?30:16);i++){
    const a=hash(seed,i,31)*Math.PI*2,r=Math.sqrt(hash(seed,i,32))*.83;
    const q=[p[0]+Math.cos(a)*rx*r,p[1]-2.38+Math.sin(a)*1.62*r];
    line(c,q,[q[0]+.18+hash(seed,i,33)*.27,q[1]+.05],i%2?'#dec09b66':'#624d3b75',lod===0?.14:.2);
  }
  if(![1,2].includes((2+turn)&3))return;
  const a=point(.64,.878),b=point(.93,.878);
  const arch=(w,z,h)=>[[-w,0],[w,0],[w,.47],[w*.73,.82],[0,1],[-w*.73,.82],[-w,.47]].map(([t,f])=>up(mix(a,b,.5+t),z+h*f));
  poly(c,arch(.46,1.08,2.17),'#aa9479');poly(c,arch(.32,1.16,1.60),'#332722');
  line(c,up(mix(a,b,.18),1.10),up(mix(a,b,.82),1.10),'#c4ab87',.28);
  if(lod<2){
    line(c,up(mix(a,b,.30),1.32),up(mix(a,b,.70),1.32),'#8f4c31',.24);
    line(c,up(mix(a,b,.42),1.39),up(mix(a,b,.59),1.39),'#d08a50',.15);
  }
}

function drawCart(c,point,quad,turn,lod,offset){
  const p=(s,t)=>point(s+offset,t);
  const wheel=(s)=>{
    const center=up(p(s,.765),.73),a=p(s,.69),b=p(s,.84),len=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const dx=(b[0]-a[0])/len,dy=(b[1]-a[1])/len;
    const rim=Array.from({length:12},(_,i)=>{const a=i*Math.PI/6;return [center[0]+dx*Math.cos(a)*.75,center[1]+dy*Math.cos(a)*.75+Math.sin(a)*.75];});
    for(let i=0;i<12;i++)line(c,rim[i],rim[(i+1)%12],'#4c3929',.23);
    for(let i=0;i<12;i+=2)line(c,center,rim[i],'#9c7a50',lod===0?.14:.18);
    oval(c,center,.14,.12,'#c29b67');
  };
  const near=turn<2?.36:.13,far=near===.36?.13:.36;
  wheel(far);
  for(const s of [.18,.31])line(c,up(p(s,.80),.93),up(p(s,.99),.45),'#80603d',.23);
  const bed=quad(.145+offset,.63,.345+offset,.84);
  box(c,bed,.73,.28,turn,['#5e452e','#8b6842','#705238']);
  if(lod<2)for(const t of [.30,.64])line(c,up(mix(bed[0],bed[1],t),1.04),up(mix(bed[3],bed[2],t),1.04),'#a58254',.13);
  for(const [a,b] of [[0,3],[1,2],[0,1]]){
    poly(c,[up(bed[a],1.02),up(bed[b],1.02),up(bed[b],1.44),up(bed[a],1.44)],'#896640');
    line(c,up(bed[a],1.44),up(bed[b],1.44),'#b28b58',.15);
  }
  wheel(near);
}

export function makeBakerySurface(building,frozen,lod=0,seed=0){
  const {u1,v1,rotation=0}=building,turn=rotation&3;
  const point=(s,t)=>{const [u,v]=[[s,t],[1-t,s],[1-s,1-t],[t,1-s]][turn];return project(u*u1,v*v1);};
  const quad=(l,t,r,b)=>[point(l,t),point(r,t),point(r,b),point(l,b)];
  const surface=structureSurface(buildingBounds(building),c=>{
    const g=quad(.08,.08,.68,.57),h=6.9,e=g.map(p=>up(p,h));
    const ridge=[up(mix(e[0],e[3],.5),4.15),up(mix(e[1],e[2],.5),4.15)];
    const oven=point(.785,.75),cart=point(.245,.765),house=point(.38,.32);
    castShadow(c,g,h);castShadow(c,quad(.61,.60,.96,.91),3);shadow(c,cart,1.9,.75);
    for(const t of [.61,.68,.75])oval(c,point(.46,t),1.15,.42,'#81634a69');
    const scene=[
      {p:house,draw:()=>{
        for(let i=0;i<4;i++){
          const face=(i+turn)&3,j=(i+1)&3;if(face!==1&&face!==2)continue;
          const lit=face===2,p=(t,z)=>up(mix(g[i],g[j],t),z),gable=i===1||i===3;
          const panel=(l,r,b,t,color)=>poly(c,[p(l,b),p(r,b),p(r,t),p(l,t)],color);
          const top=t=>h+(gable?8.3*Math.min(t,1-t):0);
          panel(0,1,0,h,lit?'#c2af8d':'#9d896e');panel(0,1,0,1.25,lit?'#928777':'#73695b');
          if(gable)poly(c,[e[i],e[j],ridge[i===1?1:0]],lit?'#b5a080':'#8c775d');
          wallGrain(c,p,1.3,top,seed+i,lod,lit);
          if(lod<2){
            line(c,p(0,.62),p(1,.62),'#5f554a',.19);
            for(const t of [.18,.44,.72,.91])line(c,p(t,0),p(t,.62),'#5f554a',.16);
            for(const t of [.09,.33,.58,.83])line(c,p(t,.62),p(t,1.25),'#5f554a',.16);
            for(const t of [.04,.28,.71,.96]){
              line(c,p(t,1.25),p(t,top(t)),'#614936',.33);
              line(c,p(t+.012,1.32),p(t+.012,top(t+.012)-.1),lit?'#a68660':'#81684c',.12);
            }
            line(c,p(0,1.25),p(1,1.25),'#66503b',.36);line(c,p(0,6.35),p(1,6.35),'#66503b',.28);
          }
          if(i===2){
            panel(.37,.65,0,4.35,'#513b2c');panel(.40,.62,.12,4.16,'#896849');
            if(lod<2){for(const t of [.46,.52,.57])line(c,p(t,.18),p(t,4.12),'#634933',.16);line(c,p(.41,1.0),p(.61,3.55),'#b28b5b',.22);}
            panel(.07,.24,2.75,4.43,'#47382d');line(c,p(.05,2.71),p(.26,2.71),'#a07e57',.27);
          }else{
            panel(.33,.66,2.75,4.65,'#4c3b2e');
            if(lod<2)for(const t of [.43,.54])line(c,p(t,2.82),p(t,4.55),'#9b7a52',.19);
            line(c,p(.30,2.69),p(.69,2.69),'#a07e57',.28);
          }
        }
        const faces=[[e[0],e[1],ridge[1],ridge[0]],[e[3],e[2],ridge[1],ridge[0]]];
        faces.sort((a,b)=>(a[0][1]+a[1][1])-(b[0][1]+b[1][1]));
        for(const [i,[a,b,d,f]] of faces.entries()){
          const lit=mix(a,b,.5)[0]<mix(f,d,.5)[0];
          poly(c,[a,b,d,f],frozen?(lit?'#e1eaeb':'#b8c5c6'):lit?'#a08756':'#7b6645');
          if(!frozen)thatchGrain(c,a,b,d,f,seed+i,lod);
          if(frozen&&lod===0)snowRoof(c,a,b,f,d,!lit,seed+i);
          line(c,a,b,'#645139',.54);
        }
        line(c,...ridge,frozen?'#e8eded':'#b29b6c',.48);
      }},
      {p:oven,draw:()=>drawOven(c,point,quad,turn,frozen,lod,seed)},
      {p:cart,draw:()=>drawCart(c,point,quad,turn,lod,(hash(seed,0,39)-.5)*.045)},
    ];
    const crateSlot=hash(seed,0,41)>.5?.79:.84;
    const crateY=.29+hash(seed,1,41)*.12;
    const sacksX=.47+hash(seed,2,41)*.04,sacksY=.82+hash(seed,3,41)*.07;
    scene.push({p:point(crateSlot,crateY),draw:()=>{
      shadow(c,point(crateSlot,crateY),1.9,.73);
      const n=lod===2?2:3+Math.floor(hash(seed,0,42)*3);
      for(let i=0;i<n;i++){
        const s=crateSlot+(i%2-.5)*.085,t=crateY+((i>>1)%2-.5)*.085,z=i===4?.65:0;
        const g=quad(s-.046,t-.046,s+.046,t+.046),e=box(c,g,z,.65,turn,['#765538','#956d46','#b18b5d']);
        if(lod<2)line(c,mix(e[0],e[3],.46),mix(e[1],e[2],.46),'#6b4d34',.12);
      }
    }});
    scene.push({p:point(sacksX,sacksY),draw:()=>{
      const p=point(sacksX,sacksY),n=lod===2?3:5+Math.floor(hash(seed,0,43)*3);
      shadow(c,p,1.8,.66);
      for(let i=0;i<n;i++){
        const tier=Math.floor(i/3),r=hash(seed,i,44),q=[p[0]+(i%3-1)*.68+(r-.5)*.19,p[1]-tier*.50+(i%3)*.10];
        oval(c,up(q,.27),.48+r*.09,.36,i%2?'#c2a780':'#a78d65');
        if(lod<2)oval(c,up(q,.56),.14,.09,'#dbc19b');
      }
    }});
    scene.sort((a,b)=>a.p[1]-b.p[1]).forEach(({draw})=>draw());
  },[4,2,1][lod]??1);
  return {...surface,effects:{}};
}
