import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { mix, up, poly, line, oval, shadow, layout, roofFace, gabled, door, windowOpening } from './brewing-art.js';

// Bloomery and potter's workshop. Both use the shared wall, roof, shadow and
// prop painters so they sit with the other buildings; the door is on the
// t = 1 wall (the default entrance side) and they turn with `rotation`.
// `effects.forge` marks the glowing mouth and `effects.smoke` the flue. The
// forge light is drawn over the whole sprite, so it is only set when the
// mouth is not behind something taller.
const wallLen=p=>Math.hypot(p(1,0)[0]-p(0,0)[0],p(1,0)[1]-p(0,0)[1])||1;
const CLAY=['#9a6a48','#8d6143','#a7754f'],CLAY_SHADE=['#6e4b34','#654430','#76503a'];
const TIMBER='#5b4331';

// A round tapering clay structure: radius r0 at the ground, r1 at height h.
function roundTower(k,[x,y],r0,r1,h,seed,{band=CLAY,dark=CLAY_SHADE,courses=0}={}){
  shadow(k.c,[x+.6,y],r0*1.5,r0*.55);
  const n=Math.floor(hash(seed,0,701)*band.length);
  oval(k.c,[x,y],r0,r0*.45,band[n]);
  poly(k.c,[[x-r0,y],[x+r0,y],[x+r1,y-h],[x-r1,y-h]],band[n]);
  poly(k.c,[[x,y+r0*.45],[x+r0,y],[x+r1,y-h],[x,y-h+r1*.45]],dark[n]);
  oval(k.c,[x,y-h],r1,r1*.45,band[(n+1)%band.length]);
  if(k.lod===0){
    for(let i=1;i<=courses;i++){const t=i/(courses+1),r=r0+(r1-r0)*t,z=h*t;
      line(k.c,[x-r,y-z],[x+r,y-z+.02],'#4a332455',.12);}
    // Cracks and scorching in the clay.
    for(let i=0;i<4;i++){const s=hash(seed,i,702)*2-1,z=h*(.2+hash(seed,i,703)*.6),r=r0+(r1-r0)*z/h;
      line(k.c,[x+s*r*.8,y-z],[x+s*r*.8+(hash(seed,i,704)-.5)*.5,y-z-.9],'#3e2b2066',.1);}
  }
}
// Glowing arched mouth at the foot of a kiln or furnace, facing the viewer.
function glowingMouth(k,[x,y],w,h){
  poly(k.c,[[x-w,y],[x+w,y],[x+w,y-h*.7],[x,y-h],[x-w,y-h*.7]],'#2a1e17');
  poly(k.c,[[x-w*.7,y-.05],[x+w*.7,y-.05],[x+w*.7,y-h*.55],[x,y-h*.78],[x-w*.7,y-h*.55]],'#b9532a');
  oval(k.c,[x,y-h*.3],w*.5,h*.25,'#f0a34a');
}
export function logPile(k,[x,y],n=3){
  shadow(k.c,[x+.8,y],2.4,.65);
  for(let row=0;row<n;row++)for(let i=0;i<n-row;i++){
    const q=[x+(i-(n-row-1)/2)*.95,y-row*.8];
    line(k.c,q,[q[0]+2.6,q[1]-1.3],'#6b4c31',.85);
    oval(k.c,q,.44,.4,'#c39b67');if(k.lod===0)oval(k.c,q,.18,.16,'#9c7448');
  }
}
// Heap of loose material (charcoal, ore, clay, slag).
export function heap(k,[x,y],r,h,base,top,seed,lumps,lumpColors){
  shadow(k.c,[x+.4,y],r*1.2,r*.45);
  poly(k.c,[[x-r,y],[x-r*.5,y-h*.8],[x,y-h],[x+r*.55,y-h*.75],[x+r,y],[x,y+r*.3]],base);
  poly(k.c,[[x-r*.5,y-h*.8],[x,y-h],[x+r*.55,y-h*.75],[x,y-h*.45]],top);
  if(k.lod===0)for(let i=0;i<lumps;i++){
    const a=hash(seed,i,710)*2-1,b=hash(seed,i,711);
    oval(k.c,[x+a*r*.8,y-b*h*.8],.18+hash(seed,i,712)*.2,.13,k.frozen?'#e3e7e6':lumpColors[i%lumpColors.length]);
  }
}
// A pot: bellied jar seen side-on.
function pot(k,[x,y],s,col,rim){
  poly(k.c,[[x-.32*s,y],[x+.32*s,y],[x+.55*s,y-.6*s],[x+.3*s,y-1.1*s],[x-.3*s,y-1.1*s],[x-.55*s,y-.6*s]],col);
  oval(k.c,[x,y-1.1*s],.3*s,.12*s,rim);
}
const POT_COLS=[['#a8693f','#6b3d22'],['#8f5a37','#5a3620'],['#b98a5e','#7a5333'],['#6f6a58','#454033']];
function potRow(k,[x,y],n,seed,s=1){for(let i=0;i<n;i++){const c=POT_COLS[Math.floor(hash(seed,i,720)*POT_COLS.length)];pot(k,[x+(i-(n-1)/2)*.85*s,y+(i%2)*.12],s*(.8+hash(seed,i,721)*.35),c[0],c[1]);}}
// Two-shelf drying rack of unfired greenware.
function dryingRack(k,[x,y],seed){
  shadow(k.c,[x+.4,y],2.2,.55);
  for(const dx of [-1.8,1.8])line(k.c,[x+dx,y],[x+dx,y-3],TIMBER,.3);
  for(const z of [.9,2.2]){poly(k.c,[[x-1.9,y-z],[x+1.9,y-z],[x+1.9,y-z-.18],[x-1.9,y-z-.18]],'#7d5c3f');
    if(k.lod<2)for(let i=0;i<4;i++)pot(k,[x-1.35+i*.9,y-z-.18],.62+hash(seed,i+z*10,722)*.2,'#c2a07c','#9c7b5a');}
}
// Potter's kick wheel: a timber frame with the throwing head on top.
function kickWheel(k,[x,y]){
  shadow(k.c,[x,y],1,.35);
  for(const dx of [-.6,.6])line(k.c,[x+dx,y],[x+dx,y-1.4],TIMBER,.22);
  oval(k.c,[x,y-.25],.85,.35,'#6b5139');line(k.c,[x,y-.25],[x,y-1.5],'#4c3828',.18);
  oval(k.c,[x,y-1.5],.45,.18,'#8e6c48');pot(k,[x,y-1.55],.45,'#b8916a','#94704f');
}
// Clay puddling pit: a shallow trough of wet clay.
function clayPit(k,[x,y]){
  shadow(k.c,[x,y],1.8,.5);
  oval(k.c,[x,y],1.8,.75,'#6b5139');oval(k.c,[x,y-.1],1.5,.6,k.frozen?'#d9dedc':'#8a6e57');
  if(k.lod===0)for(let i=0;i<5;i++)line(k.c,[x-1.1+i*.5,y-.25],[x-.8+i*.5,y+.15],'#6d5644',.1);
}
// Leather bellows on a frame, pointed at the furnace.
function bellows(k,[x,y],[tx,ty]){
  shadow(k.c,[x,y],1.2,.4);
  poly(k.c,[[x-1,y-1],[x+.4,y-1.6],[x+.5,y-1.1],[x-.9,y-.6]],'#5a3c26');
  poly(k.c,[[x-1,y-1],[x+.4,y-1.6],[x+.2,y-1.9],[x-.9,y-1.3]],'#7a5436');
  line(k.c,[x+.45,y-1.35],[tx,ty],'#4c3828',.25);
  for(const dx of [-.8,.3])line(k.c,[x+dx,y],[x+dx,y-.8],TIMBER,.2);
}
// Low curved wattle hurdle on stakes, arcing round the back of (s, t). Its
// segments are returned with their depth so they sort with the other items.
function windbreak(k,s,t,radius){
  // Arc round the side of the furnace that is farthest from the viewer, so
  // the hurdle never hides the glowing mouth whichever way the site turns.
  const at=a=>k.point(s+Math.cos(a)*radius,t+Math.sin(a)*radius);
  let far=0;for(let i=1;i<24;i++)if(at(i*Math.PI/12)[1]<at(far)[1])far=i*Math.PI/12;
  const pts=[];
  for(let i=0;i<=10;i++)pts.push(at(far+Math.PI*.58*(i/5-1)));
  const h=2.4,light=k.frozen?'#d8dcd9':'#8a6a45',dark=k.frozen?'#b5bbb8':'#6b4f33';
  const parts=[];
  for(let i=0;i<10;i++){
    const a=pts[i],b=pts[i+1];
    parts.push({y:Math.max(a[1],b[1]),draw:()=>{
      poly(k.c,[a,b,up(b,h),up(a,h)],(a[0]<b[0])===(a[1]<b[1])?dark:light);
      if(k.lod===0)for(let z=.3;z<h;z+=.38)line(k.c,up(a,z),up(b,z+.04),'#4f3a2660',.11);
      line(k.c,a,up(a,h+.3),TIMBER,.2);if(i===9)line(k.c,b,up(b,h+.3),TIMBER,.2);
    }});
  }
  return parts;
}

// Bloomery (4 x 4): an open-air iron works. A clay shaft furnace with a
// glowing tap arch, sheltered from the wind by a low curved wattle hurdle
// rather than a roof, with leather bellows beside it, the smith's anvil stone
// and a few finished blooms in the open. Around it: a charcoal heap, roasted
// ore, a black heap of slag, stacked firewood and scorched cindery ground.
export function makeBloomerySurface(building,frozen,lod=0,seed=0){
  const L=layout(building),effects={};
  const surface=structureSurface(buildingBounds(building),c=>{
    const k={c,point:L.point,quad:L.quad,turn:L.turn,frozen,lod,seed};
    for(let i=0;i<10;i++){const [x,y]=k.point(.25+hash(seed,i,730)*.55,.3+hash(seed,i,731)*.55),r=1.8+hash(seed,i,732)*2;
      c.save();c.globalAlpha=frozen?.12:.2;oval(c,[x,y],r,r*.5,'#3d342c');c.restore();}
    const items=[],add=(s,t,draw)=>items.push({y:k.point(s,t)[1],draw});
    const F=[.5,.42];
    for(const part of windbreak(k,...F,.3))items.push(part);
    add(...F,()=>{
      const p=k.point(...F);
      roundTower(k,p,2.3,1.25,7.2,seed+1,{courses:5});
      glowingMouth(k,[p[0],p[1]+.75],.7,1.6);
      effects.forge=[p[0],p[1]-.1];
      effects.smoke=[p[0],p[1]-7.3];
      if(!frozen&&lod<2)oval(c,[p[0],p[1]-7.35],.55,.22,'#e07b2c');
    });
    if(lod<2){
      add(.32,.62,()=>{const fur=k.point(...F);bellows(k,k.point(.32,.62),[fur[0]-1.2,fur[1]-1]);});
      add(.66,.7,()=>{
        const a=k.point(.66,.7);shadow(c,a,1,.35);
        poly(c,[[a[0]-.8,a[1]],[a[0]+.8,a[1]],[a[0]+.7,a[1]-1.2],[a[0]-.7,a[1]-1.2]],'#6f6a5e');
        oval(c,[a[0],a[1]-1.2],.72,.3,'#8b8576');
        for(const [dx,dy] of [[1.3,.3],[1.8,.1],[1.55,.55]])oval(c,[a[0]+dx,a[1]+dy-.25],.35,.25,'#4a4643');
      });
      add(.1,.18,()=>heap(k,k.point(.1,.18),2.2,1.6,'#2b2826','#3d3935',seed+3,22,['#1c1a19','#4a4540']));
      add(.9,.2,()=>heap(k,k.point(.9,.2),1.7,1.2,'#7a4a33','#965c3e',seed+4,16,['#5e3524','#a86a48','#6a4a3a']));
      add(.22,.88,()=>heap(k,k.point(.22,.88),1.8,.9,'#2e2a2d','#47404a',seed+5,18,['#1d1b21','#5b5466','#3a3640']));
      add(.86,.88,()=>logPile(k,k.point(.86,.88),3));
    }
    items.sort((a,b)=>a.y-b.y).forEach(item=>item.draw());
  },[4,2,1][lod]??1);
  return {...surface,effects};
}

// Potter's workshop (4 x 5): a timber-framed daub workshop under thatch set
// across the back-right of the plot with its ridge running the other way to
// the mason's, the kick wheel under a pentice (a narrow roof along the front
// wall) rather than a side lean-to, and the domed clay kiln standing forward
// on the left. Drying racks of greenware, rows of fired pots, a clay pit and
// kiln wood fill the yard.
export function makePottersSurface(building,frozen,lod=0,seed=0){
  const L=layout(building),effects={};
  const surface=structureSurface(buildingBounds(building),c=>{
    const k={c,point:L.point,quad:L.quad,turn:L.turn,frozen,lod,seed};
    const R=[.36,.06,.94,.4],h=4.8,rise=4.4;
    castShadow(c,k.quad(...R),h+rise*.6);
    if(!frozen)for(let i=0;i<10;i++){const [x,y]=k.point(.08+hash(seed,i,740)*.84,.45+hash(seed,i,741)*.5),r=1.8+hash(seed,i,742)*2.2;
      c.save();c.globalAlpha=.18;oval(c,[x,y],r,r*.5,'#8a6248');c.restore();}
    const items=[],add=(s,t,draw)=>items.push({y:k.point(s,t)[1],draw});
    add(.65,.23,()=>gabled(c,L,{rect:R,h,rise,alongT:false,upper:'studs',roof:'thatch',lod,frozen,seed,openings:(i,p,lit)=>{
      const len=wallLen(p);
      if(i===2){door(c,p,.2,.9/len,3.3,lod);windowOpening(c,p,.82,.5/len,2.2,1.2,lit,lod,'shutter');}
      else windowOpening(c,p,.5,.45/len,2.2,1.2,lit,lod,'shutter');
    }}));
    // Pentice: a short thatched roof on two posts along the front wall,
    // sheltering the wheel.
    add(.6,.46,()=>{
      const back=[k.point(.44,R[3]),k.point(.76,R[3])].map(p=>up(p,3.6));
      const feet=[k.point(.44,.54),k.point(.76,.54)],front=feet.map(p=>up(p,2.7));
      if(lod<2){kickWheel(k,k.point(.56,.47));potRow(k,k.point(.68,.48),2,seed+6,.6);}
      for(const p of feet)line(c,p,up(p,2.7),'#4c3828',.45);
      roofFace(c,[front[0],front[1],back[1],back[0]],true,frozen,lod,seed+44,'thatch');
    });
    add(.18,.52,()=>{
      const p=k.point(.18,.52);
      roundTower(k,p,2.4,1.7,3.2,seed+2,{courses:2});
      c.beginPath();c.ellipse(p[0],p[1]-3.2,1.7,1.9,0,Math.PI,2*Math.PI);c.fillStyle=frozen?'#dde3e2':CLAY[1];c.fill();
      c.beginPath();c.ellipse(p[0],p[1]-3.2,1.7,1.9,0,1.5*Math.PI,2*Math.PI);c.fillStyle=frozen?'#bfc8c8':CLAY_SHADE[1];c.fill();
      oval(c,[p[0],p[1]-5.05],.4,.18,'#2a1e17');
      glowingMouth(k,[p[0]-.3,p[1]+.9],.6,1.3);
      if(p[1]>=k.point(.65,.23)[1])effects.forge=[p[0]-.3,p[1]+.5];
      effects.smoke=[p[0],p[1]-5.1];
    });
    if(lod<2){
      add(.14,.16,()=>logPile(k,k.point(.14,.16),3));
      add(.46,.74,()=>dryingRack(k,k.point(.46,.74),seed+7));
      add(.8,.7,()=>dryingRack(k,k.point(.8,.7),seed+17));
      add(.2,.88,()=>{const p=k.point(.2,.88);shadow(c,p,2,.5);potRow(k,p,4,seed+8);potRow(k,[p[0]+.4,p[1]+.6],3,seed+9,.85);});
      add(.86,.92,()=>clayPit(k,k.point(.86,.92)));
    }
    items.sort((a,b)=>a.y-b.y).forEach(item=>item.draw());
  },[4,2,1][lod]??1);
  return {...surface,effects};
}
