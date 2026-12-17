import { hash } from '../math.js';
import { project } from '../world/grid.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { thatchGrain, wallGrain } from './farm-materials.js';
import { snowRoof } from './settlement.js';
import { castShadow } from './building-shadow.js';
import { paintFieldstone } from './fieldstone.js';
import { weatheredGabled, solidSpire } from './roof-weathering.js';

const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const up=([x,y],z)=>[x,y-z];
const shade=(hex,k)=>'#'+hex.slice(1,7).match(/../g).map(s=>Math.min(255,Math.round(parseInt(s,16)*k)).toString(16).padStart(2,'0')).join('');
function poly(c,p,color){c.beginPath();p.forEach((q,i)=>i?c.lineTo(...q):c.moveTo(...q));c.closePath();c.fillStyle=color;c.fill();}
function line(c,a,b,color,width){c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=color;c.lineWidth=width;c.stroke();}
function oval(c,[x,y],rx,ry,color){c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fillStyle=color;c.fill();}
function shadow(c,[x,y],rx,ry){
  c.save();c.translate(x+.65,y+.32);c.scale(rx,ry);
  const g=c.createRadialGradient(0,0,.12,0,0,1);g.addColorStop(0,'#1c271c78');g.addColorStop(.58,'#1c271c48');g.addColorStop(1,'#1c271c00');
  c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
}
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
function outward(p,center){const m=p(.5,0),dx=m[0]-center[0],dy=m[1]-center[1],l=Math.hypot(dx,dy)||1;return [dx/l,dy/l];}

function masonry(c,p,z0,z1,lod,seed,k){
  if(lod===2)return;
  const step=lod===0?.85:1.3,cols=lod===0?7:4;
  for(let z=z0,row=0;z<z1-.05;z+=step,row++){
    const zt=Math.min(z1,z+step);
    if(lod===0)for(let m=0;m<=cols;m++){
      const s0=Math.max(0,(m-(row%2)*.5)/cols),s1=Math.min(1,(m+1-(row%2)*.5)/cols);
      if(s1-s0>.02)poly(c,[p(s0,z),p(s1,z),p(s1,zt),p(s0,zt)],shade('#a69a84',k*(.86+hash(seed,row*13+m,7)*.24)));
    }
    line(c,p(0,z),p(1,z),'#55493d90',.18);
    for(let m=1;m<=cols;m++){const s=(m-(row%2)*.5)/cols;if(s>0&&s<1)line(c,p(s,z),p(s,zt),'#55493d70',.15);}
  }
}
function roofFace(c,face,lit,frozen,lod,seed,kind){
  const [a,b,d,f]=face;
  const base=kind==='tile'?['#9b6046','#71442f']:['#a08756','#7b6645'];
  poly(c,face,frozen?(lit?'#e2eaeb':'#b9c6c7'):base[lit?0:1]);
  if(frozen){if(lod===0)snowRoof(c,a,b,f,d,!lit,seed);}
  else if(kind==='tile'){
    if(lod<2){
      const rows=lod===0?8:5,cols=lod===0?8:5,at=(s,t)=>mix(mix(a,b,s),mix(f,d,s),t);
      for(let k=1;k<rows;k++){const t=(k+((hash(seed,k,117)-.5)*.11))/rows;line(c,at(0,t),at(1,t),'#4b2b1f8c',.2);}
      if(lod===0)for(let k=0;k<rows;k++)for(let m=0;m<cols;m++){
        const s=(m+.5+(k%2)*.5)/cols,t=(k+.5)/rows;
        const v=hash(seed,k*cols+m,118);
        if(v>.72)line(c,at(s-.038,t),at(s+.038,t+.025),v>.91?'#49382b70':'#b0806060',.15);
      }
      for(let k=0;k<rows;k++)for(let m=1;m<cols;m++){const s=(m+(k%2)*.5)/cols;if(s<1)line(c,at(s,k/rows),at(s,(k+1)/rows),'#c0876370',.13);}
    }
  }else thatchGrain(c,a,b,d,f,seed,lod);
  line(c,a,b,kind==='tile'?'#4a2c20':'#5f4b34',.5);
}
function pyramid(c,e,peak,frozen,lod,seed,kind){
  const order=[0,1,2,3].sort((a,b)=>mix(e[a],e[(a+1)&3],.5)[1]-mix(e[b],e[(b+1)&3],.5)[1]);
  for(const i of order){const a=e[i],b=e[(i+1)&3];roofFace(c,[a,b,peak,peak],mix(a,b,.5)[0]<peak[0],frozen,lod,seed+i,kind);}
}
function walls(c,{g,e,h,turn,gables=[],ridgeFor,rise=0,plinth=0,upper='plaster',paintUpper,lod,seed,openings}){
  for(let i=0;i<4;i++){
    if(!visible(i,turn))continue;
    const j=(i+1)&3,lit=((i+turn)&3)===2,k=lit?1.08:.8,p=(s,z)=>up(mix(g[i],g[j],s),z);
    const gable=gables.includes(i),top=s=>h+(gable?2*rise*Math.min(s,1-s):0);
    const wallColor=upper==='rubble'?'#786e5c':upper==='stone'?'#a89d88':'#cbb995';
    poly(c,[g[i],g[j],e[j],...(gable?[ridgeFor(i)]:[]),e[i]],shade(wallColor,k));
    if(paintUpper){
      paintUpper(c,p,{base:plinth,h,rise:gable?rise:0,lod,seed:seed+i,lit});
    }else if(upper==='rubble'){
      paintFieldstone(c,p,h,gable?rise:0,seed+i,k,lod);
    }else if(upper==='stone'){
      masonry(c,p,0,h,lod,seed+i,k);
      for(const s of [.02,.98])line(c,p(s,0),p(s,h),shade('#c9bda5',k),.45);
    }else{
      wallGrain(c,p,plinth+.1,top,seed+i,lod,lit);
      const studs=upper==='studs'?(lod===0?14:lod===1?8:3):(lod<2?4:1);
      for(let n=0;n<=studs;n++){const s=.02+.96*n/studs;line(c,p(s,plinth),p(s,top(s)-.05),shade('#5a4230',k),n===0||n===studs?.5:.3);}
      for(const z of [plinth,h*.55,h-.15])if(z>0)line(c,p(0,z),p(1,z),shade('#5a4230',k),.38);
    }
    if(plinth>0){poly(c,[p(0,0),p(1,0),p(1,plinth),p(0,plinth)],shade('#9c917c',k));masonry(c,p,0,plinth,lod,seed+i+9,k);}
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
  for(const [k,f] of faces.entries())roofFace(c,f,mix(f[0],f[1],.5)[0]<mix(f[3],f[2],.5)[0],o.frozen,o.lod,o.seed+k,o.roof);
  line(c,...ridge,o.frozen?'#e8eded':'#b29b6c',.55);
}
function arch(c,p,s,w,z,h,color){
  poly(c,[p(s-w,z),p(s+w,z),p(s+w,z+h*.72),p(s+w*.55,z+h*.94),p(s,z+h),p(s-w*.55,z+h*.94),p(s-w,z+h*.72)],color);
}
function door(c,p,s,w,h,lod){
  arch(c,p,s,w*1.22,0,h+.35,'#6b5139');arch(c,p,s,w,0,h,'#7d5c3f');
  if(lod<2){
    for(const k of [-.5,0,.5])line(c,p(s+k*w,.1),p(s+k*w,h*.82),'#5a4130',.15);
    for(const z of [h*.25,h*.62])line(c,p(s-w*.9,z),p(s+w*.3,z),'#2f2a26',.24);
  }
  if(lod===0)oval(c,p(s+w*.55,h*.45),.13,.11,'#b8a47e');
}
function windowOpening(c,p,s,w,z,h,lit,lod,kind){
  poly(c,[p(s-w*1.25,z-.15),p(s+w*1.25,z-.15),p(s+w*1.25,z+h+.15),p(s-w*1.25,z+h+.15)],lit?'#8a6c4c':'#6a523a');
  poly(c,[p(s-w,z),p(s+w,z),p(s+w,z+h),p(s-w,z+h)],'#2f2a24');
  if(lod===2)return;
  if(kind==='louvre')for(let k=1;k<4;k++)line(c,p(s-w*.95,z+h*k/4),p(s+w*.95,z+h*k/4),lit?'#a5825a':'#7e6447',.2);
  else{line(c,p(s,z),p(s,z+h),'#7c6044',.2);poly(c,[p(s+w*1.3,z),p(s+w*2.2,z+.1),p(s+w*2.2,z+h+.1),p(s+w*1.3,z+h)],lit?'#7a5b3d':'#5d4630');}
  line(c,p(s-w*1.35,z-.2),p(s+w*1.35,z-.2),'#a6865d',.26);
}
function slit(c,p,s,w,z,h){poly(c,[p(s-w,z),p(s+w,z),p(s+w,z+h),p(s-w,z+h)],'#2b2520');}
function cowl(c,L,cx,cy,ws,wt,z,frozen,lod,seed){
  const g=L.quad(cx-ws,cy-wt,cx+ws,cy+wt),e=box(c,g,z,1.9,L.turn,['#6a5139','#8e6c48','#7b5d3f']);
  if(lod<2)for(let i=0;i<4;i++)if(visible(i,L.turn))for(const k of [.3,.55,.8])line(c,up(g[i],z+1.9*k),up(g[(i+1)&3],z+1.9*k),'#2f251e',.18);
  const peak=up(L.point(cx,cy),z+3.2);
  pyramid(c,e.map(q=>mix(up(L.point(cx,cy),z+1.9),q,1.3)),peak,frozen,lod,seed,'tile');
  return peak;
}
function sackPile(c,p,seed,n){
  shadow(c,p,1.8,.62);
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
function basket(c,[x,y]){poly(c,[[x-.8,y-.95],[x+.8,y-.95],[x+.55,y],[x-.55,y]],'#9b7643');oval(c,[x,y-.95],.8,.3,'#b89463');oval(c,[x,y-1],.6,.2,'#d6be7a');}
function tub(c,[x,y]){
  shadow(c,[x,y],1.6,.5);
  poly(c,[[x-1.3,y-.9],[x+1.3,y-.9],[x+1.15,y],[x-1.15,y]],'#7c5a39');
  oval(c,[x,y-.9],1.3,.48,'#a07c52');oval(c,[x,y-.92],1.05,.36,'#4a3a2c');
  line(c,[x-1.25,y-.45],[x+1.25,y-.45],'#4a463d',.2);
}
function caskStack(c,p,seed){
  shadow(c,p,2.2,.75);
  const rows=hash(seed,0,61)>.45?[3,2]:[2,1];
  for(const [k,n] of rows.entries())for(let i=0;i<n;i++)barrel(c,[p[0]+(i-(n-1)/2)*1.55,p[1]-k*1.6],1.55,.7);
}
function well(c,[x,y],frozen,lod){
  shadow(c,[x,y],2,.7);
  poly(c,[[x-1.4,y-1.1],[x+1.4,y-1.1],[x+1.4,y],[x-1.4,y]],'#968b78');oval(c,[x,y],1.4,.58,'#968b78');
  if(lod<2)for(const z of [.4,.8])line(c,[x-1.4,y-z],[x+1.4,y-z],'#5f564a',.17);
  oval(c,[x,y-1.1],1.4,.58,'#a99e88');oval(c,[x,y-1.12],1.0,.4,'#2c2a28');
  for(const dx of [-1.25,1.25])line(c,[x+dx,y-1.1],[x+dx,y-4.2],'#5b4331',.42);
  poly(c,[[x-1.7,y-4.1],[x,y-5.3],[x+1.7,y-4.1]],frozen?'#dfe7e8':'#8a6b46');
  line(c,[x-1.3,y-3.5],[x+1.3,y-3.5],'#6f5238',.42);
  line(c,[x,y-3.5],[x,y-2.2],'#c2a77b',.12);
  poly(c,[[x-.3,y-2.25],[x+.3,y-2.25],[x+.24,y-1.75],[x-.24,y-1.75]],'#7a5a3b');
}
function leanTo(c,L,[l,t,r,b],high,low,frozen,lod,seed){
  const g=L.quad(l,t,r,b),hs=[high,low,low,high],e=g.map((q,i)=>up(q,hs[i]));
  for(let i=0;i<4;i++){
    if(!visible(i,L.turn))continue;
    const j=(i+1)&3,lit=((i+L.turn)&3)===2;
    poly(c,[g[i],g[j],e[j],e[i]],lit?'#8a6a47':'#664e37');
    if(lod<2)for(let n=1;n<9;n++)line(c,mix(g[i],g[j],n/9),mix(e[i],e[j],n/9),'#4c3828',.16);
  }
  roofFace(c,[e[1],e[2],e[3],e[0]],mix(e[1],e[2],.5)[0]<mix(e[0],e[3],.5)[0],frozen,lod,seed,'thatch');
}
function furnace(c,L,cx,cy,frozen,lod,effects){
  const g=L.quad(cx-.07,cy-.06,cx+.07,cy+.06);
  box(c,g,0,1.8,L.turn,['#665f53','#8e8170','#a29781']);
  const top=up(L.point(cx,cy),1.8);
  oval(c,top,1.35,.58,'#7c4b2c');oval(c,up(top,.32),1.18,.5,frozen?'#a8a59a':'#b56f3e');oval(c,up(top,.36),.9,.37,'#4b3426');
  if(lod<2&&!frozen)for(const dx of [-.3,.25])line(c,up([top[0]+dx,top[1]],.6),up([top[0]+dx*1.6,top[1]],1.9),'#e6e1d466',.3);
  for(let i=0;i<4;i++){
    if(!visible(i,L.turn))continue;
    const j=(i+1)&3,p=(s,z)=>up(mix(g[i],g[j],s),z);
    arch(c,p,.5,.2,0,1.05,'#2a1f1a');
    if(lod<2)line(c,p(.38,.25),p(.62,.25),'#e0823f',.24);
    effects.forge=p(.5,.45);break;
  }
}

// Malthouse (4 x 6): long two-storey malting range on a stone plinth, louvred
// drying vents, a loft taking-in door and hoist, and a stone kiln with a tiled
// pyramid roof and smoking cowl.
export function makeMalthouseSurface(building,frozen,lod=0,seed=0){
  const L=layout(building),{point,quad,turn}=L,effects={};
  const surface=structureSurface(buildingBounds(building),c=>{
    const mainC=point(.5,.63),kilnC=point(.5,.165);
    castShadow(c,quad(.12,.30,.88,.96),7.4);castShadow(c,quad(.17,.03,.83,.30),9.2);
    for(const t of [.975,.995])oval(c,point(.5,t),1.3,.45,'#7c5c4466');
    const items=[];
    items.push({y:mainC[1],draw:()=>weatheredGabled(c,L,{rect:[.12,.30,.88,.96],h:7.4,rise:5.2,alongT:true,plinth:3,upper:'plaster',material:'umber',lod,frozen,seed,openings:(i,p,lit)=>{
      if(i===1||i===3){
        for(const s of [.12,.30,.48,.66,.84])slit(c,p,s,.022,.8,1.5);
        for(const s of [.22,.5,.78])windowOpening(c,p,s,.055,4.2,1.7,lit,lod,'louvre');
      }else if(i===2){
        door(c,p,.5,.17,3.6,lod);
        windowOpening(c,p,.5,.11,7.8,2.1,lit,lod,'louvre');
        const o=outward(p,mainC),beam=p(.5,10.6),tip=[beam[0]+o[0]*2,beam[1]+o[1]*2];
        line(c,beam,tip,'#5b4331',.5);
        if(lod<2){line(c,tip,[tip[0],tip[1]+2.3],'#c9b085',.12);oval(c,[tip[0],tip[1]+.35],.25,.22,'#4d3b2c');}
      }
    }})});
    items.push({y:kilnC[1],draw:()=>{
      const g=quad(.17,.03,.83,.30),h=9.2,e=g.map(q=>up(q,h));
      walls(c,{g,e,h,turn,upper:'stone',lod,seed:seed+5,openings:(i,p,lit)=>{
        if(i===1||i===3){
          arch(c,p,.5,.14,0,1.8,'#2b211d');
          if(lod<2)line(c,p(.4,.35),p(.6,.35),'#d0743d',.26);
          if(!effects.forge)effects.forge=p(.5,.55);
          slit(c,p,.5,.03,5.6,1.6);
        }
      }});
      solidSpire(c,e,up(point(.5,.165),h+5.4),{material:'umber',frozen,lod,seed:seed+20});
      effects.smoke=cowl(c,L,.5,.165,.065,.04,h+3.8,frozen,lod,seed+30);
    }});
    const slots=[[.05,.52],[.95,.70],[.2,.995],[.8,.995]];
    const offset=Math.floor(hash(seed,0,70)*4);
    const props=[p=>sackPile(c,p,seed+1,lod===2?3:4+Math.floor(hash(seed,1,70)*3)),p=>{basket(c,p);if(lod<2)basket(c,[p[0]+1.5,p[1]+.4]);},p=>{barrel(c,p,1.45,.6);if(lod<2)barrel(c,[p[0]+1.4,p[1]+.35],1.3,.55);}];
    props.forEach((draw,k)=>{const p=point(...slots[(k+offset)%4]);items.push({y:p[1],draw:()=>draw(p)});});
    items.sort((a,b)=>a.y-b.y).forEach(item=>item.draw());
  },[4,2,1][lod]??1);
  return {...surface,effects};
}

// Brew house (4 x 5): close-studded timber hall with a smoke louvre and
// ale-stake, a planked lean-to store, an open brewing furnace with copper, and a well.
export function makeBrewhouseSurface(building,frozen,lod=0,seed=0){
  const L=layout(building),{point}=L,effects={};
  const surface=structureSurface(buildingBounds(building),c=>{
    const hall=point(.34,.6),h=8,rise=5.8;
    castShadow(c,L.quad(.05,.30,.63,.92),h);castShadow(c,L.quad(.64,.38,.78,.86),4.4);castShadow(c,L.quad(.81,.54,.95,.66),1.8);
    for(const t of [.94,.975,1])oval(c,point(.36,t),1.25,.46,'#7c5c4466');
    const items=[];
    items.push({y:hall[1],draw:()=>{
      weatheredGabled(c,L,{rect:[.05,.30,.63,.92],h,rise,alongT:false,plinth:1,upper:'studs',material:'charcoal',lod,frozen,seed,openings:(i,p,lit)=>{
        if(i===0||i===2){
          door(c,p,.42,.09,4.4,lod);
          for(const s of [.14,.76])windowOpening(c,p,s,.05,3.2,1.7,lit,lod,'shutter');
          const o=outward(p,hall),root=p(.42,5.6),tip=[root[0]+o[0]*2.6,root[1]+o[1]*2.6-.4];
          line(c,root,tip,'#5b4331',.42);
          const bush=[tip[0],tip[1]+1.05];
          line(c,tip,bush,'#5b4331',.12);
          for(let k=0;k<(lod===0?12:6);k++){
            const a=hash(seed,k,81)*Math.PI*2,r=Math.sqrt(hash(seed,k,82))*.6;
            oval(c,[bush[0]+Math.cos(a)*r,bush[1]+Math.sin(a)*r*.85],.27,.23,frozen?'#8a9686':k%3?'#5f7a43':'#7d9150');
          }
        }else{
          for(const s of [.3,.7])windowOpening(c,p,s,.06,3.4,1.6,lit,lod,'shutter');
          windowOpening(c,p,.5,.07,8.8,1.5,lit,lod,'louvre');
        }
      }});
      effects.smoke=cowl(c,L,.34,.61,.035,.03,h+rise-.8,frozen,lod,seed+30);
    }});
    const store=point(.71,.62);
    items.push({y:store[1],draw:()=>leanTo(c,L,[.64,.38,.78,.86],5.3,3.4,frozen,lod,seed+40)});
    const fp=point(.88,.6);
    items.push({y:fp[1],draw:()=>furnace(c,L,.88,.6,frozen,lod,effects)});
    const wp=point(.85,.15);
    items.push({y:wp[1],draw:()=>well(c,wp,frozen,lod)});
    const slots=[[.2,.15],[.5,.14],[.87,.95]];
    const offset=Math.floor(hash(seed,0,90)*3);
    const props=[p=>caskStack(c,p,seed+3),p=>{tub(c,p);if(lod<2)tub(c,[p[0]+1.8,p[1]+.55]);},p=>sackPile(c,p,seed+4,lod===2?3:5)];
    props.forEach((draw,k)=>{const p=point(...slots[(k+offset)%3]);items.push({y:p[1],draw:()=>draw(p)});});
    items.sort((a,b)=>a.y-b.y).forEach(item=>item.draw());
  },[4,2,1][lod]??1);
  return {...surface,effects};
}

export { mix, up, poly, line, oval, shadow, layout, box, roofFace, walls, gabled, door, windowOpening, leanTo, sackPile, barrel, basket };
