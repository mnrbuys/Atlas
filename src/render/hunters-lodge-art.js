import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { paintFieldstone } from './fieldstone.js';
import { roughWall } from './rough-timber.js';
import { mix, up, poly, line, oval, shadow, layout, gabled, door, windowOpening } from './brewing-art.js';

// Hunter's lodge (4 x 4): the same log-built lodge as before (rough boarded
// walls with log ends at the corners, thatch, antlers over the door, game on
// a rack, a pelt frame, a woodpile and a chopping stump), now with a rubble
// stone chimney stack rising through the ridge. Smoke comes from the stack.
const visible=(i,turn)=>{const f=(i+turn)&3;return f===1||f===2;};
const wallLen=p=>Math.hypot(p(1,0)[0]-p(0,0)[0],p(1,0)[1]-p(0,0)[1])||1;
const TIMBER='#5b4331';

function drum(c,[x,y],w,h,side,top){oval(c,[x,y],w,w*.42,side);poly(c,[[x-w,y-h],[x+w,y-h],[x+w,y],[x-w,y]],side);oval(c,[x,y-h],w,w*.42,top);}
function stump(c,[x,y],axe){
  shadow(c,[x,y],.8,.28);drum(c,[x,y],.6,.7,'#6f5137','#b8935f');
  if(axe){line(c,[x+.1,y-.75],[x+.85,y-2.1],'#8a6a45',.26);poly(c,[[x+.65,y-2.25],[x+1.15,y-2],[x+.95,y-1.65]],'#7b7d74');}
}
function logPile(c,[x,y],lod,n=3){
  shadow(c,[x+.8,y],2.6,.7);
  for(let row=0;row<n;row++)for(let i=0;i<n-row;i++){
    const q=[x+(i-(n-row-1)/2)*1.02,y-row*.85];
    line(c,q,[q[0]+2.9,q[1]-1.45],'#6b4c31',.92);
    line(c,[q[0],q[1]-.34],[q[0]+2.9,q[1]-1.79],'#8d6a45',.22);
    oval(c,q,.48,.43,'#c39b67');if(lod===0)oval(c,q,.2,.18,'#9c7448');
  }
}
function rack(c,[x,y],w,h,hang,lod){
  shadow(c,[x,y],w*.9,.35);
  line(c,[x-w,y],[x-w,y-h],TIMBER,.38);line(c,[x+w,y-w*.5],[x+w,y-w*.5-h],TIMBER,.38);
  line(c,[x-w,y-h],[x+w,y-w*.5-h],'#6b4c31',.34);
  const n=lod===0?5:3;for(let i=0;i<n;i++)hang(mix([x-w,y-h],[x+w,y-w*.5-h],(i+.5)/n),i);
}
function frame(c,[x,y],w,h,fill,lod){
  shadow(c,[x,y],w*.8,.3);
  const a=[x-w,y],b=[x+w,y-w*.5];
  poly(c,[up(a,.4),up(b,.4),up(b,h),up(a,h)],fill);
  for(const p of [a,b])line(c,up(p,-.2),up(p,h+.3),TIMBER,.35);
  line(c,up(a,h),up(b,h),TIMBER,.3);line(c,up(a,.4),up(b,.4),TIMBER,.3);
  if(lod===0)for(let i=1;i<6;i++){const p=up(mix(a,b,i/6),h);line(c,p,up(p,-.25),'#3e2f22',.1);}
}
// Rubble chimney: a square stack with fieldstone faces and a dark flue.
function chimney(k,s,t,base,h,w=.05){
  const g=k.quad(s-w,t-w,s+w,t+w),top=g.map(p=>up(p,base+h));
  for(let i=0;i<4;i++){
    if(!visible(i,k.turn))continue;
    const j=(i+1)&3,lit=((i+k.turn)&3)===2,p=(ss,z)=>up(mix(g[i],g[j],ss),base+z);
    poly(k.c,[p(0,0),p(1,0),p(1,h),p(0,h)],lit?'#857b6b':'#625a4e');
    paintFieldstone(k.c,p,h,0,k.seed+90+i,lit?1.06:.78,k.lod);
  }
  poly(k.c,top,k.frozen?'#dfe5e4':'#4f483f');
  const mid=mix(mix(top[0],top[1],.5),mix(top[3],top[2],.5),.5);
  oval(k.c,mid,.32,.15,'#1f1a16');
  return mid;
}
const SLOTS=[[.85,.25],[.88,.75],[.12,.88],[.6,.92]];
const PROPS=[
  (k,p)=>rack(k.c,p,1.25,2.7,(q,i)=>{line(k.c,q,up(q,-.4),'#3e2f22',.1);if(i%2)oval(k.c,up(q,-.85),.32,.5,'#7a5a3c');else{oval(k.c,up(q,-.8),.24,.38,'#6c6a55');line(k.c,up(q,-1.1),up(q,-1.45),'#8b6b3a',.12);}},k.lod),
  (k,p)=>frame(k.c,p,1.2,2.4,'#9c7350',k.lod),
  (k,p)=>logPile(k.c,p,k.lod,3),
  (k,p)=>stump(k.c,p,true),
];

export function makeHuntersLodgeSurface(building,frozen,lod=0,seed=0){
  const L=layout(building),effects={};
  const surface=structureSurface(buildingBounds(building),c=>{
    const k={c,point:L.point,quad:L.quad,turn:L.turn,frozen,lod,seed};
    const R=[.12,.1,.7,.62],h=4.8,rise=4.2;
    castShadow(c,k.quad(...R),5.8);
    for(const [n,d] of [0,.04,.08].entries())oval(c,k.point(.41,.68+d),1.2-n*.25,.45,'#7c5c4470');
    const items=[],add=(s,t,draw)=>items.push({y:k.point(s,t)[1],draw});
    add(.41,.36,()=>{
      gabled(c,L,{rect:R,h,rise,alongT:false,roof:'thatch',lod,frozen,seed,paintUpper:roughWall,openings:(i,p,lit,H)=>{
        for(const s of [0,1]){
          line(c,p(s,0),p(s,H),'#514133',.4);
          if(lod<2)for(let z=.3;z<H;z+=.55)oval(c,p(s,z),.22,.18,lit?'#9a805f':'#7a604a');
        }
        if(i===2){
          door(c,p,.5,1.05/wallLen(p),3.3,lod);
          const a=p(.5,3.9);
          if(lod<2){line(c,a,[a[0]-.9,a[1]-.9],'#e3d6b8',.18);line(c,a,[a[0]+.9,a[1]-.9],'#e3d6b8',.18);
            line(c,[a[0]-.5,a[1]-.5],[a[0]-.8,a[1]-.25],'#e3d6b8',.12);line(c,[a[0]+.5,a[1]-.5],[a[0]+.8,a[1]-.25],'#e3d6b8',.12);}
        }else windowOpening(c,p,.5,.55/wallLen(p),2.2,1.1,lit,lod,'shutter');
      }});
      // The ridge runs along s at the middle of the plot; the stack rises
      // through it over the hearth, towards the back gable.
      const t=(R[1]+R[3])/2;
      effects.smoke=chimney(k,.58,t,h+rise-1.4,3.1);
    });
    if(lod<2){
      const o=Math.floor(hash(seed,0,801)*PROPS.length);
      SLOTS.forEach((s,n)=>{
        if(hash(seed,n,802)>.72)return;
        const p=k.point(...s),draw=PROPS[(n+o)%PROPS.length];
        items.push({y:p[1],draw:()=>draw(k,p)});
      });
    }
    items.sort((a,b)=>a.y-b.y).forEach(item=>item.draw());
  },[4,2,1][lod]??1);
  return {...surface,effects};
}
