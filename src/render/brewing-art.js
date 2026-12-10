import { hash } from '../math.js';
import { project } from '../world/grid.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { thatchGrain, wallGrain } from './farm-materials.js';
import { snowRoof } from './settlement.js';

const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const up=([x,y],z)=>[x,y-z];
function poly(c,p,color){c.beginPath();p.forEach((q,i)=>i?c.lineTo(...q):c.moveTo(...q));c.closePath();c.fillStyle=color;c.fill();}
function line(c,a,b,color,width){c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=color;c.lineWidth=width;c.stroke();}
function oval(c,[x,y],rx,ry,color){c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fillStyle=color;c.fill();}
function shadow(c,[x,y],rx,ry){
  c.save();c.translate(x+.65,y+.32);c.scale(rx,ry);
  const g=c.createRadialGradient(0,0,.12,0,0,1);g.addColorStop(0,'#1c271c78');g.addColorStop(.58,'#1c271c48');g.addColorStop(1,'#1c271c00');
  c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
}
const WALL={plaster:['#c2af8d','#9d896e'],stone:['#a79c87','#807663']};
const visible=(i,turn)=>{const f=(i+turn)&3;return f===1||f===2;};
function layout({u1,v1,rotation=0}){
  const turn=rotation&3;
  const point=(s,t)=>{const [u,v]=[[s,t],[1-t,s],[1-s,1-t],[t,1-s]][turn];return project(u*u1,v*v1);};
  const quad=(l,t,r,b)=>[point(l,t),point(r,t),point(r,b),point(l,b)];
  return {turn,point,quad};
}
function box(c,g,z,h,turn,colors){
  const e=g.map(p=>up(p,z+h)),b=g.map(p=>up(p,z));
  for(let i=0;i<4;i++)if(visible(i,turn)){const j=(i+1)&3;poly(c,[b[i],b[j],e[j],e[i]],colors[((i+turn)&3)-1]);}
  poly(c,e,colors[2]);return e;
}
function pyramid(c,base,peak,frozen,lod,seed,tile){
  for(const i of [0,1,2,3].sort((a,b)=>mix(base[a],base[(a+1)&3],.5)[1]-mix(base[b],base[(b+1)&3],.5)[1])){
    const a=base[i],b=base[(i+1)&3];roofFace(c,[a,b,peak,peak],mix(a,b,.5)[0]<peak[0],frozen,lod,seed+i,tile);
  }
}
function roofFace(c,face,lit,frozen,lod,seed,tile){
  const [a,b,d,f]=face;
  poly(c,face,frozen?(lit?'#e2eaeb':'#b9c6c7'):tile?(lit?'#9b6046':'#71442f'):(lit?'#a08756':'#7b6645'));
  if(frozen){if(lod===0)snowRoof(c,a,b,f,d,!lit,seed);}
  else if(tile){
    if(lod<2){
      const rows=lod===0?9:5,cols=lod===0?9:5;
      for(let k=1;k<=rows;k++){
        const t=k/rows,low=(k-1)/rows;
        if(k<rows)line(c,mix(mix(a,b,0),mix(f,d,0),t),mix(mix(a,b,1),mix(f,d,1),t),'#4b2b1f8c',.22);
        for(let m=1;m<cols;m++){const s=(m+(k%2)*.5)/cols;if(s>=1)continue;const at=v=>mix(mix(a,b,s),mix(f,d,s),v);line(c,at(low),at(t),'#c0876370',.14);}
      }
    }
  }else thatchGrain(c,a,b,d,f,seed,lod);
  line(c,a,b,tile?'#4a2c20':'#5f4b34',.5);
}
function walls(c,{g,e,h,rise=0,gables=[],ridgeFor,turn,material,lod,seed,openings}){
  for(let i=0;i<4;i++){
    if(!visible(i,turn))continue;
    const j=(i+1)&3,lit=((i+turn)&3)===2,p=(s,z)=>up(mix(g[i],g[j],s),z);
    const gable=gables.includes(i),top=s=>h+(gable?2*rise*Math.min(s,1-s):0);
    const col=WALL[material][lit?0:1];
    poly(c,[g[i],g[j],e[j],e[i]],col);
    if(gable)poly(c,[e[i],e[j],ridgeFor(i)],col);
    poly(c,[p(0,0),p(1,0),p(1,1),p(0,1)],lit?'#8e8473':'#6c6355');
    if(lod<2){line(c,p(0,1),p(1,1),'#5a5045',.22);for(const s of [.2,.45,.7,.9])line(c,p(s,0),p(s,1),'#5a504590',.14);}
    if(material==='stone'){
      if(lod<2)for(let z=2,row=0;z<h;z+=1.05,row++){
        line(c,p(0,z),p(1,z),'#5a524670',.18);
        for(let k=1;k<6;k++){const s=(k+(row%2)*.5)/6;if(s<1)line(c,p(s,z),p(s,Math.min(z+1.05,h)),'#5a524660',.14);}
      }
      for(const s of [.02,.98])line(c,p(s,1),p(s,h),lit?'#c7bba2':'#9d927d',.4);
    }else{
      wallGrain(c,p,1.05,top,seed+i,lod,lit);
      if(lod<2){for(const z of [1.05,h*.58,h-.25])line(c,p(0,z),p(1,z),'#5d4632',.28);}
      for(const s of [.03,.3,.5,.7,.97])if(lod<2||s<.1||s>.9)line(c,p(s,1.05),p(s,top(s)-.05),'#5d4632',.32);
    }
    openings?.(i,p,lit,h);
  }
}
function gabled(c,L,o){
  const {rect:[l,t,r,b],h,rise,alongT}=o;
  const g=L.quad(l,t,r,b),e=g.map(p=>up(p,h));
  const ridge=alongT?[up(mix(e[0],e[1],.5),rise),up(mix(e[3],e[2],.5),rise)]:[up(mix(e[0],e[3],.5),rise),up(mix(e[1],e[2],.5),rise)];
  const gables=alongT?[0,2]:[1,3];
  const ridgeFor=i=>alongT?ridge[i===0?0:1]:ridge[i===1?1:0];
  walls(c,{...o,g,e,gables,ridgeFor,turn:L.turn});
  const faces=alongT?[[e[0],e[3],ridge[1],ridge[0]],[e[1],e[2],ridge[1],ridge[0]]]:[[e[0],e[1],ridge[1],ridge[0]],[e[3],e[2],ridge[1],ridge[0]]];
  faces.sort((a,b)=>(a[0][1]+a[1][1])-(b[0][1]+b[1][1]));
  for(const [k,f] of faces.entries())roofFace(c,f,mix(f[0],f[1],.5)[0]<mix(f[3],f[2],.5)[0],o.frozen,o.lod,o.seed+k,o.tile);
  line(c,...ridge,o.frozen?'#e8eded':'#b29b6c',.5);
  return {g,e,ridge};
}
const panel=(c,p,l,r,b,t,color)=>poly(c,[p(l,b),p(r,b),p(r,t),p(l,t)],color);
function door(c,p,s,w,h,lod){
  panel(c,p,s-w,s+w,0,h,'#4e3929');panel(c,p,s-w*.8,s+w*.8,.1,h-.15,'#866548');
  if(lod<2){for(const k of [-.35,0,.35])line(c,p(s+k*w,.15),p(s+k*w,h-.2),'#5f4532',.14);line(c,p(s-w*.75,h*.3),p(s+w*.7,h*.75),'#b08a5a',.2);}
}
function opening(c,p,s,w,z,h,lit,lod,louvre){
  panel(c,p,s-w,s+w,z,z+h,'#3d322a');
  if(lod<2&&louvre)for(let k=1;k<4;k++)line(c,p(s-w*.9,z+h*k/4),p(s+w*.9,z+h*k/4),lit?'#a5825a':'#7e6447',.18);
  line(c,p(s-w*1.15,z-.08),p(s+w*1.15,z-.08),'#a6865d',.24);
}
function louvre(c,L,cx,cy,z,frozen,lod,seed){
  const g=L.quad(cx-.045,cy-.045,cx+.045,cy+.045),e=box(c,g,z,1.9,L.turn,['#6a5139','#8e6c48','#7b5d3f']);
  if(lod<2)for(let i=0;i<4;i++)if(visible(i,L.turn))for(const k of [.35,.6,.85])line(c,up(g[i],z+1.9*k),up(g[(i+1)&3],z+1.9*k),'#3e3026',.16);
  const cap=up(L.point(cx,cy),z+3.1);
  pyramid(c,e.map((q,i)=>mix(L.point(cx,cy),q,1.35)).map((q,i)=>[q[0],e[i][1]+(q[1]-L.point(cx,cy)[1])*0]),cap,frozen,lod,seed,true);
  return cap;
}
function sackPile(c,p,seed,n){
  shadow(c,p,1.7,.6);
  for(let i=0;i<n;i++){
    const tier=Math.floor(i/3),r=hash(seed,i,51),q=[p[0]+(i%3-1)*.7+(r-.5)*.2,p[1]-tier*.52+(i%3)*.1];
    oval(c,up(q,.3),.5+r*.09,.37,i%2?'#c0a57d':'#a58b62');oval(c,up(q,.6),.14,.09,'#d7bf98');
  }
}
function barrel(c,[x,y],h=1.6,w=.7){
  poly(c,[[x-w,y-h],[x+w,y-h],[x+w*1.15,y-h*.5],[x+w*.85,y],[x-w*.85,y],[x-w*1.15,y-h*.5]],'#86603c');
  oval(c,[x,y-h],w,w*.42,'#a98756');
  for(const z of [.3,h-.35])line(c,[x-w,y-z],[x+w,y-z],'#4a463d',.2);
}
function basket(c,[x,y]){poly(c,[[x-.8,y-.95],[x+.8,y-.95],[x+.55,y],[x-.55,y]],'#9b7643');oval(c,[x,y-.95],.8,.3,'#b89463');oval(c,[x,y-1],.6,.2,'#c9ab72');}
function tub(c,[x,y]){
  shadow(c,[x,y],1.6,.5);
  poly(c,[[x-1.3,y-.9],[x+1.3,y-.9],[x+1.15,y],[x-1.15,y]],'#7c5a39');
  oval(c,[x,y-.9],1.3,.48,'#a07c52');oval(c,[x,y-.92],1.05,.36,'#4a3a2c');
  line(c,[x-1.25,y-.45],[x+1.25,y-.45],'#4a463d',.2);
}
function caskStack(c,p,seed){
  shadow(c,p,2,.7);
  const rows=hash(seed,0,61)>.45?[3,2]:[2,1];
  for(const [k,n] of rows.entries())for(let i=0;i<n;i++)barrel(c,[p[0]+(i-(n-1)/2)*1.55,p[1]-k*1.6],1.55,.7);
}

export function makeMalthouseSurface(building,frozen,lod=0,seed=0){
  const L=layout(building),{point,quad,turn}=L,effects={};
  const surface=structureSurface(buildingBounds(building),c=>{
    const kilnC=point(.5,.185),mainC=point(.5,.64);
    shadow(c,mainC,4.2,1.9);shadow(c,kilnC,3,1.4);
    for(const t of [.965,.995])oval(c,point(.5,t),1.1,.4,'#7c5c4466');
    const items=[];
    items.push({y:mainC[1],draw:()=>gabled(c,L,{rect:[.2,.33,.8,.95],h:5.4,rise:3.6,alongT:true,material:'plaster',lod,frozen,seed,openings:(i,p,lit)=>{
      if(i===1||i===3)for(const s of [.22,.5,.78])opening(c,p,s,.07,2.4,1.5,lit,lod,true);
      else if(i===2)door(c,p,.5,.16,3.8,lod);
    }})});
    items.push({y:kilnC[1],draw:()=>{
      const g=quad(.16,.04,.84,.33),h=9.5,e=g.map(q=>up(q,h));
      walls(c,{g,e,h,turn,material:'stone',lod,seed:seed+5,openings:(i,p,lit)=>{
        if(i===0){panel(c,p,.4,.6,0,1.6,'#2e2420');if(lod<2)line(c,p(.43,.45),p(.57,.45),'#c86a3a',.22);}
        if(i===1||i===3)opening(c,p,.5,.07,6.2,1.3,lit,lod,true);
      }});
      pyramid(c,e,up(point(.5,.185),h+4.6),frozen,lod,seed+20,true);
      const cap=louvre(c,L,.5,.185,h+3.2,frozen,lod,seed+30);
      effects.smoke=cap;
    }});
    const side=hash(seed,0,70)<.5?.085:.915,other=side<.5?.915:.085;
    items.push({y:point(side,.56)[1],draw:()=>sackPile(c,point(side,.56),seed+1,lod===2?3:4+Math.floor(hash(seed,1,70)*3))});
    if(lod<2)items.push({y:point(other,.78)[1],draw:()=>{basket(c,point(other,.68));barrel(c,point(other,.86),1.45,.6);}});
    items.sort((a,b)=>a.y-b.y).forEach(item=>item.draw());
  },[4,2,1][lod]??1);
  return {...surface,effects};
}

export function makeBrewhouseSurface(building,frozen,lod=0,seed=0){
  const L=layout(building),{point,quad,turn}=L,effects={};
  const surface=structureSurface(buildingBounds(building),c=>{
    const hall=point(.37,.36),shed=point(.80,.36);
    shadow(c,hall,6.2,2.5);shadow(c,shed,2.6,1.1);
    for(const t of [.66,.74,.82])oval(c,point(.42,t),1.2,.45,'#7c5c4466');
    for(const t of [.04,.0])oval(c,point(.42,t+.02),1,.38,'#7c5c4444');
    const items=[];
    items.push({y:hall[1],draw:()=>{
      const h=7.6;
      gabled(c,L,{rect:[.08,.10,.66,.62],h,rise:5.6,alongT:false,material:'plaster',lod,frozen,seed,openings:(i,p,lit)=>{
        if(i===0||i===2){
          door(c,p,.42,.1,4.6,lod);
          for(const s of [.14,.72])opening(c,p,s,.06,3.1,1.6,lit,lod,false);
          // Ale-stake: a pole with a bush hung over the door, the sign of a brewer.
          const tE=i===2?.62:.10,dir=i===2?1:-1,sx=i===2?.22:.52;
          const root=up(point(sx,tE),5.5),tip=up(point(sx,tE+dir*.14),5.75);
          line(c,root,tip,'#5b4331',.42);
          line(c,tip,up(tip,-.6),'#5b4331',.16);
          const bush=up(tip,-1.3);
          for(let k=0;k<(lod===0?11:6);k++){
            const a=hash(seed,k,81)*Math.PI*2,r=Math.sqrt(hash(seed,k,82))*.55;
            oval(c,[bush[0]+Math.cos(a)*r,bush[1]+Math.sin(a)*r*.85],.26,.22,frozen?'#8a9686':k%3?'#5f7a43':'#7d9150');
          }
        }else opening(c,p,.5,.08,3.4,1.5,lit,lod,true);
      }});
      const cap=louvre(c,L,.37,.36,h+4.3,frozen,lod,seed+30);
      effects.smoke=cap;
    }});
    items.push({y:shed[1],draw:()=>{
      const hearth=quad(.71,.24,.87,.46),hc=point(.79,.35);
      box(c,hearth,0,1.25,turn,['#665f53','#8e8170','#a29781']);
      const top=up(hc,1.25);
      oval(c,top,1.35,.62,'#7c4b2c');oval(c,up(top,.38),1.25,.56,frozen?'#a8a59a':'#b56f3e');oval(c,up(top,.42),.98,.42,'#5a3a29');
      if(lod<2)line(c,up(top,.62),up(top,1.35),'#d6cfc066',.3);
      const front=[[.79,.475],[.66,.35],[.79,.225],[.925,.35]].map(([s,t])=>point(s,t)).sort((a,b)=>b[1]-a[1])[0];
      effects.forge=up(front,.45);
      for(const [s,t] of [[.93,.16],[.93,.56]])line(c,point(s,t),up(point(s,t),3.3),'#5b4331',.45);
      const roof=[up(point(.66,.13),5.1),up(point(.95,.13),3.3),up(point(.95,.59),3.3),up(point(.66,.59),5.1)];
      roofFace(c,roof,true,frozen,lod,seed+40,false);
    }});
    const slots=[[.84,.80],[.20,.84],[.60,.93]];
    const offset=Math.floor(hash(seed,0,90)*3);
    const kinds=[p=>caskStack(c,p,seed+3),p=>{tub(c,p);if(lod<2)tub(c,[p[0]+1.8,p[1]+.55]);},p=>sackPile(c,p,seed+4,lod===2?3:5)];
    kinds.forEach((draw,k)=>{if(lod===2&&k===1)return;const p=point(...slots[(k+offset)%3]);items.push({y:p[1],draw:()=>draw(p)});});
    items.sort((a,b)=>a.y-b.y).forEach(item=>item.draw());
  },[4,2,1][lod]??1);
  return {...surface,effects};
}
