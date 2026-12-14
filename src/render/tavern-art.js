import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { paintFieldstone } from './fieldstone.js';
import { mix, up, poly, line, oval, shadow, layout, gabled, door, windowOpening, barrel } from './brewing-art.js';
import { tileFace, ridgeTiles } from './market-hall-art.js';

// Tavern (5 x 5): a two-storey inn set across the back of the plot, with a
// rough fieldstone ground floor, a jettied timber-framed upper storey of dark
// oak over limewashed daub, a steep, weathered clay-tiled roof and a big stone chimney.
// Its signs of trade are unmistakable: an ale-stake (a pole with a green bush)
// and a painted hanging sign over the door, barrels stacked by the wall and a
// bench under the windows. The front is a beer garden enclosed by a low
// post-and-rail fence with a gateway on the entrance side, set with trestle
// tables, benches, stools and tankards. Door on the t = 1 wall.
const wallLen=p=>Math.hypot(p(1,0)[0]-p(0,0)[0],p(1,0)[1]-p(0,0)[1])||1;
const visible=(i,turn)=>{const f=(i+turn)&3;return f===1||f===2;};
const OAK='#46331f',OAK_SHADE='#36281b',PLASTER=['#dccfb2','#d3c6a8','#e0d5bb'],PLASTER_SHADE=['#a99e86','#a1967e','#ada28b'];
const WOOD='#7d5c3f',WOOD_TOP='#9c7a52',WOOD_DARK='#5b4331';

// Upper storey: box framing with close studs and a pair of braces per wall.
function framedStorey(c,p,{base,h,rise,lod,seed,lit,len}){
  const pl=lit?PLASTER:PLASTER_SHADE,oak=lit?OAK:OAK_SHADE,bays=Math.max(3,Math.round(len/2.4));
  for(let b=0;b<bays;b++){const s0=b/bays,s1=(b+1)/bays;poly(c,[p(s0,base),p(s1,base),p(s1,h),p(s0,h)],pl[Math.floor(hash(seed,b,51)*3)]);}
  if(rise>0)poly(c,[p(0,h),p(1,h),p(.5,h+rise)],pl[0]);
  for(let b=0;b<=bays;b++){const s=Math.min(.985,Math.max(.015,b/bays));line(c,p(s,base),p(s,h),oak,b%bays?.45:.7);}
  if(lod<2)for(let b=0;b<bays;b++){const s=(b+.5)/bays;line(c,p(s,base+.15),p(s,h-.15),oak,.3);}
  if(lod<2){line(c,p(.02,h-.2),p(.5/bays,base+.3),oak,.4);line(c,p(.98,h-.2),p(1-.5/bays,base+.3),oak,.4);}
  if(rise>0){line(c,p(.5,h),p(.5,h+rise-.3),oak,.5);if(lod<2){line(c,p(.5,h+rise*.3),p(.25,h+rise*.5-.2),oak,.35);line(c,p(.5,h+rise*.3),p(.75,h+rise*.5-.2),oak,.35);}}
  // Jetty: a heavy bressumer beam where the upper floor oversails the stone.
  line(c,p(0,base),p(1,base),oak,.95);line(c,p(0,h-.1),p(1,h-.1),oak,.6);
  if(lod===0)for(let b=0;b<bays*2;b++){const s=(b+.5)/(bays*2);line(c,p(s,base-.05),p(s,base-.4),oak,.28);}
}
function chimney(k,g,h){
  const top=g.map(p=>up(p,h));
  for(let i=0;i<4;i++){
    if(!visible(i,k.turn))continue;
    const j=(i+1)&3,lit=((i+k.turn)&3)===2,p=(s,z)=>up(mix(g[i],g[j],s),z);
    poly(k.c,[g[i],g[j],top[j],top[i]],lit?'#857b6b':'#625a4e');
    paintFieldstone(k.c,p,h,0,k.seed+60+i,lit?1.06:.78,k.lod);
  }
  poly(k.c,top,'#4f483f');
  const mid=mix(mix(top[0],top[1],.5),mix(top[3],top[2],.5),.5);
  oval(k.c,mid,.5,.22,'#1f1a16');
  return mid;
}
// Low post-and-rail fence between two ground points.
function fenceRun(k,a,b,seed){
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.max(1,Math.round(len/2.2)),h=1.15;
  const rail=k.frozen?'#c9c6bd':WOOD,post=k.frozen?'#a9a59a':WOOD_DARK;
  for(const z of [.5,1])line(k.c,up(a,z),up(b,z),rail,.22);
  if(k.frozen)line(k.c,up(a,h+.02),up(b,h+.02),'#eef2f2',.18);
  for(let i=0;i<=n;i++){const q=mix(a,b,i/n),lean=(hash(seed,i,61)-.5)*.15;line(k.c,q,[q[0]+lean,q[1]-h-hash(seed,i,62)*.15],post,.3);}
}
// Trestle table with benches either side, in ground space so it turns with
// the plot. (s, t) is the centre; the table runs along s.
function tableSet(k,s,t,seed){
  const len=.13,wid=.035,q=(a,b,c2,d)=>k.quad(s+a,t+b,s+c2,t+d);
  const g=q(-len,-wid,len,wid),top=g.map(p=>up(p,1.05));
  shadow(k.c,mix(g[0],g[2],.5),2.2,.7);
  // Benches.
  for(const side of [-1,1]){
    const bg=q(-len*.9,side*wid*2.4-.012,len*.9,side*wid*2.4+.012),bt=bg.map(p=>up(p,.55));
    for(const p of [mix(bg[0],bg[3],.5),mix(bg[1],bg[2],.5)])line(k.c,p,up(p,.55),WOOD_DARK,.22);
    poly(k.c,bt,k.frozen?'#e7ebea':WOOD);
  }
  // Trestle legs and top.
  for(const f of [.15,.85]){const a=mix(g[0],g[1],f),b=mix(g[3],g[2],f);line(k.c,a,up(b,1.05),WOOD_DARK,.22);line(k.c,b,up(a,1.05),WOOD_DARK,.22);}
  poly(k.c,top,k.frozen?'#eef2f2':WOOD_TOP);
  if(k.lod===0)line(k.c,mix(top[0],top[3],.5),mix(top[1],top[2],.5),'#6b4c3166',.08);
  // Tankards, a jug and a trencher.
  if(k.lod<2&&!k.frozen)for(let i=0;i<4;i++){
    const f=.18+i*.21,side=hash(seed,i,63)>.5?.3:.7,m=mix(mix(top[0],top[1],f),mix(top[3],top[2],f),side);
    if(hash(seed,i,64)>.25){poly(k.c,[[m[0]-.17,m[1]],[m[0]+.17,m[1]],[m[0]+.17,m[1]-.42],[m[0]-.17,m[1]-.42]],i%2?'#7a5a3a':'#8d8a83');oval(k.c,[m[0],m[1]-.42],.17,.07,'#e9dcc0');}
    else oval(k.c,m,.32,.13,'#a07a4f');
  }
}
function stool(k,s,t){
  const p=k.point(s,t);shadow(k.c,p,.45,.18);
  for(const dx of [-.22,.22])line(k.c,[p[0]+dx,p[1]],[p[0]+dx*.6,p[1]-.6],WOOD_DARK,.14);
  oval(k.c,[p[0],p[1]-.62],.34,.15,k.frozen?'#e7ebea':WOOD);
}

export function makeTavernSurface(building,frozen,lod=0,seed=0){
  const L=layout(building),effects={};
  const surface=structureSurface(buildingBounds(building),c=>{
    const k={c,point:L.point,quad:L.quad,turn:L.turn,frozen,lod,seed};
    const R=[.08,.06,.92,.46],stone=3.3,h=8,rise=5;
    castShadow(c,k.quad(...R),h+rise*.6);
    // Trodden courtyard: packed earth and straw over the grass.
    if(!frozen)for(let i=0;i<12;i++){const [x,y]=k.point(.12+hash(seed,i,70)*.76,.56+hash(seed,i,71)*.36),r=2+hash(seed,i,72)*2.4;
      c.save();c.globalAlpha=.2;oval(c,[x,y],r,r*.5,'#8f7a57');c.restore();}
    const items=[],add=(s,t,draw)=>items.push({y:k.point(s,t)[1],draw});
    const centre=k.point(.5,.26);
    add(.5,.26,()=>{gabled(c,L,{rect:R,h,rise,alongT:false,roof:'tile',lod,frozen,seed,
      paintUpper:(c,p,{rise,lod,seed,lit})=>{
        poly(c,[p(0,0),p(1,0),p(1,stone),p(0,stone)],lit?'#857b6b':'#625a4e');
        paintFieldstone(c,p,stone,0,seed,lit?1.08:.8,lod);
        framedStorey(c,p,{base:stone,h,rise,lod,seed:seed+20,lit,len:wallLen(p)});
      },
      openings:(i,p,lit)=>{
        const len=wallLen(p);
        const glazed=(s,z,w,hh)=>{windowOpening(c,p,s,w/len,z,hh,lit,lod,'shutter');
          // Warm firelight behind the lower windows.
          if(!frozen&&z<stone)poly(c,[p(s-w*.7/len,z+.2),p(s+w*.7/len,z+.2),p(s+w*.7/len,z+hh-.2),p(s-w*.7/len,z+hh-.2)],'#c98a3e');};
        if(i===2){
          door(c,p,.5,1/len,3.1,lod);
          for(const s of [.2,.8])glazed(s,1,.7,1.6);
          for(const s of [.18,.5,.82])windowOpening(c,p,s,.55/len,4.6,1.6,lit,lod,'shutter');
          // Painted sign hanging from an iron bracket, and the ale-stake.
          const m=p(.5,0),dx=m[0]-centre[0],dy=m[1]-centre[1],l=Math.hypot(dx,dy)||1,o=[dx/l,dy/l];
          const sb=p(.32,3.9),st=[sb[0]+o[0]*1.6,sb[1]+o[1]*1.6];
          line(c,sb,st,'#2f2a26',.2);line(c,up(sb,.6),st,'#2f2a26',.12);
          for(const dxs of [-.35,.35])line(c,[st[0]+dxs,st[1]],[st[0]+dxs,st[1]+.5],'#2f2a26',.08);
          poly(c,[[st[0]-.55,st[1]+.5],[st[0]+.55,st[1]+.5],[st[0]+.55,st[1]+1.7],[st[0]-.55,st[1]+1.7]],'#7a2f24');
          if(lod<2){poly(c,[[st[0]-.4,st[1]+.65],[st[0]+.4,st[1]+.65],[st[0]+.4,st[1]+1.55],[st[0]-.4,st[1]+1.55]],'#9b3a2b');oval(c,[st[0],st[1]+1.1],.22,.3,'#d9b35a');}
          const ab=p(.68,4.4),at=[ab[0]+o[0]*2.6,ab[1]+o[1]*2.6-.5];
          line(c,ab,at,WOOD_DARK,.28);
          if(lod<2){oval(c,[at[0],at[1]+.15],.6,.5,frozen?'#cfd6d0':'#4f6b33');oval(c,[at[0]+.2,at[1]],.38,.32,frozen?'#e6ebe8':'#6a8a43');}
          else oval(c,at,.5,.4,'#4f6b33');
        }else{
          glazed(.5,1,.6,1.5);
          windowOpening(c,p,.5,.5/len,4.6,1.5,lit,lod,'shutter');
        }
      }});
      // Old, weathered clay tiles (shared with the market hall): uneven
      // courses, a slight sag, mixed colours, slipped tiles, lichen and moss.
      const g=L.quad(...R),e=g.map(q=>up(q,h));
      const ridge=[up(mix(e[0],e[3],.5),rise),up(mix(e[1],e[2],.5),rise)];
      const faces=[[e[0],e[1],ridge[1],ridge[0]],[e[3],e[2],ridge[1],ridge[0]]].sort((x,y)=>(x[0][1]+x[1][1])-(y[0][1]+y[1][1]));
      const ats=faces.map((f,n)=>tileFace(k,f,mix(f[0],f[1],.5)[0]<mix(f[3],f[2],.5)[0],seed+500+n*50));
      ridgeTiles(k,ats[0],ats[1]);
    });
    add(.84,.12,()=>{effects.smoke=chimney(k,k.quad(.8,.04,.9,.12),h+rise+1.6);});
    // Barrels and a bench against the front wall.
    if(lod<2){
      add(.12,.5,()=>{const p=k.point(.12,.5);shadow(c,p,1.4,.45);barrel(c,p,1.4,.6);barrel(c,[p[0]+1.15,p[1]+.35],1.3,.56);barrel(c,up([p[0]+.55,p[1]+.05],1.35),1.2,.52);});
      add(.82,.5,()=>{const g=k.quad(.72,.485,.9,.51),t=g.map(q=>up(q,.55));for(const q of [mix(g[0],g[3],.5),mix(g[1],g[2],.5)])line(c,q,up(q,.55),WOOD_DARK,.22);poly(c,t,frozen?'#e7ebea':WOOD);});
    }
    // Courtyard fence with a gateway on the entrance side.
    const F=[[.05,.52],[.05,.96],[.4,.96]],G=[[.6,.96],[.95,.96],[.95,.52]];
    for(const run of [F,G])for(let i=0;i<run.length-1;i++){
      const a=run[i],b=run[i+1],pa=k.point(...a),pb=k.point(...b);
      items.push({y:Math.max(pa[1],pb[1])-.01,draw:()=>fenceRun(k,pa,pb,seed+i*7+run[0][0]*100)});
    }
    // Gateposts.
    for(const s of [.4,.6])add(s,.96,()=>{const p=k.point(s,.96);line(c,p,up(p,1.6),WOOD_DARK,.4);oval(c,up(p,1.65),.22,.1,WOOD_TOP);});
    // Tables, benches and stools in the courtyard.
    const tables=[[.24,.66],[.76,.66],[.25,.84],[.75,.84]];
    for(const [n,[s,t]] of tables.entries()){
      if(lod>=2&&n>1)continue;
      add(s,t,()=>tableSet(k,s,t,seed+n*11));
    }
    if(lod<2)for(const [s,t] of [[.42,.62],[.58,.78],[.12,.76],[.88,.76]])if(hash(seed,s*100,65)>.3)add(s,t,()=>stool(k,s,t));
    items.sort((a,b)=>a.y-b.y).forEach(item=>item.draw());
  },[4,2,1][lod]??1);
  return {...surface,effects};
}
