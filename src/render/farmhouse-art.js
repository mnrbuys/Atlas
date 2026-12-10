import { hash } from '../math.js';
import { project } from '../world/grid.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { snowRoof } from './settlement.js';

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

export function makeFarmhouseSurface(building,frozen,lod=0,seed=0){
  const {u1,v1,rotation=0}=building,turn=rotation&3;
  const point=(s,t)=>{const [u,v]=[[s,t],[1-t,s],[1-s,1-t],[t,1-s]][turn];return project(u*u1*2,v*v1*2);};
  const effects={};
  const surface=structureSurface(buildingBounds(building),c=>{
    c.scale(.5,.5);
    const center=point(.5,.5),door=point(.5,.2),yard=point(.5,.04);
    if(!frozen)oval(c,[center[0]+4,center[1]+3],Math.abs(project(u1+v1,0)[0])*.65,5,'#24302342');
    for(const t of [0,.33,.66,1])oval(c,mix(door,yard,t),3.1-t*.65,1.3,'#76563965');
    const slots=[[.16,.11],[.84,.11],[.95,.49],[.68,.94],[.06,.59]];
    const offset=Math.floor(hash(seed,0,93)*5);
    const items=slots.map(([s,t],i)=>({p:point(s,t),kind:(i+offset)%5%4,i})).filter(({i})=>hash(seed,i,94)<.78);
    const drawProps=back=>{if(lod===2)return;items.filter(({p})=>(p[1]<center[1])===back).sort((a,b)=>a.p[1]-b.p[1]).forEach(({p,kind,i})=>prop(c,p,kind,seed+i,frozen));};
    drawProps(true);
    const g=[point(.12,.2),point(.88,.2),point(.88,.82),point(.12,.82)];
    const e=g.map(p=>up(p,15)),r=[up(mix(e[0],e[3],.5),9),up(mix(e[1],e[2],.5),9)];
    for(let i=0;i<4;i++){
      const face=(i+turn)&3;if(face!==1&&face!==2)continue;
      const j=(i+1)&3,a=g[i],b=g[j],lit=face===2;
      const p=(t,z)=>up(mix(a,b,t),z);
      poly(c,[e[i],e[j],b,a],lit?'#b3a184':'#8d7c65');
      poly(c,[p(0,2.4),p(1,2.4),b,a],lit?'#827a69':'#645d50');
      if(i===1||i===3)poly(c,[e[i],e[j],r[i===1?1:0]],lit?'#ad9b7c':'#88765c');
      for(const t of [.03,.33,.67,.97])line(c,p(t,2.4),p(t,15),'#5f4935',.82);
      line(c,p(0,12.6),p(1,12.6),'#65503a',.67);
      if(i===0){
        poly(c,[p(.33,9.5),p(.67,9.5),p(.67,0),p(.33,0)],'#54402d');
        for(const t of [.4,.48,.56,.63])line(c,p(t,.35),p(t,9),'#806044',.34);
        line(c,p(.36,2.5),p(.64,7.3),'#97704a',.48);
        poly(c,[p(.42,14.4),p(.58,14.4),p(.58,12.9),p(.42,12.9)],'#473727');
      }
      for(const t of i===0?[.19,.81]:[.42,.66]){
        poly(c,[p(t-.066,8.5),p(t+.066,8.5),p(t+.066,5.3),p(t-.066,5.3)],'#3c3228');
        line(c,p(t-.08,5.1),p(t+.08,5.1),'#b29873',.5);
      }
      if(lod<2&&hash(seed,i,96)<.72){
        const t=hash(seed,i,97)<.5?.1:.9;
        let last=p(t,0);
        for(let k=1;k<14;k++){
          const q=p(t+Math.sin(k*.75)*.028,k*.76);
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
      line(c,a,b,'#675234',1.45);
      if(frozen&&lod===0)snowRoof(c,a,b,f,d,!lit,seed+i);
      if(!frozen&&lod<2)for(let k=0;k<(lod===0?94:25);k++){
        const t=hash(seed,k,99+i),z=hash(seed,k,101+i),edge=mix(a,b,t),ridge=mix(f,d,t);
        line(c,mix(ridge,edge,z),mix(ridge,edge,Math.min(1,z+.16+hash(seed,k,105)*.26)),k%2?'#c3a86b81':'#604d347d',.36);
      }
    }
    line(c,r[0],r[1],frozen?'#edf0f0':'#b29a63',1.15);
    const flue=mix(r[0],r[1],.26),cap=up(flue,3.3),[x,y]=cap;
    poly(c,[[x-1.15,y],[x+.1,y+.58],[x+.1,flue[1]+.65],[x-1.15,flue[1]]],'#857760');
    poly(c,[[x+.1,y+.58],[x+1.2,y],[x+1.2,flue[1]],[x+.1,flue[1]+.65]],'#625847');
    poly(c,[[x-1.15,y],[x,y-.58],[x+1.2,y],[x+.1,y+.58]],frozen?'#bfc4b9':'#a3977f');
    if(lod===0)effects.smoke=cap.map(n=>n*.5);
    drawProps(false);
  },[4,2,1][lod]??1);
  return {...surface,effects};
}
