import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { mix, up, poly, line, oval, shadow, layout, box, roofFace, gabled, door, windowOpening, sackPile, barrel } from './brewing-art.js';

// Salt house: a rough rubble-stone boiling house under thatch, like the stone
// hovels, with a thatched smoke louvre, a thatched open shed over the furnace
// and shallow lead pans, a brine cistern, and wicker salt baskets drying.
// Same footprint, layout, entrance (t = 1 wall), effects and props as before;
// only the wall and roof materials change from dressed ashlar and tile.

const visible=(i,turn)=>{const f=(i+turn)&3;return f===1||f===2;};
const wallLen=p=>Math.hypot(p(1,0)[0]-p(0,0)[0],p(1,0)[1]-p(0,0)[1])||1;

function drum(c,[x,y],w,h,side,top){oval(c,[x,y],w,w*.42,side);poly(c,[[x-w,y-h],[x+w,y-h],[x+w,y],[x-w,y]],side);oval(c,[x,y-h],w,w*.42,top);}
function logPile(c,[x,y],lod,n=3){
  shadow(c,[x+.8,y],2.6,.7);
  for(let row=0;row<n;row++)for(let i=0;i<n-row;i++){
    const q=[x+(i-(n-row-1)/2)*1.02,y-row*.85];
    line(c,q,[q[0]+2.9,q[1]-1.45],'#6b4c31',.92);
    line(c,[q[0],q[1]-.34],[q[0]+2.9,q[1]-1.79],'#8d6a45',.22);
    oval(c,q,.48,.43,'#c39b67');if(lod===0)oval(c,q,.2,.18,'#9c7448');
  }
}
function hipRoof(k,e,cen,rise,over,salt){
  const eave=e.map(p=>[cen[0]+(p[0]-cen[0])*over,cen[1]+(p[1]-cen[1])*over+.35]),peak=up(cen,rise);
  const order=[0,1,2,3].sort((a,b)=>mix(eave[a],eave[(a+1)&3],.5)[1]-mix(eave[b],eave[(b+1)&3],.5)[1]);
  for(const i of order){const j=(i+1)&3;roofFace(k.c,[eave[i],eave[j],peak,peak],mix(eave[i],eave[j],.5)[0]<peak[0],k.frozen,k.lod,k.seed+salt+i,'thatch');}
  return peak;
}
// Timber smoke louvre on the ridge with a thatched cap.
function louvre(k,s,t,z){
  const g=k.quad(s-.035,t-.035,s+.035,t+.035),e=box(k.c,g,z,1.5,k.turn,['#6a5139','#8e6c48','#7b5d3f']);
  if(k.lod<2)for(let i=0;i<4;i++)if(visible(i,k.turn))for(const f of [.35,.7])line(k.c,up(g[i],z+1.5*f),up(g[(i+1)&3],z+1.5*f),'#2f251e',.16);
  return hipRoof(k,e,up(k.point(s,t),z+1.5),1.6,1.35,70);
}
// Open shed: corner posts and a single-pitch thatched roof.
function shed(k,rect,high,low,under){
  const g=k.quad(...rect),hs=[high,low,low,high],e=g.map((p,i)=>up(p,hs[i]));
  castShadow(k.c,g,high*.7);
  under();
  for(const i of [0,1,2,3].sort((a,b)=>g[a][1]-g[b][1]))line(k.c,g[i],e[i],'#4c3828',.55);
  roofFace(k.c,[e[1],e[2],e[3],e[0]],mix(e[1],e[2],.5)[0]<mix(e[0],e[3],.5)[0],k.frozen,k.lod,k.seed+40,'thatch');
}

const SLOTS=[[.14,.72],[.4,.9],[.92,.92],[.15,.95]];
const PROPS=[
  (k,[x,y])=>{shadow(k.c,[x,y],1.8,.5);for(let i=0;i<5;i++){const q=[x+(i-2)*.7,y+i%2*.25];poly(k.c,[[q[0]-.35,q[1]-1.1],[q[0]+.35,q[1]-1.1],[q[0]+.1,q[1]],[q[0]-.1,q[1]]],'#9b7643');oval(k.c,[q[0],q[1]-1.1],.35,.14,'#f2efe6');}},
  (k,p)=>logPile(k.c,p,k.lod,3),
  (k,p)=>sackPile(k.c,p,k.seed+2,4),
  (k,p)=>barrel(k.c,p,1.4,.6),
];

export function makeSaltHouseSurface(building,frozen,lod=0,seed=0){
  const L=layout(building),effects={};
  const surface=structureSurface(buildingBounds(building),c=>{
    const k={c,point:L.point,quad:L.quad,turn:L.turn,frozen,lod,seed};
    const R=[.08,.08,.58,.5],h=5.6,rise=4.6;
    castShadow(c,k.quad(...R),6.4);
    for(const [n,d] of [0,.04,.08].entries())oval(c,k.point(.33,.56+d),1.2-n*.25,.45,'#7c5c4470');
    const items=[],add=(s,t,draw)=>items.push({y:k.point(s,t)[1],draw});
    add(.33,.29,()=>{
      // Rubble stone like the stone hovels; plain stone only at the far LOD,
      // matching the hovel's own fallback.
      gabled(c,L,{rect:R,h,rise,alongT:true,upper:lod<2?'rubble':'stone',roof:'thatch',lod,frozen,seed,openings:(i,p,lit)=>{
        const len=wallLen(p);
        if(i===2)door(c,p,.5,1.1/len,3.5,lod);
        else windowOpening(c,p,.5,.6/len,2.6,1.3,lit,lod,'louvre');
      }});
      effects.smoke=louvre(k,.33,.29,h+rise-.6);
    });
    add(.8,.3,()=>shed(k,[.64,.1,.95,.52],4.6,3.4,()=>{
      const g=k.quad(.68,.18,.9,.46);box(c,g,0,1.1,k.turn,['#665f53','#8e8170','#a29781']);
      poly(c,k.quad(.69,.19,.89,.45).map(p=>up(p,1.15)),'#8a8f92');
      poly(c,k.quad(.71,.21,.87,.43).map(p=>up(p,1.18)),frozen?'#e0e4e2':'#d5dad6');
      effects.forge=up(k.point(.79,.47),.45);
    }));
    add(.75,.74,()=>{const p=k.point(.75,.72);drum(c,p,1.5,1.4,'#7c5a39','#4f6b6d');if(lod<2)for(const z of [.35,1.05])line(c,[p[0]-1.5,p[1]-z],[p[0]+1.5,p[1]-z],'#4a463d',.16);});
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
