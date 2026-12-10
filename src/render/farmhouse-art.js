import { hash } from '../math.js';
import { project } from '../world/grid.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { snowRoof } from './settlement.js';
import { thatchGrain, wallGrain } from './farm-materials.js';

const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const up=([x,y],z)=>[x,y-z];
function poly(c,p,color){c.beginPath();p.forEach((q,i)=>i?c.lineTo(...q):c.moveTo(...q));c.closePath();c.fillStyle=color;c.fill();}
function line(c,a,b,color,width){c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=color;c.lineWidth=width;c.stroke();}
function oval(c,[x,y],rx,ry,color){c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fillStyle=color;c.fill();}
function prop(c,[x,y],kind,seed,frozen){
  oval(c,[x+.45,y+.22],2.1,.69,'#20291e55');
  if(kind===0){
    poly(c,[[x-1.9,y-2.2],[x+1.9,y-2.2],[x+1.3,y],[x-1.3,y]],'#977344');
    oval(c,[x,y-2.2],1.9,.68,'#b59260');oval(c,[x,y-2.25],1.48,.42,'#5d482f');
    for(const z of [.6,1.3])line(c,[x-1.45,y-z],[x+1.45,y-z],'#b48e59',.32);
    c.beginPath();c.moveTo(x-1.2,y-2.3);c.quadraticCurveTo(x,y-5,x+1.2,y-2.3);c.strokeStyle='#ad8757';c.lineWidth=.42;c.stroke();
  }else if(kind===1){
    line(c,[x-1.2,y],[x+.6,y-5.3],'#a28255',.53);
    line(c,[x-.1,y-5.45],[x+1.4,y-5.05],'#777b72',.57);
    for(const d of [0,.45,.9])line(c,[x-.03+d,y-5.43+d*.26],[x-.2+d,y-4.87+d*.26],'#62675d',.25);
    line(c,[x+.85,y],[x-.25,y-3.85],'#715638',.42);
    poly(c,[[x+.42,y-.9],[x+1.28,y-.65],[x+1.43,y+.22],[x+.66,y+.28]],'#777970');
  }else if(kind===2){
    for(const [dx,dy] of [[-.8,0],[.85,.35]]){
      oval(c,[x+dx,y+dy-1.04],1.12,1.44,'#ad9870');
      oval(c,[x+dx,y+dy-2.39],.49,.34,'#c0ab82');
      line(c,[x+dx-.44,y+dy-2.15],[x+dx+.44,y+dy-2.15],'#6b583c',.27);
    }
  }else{
    oval(c,[x,y-1],1.92,1.25,frozen?'#65715f':'#46583b');
    for(let i=0;i<15;i++){
      const a=hash(seed,i,82)*Math.PI*2,r=Math.sqrt(hash(seed,i,83));
      oval(c,[x+Math.cos(a)*r*1.6,y-1.12+Math.sin(a)*r*.9],.44,.32,frozen?'#8a9582':i%3?'#71834e':'#8d985f');
    }
  }
}

const HOUSE_SIDE=.72;
function storage(c,point,turn,frozen,lod){
  const g=[point(HOUSE_SIDE,.37),point(.96,.37),point(.96,.65),point(HOUSE_SIDE,.65)];
  const e=g.map((p,i)=>up(p,i===0||i===3?5.0:3.55));
  for(const i of [0,1,2]){
    const face=(i+turn)&3;
    if(face!==1&&face!==2)continue;
    const j=i+1,lit=face===2;
    poly(c,[g[i],g[j],e[j],e[i]],lit?'#886847':'#634c36');
    if(lod<2)for(const t of [.12,.27,.42,.57,.72,.87]){
      line(c,mix(g[i],g[j],t),mix(e[i],e[j],t),lit?'#654a34':'#493726',.28);
      line(c,mix(g[i],g[j],t+.035),mix(e[i],e[j],t+.035),lit?'#a3835a':'#806145',.22);
    }
    if(i===1){
      const a=mix(g[i],g[j],.24),b=mix(g[i],g[j],.76);
      poly(c,[a,b,up(b,2.9),up(a,2.9)],'#513b2a');
      line(c,up(a,.4),up(b,2.55),'#a07c52',.36);
      if(lod===0)oval(c,up(mix(a,b,.8),1.45),.15,.12,'#bda47d');
    }
  }
  const roof=[up(point(HOUSE_SIDE-.015,.35),5.35),up(point(.98,.35),3.8),up(point(.98,.67),3.8),up(point(HOUSE_SIDE-.015,.67),5.35)];
  poly(c,roof,frozen?'#c5cecc':'#76654a');
  line(c,roof[1],roof[2],frozen?'#9ca8a3':'#4e402f',.68);
  if(lod<2&&!frozen)for(const t of [.18,.36,.55,.73,.89]){
    line(c,mix(roof[0],roof[3],t),mix(roof[1],roof[2],t),'#a28b64',.24);
  }
}

export function makeFarmhouseSurface(building,frozen,lod=0,seed=0){
  const {u1,v1,rotation=0}=building,turn=rotation&3;
  const point=(s,t)=>{const [u,v]=[[s,t],[1-t,s],[1-s,1-t],[t,1-s]][turn];return project(u*u1*2,v*v1*2);};
  const surface=structureSurface(buildingBounds(building),c=>{
    c.scale(.5,.5);
    const center=point(.5,.5),door=point(.42,.2),yard=point(.42,.04);
    if(!frozen)oval(c,[center[0]+4,center[1]+3],Math.abs(project(u1+v1,0)[0])*.65,5,'#24302342');
    for(const t of [0,.33,.66,1])oval(c,mix(door,yard,t),3.1-t*.65,1.3,'#76563965');
    const slots=[[.16,.11],[.76,.11],[.91,.79],[.68,.94],[.06,.59]];
    const offset=Math.floor(hash(seed,0,93)*5);
    const items=slots.map(([s,t],i)=>({p:point(s,t),kind:(i+offset)%5%4,i})).filter(({i})=>hash(seed,i,94)<.78);
    const drawProps=back=>{if(lod===2)return;items.filter(({p})=>(p[1]<center[1])===back).sort((a,b)=>a.p[1]-b.p[1]).forEach(({p,kind,i})=>prop(c,p,kind,seed+i,frozen));};
    drawProps(true);
    const storeInFront=turn===0||turn===1;
    if(!storeInFront)storage(c,point,turn,frozen,lod);
    const g=[point(.12,.2),point(HOUSE_SIDE,.2),point(HOUSE_SIDE,.82),point(.12,.82)];
    const wallHeight=15,gableRise=9;
    const e=g.map(p=>up(p,wallHeight)),r=[up(mix(e[0],e[3],.5),gableRise),up(mix(e[1],e[2],.5),gableRise)];
    for(let i=0;i<4;i++){
      const face=(i+turn)&3;if(face!==1&&face!==2)continue;
      const j=(i+1)&3,a=g[i],b=g[j],lit=face===2,gable=i===1||i===3;
      const p=(t,z)=>up(mix(a,b,t),z);
      poly(c,[e[i],e[j],b,a],lit?'#b3a184':'#8d7c65');
      poly(c,[p(0,2.4),p(1,2.4),b,a],lit?'#827a69':'#645d50');
      if(gable)poly(c,[e[i],e[j],r[i===1?1:0]],lit?'#ad9b7c':'#88765c');
      const wallTop=t=>wallHeight+(gable?2*gableRise*Math.min(t,1-t):0);
      wallGrain(c,p,2.4,wallTop,seed+i,lod,lit);
      if(lod<2){
        line(c,p(0,1.2),p(1,1.2),'#49423878',.32);
        for(const t of [.16,.40,.65,.87])line(c,p(t,0),p(t,1.2),'#49423878',.26);
        for(const t of [.08,.29,.55,.78])line(c,p(t,1.2),p(t,2.4),'#49423878',.26);
      }
      for(const t of gable?[.03,.33,.5,.67,.97]:[.03,.33,.67,.97]){
        line(c,p(t,2.4),p(t,wallTop(t)),'#5f4935',.82);
        if(lod<2)line(c,p(t+.018,2.55),p(t+.018,wallTop(t+.018)-.16),lit?'#987a55':'#7b6248',.22);
      }
      line(c,p(0,12.6),p(1,12.6),'#65503a',.67);
      if(i===0){
        poly(c,[p(.33,9.5),p(.67,9.5),p(.67,0),p(.33,0)],'#54402d');
        for(const t of [.4,.48,.56,.63])line(c,p(t,.35),p(t,9),'#806044',.34);
        line(c,p(.36,2.5),p(.64,7.3),'#97704a',.48);
        poly(c,[p(.42,14.4),p(.58,14.4),p(.58,12.9),p(.42,12.9)],'#473727');
      }
      for(const t of [.18,.82]){
        poly(c,[p(t-.066,8.5),p(t+.066,8.5),p(t+.066,5.3),p(t-.066,5.3)],'#3c3228');
        line(c,p(t-.08,5.1),p(t+.08,5.1),'#b29873',.5);
      }
      if(lod<2&&hash(seed,i,96)<.72){
        const t=hash(seed,i,97)<.5?.055:.945;
        let last=p(t,0);
        for(let k=1;k<14;k++){
          const q=p(t+Math.sin(k*.75)*.018,k*.76);
          line(c,last,q,'#4e5e37',.33);
          oval(c,[q[0]+(k%2?.42:-.42),q[1]-.12],.55,.32,frozen?'#818a6c':k%3?'#687c48':'#879657');last=q;
        }
      }
    }
    const planes=[[e[0],e[1],r[1],r[0]],[e[3],e[2],r[1],r[0]]];
    planes.sort((a,b)=>mix(a[0],a[1],.5)[1]-mix(b[0],b[1],.5)[1]);
    for(const [i,[a,b,d,f]] of planes.entries()){
      const lit=mix(a,b,.5)[0]<mix(f,d,.5)[0];
      poly(c,[a,b,d,f],frozen?(lit?'#e4ecee':'#b9c8cc'):lit?'#a78d56':'#806a44');
      if(frozen&&lod===0)snowRoof(c,a,b,f,d,!lit,seed+i);
      if(!frozen)thatchGrain(c,a,b,d,f,seed+i,lod);
      line(c,a,b,'#675234',1.45);
    }
    line(c,r[0],r[1],frozen?'#edf0f0':'#b29a63',1.15);
    if(storeInFront)storage(c,point,turn,frozen,lod);
    drawProps(false);
  },[4,2,1][lod]??1);
  return {...surface,effects:{}};
}
