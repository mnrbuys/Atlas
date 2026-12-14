import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { roughWall } from './rough-timber.js';
import { mix, up, poly, line, oval, shadow, layout, gabled, door, windowOpening, barrel } from './brewing-art.js';

// Fishery (4 x 5): a fisherman's boarded hut under thatch set on the landward
// half of the plot, with its door on the landward wall (t = 0). Behind it, on
// the water side (t = 1), a gutting bench and creels lead out to a timber jetty
// on piles that runs past the plot edge over the water, with a rowing boat
// moored alongside. Nets hang on poles, fish dry on a rack, and there are salt
// barrels and an upturned boat. The local frame is always turned so t = 1
// faces the detected water, whatever rotation the player chose.
const wallLen=p=>Math.hypot(p(1,0)[0]-p(0,0)[0],p(1,0)[1]-p(0,0)[1])||1;
const TIMBER='#5b4331',DECK='#9a7650',DECK_SHADE='#7a5b3c';

export function fisheryTurn(building){
  const edge=building.waterEdge;
  return Number.isInteger(edge)&&edge>=0&&edge<4?(edge-2)&3:(building.rotation??0)&3;
}

// Ring of local points tracing an ellipse centred on (s,t).
const ring=(k,s,t,rs,rt,z,n=14)=>Array.from({length:n},(_,i)=>{const a=i/n*Math.PI*2;return up(k.point(s+Math.cos(a)*rs,t+Math.sin(a)*rt),z);});

function jetty(k,S0,S1,T0,T1){
  const {c,lod,frozen}=k,z=.7;
  // Piles first (the far ones are hidden by the deck), then the deck planks.
  const piles=[];for(const t of [T0+.12,(T0+T1)/2+.08,T1])for(const s of [S0+.01,S1-.01])piles.push(k.point(s,t));
  piles.sort((a,b)=>a[1]-b[1]);
  for(const p of piles){line(c,up(p,-.9),up(p,z),'#3e2f22',.42);if(lod===0&&!frozen)oval(c,up(p,-.9),.55,.18,'#c8d6d455');}
  const g=k.quad(S0,T0,S1,T1).map(p=>up(p,z));
  poly(c,g,frozen?'#dfe6e6':DECK);
  if(lod<2&&!frozen){const n=Math.round((T1-T0)*34);for(let i=1;i<n;i++){const f=i/n;line(c,mix(g[0],g[3],f),mix(g[1],g[2],f),'#5d4430',.12);}}
  // Edge boards give the deck some thickness.
  for(const [a,b] of [[3,2],[1,2]])poly(c,[g[a],g[b],up(g[b],-.28),up(g[a],-.28)],frozen?'#b9c3c3':DECK_SHADE);
  // Mooring post with a coil of rope at the far end.
  const m=k.point(S1-.01,T1-.02);line(c,up(m,z),up(m,z+1.1),TIMBER,.3);
  if(lod<2)oval(c,up(m,z+.15),.32,.14,'#b49a70');
}
function boat(k,s,t){
  const {c,lod,frozen}=k;
  const hull=ring(k,s,t,.07,.03,-.05),rim=ring(k,s,t,.075,.034,.45),inner=ring(k,s,t,.06,.024,.3);
  if(!frozen&&lod===0)poly(c,ring(k,s,t,.09,.045,-.12),'#2f4a5255');
  poly(c,hull,'#5e4632');poly(c,rim,'#7a5b3c');poly(c,inner,frozen?'#d6dddd':'#3e2f22');
  if(lod<2){line(c,up(k.point(s-.015,t-.03),.45),up(k.point(s-.015,t+.03),.45),'#8a6a48',.2);
    line(c,up(k.point(s+.02,t),.5),up(k.point(s-.05,t+.08),.9),'#8a6a48',.14);}
}
function upturnedBoat(k,s,t){
  const {c}=k,base=ring(k,s,t,.08,.035,0),keel=ring(k,s,t,.07,.012,.7);
  shadow(c,k.point(s,t),2.2,.55);
  poly(c,base,'#5e4632');poly(c,keel,'#7a5b3c');
}
function netPoles(k,s,t0,t1){
  const {c,lod}=k,a=k.point(s,t0),b=k.point(s,t1),h=3.1;
  for(const p of [a,b])line(c,p,up(p,h+.2),TIMBER,.3);
  line(c,up(a,h),up(b,h),'#6b4c31',.22);
  const n=lod===0?8:4;
  for(let i=0;i<=n;i++){const q=up(mix(a,b,i/n),h);line(c,q,up(q,-1.9+Math.sin(i)*.2),'#5e5848aa',.08);}
  if(lod===0)for(let z=.5;z<1.9;z+=.4)line(c,up(a,h-z),up(b,h-z),'#5e584899',.07);
}
function fishRack(k,[x,y]){
  const {c,lod}=k,w=1.3,h=2.5;
  shadow(c,[x,y],w*.9,.35);
  line(c,[x-w,y],[x-w,y-h],TIMBER,.36);line(c,[x+w,y-w*.5],[x+w,y-w*.5-h],TIMBER,.36);
  line(c,[x-w,y-h],[x+w,y-w*.5-h],'#6b4c31',.3);
  const n=lod===0?6:3;for(let i=0;i<n;i++){const q=mix([x-w,y-h],[x+w,y-w*.5-h],(i+.5)/n);
    for(let j=0;j<2;j++){const f=up(q,-.5-j*.55);line(c,up(f,.35),f,'#3e2f22',.08);oval(c,f,.12,.3,i%2?'#9aa3a0':'#b9b4a0');}}
}
function creels(k,[x,y]){
  const {c}=k;shadow(c,[x,y],1.3,.38);
  for(const dx of [-.6,.6]){poly(c,[[x+dx-.5,y-1.1],[x+dx+.5,y-1.1],[x+dx+.35,y],[x+dx-.35,y]],'#9b7643');oval(c,[x+dx,y-1.1],.5,.2,'#6e5132');}
}
function guttingBench(k,s,t){
  const {c,lod,frozen}=k,g=k.quad(s-.08,t-.025,s+.08,t+.025),top=g.map(p=>up(p,1));
  shadow(c,mix(g[0],g[2],.5),1.6,.5);
  for(const i of [0,1,2,3])line(c,g[i],up(g[i],1),TIMBER,.18);
  poly(c,top,frozen?'#e4e8e7':'#8e6c48');
  if(lod<2&&!frozen)for(let i=0;i<3;i++){const m=mix(mix(top[0],top[1],.25+i*.25),mix(top[3],top[2],.25+i*.25),.5);oval(c,m,.32,.1,'#a9b2b0');}
}

export function makeFisherySurface(building,frozen,lod=0,seed=0){
  const L=layout({...building,rotation:fisheryTurn(building)});
  const surface=structureSurface(buildingBounds(building),c=>{
    const k={c,point:L.point,quad:L.quad,turn:L.turn,frozen,lod,seed};
    const R=[.14,.08,.72,.5],h=4.6,rise=4;
    castShadow(c,k.quad(...R),h+rise*.6);
    // Trodden, wet ground between the hut and the water.
    if(!frozen)for(let i=0;i<8;i++){const [x,y]=k.point(.2+hash(seed,i,760)*.6,.55+hash(seed,i,761)*.35),r=1.4+hash(seed,i,762)*1.8;
      c.save();c.globalAlpha=.2;oval(c,[x,y],r,r*.5,'#6e5c47');c.restore();}
    const items=[],add=(s,t,draw)=>items.push({y:k.point(s,t)[1],draw});
    add(.43,.29,()=>gabled(c,L,{rect:R,h,rise,alongT:false,roof:'thatch',lod,frozen,seed,paintUpper:roughWall,openings:(i,p,lit)=>{
      const len=wallLen(p);
      // Door on the landward wall only; the water side has a small window.
      if(i===0){door(c,p,.5,1/len,3.2,lod);windowOpening(c,p,.18,.5/len,2.2,1,lit,lod,'shutter');}
      else windowOpening(c,p,.5,.5/len,2.2,1,lit,lod,'shutter');
    }}));
    add(.5,.85,()=>jetty(k,.42,.58,.6,1.14));
    add(.72,1.05,()=>boat(k,.72,1.05));
    if(lod<2){
      add(.3,.66,()=>guttingBench(k,.3,.66));
      add(.66,.68,()=>creels(k,k.point(.66,.68)));
      add(.9,.4,()=>netPoles(k,.9,.18,.62));
      add(.1,.62,()=>fishRack(k,k.point(.1,.62)));
      add(.2,.84,()=>{const p=k.point(.2,.84);barrel(c,p,1.3,.55);oval(c,[p[0],p[1]-1.32],.42,.17,frozen?'#e9eeee':'#ece8dc');barrel(c,[p[0]+1.1,p[1]+.3],1.2,.5);});
      if(hash(seed,0,770)>.4)add(.86,.86,()=>upturnedBoat(k,.86,.86));
    }
    items.sort((a,b)=>a.y-b.y).forEach(item=>item.draw());
  },[4,2,1][lod]??1);
  return {...surface,effects:{}};
}
