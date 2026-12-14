import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { mix, up, poly, line, oval, shadow, layout, box, roofFace, gabled, door, windowOpening, barrel } from './brewing-art.js';

// Mason's lodge (5 x 5): a rubble-stone lodge under thatch where the masons
// kept tools and drawings, an open thatched shed over the bankers (stone
// work benches), and a working yard of squared ashlar, rough-quarried blocks,
// spalls and rubble, a mortar trough and timber sheerlegs lifting a block.
// Uses the shared wall, roof, shadow and prop painters; door on t = 1.
const wallLen=p=>Math.hypot(p(1,0)[0]-p(0,0)[0],p(1,0)[1]-p(0,0)[1])||1;
const STONE=['#b3a98f','#a89d84','#bdb39a','#9f957e'],STONE_SHADE=['#857c68','#7c7360','#8e846f','#756c5a'];

// One squared block: three visible faces with chisel tooling on the top.
function block(k,[x,y],w,d,h,seed,rough=false){
  const n=Math.floor(hash(seed,1,601)*STONE.length);
  const q=[[x-w,y-d*.5],[x,y-d],[x+w,y-d*.5],[x,y]];
  if(rough){for(const i of [0,1,2,3])q[i]=[q[i][0]+(hash(seed,i,602)-.5)*.3,q[i][1]+(hash(seed,i,603)-.5)*.2];}
  poly(k.c,[q[3],q[2],up(q[2],h),up(q[3],h)],STONE_SHADE[n]);
  poly(k.c,[q[0],q[3],up(q[3],h),up(q[0],h)],STONE[(n+1)%4]);
  poly(k.c,q.map(p=>up(p,h)),STONE[n]);
  if(k.lod===0){
    if(rough)for(let i=0;i<3;i++)line(k.c,up(mix(q[0],q[3],hash(seed,i,604)),h*hash(seed,i,605)),up(mix(q[0],q[3],hash(seed,i,606)),h*hash(seed,i,607)),'#6f665588',.12);
    else for(let i=1;i<4;i++)line(k.c,up(mix(q[0],q[1],i/4),h),up(mix(q[3],q[2],i/4),h),'#8a806b70',.1);
  }
}
// Stacked squared ashlar, two courses.
function ashlarStack(k,[x,y],seed){
  shadow(k.c,[x+.4,y],2.6,.75);
  for(const [dx,dy,z,i] of [[-1.1,0,0,0],[1.1,.15,0,1],[0,.7,0,2],[-.5,.25,1.1,3],[.7,.4,1.1,4]])
    block(k,up([x+dx,y+dy],z),1,1,1.1,seed+i);
}
// Rough-quarried blocks straight from the pit.
function roughBlocks(k,[x,y],seed){
  shadow(k.c,[x+.4,y],2.4,.7);
  block(k,[x-.8,y],1.3,1.3,1.4,seed,true);block(k,[x+1,y+.35],1,1.1,1.1,seed+5,true);
}
// Spalls and rubble chipped off the blocks.
function spoil(k,[x,y],seed,n){
  for(let i=0;i<n;i++){
    const px=x+(hash(seed,i,611)-.5)*3.2,py=y+(hash(seed,i,612)-.5)*1.4,r=.16+hash(seed,i,613)*.28;
    oval(k.c,[px,py],r,r*.6,k.frozen?'#d9dedc':STONE[i%4]);
  }
}
// Banker: a squared block on a timber trestle with a half-worked stone on it.
function banker(k,[x,y],seed){
  shadow(k.c,[x,y],1.4,.45);
  for(const dx of [-.8,.8]){line(k.c,[x+dx,y],[x+dx,y-1.6],'#5b4331',.3);line(k.c,[x+dx-.25,y+.1],[x+dx,y-1.6],'#4c3828',.2);}
  poly(k.c,[[x-1.1,y-1.6],[x+1.1,y-1.6],[x+1.1,y-1.9],[x-1.1,y-1.9]],'#7d5c3f');
  block(k,[x,y-1.9],.7,.7,.8,seed);
  if(k.lod===0){line(k.c,[x+.9,y-2.4],[x+1.4,y-3.2],'#6b5139',.18);oval(k.c,[x+1.45,y-3.3],.22,.16,'#7d5c3f');}
}
// Timber sheerlegs with a block slung under the apex.
function sheerlegs(k,[x,y],seed){
  const top=[x,y-8.5];
  shadow(k.c,[x+1,y],2.2,.6);
  for(const [dx,dy] of [[-1.8,.3],[1.7,.5],[.2,-1]])line(k.c,[x+dx,y+dy],top,'#5b4331',.42);
  line(k.c,top,[x,y-3.4],'#c9b085',.12);
  block(k,[x,y-1.8],.75,.75,.9,seed);
  for(const dx of [-.45,.45])line(k.c,[x,y-3.4],[x+dx,y-2.4],'#c9b085',.1);
}
// Mortar trough: a shallow box of lime mortar with a hoe.
function trough(k,[x,y]){
  shadow(k.c,[x,y],1.5,.45);
  const q=[[x-1.3,y-.5],[x+.1,y-1.1],[x+1.3,y-.5],[x-.1,y+.1]];
  poly(k.c,[q[3],q[2],up(q[2],.6),up(q[3],.6)],'#6b5139');
  poly(k.c,[q[0],q[3],up(q[3],.6),up(q[0],.6)],'#7d5c3f');
  poly(k.c,q.map(p=>up(p,.55)),k.frozen?'#e3e7e6':'#d9d4c6');
  line(k.c,up([x+.2,y-.5],.6),[x+1.8,y-2.2],'#6b5139',.18);
}
function shed(k,rect,high,low,under){
  const g=k.quad(...rect),hs=[high,low,low,high],e=g.map((p,i)=>up(p,hs[i]));
  castShadow(k.c,g,high*.7);
  under();
  for(const i of [0,1,2,3].sort((a,b)=>g[a][1]-g[b][1]))line(k.c,g[i],e[i],'#4c3828',.55);
  roofFace(k.c,[e[1],e[2],e[3],e[0]],mix(e[1],e[2],.5)[0]<mix(e[0],e[3],.5)[0],k.frozen,k.lod,k.seed+40,'thatch');
}

export function makeMasonSurface(building,frozen,lod=0,seed=0){
  const L=layout(building);
  const surface=structureSurface(buildingBounds(building),c=>{
    const k={c,point:L.point,quad:L.quad,turn:L.turn,frozen,lod,seed};
    const R=[.08,.08,.56,.5],h=5.4,rise=4.4;
    castShadow(c,k.quad(...R),h+rise*.6);
    // Soft, ragged patches of trampled stone dust over the working yard.
    if(!frozen)for(let i=0;i<14;i++){
      const [x,y]=k.point(.12+hash(seed,i,630)*.8,.58+hash(seed,i,631)*.36),r=2.2+hash(seed,i,632)*2.6;
      c.save();c.globalAlpha=.22;oval(c,[x,y],r,r*.5,'#b4ab94');c.restore();
    }
    if(lod<2)spoil(k,k.point(.5,.76),seed,lod===0?40:14);
    const items=[],add=(s,t,draw)=>items.push({y:k.point(s,t)[1],draw});
    add(.32,.29,()=>gabled(c,L,{rect:R,h,rise,alongT:true,upper:lod<2?'rubble':'stone',roof:'thatch',lod,frozen,seed,openings:(i,p,lit)=>{
      const len=wallLen(p);
      if(i===2){door(c,p,.5,1/len,3.5,lod);windowOpening(c,p,.2,.4/len,2.2,1.2,lit,lod,'shutter');}
      else windowOpening(c,p,.5,.45/len,2.3,1.2,lit,lod,'shutter');
    }}));
    add(.79,.29,()=>shed(k,[.62,.08,.95,.48],4.8,3.6,()=>{
      if(lod<2){banker(k,k.point(.72,.3),seed+11);banker(k,k.point(.86,.22),seed+12);}
      else box(c,k.quad(.68,.2,.9,.38),0,1.6,k.turn,STONE_SHADE.slice(0,3));
    }));
    if(lod<2){
      add(.22,.72,()=>ashlarStack(k,k.point(.22,.72),seed+20));
      add(.78,.82,()=>roughBlocks(k,k.point(.78,.82),seed+30));
      add(.86,.6,()=>sheerlegs(k,k.point(.86,.6),seed+40));
      add(.45,.88,()=>trough(k,k.point(.45,.88)));
      if(hash(seed,0,620)>.4)add(.1,.92,()=>{const p=k.point(.1,.92);shadow(c,p,1,.4);barrel(c,p,1.3,.55);});
    }
    items.sort((a,b)=>a.y-b.y).forEach(item=>item.draw());
  },[4,2,1][lod]??1);
  return {...surface,effects:{}};
}
