import { hash } from '../math.js';
import { Road } from '../world/roads.js';
import { DEFAULT_STALL_CANOPY } from '../world/market-stall.js';
import { roadSurfacePattern } from './road-material.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { mix, up, poly, line, oval, shadow, layout, box, roofFace, walls, door, windowOpening, leanTo, sackPile, barrel, basket } from './brewing-art.js';
import { weatheredGabled } from './roof-weathering.js';
import { roughWall } from './rough-timber.js';

// Trades, industry, storage and the tavern. Every building shares the same
// kit as the farm buildings: timber, plaster or rubble walls from `walls`,
// thatch or shingled roofs from `roofFace`, cast shadows, and seeded yard props.
// Local frame: s runs along the catalog width, t along its depth; the t = 1
// wall (edge 2) is the street front.

const visible=(i,turn)=>{const f=(i+turn)&3;return f===1||f===2;};
const wallLen=p=>Math.hypot(p(1,0)[0]-p(0,0)[0],p(1,0)[1]-p(0,0)[1])||1;
const diamond=([x,y],w,d)=>[[x,y-d],[x+w,y],[x,y+d],[x-w,y]];
const TIMBER='#5b4331',DARK='#3e2f22';

// ---------- structures ----------

function hall(k,o){
  const {rect:[l,t,r,b],h,rise,alongT,base=0,grow=0}=o;
  const g=k.quad(l-grow,t-grow,r+grow,b+grow).map(p=>up(p,base)),e=g.map(p=>up(p,h));
  const ridge=alongT?[up(mix(e[0],e[1],.5),rise),up(mix(e[3],e[2],.5),rise)]:[up(mix(e[0],e[3],.5),rise),up(mix(e[1],e[2],.5),rise)];
  const gables=alongT?[0,2]:[1,3];
  const ridgeFor=i=>alongT?ridge[i===0?0:1]:ridge[i===1?1:0];
  walls(k.c,{h,rise,plinth:o.plinth||0,upper:o.upper||'plaster',paintUpper:o.paintUpper,openings:o.openings,g,e,gables,ridgeFor,turn:k.turn,lod:k.lod,seed:k.seed+(o.salt||0)});
  if(o.noRoof)return {g,e,ridge};
  const faces=alongT?[[e[0],e[3],ridge[1],ridge[0]],[e[1],e[2],ridge[1],ridge[0]]]:[[e[0],e[1],ridge[1],ridge[0]],[e[3],e[2],ridge[1],ridge[0]]];
  faces.sort((a,b)=>(a[0][1]+a[1][1])-(b[0][1]+b[1][1]));
  for(const [n,f] of faces.entries())roofFace(k.c,f,mix(f[0],f[1],.5)[0]<mix(f[3],f[2],.5)[0],k.frozen,k.lod,k.seed+(o.salt||0)+n,o.roof||'thatch',k.seed);
  line(k.c,...ridge,k.frozen?'#e8eded':o.roof==='shingles'?'#534435':'#b29b6c',.55);
  return {g,e,ridge};
}
function hipRoof(k,e,cen,rise,kind='thatch',over=1.14,salt=0){
  const eave=e.map(p=>[cen[0]+(p[0]-cen[0])*over,cen[1]+(p[1]-cen[1])*over+.35]);
  const peak=up(cen,rise);
  const order=[0,1,2,3].sort((a,b)=>mix(eave[a],eave[(a+1)&3],.5)[1]-mix(eave[b],eave[(b+1)&3],.5)[1]);
  for(const i of order){const j=(i+1)&3;roofFace(k.c,[eave[i],eave[j],peak,peak],mix(eave[i],eave[j],.5)[0]<peak[0],k.frozen,k.lod,k.seed+salt+i,kind,k.seed);}
  return peak;
}
// Open-sided shelter: corner posts, optional contents, single-pitch roof.
function shed(k,rect,high,low,{roof='thatch',under,salt=40,shadowH}={}){
  const g=k.quad(...rect),hs=[high,low,low,high],e=g.map((p,i)=>up(p,hs[i]));
  castShadow(k.c,g,shadowH??high*.7);
  under?.();
  for(const i of [0,1,2,3].sort((a,b)=>g[a][1]-g[b][1]))line(k.c,g[i],e[i],'#4c3828',.55);
  roofFace(k.c,[e[1],e[2],e[3],e[0]],mix(e[1],e[2],.5)[0]<mix(e[0],e[3],.5)[0],k.frozen,k.lod,k.seed+salt,roof);
  return e;
}
function chimney(k,s,t,base,h,w=.045){
  const g=k.quad(s-w,t-w,s+w,t+w);
  box(k.c,g,base,h,k.turn,['#6f6858','#968b78',k.frozen?'#dfe5e4':'#7d766a']);
  if(k.lod<2)for(let z=base+.8;z<base+h-.2;z+=.8)for(let i=0;i<4;i++)if(visible(i,k.turn))line(k.c,up(g[i],z),up(g[(i+1)&3],z),'#4f4a4080',.14);
  const top=up(k.point(s,t),base+h);
  oval(k.c,top,.32,.15,'#2b2622');
  return top;
}
// Louvred smoke turret on a ridge: a small timber box with a shingled cap.
function louvre(k,s,t,z,salt=60){
  const g=k.quad(s-.035,t-.035,s+.035,t+.035),e=box(k.c,g,z,1.5,k.turn,['#6a5139','#8e6c48','#7b5d3f']);
  if(k.lod<2)for(let i=0;i<4;i++)if(visible(i,k.turn))for(const f of [.35,.7])line(k.c,up(g[i],z+1.5*f),up(g[(i+1)&3],z+1.5*f),'#2f251e',.16);
  const cen=up(k.point(s,t),z+1.5);
  return hipRoof(k,e,cen,1.6,'shingles',1.35,salt);
}
function pit(k,rect,inner,rim='#5b4331'){
  const g=k.quad(...rect),[l,t,r,b]=rect,dx=(r-l)*.12,dy=(b-t)*.12;
  poly(k.c,g,rim);
  poly(k.c,k.quad(l+dx,t+dy,r-dx,b-dy),inner);
  if(k.lod===0)line(k.c,k.point(l+dx,b-dy),k.point(r-dx,b-dy),'#ffffff22',.2);
}
function mound(c,[x,y],rx,h,top,side,seed,lod,fleck){
  shadow(c,[x+rx*.25,y+.2],rx*1.05,rx*.34);
  c.beginPath();c.ellipse(x,y,rx,rx*.42,0,0,Math.PI);c.ellipse(x,y,rx,h,0,Math.PI,Math.PI*2);c.closePath();c.fillStyle=side;c.fill();
  c.beginPath();c.ellipse(x-rx*.18,y-h*.55,rx*.62,h*.42,0,0,Math.PI*2);c.fillStyle=top;c.fill();
  if(lod<2&&fleck)for(let i=0;i<(lod===0?16:7);i++){
    const a=hash(seed,i,701)*Math.PI,r=Math.sqrt(hash(seed,i,702))*.85;
    oval(c,[x+Math.cos(a)*rx*r*(hash(seed,i,703)>.5?1:-1),y-Math.sin(a)*h*r*.9],.22,.15,fleck);
  }
}
function hurdle(c,a,b,h,lod){
  poly(c,[a,b,up(b,h),up(a,h)],'#8a6a42');
  if(lod<2)for(let z=.25;z<h;z+=.3)line(c,up(a,z),up(b,z),'#5d4630',.14);
  for(const f of [0,.33,.66,1])line(c,up(mix(a,b,f),-.1),up(mix(a,b,f),h+.25),'#4c3828',.24);
}
function doorMud(k,s,t){for(const [n,d] of [0,.04,.08].entries())oval(k.c,k.point(s,t+d),1.2-n*.25,.45,'#7c5c4470');}
function paintGravelPatches({c,point,seed}, patches) {
  const material=roadSurfacePattern(c,Road.GRAVEL);
  c.save();
  // Concentrate wear around doors, tools and stockpiles. The gaps show the
  // local ground, including terrain texture and seasonal colour.
  for(const [i,[s,t,width,depth]] of patches.entries()){
    const turn=hash(seed,i,817)*Math.PI*2;
    const rim=Array.from({length:14},(_,j)=>{
      const angle=turn+j*Math.PI*2/14;
      const r=.76+hash(seed,i*14+j,818)*.24;
      return [Math.cos(angle)*width*r,Math.sin(angle)*depth*r];
    });
    for(const [scale,alpha] of [[1,.22],[.92,.48],[.81,1]]){
      const outline=rim.map(([x,y])=>point(s+x*scale,t+y*scale));
      c.beginPath();
      c.moveTo(...mix(outline.at(-1),outline[0],.5));
      for(const [j,p] of outline.entries())c.quadraticCurveTo(...p,...mix(p,outline[(j+1)%outline.length],.5));
      c.closePath();
      c.globalAlpha=alpha;
      c.fillStyle=material;
      c.fill();
    }
  }
  c.restore();
}
const doorAt=(k,p,s,width=1.05,height=3.5)=>door(k.c,p,s,width/wallLen(p),height,k.lod);
const win=(k,p,s,z,lit,kind='shutter',w=.6,h=1.3)=>windowOpening(k.c,p,s,w/wallLen(p),z,h,lit,k.lod,kind);

// ---------- props (screen point) ----------

function drum(c,[x,y],w,h,side,top){oval(c,[x,y],w,w*.42,side);poly(c,[[x-w,y-h],[x+w,y-h],[x+w,y],[x-w,y]],side);oval(c,[x,y-h],w,w*.42,top);}
function crate(c,p,size,z=0){
  const e=box(c,diamond(p,size,size*.53),z,size*1.05,0,['#6e4f34','#8f6a44','#a98457']);
  line(c,mix(e[0],e[3],.5),mix(e[1],e[2],.5),'#5f442e',.12);
}
function crates(c,[x,y],seed,lod){
  shadow(c,[x,y],1.7,.55);
  const n=lod===0?3+Math.floor(hash(seed,0,51)*3):2;
  for(let i=0;i<n;i++)crate(c,[x+(i%2-.5)*1.15,y+((i>>1)%2)*.45-.2],.62,i>=4?.65:0);
}
function logPile(c,[x,y],seed,lod,n=3){
  shadow(c,[x+.8,y],2.6,.7);
  for(let row=0;row<n;row++)for(let i=0;i<n-row;i++){
    const q=[x+(i-(n-row-1)/2)*1.02,y-row*.85];
    line(c,q,[q[0]+2.9,q[1]-1.45],'#6b4c31',.92);
    line(c,[q[0],q[1]-.34],[q[0]+2.9,q[1]-1.79],'#8d6a45',.22);
    oval(c,q,.48,.43,'#c39b67');if(lod===0)oval(c,q,.2,.18,'#9c7448');
  }
}
function planks(c,[x,y],lod){
  shadow(c,[x+.6,y],2.2,.55);
  for(let i=0;i<4;i++){const z=i*.28;poly(c,[[x-1.9,y-z],[x+1.2,y-1.5-z],[x+1.2,y-1.75-z],[x-1.9,y-.25-z]],i%2?'#b08a5c':'#9b7650');}
  if(lod<2)line(c,[x-1.9,y-1.12],[x+1.2,y-2.62],'#c9a576',.14);
}
function stones(c,[x,y],seed,lod,n=4){
  shadow(c,[x,y],1.8,.55);
  for(let i=0;i<n;i++){
    const s=.55+hash(seed,i,61)*.2,q=[x+(i%2-.5)*1.25,y+((i>>1)%2)*.4-.15];
    box(c,diamond(q,s,s*.53),i>=3?.6:0,s*.95,0,['#7f7a6e','#a39d8f','#c1bbac']);
    if(lod===0)line(c,[q[0]-s*.6,q[1]-s*.4],[q[0]+s*.3,q[1]-s*.7],'#8d877a',.1);
  }
}
function stump(c,[x,y],axe){
  shadow(c,[x,y],.8,.28);drum(c,[x,y],.6,.7,'#6f5137','#b8935f');
  if(axe){line(c,[x+.1,y-.75],[x+.85,y-2.1],'#8a6a45',.26);poly(c,[[x+.65,y-2.25],[x+1.15,y-2],[x+.95,y-1.65]],'#7b7d74');}
}
function cart(c,[x,y]){
  shadow(c,[x,y],1.9,.5);
  poly(c,[[x-1.7,y-1.35],[x+1.5,y-.65],[x+1.5,y-.1],[x-1.7,y-.8]],'#7a5a3b');
  line(c,[x-1.7,y-1.35],[x+1.5,y-.65],'#a5835a',.25);
  line(c,[x+1.5,y-.35],[x+3.3,y+.2],TIMBER,.32);
  c.beginPath();c.ellipse(x-.2,y-.6,.4,.82,0,0,Math.PI*2);c.strokeStyle='#4a3726';c.lineWidth=.3;c.stroke();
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
function bucket(c,[x,y],fill='#d9d2bb'){drum(c,[x,y],.42,.6,'#7c5a39','#9a774f');oval(c,[x,y-.6],.32,.13,fill);}
function trough(c,[x,y],frozen){
  shadow(c,[x,y],1.5,.4);
  poly(c,[[x-1.5,y-.6],[x+1.1,y-1.9],[x+1.1,y-1.1],[x-1.5,y+.2]],'#6d5038');
  poly(c,[[x-1.5,y-.6],[x+1.1,y-1.9],[x+1.5,y-1.7],[x-1.1,y-.4]],frozen?'#d6e0e2':'#4f6b6d');
}

function tanningVat(k,l,t,liquor,salt){
  const {c,quad,turn,frozen,lod,seed}=k;
  const r=l+.173,b=t+.143,rim=.52,level=.12;
  const g=quad(l,t,r,b),inner=quad(l+.017,t+.014,r-.017,b-.014);
  const top=box(c,g,0,rim,turn,['#5b4433','#755d45','#967754']);
  const lip=inner.map(p=>up(p,rim)),water=inner.map(p=>up(p,level));
  poly(c,lip,'#49382c');
  c.save();
  c.clip();
  poly(c,water,frozen?'#bccacc':liquor);
  if(lod===0){
    for(let i=0;i<4;i++){
      const s=.21+hash(seed+i,salt,811)*.50,t=.25+hash(seed+i,salt,812)*.50;
      const a=mix(mix(water[0],water[1],s),mix(water[3],water[2],s),t);
      const b=mix(mix(water[0],water[1],s+.10),mix(water[3],water[2],s+.10),t);
      line(c,a,b,frozen?'#dce4e1':'#d2bb886d',.14);
    }
  }
  c.restore();
  for(let i=0;i<4;i++){
    const j=(i+1)&3;
    poly(c,[top[i],top[j],lip[j],lip[i]],(i+turn)%4<2?'#a18764':'#8a6c4c');
    if(lod<2){
      line(c,top[i],lip[i],'#554235',.13);
      line(c,lip[i],lip[j],'#3e3027',.13);
      if(visible(i,turn))line(c,up(g[i],.13),up(g[j],.13),'#3c2e25',.12);
    }
  }
}

function tanningRack(k,[x,y],width,height){
  const {c,lod}=k;
  const a=[x-width,y],b=[x+width,y-width*.55];
  shadow(c,[x,y],width,.4);
  const at=(s,z)=>up(mix(a,b,s),z);
  for(const p of [a,b])line(c,p,up(p,height+.17),'#534032',.3);
  for(const z of [.65,height])line(c,at(0,z),at(1,z),'#806548',.24);
  for(const [i,s] of [.27,.73].entries()){
    const p=(u,z)=>at(s+u,z);
    poly(c,[p(-.18,height-.25),p(-.11,height-.42),p(.11,height-.42),p(.18,height-.24),
      p(.15,height-1.07),p(.18,.77),p(.07,.91),p(0,.72),p(-.08,.91),p(-.17,.76),p(-.13,height-1.11)],
    i?'#ae8259':'#c4a177');
    if(lod<2)for(const u of [-.13,.13]){
      line(c,p(u,height),p(u,height-.4),'#ccb88a',.1);
      line(c,p(u,.65),p(u,.89),'#b79e73',.1);
    }
    if(lod===0)line(c,p(.03,height-.6),p(.01,1.02),'#785a416d',.15);
  }
}
function bench(c,[x,y]){
  shadow(c,[x,y],1.6,.45);
  for(const dx of [-1.2,.9])line(c,[x+dx,y-(dx+1.2)*.45],[x+dx,y-.8-(dx+1.2)*.45],TIMBER,.3);
  poly(c,[[x-1.4,y-.8],[x+1.1,y-1.85],[x+1.3,y-1.7],[x-1.2,y-.65]],'#8f6a44');
}
function table(c,[x,y]){
  shadow(c,[x,y],1.4,.5);
  for(const [dx,dy] of [[-.8,0],[.8,-.4],[0,.35],[0,-.75]])line(c,[x+dx,y+dy],[x+dx,y+dy-1.05],TIMBER,.26);
  poly(c,[[x-1.1,y-1.05],[x,y-1.6],[x+1.1,y-1.1],[x,y-.55]],'#9b7650');
  oval(c,[x-.25,y-1.25],.18,.09,'#c9b68a');oval(c,[x+.3,y-1.15],.16,.08,'#8b6f4e');
}

// ---------- building specs ----------
// build(k,add): add(s,t,draw) queues a depth-sorted draw at local point (s,t).
// props: functions (k,p,seed); slots: local points tried for props.

const stallCloth = {
  madder: {colors:['#a34638','#e5cf9e'], pattern:['0101010']},
  woad: {colors:['#3d6285','#ded5b8'], pattern:['00000','11111','00000','00000']},
  moss: {colors:['#647953','#b6b985'], pattern:['01010','10101','01010']},
  ochre: {colors:['#c49445','#3f5062'], pattern:['00000','00000','00000','11111']},
};
const stallFrame = {back:3.86,front:4.02,ridge:4.95};

function stallCanopy(k, style) {
  const {c,point,frozen,lod}=k;
  const {colors,pattern}=stallCloth[style]??stallCloth[DEFAULT_STALL_CANOPY];
  const spans=[{edge:.10,eave:stallFrame.back},{edge:.70,eave:stallFrame.front}];
  spans.sort((a,b)=>point(.5,a.edge)[1]-point(.5,b.edge)[1]);
  for(const {edge,eave} of spans){
    const at=(s,t)=>up(point(.09+s*.82,.37+(edge-.37)*t),stallFrame.ridge+(eave-stallFrame.ridge)*t);
    const face=[at(0,0),at(1,0),at(1,1),at(0,1)];
    for(const [i,row] of pattern.entries()){
      const t=i/pattern.length,b=(i+1)/pattern.length;
      for(const [j,color] of [...row].entries()){
        const l=j/row.length,r=(j+1)/row.length;
        poly(c,[at(l,t),at(r,t),at(r,b),at(l,b)],colors[Number(color)]);
      }
    }
    const dark=at(.5,1)[0]>at(.5,0)[0];
    poly(c,face,dark?'#281d2544':'#ffecb91d');
    if(frozen)poly(c,[at(0,0),at(1,0),at(1,.46),at(.61,.34),at(.38,.46),at(0,.36)],'#e5edf1a0');
    if(lod<2)for(const s of [.035,.5,.965])line(c,at(s,.04),at(s,.98),dark?'#f5e3c038':'#312b243c',.20);
    const hem=pattern.at(-1);
    for(const [i,color] of [...hem].entries()){
      const a=at(i/hem.length,1),b=at((i+1)/hem.length,1);
      const valance=[a,b,up(b,-.24),up(mix(a,b,.5),-.39),up(a,-.24)];
      poly(c,valance,colors[Number(color)]);
      poly(c,valance,'#2d222442');
    }
    line(c,at(0,1),at(1,1),'#48362e94',.19);
    line(c,...face.slice(0,2),frozen?'#ebefed':'#e8d2a791',.21);
  }
}

function stallCounter(k) {
  const {c,point,quad,turn,seed,lod}=k;
  const top=1.62, board=quad(.16,.42,.84,.78);
  for(const p of quad(.20,.46,.80,.74))line(c,p,up(p,top),TIMBER,.35);
  box(c,board,top-.23,.23,turn,['#62472f','#835d3b','#ae895e']);
  for(const t of [.54,.66])line(c,up(point(.16,t),top),up(point(.84,t),top),'#6f5239',.16);
  const produce=[
    ['#9e4834','#c1633e','#c8874c'],['#77813f','#a5a554','#d1ba67'],['#b1804b','#d2a760','#c89556'],
  ][Math.floor(hash(seed,0,851)*3)];
  for(const [i,s] of [.27,.53,.72].entries()){
    const p=up(point(s,.64-i%2*.10),top);
    oval(c,p,.60,.28,'#6c4a2f');
    oval(c,up(p,.16),.57,.25,'#c1a06a');
    for(let j=0;j<(lod===2?3:6);j++){
      const a=j*2.4,d=.13+hash(seed,i*8+j,852)*.24;
      oval(c,[p[0]+Math.cos(a)*d,p[1]-.20+Math.sin(a)*d*.48],.14,.11,produce[j%3]);
    }
  }
}

function stallSign(k) {
  const {c,point,seed}=k;
  const variation=hash(seed,0,853);
  if(variation<.18)return;
  const s=variation<.61?.24:.78;
  const a=point(s-.09,.72),b=point(s+.09,.72),mid=mix(a,b,.5);
  line(c,up(mid,stallFrame.front),up(mid,3.53),'#5e4b3b',.15);
  poly(c,[up(a,3.55),up(b,3.55),up(b,2.82),up(a,2.82)],variation<.48?'#684233':'#536353');
  if(variation<.61)oval(c,up(mid,3.19),.24,.18,'#d8b77b');
  else{
    line(c,up(mix(a,b,.22),3.29),up(mix(a,b,.79),3.29),'#dfc391',.15);
    line(c,up(mix(a,b,.29),3.07),up(mix(a,b,.72),3.07),'#dfc391',.13);
  }
}

const SPECS={
  // Dairy: cool, low plastered room with louvred (unglazed) windows, a
  // lean-to cheese house, churns, pails and a cheese press in the yard.
  dairy:{
    build(k,add){
      const R=[.12,.12,.72,.64];castShadow(k.c,k.quad(...R),6);doorMud(k,.42,.7);
      add(.42,.38,()=>hall(k,{rect:R,h:5.4,rise:4.2,alongT:false,plinth:1,upper:'plaster',openings:(i,p,lit)=>{
        if(i===2){doorAt(k,p,.45);for(const s of [.15,.8])win(k,p,s,2.3,lit,'louvre',.55,1.4);}
        else win(k,p,.5,2.3,lit,'louvre',.7,1.5);
      }}));
      add(.84,.4,()=>shed(k,[.74,.18,.95,.62],4.2,3,{under:()=>{
        const p=k.point(.85,.42);
        for(let r=0;r<3;r++)for(let i=0;i<3;i++)oval(k.c,[p[0]+(i-1)*.7,p[1]-.5-r*.7],.32,.16,r%2?'#d8b55f':'#e5c773');
        line(k.c,[p[0]-1.2,p[1]-.3],[p[0]+1.2,p[1]-.3],TIMBER,.25);
      }}));
    },
    slots:[[.08,.86],[.9,.85],[.6,.94],[.92,.08]],
    props:[
      (k,[x,y])=>{shadow(k.c,[x,y],.8,.28);poly(k.c,[[x-.45,y-2.1],[x+.45,y-2.1],[x+.6,y],[x-.6,y]],'#8d6a45');oval(k.c,[x,y-2.1],.45,.18,'#b08c5f');line(k.c,[x,y-2.1],[x,y-3.1],TIMBER,.18);for(const z of [.4,1.6])line(k.c,[x-.55,y-z],[x+.55,y-z],'#4a463d',.15);},
      (k,[x,y])=>{shadow(k.c,[x,y],1.2,.35);bucket(k.c,[x-.5,y]);bucket(k.c,[x+.55,y+.3]);},
      (k,[x,y])=>{shadow(k.c,[x,y],1,.35);for(const dx of [-.8,.8])line(k.c,[x+dx,y],[x+dx,y-2.6],TIMBER,.32);line(k.c,[x-.95,y-2.5],[x+.95,y-2.5],TIMBER,.36);drum(k.c,[x,y-.3],.55,.5,'#e0c477','#ecd48a');box(k.c,diamond([x,y-.8],.55,.3),0,.6,0,['#7f7a6e','#a39d8f','#c1bbac']);line(k.c,[x,y-1.4],[x,y-2.5],'#6b4c31',.22);},
      (k,p)=>barrel(k.c,p,1.4,.6),
    ],
  },
  // The butcher’s lower shutter serves as the counter and the
  // upper leaf projects over the hooks. Keep the lane to the door clear.
  butcher:{
    resolution:[5,2.5,1.25],
    gravelPatches:[[.62,.8,.26,.18],[.22,.8,.16,.12]],
    build(k,add){
      const {c,L,point,lod,seed,frozen}=k;
      const rect=[.08,.08,.9,.64],h=6,rise=4.6;
      castShadow(c,k.quad(...rect),h+rise*.62);
      doorMud(k,.47,.68);
      add(.49,.36,()=>weatheredGabled(c,L,{rect,h,rise,alongT:false,material:'shingles',finish:'chestnut',plinth:.9,
        lod,seed,frozen,openings:(i,p,lit)=>{
          const oak=lit?'#62422e':'#402c20';
          if(i===1||i===3){
            // Braced gable and a high, shuttered ventilation opening.
            for(const side of [-1,1])line(c,p(.5,h+.15),p(.5+.25*side,h+rise*.45),oak,.38);
            win(k,p,.5,6.55,lit,'louvre',1.05,1.65);
            for(const s of [.26,.74])win(k,p,s,2.3,lit,'shutter',1.05,1.7);
            return;
          }
          if(i!==2){for(const s of [.28,.72])win(k,p,s,2.5,lit,'louvre',1,1.7);return;}
          doorAt(k,p,.52,1.75,3.95);
          const a=.04,b=.41;
          const ledge=(s,z,d)=>mix(p(s,z),up(point(.9-.82*s,.84),z),d);
          poly(c,[p(a,1.6),p(b,1.6),p(b,4.4),p(a,4.4)],'#30231e');
          poly(c,[p(a,1.6),p(b,1.6),ledge(b,1.6,.6),ledge(a,1.6,.6)],'#ac8254');
          line(c,ledge(a,1.55,.6),ledge(b,1.55,.6),oak,.35);
          if(lod<2)for(let n=0;n<4;n++){
            const q=p(a+.055+n*.087,4.14);
            line(c,q,up(q,-.63),'#766853',.13);
            const cut=up(q,-1.35-hash(seed,n,320)*.33);
            oval(c,cut,.4,.74,n%2?'#a74f3b':'#bc6149');
            if(lod===0)oval(c,up(cut,.23),.18,.28,'#d69478');
          }
          const flap=[p(a,4.85),p(b,4.85),ledge(b,4.7,.43),ledge(a,4.7,.43)];
          poly(c,flap,frozen?'#c5c8bd':'#885f3b');
          line(c,flap[2],flap[3],oak,.28);
          if(lod===0)for(const s of [.12,.2,.28,.36])line(c,p(s,4.85),ledge(s,4.7,.43),'#49331f',.13);
          // Painted oxblood guild board with a bright cleaver.
          poly(c,[p(.66,2),p(.95,2),p(.95,4.55),p(.66,4.55)],oak);
          poly(c,[p(.68,2.2),p(.93,2.2),p(.93,4.35),p(.68,4.35)],'#823a2f');
          line(c,p(.7,2.57),p(.84,3.72),'#e4bd7a',.27);
          poly(c,[p(.77,3.25),p(.86,4),p(.91,3.2),p(.82,2.62)],'#ede2c4');
        }}));
      if(lod<2){
        add(.82,.86,()=>stump(c,point(.82,.86),true));
        add(.13,.82,()=>{barrel(c,point(.13,.82),1.55,.7);bucket(c,point(.23,.88));});
        add(.38,.04,()=>rack(c,point(.38,.04),1.9,3.25,(q,i)=>{
          line(c,q,up(q,-.68),DARK,.13);
          oval(c,up(q,-1.18),.31,.58,i%2?'#883831':'#ad5746');
        },lod));
      }
    },
  },
  // Tannery: a low workshop by a grid of tanning pits, hides stretched on
  // frames, an oak-bark heap and lime barrels.
  tannery:{
    resolution:[5,3,2],
    build(k,add){
      const {c,point,quad,lod,frozen}=k;
      const R=[.06,.06,.5,.42];castShadow(c,quad(...R),5.4);doorMud(k,.3,.48);
      // Walk boards keep the work lane clear of the wet pits.
      for(const [s,t,r,b] of [[.085,.48,.77,.54],[.085,.708,.77,.752]]){
        poly(c,quad(s,t,r,b),frozen?'#a09c8a':'#8d7557');
        if(lod<2)for(let x=s+.035;x<r;x+=.046)line(c,point(x,t),point(x,b),'#584634',.16);
      }
      add(.28,.24,()=>hall(k,{rect:R,h:4.8,rise:4,alongT:true,plinth:.6,upper:'studs',openings:(i,p,lit)=>{if(i===2)doorAt(k,p,.5);else win(k,p,.5,2.2,lit,'louvre');}}));
      add(.78,.22,()=>shed(k,[.6,.06,.95,.4],4.4,3.2,{under:()=>{
        tanningRack(k,point(.77,.22),1.55,2.65);
        if(lod<2)bucket(c,point(.69,.34),'#77614c');
      }}));
      for(let r=0;r<2;r++)for(let q=0;q<3;q++){
        const l=.1+q*.22,t=.55+r*.2,liquor=(q+r)%3===0?'#8a7a52':(q+r)%3===1?'#5e4a32':'#cfc6ad';
        add(l+.086,t+.071,()=>tanningVat(k,l,t,liquor,r*3+q));
      }
      add(.81,.57,()=>tanningRack(k,point(.82,.57),1.35,2.4));
      add(.87,.8,()=>{
        const a=point(.83,.71),b=point(.91,.87),high=up(a,1.62),low=up(b,.68);
        shadow(c,b,1.15,.4);
        line(c,a,high,'#59412f',.43);line(c,b,low,'#59412f',.42);
        line(c,high,low,'#866544',.87);
        line(c,up(mix(a,b,.28),1.54),up(mix(a,b,.76),1.01),'#c6a176',.76);
        if(lod<2)bucket(c,point(.79,.87),'#675741');
      });
    },
    slots:[[.53,.36],[.93,.94]],
    props:[
      (k,p)=>mound(k.c,p,1.7,1.3,'#8b5e3c','#6e4a2e',k.seed+7,k.lod,'#a6774e'),
      (k,p)=>{barrel(k.c,p,1.4,.6);barrel(k.c,[p[0]+1.3,p[1]+.35],1.3,.55);oval(k.c,[p[0],p[1]-1.42],.45,.18,'#e8e6dc');},
    ],
  },
  // Logging camp: a turf-roofed woodcutters' hut, felled timber stacked by
  // length, stumps with axes, a sawhorse and a brushwood heap.
  'logging-camp':{
    gravelPatches:[[.29,.50,.20,.19],[.66,.39,.26,.13],[.67,.73,.24,.16],[.28,.78,.14,.12],[.83,.90,.10,.08]],
    build(k,add){
      const R=[.08,.08,.44,.42];castShadow(k.c,k.quad(...R),4.8);
      add(.26,.25,()=>hall(k,{rect:R,h:4.2,rise:3.8,alongT:false,upper:'studs',openings:(i,p,lit)=>{if(i===2)doorAt(k,p,.5,1,3.1);else win(k,p,.5,2.1,lit);}}));
      add(.75,.25,()=>logPile(k.c,k.point(.66,.3),k.seed,k.lod,4));
      add(.72,.7,()=>logPile(k.c,k.point(.62,.74),k.seed+1,k.lod,3));
    },
    slots:[[.2,.72],[.42,.9],[.9,.92],[.92,.55],[.12,.95]],
    props:[
      (k,p)=>stump(k.c,p,true),
      (k,p)=>{shadow(k.c,p,1.3,.35);const [x,y]=p;for(const dx of [-1,1])for(const dy of [0,-.5]){line(k.c,[x+dx,y+dy],[x+dx*.2,y+dy-1.1],TIMBER,.22);}line(k.c,[x-.9,y-1.1],[x+.9,y-1.6],'#6b4c31',.4);},
      (k,p)=>mound(k.c,p,1.6,1.2,'#7a6a3c','#5d5230',k.seed+9,k.lod,'#8e7a46'),
      (k,p)=>cart(k.c,p),
      (k,p)=>stump(k.c,p,false),
    ],
  },
  // Sawyer's yard: a saw pit with a log on trestles and a two-man pit saw,
  // an open shed stacked with planks, and timber waiting to be cut.
  'sawyer-yard':{
    gravelPatches:[[.25,.34,.21,.15],[.50,.61,.25,.22],[.78,.37,.17,.16],[.19,.79,.13,.10],[.77,.84,.13,.10]],
    build(k,add){
      add(.28,.2,()=>shed(k,[.06,.06,.5,.36],4.6,3.4,{roof:'thatch',under:()=>{planks(k.c,k.point(.26,.2),k.lod);planks(k.c,k.point(.38,.26),k.lod);}}));
      add(.5,.6,()=>{
        pit(k,[.34,.5,.66,.7],'#2a221b','#6b5a44');
        const a=k.point(.33,.6),b=k.point(.67,.6);
        for(const f of [.15,.85]){const q=mix(a,b,f);line(k.c,up(q,-.3),up(q,1.2),TIMBER,.4);}
        line(k.c,up(a,1.5),up(b,1.5),'#7a5636',1.2);line(k.c,up(a,1.75),up(b,1.75),'#9c7448',.3);
        oval(k.c,up(a,1.5),.55,.5,'#c39b67');
        const m=mix(a,b,.55);line(k.c,up(m,-.4),up(m,3.6),'#8b8b82',.22);line(k.c,up(m,3.6),[up(m,3.6)[0]-.4,up(m,3.6)[1]],'#6b4c31',.3);
      });
      add(.82,.3,()=>logPile(k.c,k.point(.74,.32),k.seed,k.lod,4));
    },
    slots:[[.15,.85],[.85,.75],[.5,.95],[.9,.95]],
    props:[(k,p)=>planks(k.c,p,k.lod),(k,p)=>mound(k.c,p,1.3,.6,'#d8bf8c','#bfa06c',k.seed+3,k.lod,'#efd9a8'),(k,p)=>cart(k.c,p),(k,p)=>stump(k.c,p,true)],
  },
  // Charcoal burner: a smoking earth-covered clamp, the collier's conical
  // turf hut, stacked billets, raked charcoal and sacks.
  'charcoal-burner':{
    gravelPatches:[[.26,.35,.16,.17],[.60,.53,.34,.27],[.40,.78,.17,.12],[.81,.85,.14,.11],[.80,.22,.12,.09]],
    build(k,add){
      add(.6,.56,()=>{const p=k.point(.6,.56);mound(k.c,p,4.2,4.4,k.frozen?'#c9cfcf':'#5b4e3d','#3e352b',k.seed,k.lod,'#6d6a3f');k.effects.smoke=up(p,4.5);if(k.lod<2)for(let i=0;i<3;i++)oval(k.c,[p[0]-1.5+i*1.5,p[1]-.4-i%2*.6],.25,.12,'#d06a35');});
      add(.2,.22,()=>{const g=k.quad(.08,.1,.32,.34);castShadow(k.c,g,4);hipRoof(k,g,k.point(.2,.22),6.2,'thatch',1.08,30);const p=k.point(.2,.34);poly(k.c,[[p[0]-.5,p[1]-.2],[p[0]+.5,p[1]-.4],[p[0]+.4,p[1]-2],[p[0]-.4,p[1]-1.8]],'#2b2520');});
    },
    slots:[[.2,.66],[.9,.2],[.15,.92],[.92,.92]],
    props:[(k,p)=>logPile(k.c,p,k.seed+2,k.lod,3),(k,p)=>sackPile(k.c,p,k.seed+3,4),(k,p)=>mound(k.c,p,1.2,.5,'#2a2622','#1d1a18',k.seed+5,k.lod,'#4a4540'),(k,p)=>stump(k.c,p,true)],
  },
  // Woodworker: a timber workshop with a pole lathe under a lean-to, planks
  // racked against the wall, shavings and finished bowls.
  woodworker:{
    gravelPatches:[[.38,.65,.27,.18],[.80,.41,.16,.26],[.68,.77,.16,.12],[.19,.87,.12,.09],[.87,.85,.08,.08]],
    build(k,add){
      const R=[.1,.1,.66,.62];castShadow(k.c,k.quad(...R),6);
      add(.38,.36,()=>hall(k,{rect:R,h:5.6,rise:4.4,alongT:true,plinth:.6,upper:'studs',openings:(i,p,lit)=>{if(i===2){doorAt(k,p,.4);win(k,p,.8,2.4,lit);}else win(k,p,.5,2.4,lit);}}));
      add(.83,.4,()=>shed(k,[.7,.16,.95,.64],4.4,3.1,{under:()=>{
        const a=k.point(.76,.4),b=k.point(.9,.4);
        for(const q of [a,b])line(k.c,q,up(q,1.6),TIMBER,.3);
        line(k.c,up(a,1.5),up(b,1.5),'#7a5636',.35);line(k.c,up(mix(a,b,.3),1.7),up(mix(a,b,.7),1.7),'#c39b67',.45);
        line(k.c,up(b,1.6),up(k.point(.78,.3),3.9),'#8d6a45',.16);
      }}));
    },
    slots:[[.1,.86],[.6,.9],[.9,.86],[.92,.08]],
    props:[
      (k,p)=>planks(k.c,p,k.lod),
      (k,p)=>mound(k.c,p,1.2,.45,'#e2c99a','#c9ac77',k.seed+4,k.lod,'#f0dcb4'),
      (k,[x,y])=>{shadow(k.c,[x,y],1.2,.35);for(let i=0;i<3;i++){const q=[x+(i-1)*.8,y+i%2*.2];oval(k.c,q,.45,.2,'#a07c52');oval(k.c,[q[0],q[1]-.08],.33,.12,'#6f5137');}},
      (k,p)=>stump(k.c,p,false),
    ],
  },
  // Hunter's lodge: a log-built lodge with antlers over the door, game and
  // fowl hanging on a rack, pelts stretched on frames and a woodpile.
  'hunters-lodge':{
    build(k,add){
      const R=[.12,.1,.7,.62];castShadow(k.c,k.quad(...R),5.8);doorMud(k,.41,.68);
      const alongT=false,rise=4.2;
      add(.41,.36,()=>{const {ridge}=hall(k,{rect:R,h:4.8,rise,alongT,paintUpper:roughWall,openings:(i,p,lit,H)=>{
        for(const s of [0,1]){
          line(k.c,p(s,0),p(s,H),'#514133',.40);
          if(k.lod<2)for(let z=.3;z<H;z+=.55)oval(k.c,p(s,z),.22,.18,lit?'#9a805f':'#7a604a');
        }
        if(i===2){doorAt(k,p,.5,1.05,3.3);const a=p(.5,3.9);if(k.lod<2){line(k.c,a,[a[0]-.9,a[1]-.9],'#e3d6b8',.18);line(k.c,a,[a[0]+.9,a[1]-.9],'#e3d6b8',.18);line(k.c,[a[0]-.5,a[1]-.5],[a[0]-.8,a[1]-.25],'#e3d6b8',.12);line(k.c,[a[0]+.5,a[1]-.5],[a[0]+.8,a[1]-.25],'#e3d6b8',.12);}}
        else win(k,p,.5,2.2,lit,'shutter',.55,1.1);
      }});k.effects.smoke=up(mix(ridge[0],ridge[1],.4),.5);});
    },
    slots:[[.85,.25],[.88,.75],[.12,.88],[.6,.92]],
    props:[
      (k,p)=>rack(k.c,p,1.25,2.7,(q,i)=>{line(k.c,q,up(q,-.4),'#3e2f22',.1);if(i%2)oval(k.c,up(q,-.85),.32,.5,'#7a5a3c');else{oval(k.c,up(q,-.8),.24,.38,'#6c6a55');line(k.c,up(q,-1.1),up(q,-1.45),'#8b6b3a',.12);}},k.lod),
      (k,p)=>frame(k.c,p,1.2,2.4,'#9c7350',k.lod),
      (k,p)=>logPile(k.c,p,k.seed+2,k.lod,3),
      (k,p)=>stump(k.c,p,true),
    ],
  },
  // Fishery: a fisherman's hut set back from the bank, a timber landing
  // stage over the water, fish drying on racks, nets on poles, an upturned
  // boat, creels and salt barrels. Always faces the water.
  fishery:{
    waterSide:true,
    build(k,add){
      const R=[.12,.08,.62,.46];castShadow(k.c,k.quad(...R),5.4);doorMud(k,.37,.52);
      add(.37,.27,()=>hall(k,{rect:R,h:4.8,rise:4,alongT:false,plinth:.6,upper:'studs',openings:(i,p,lit)=>{if(i===2){doorAt(k,p,.5,1,3.2);win(k,p,.18,2.2,lit);}else win(k,p,.5,2.2,lit);}}));
      add(.5,1.05,()=>{
        const g=k.quad(.42,.88,.58,1.22).map(p=>up(p,.6));
        for(const [s,t] of [[.43,1.2],[.57,1.2],[.43,1.04],[.57,1.04]])line(k.c,up(k.point(s,t),-.6),up(k.point(s,t),.6),'#3e2f22',.35);
        poly(k.c,g,'#9a7650');
        if(k.lod<2)for(let n=1;n<7;n++){const f=n/7;line(k.c,mix(g[0],g[3],f),mix(g[1],g[2],f),'#6b4c31',.14);}
      });
      add(.85,.2,()=>{for(const s of [.74,.96])line(k.c,k.point(s,.22),up(k.point(s,.22),3.2),TIMBER,.3);const a=up(k.point(.74,.22),3),b=up(k.point(.96,.22),3);c2(k,()=>{for(let n=0;n<6;n++){const q=mix(a,b,n/5);line(k.c,q,up(q,-1.8),'#5e5848',.08);}for(let z=.4;z<1.8;z+=.4)line(k.c,up(a,-z),up(b,-z),'#5e5848',.08);});line(k.c,a,b,'#6b4c31',.25);});
    },
    slots:[[.78,.62],[.15,.7],[.92,.85],[.25,.9]],
    props:[
      (k,p)=>rack(k.c,p,1.3,2.5,(q,i)=>{for(let n=0;n<2;n++){const f=up(q,-.5-n*.55);line(k.c,up(f,.35),f,'#3e2f22',.08);oval(k.c,f,.12,.3,i%2?'#9aa3a0':'#b9b4a0');}},k.lod),
      (k,[x,y])=>{shadow(k.c,[x,y],2.4,.6);poly(k.c,[[x-2.4,y-.2],[x-1.4,y-1.4],[x+1.6,y-2],[x+2.4,y-.8],[x+1.3,y+.3],[x-1.6,y+.6]],'#5e4632');line(k.c,[x-2.2,y-.3],[x+2.2,y-.9],'#8a6a48',.2);},
      (k,[x,y])=>{shadow(k.c,[x,y],1.3,.38);for(const dx of [-.6,.6]){poly(k.c,[[x+dx-.5,y-1.1],[x+dx+.5,y-1.1],[x+dx+.35,y],[x+dx-.35,y]],'#9b7643');oval(k.c,[x+dx,y-1.1],.5,.2,'#6e5132');}},
      (k,p)=>{barrel(k.c,p,1.4,.6);oval(k.c,[p[0],p[1]-1.42],.45,.18,'#ece8dc');},
    ],
  },
  // Salt house: a stone boiling house with a louvred steam vent, an open shed
  // over the furnace and shallow lead pans, a brine cistern, and wicker
  // salt baskets drying in rows.
  'salt-house':{
    build(k,add){
      const R=[.08,.08,.58,.5];castShadow(k.c,k.quad(...R),6.4);doorMud(k,.33,.56);
      add(.33,.29,()=>{const {ridge}=hall(k,{rect:R,h:5.6,rise:4.6,alongT:true,upper:'stone',roof:'shingles',openings:(i,p,lit)=>{if(i===2)doorAt(k,p,.5,1.1,3.5);else win(k,p,.5,2.6,lit,'louvre');}});k.effects.smoke=louvre(k,.33,.29,5.6+4.6-.6,70);});
      add(.8,.3,()=>shed(k,[.64,.1,.95,.52],4.6,3.4,{roof:'shingles',under:()=>{
        const g=k.quad(.68,.18,.9,.46);box(k.c,g,0,1.1,k.turn,['#665f53','#8e8170','#a29781']);
        const t=k.quad(.69,.19,.89,.45).map(p=>up(p,1.15));poly(k.c,t,'#8a8f92');poly(k.c,k.quad(.71,.21,.87,.43).map(p=>up(p,1.18)),k.frozen?'#e0e4e2':'#d5dad6');
        k.effects.forge=up(k.point(.79,.47),.45);
      }}));
      add(.75,.74,()=>{const p=k.point(.75,.72);drum(k.c,p,1.5,1.4,'#7c5a39','#4f6b6d');if(k.lod<2)for(const z of [.35,1.05])line(k.c,[p[0]-1.5,p[1]-z],[p[0]+1.5,p[1]-z],'#4a463d',.16);});
    },
    slots:[[.14,.72],[.4,.9],[.92,.92],[.15,.95]],
    props:[
      (k,[x,y])=>{shadow(k.c,[x,y],1.8,.5);for(let i=0;i<5;i++){const q=[x+(i-2)*.7,y+i%2*.25];poly(k.c,[[q[0]-.35,q[1]-1.1],[q[0]+.35,q[1]-1.1],[q[0]+.1,q[1]],[q[0]-.1,q[1]]],'#9b7643');oval(k.c,[q[0],q[1]-1.1],.35,.14,'#f2efe6');}},
      (k,p)=>logPile(k.c,p,k.seed+1,k.lod,3),
      (k,p)=>sackPile(k.c,p,k.seed+2,4),
      (k,p)=>barrel(k.c,p,1.4,.6),
    ],
  },
  // Smokehouse: a small, tall, close-boarded house with no chimney; smoke
  // seeps through the gable vents. Fuel chips, a fish rack and barrels.
  smokehouse:{
    build(k,add){
      const R=[.16,.12,.76,.6];castShadow(k.c,k.quad(...R),6.6);doorMud(k,.46,.66);
      add(.46,.36,()=>{const {ridge}=hall(k,{rect:R,h:6.2,rise:4.4,alongT:true,plinth:.8,paintUpper:roughWall,openings:(i,p,lit,H)=>{
        if(i===2){doorAt(k,p,.5,1,3.4);slitV(k,p,.5,H+.6,.9);}
        else if(i===0)slitV(k,p,.5,H+.6,.9);
      }});k.effects.smoke=up(mix(ridge[0],ridge[1],.5),.4);});
    },
    slots:[[.1,.85],[.85,.85],[.9,.3],[.5,.95]],
    props:[
      (k,p)=>mound(k.c,p,1.2,.55,'#b8956a','#97764f',k.seed+3,k.lod,'#d2b48a'),
      (k,p)=>rack(k.c,p,1.1,2.4,(q,i)=>{const f=up(q,-.55);line(k.c,up(f,.35),f,'#3e2f22',.08);oval(k.c,f,.13,.32,i%2?'#a77a4a':'#c39058');},k.lod),
      (k,p)=>barrel(k.c,p,1.4,.6),
      (k,p)=>logPile(k.c,p,k.seed+4,k.lod,2),
    ],
  },
  // Surface mine: an open working with stepped sides, a windlass over a bell
  // pit, spoil and ore heaps, and a tool shelter.
  'surface-mine':{
    build(k,add){
      add(.42,.45,()=>{
        const g=k.quad(.12,.15,.72,.75);poly(k.c,g,'#7b6a52');poly(k.c,k.quad(.2,.23,.64,.67),'#5e5040');poly(k.c,k.quad(.28,.31,.56,.59),'#3e352b');
        if(k.lod<2)for(const f of [.2,.28])line(k.c,k.point(f,.75-(f-.12)),k.point(.72-(f-.12),.75-(f-.12)),'#a08a68',.18);
      });
      add(.42,.45,()=>{const a=k.point(.36,.45),b=k.point(.48,.45);for(const q of [a,b])line(k.c,q,up(q,2.6),TIMBER,.36);line(k.c,up(a,2.4),up(b,2.4),'#7a5636',.55);const m=up(mix(a,b,.5),2.4);line(k.c,m,up(m,-3.6),'#c2a77b',.1);bucketAt(k,up(m,-3.8));});
      add(.86,.3,()=>shed(k,[.78,.12,.97,.46],3.8,2.8,{under:()=>{const p=k.point(.87,.3);for(const dx of [-.5,0,.5])line(k.c,[p[0]+dx,p[1]],[p[0]+dx+.3,p[1]-2.2],'#8a6a45',.18);}}));
    },
    slots:[[.86,.7],[.2,.9],[.6,.92],[.92,.92]],
    props:[
      (k,p)=>mound(k.c,p,2,1.5,'#8d7b5c','#6c5c43',k.seed+1,k.lod,'#a99673'),
      (k,p)=>mound(k.c,p,1.4,.9,'#6d4a3a','#56392c',k.seed+2,k.lod,'#9a5a3f'),
      (k,p)=>cart(k.c,p),
      (k,p)=>stones(k.c,p,k.seed+3,k.lod,3),
    ],
  },
  // Deep mine: a timber headframe and windlass over the shaft collar, a stone
  // miners' hut, spoil heaps, an ore pile and pit props.
  'deep-mine':{
    build(k,add){
      const R=[.06,.06,.4,.36];castShadow(k.c,k.quad(...R),5.2);doorMud(k,.23,.42);
      add(.23,.21,()=>hall(k,{rect:R,h:4.6,rise:3.8,alongT:false,upper:'stone',roof:'thatch',openings:(i,p,lit)=>{if(i===2)doorAt(k,p,.5,1,3.2);else win(k,p,.5,2.1,lit,'shutter',.5,1.1);}}));
      add(.62,.56,()=>{
        castShadow(k.c,k.quad(.5,.44,.74,.68),8);
        const g=k.quad(.53,.47,.71,.65);box(k.c,g,0,.5,k.turn,['#5b4331','#7a5a3b','#8d6a45']);poly(k.c,k.quad(.56,.5,.68,.62).map(p=>up(p,.5)),'#181513');
        const legs=[[.52,.46],[.72,.46],[.72,.66],[.52,.66]].map(s=>k.point(...s)),top=up(k.point(.62,.56),7.6);
        for(const q of [...legs].sort((a,b)=>a[1]-b[1]))line(k.c,q,top,'#5b4331',.5);
        for(const f of [.35,.65])line(k.c,mix(legs[3],top,f),mix(legs[1],top,f),'#6b4c31',.26);
        const a=up(k.point(.5,.56),2.4),b=up(k.point(.74,.56),2.4);line(k.c,a,b,'#7a5636',.7);for(const q of [a,b]){line(k.c,q,[q[0]+.6,q[1]-.6],'#4c3828',.2);}
        line(k.c,top,up(k.point(.62,.56),1),'#c2a77b',.1);bucketAt(k,up(k.point(.62,.56),1));
        oval(k.c,top,.45,.3,'#4c3828');
      });
    },
    slots:[[.88,.25],[.86,.88],[.2,.7],[.4,.92],[.15,.95]],
    props:[
      (k,p)=>mound(k.c,p,2.3,1.8,'#86765a','#665842',k.seed+1,k.lod,'#a2916e'),
      (k,p)=>mound(k.c,p,1.4,.9,'#5d4f4a','#463b37',k.seed+2,k.lod,'#8a6b5a'),
      (k,p)=>logPile(k.c,p,k.seed+3,k.lod,3),
      (k,p)=>cart(k.c,p),
      (k,p)=>stones(k.c,p,k.seed+4,k.lod,3),
    ],
  },
  // Mason's yard: the masons' lodge (an open-fronted workshop) with bankers,
  // stacks of dressed ashlar, rubble, and shear legs lifting a block.
  mason:{
    build(k,add){
      const R=[.06,.06,.52,.4];castShadow(k.c,k.quad(...R),5.4);doorMud(k,.29,.46);
      add(.29,.23,()=>hall(k,{rect:R,h:4.8,rise:4,alongT:false,plinth:.8,upper:'plaster',roof:'thatch',openings:(i,p,lit)=>{if(i===2){poly(k.c,[p(.12,0),p(.88,0),p(.88,3.6),p(.12,3.6)],'#2c241d');if(k.lod<2){const q=p(.35,0),r=p(.7,0);box(k.c,diamond(mix(q,r,.5),.9,.45),0,1.1,0,['#8a8476','#a49e90','#c4bdae']);}}else win(k,p,.5,2.3,lit);}}));
      add(.72,.55,()=>{const legs=[k.point(.62,.62),k.point(.82,.62),k.point(.72,.46)],top=up(k.point(.72,.56),6.2);for(const q of legs)line(k.c,q,top,'#5b4331',.42);line(k.c,top,up(k.point(.72,.56),2.2),'#c2a77b',.12);box(k.c,diamond(up(k.point(.72,.56),1.2),.75,.4),0,.9,0,['#8a8476','#a49e90','#c4bdae']);});
    },
    slots:[[.2,.62],[.4,.88],[.9,.3],[.88,.88],[.15,.92]],
    props:[
      (k,p)=>stones(k.c,p,k.seed+1,k.lod,5),
      (k,p)=>mound(k.c,p,1.6,.9,'#a29c8e','#868073',k.seed+2,k.lod,'#c7c1b2'),
      (k,p)=>stones(k.c,p,k.seed+3,k.lod,3),
      (k,[x,y])=>{shadow(k.c,[x,y],1.2,.4);box(k.c,diamond([x,y],1,.5),0,1.3,0,['#6f6858','#968b78','#b3a994']);box(k.c,diamond([x,y-1.3],.55,.3),0,.55,0,['#8a8476','#a49e90','#d0c9ba']);},
      (k,p)=>cart(k.c,p),
    ],
  },
  // Potter's workshop: a thatched workshop, a round updraught kiln with a
  // glowing firemouth, a clay heap, and pots drying on boards.
  'potters-workshop':{
    build(k,add){
      const R=[.08,.08,.6,.48];castShadow(k.c,k.quad(...R),5.6);doorMud(k,.34,.54);
      add(.34,.28,()=>hall(k,{rect:R,h:5,rise:4.2,alongT:true,plinth:.6,upper:'plaster',openings:(i,p,lit)=>{if(i===2){doorAt(k,p,.5);win(k,p,.15,2.3,lit);}else win(k,p,.5,2.3,lit);}}));
      add(.78,.66,()=>{
        const p=k.point(.78,.66);castShadow(k.c,k.quad(.66,.56,.9,.78),5);
        drum(k.c,p,2.2,2.2,'#9c6b4c','#7a5239');
        c2(k,()=>{k.c.beginPath();k.c.ellipse(p[0],p[1]-2.2,2.2,2.4,0,Math.PI,Math.PI*2);k.c.closePath();k.c.fillStyle=k.frozen?'#d7ddda':'#a87458';k.c.fill();});
        oval(k.c,[p[0],p[1]-4.55],.45,.2,'#2b2420');k.effects.smoke=[p[0],p[1]-4.6];
        poly(k.c,[[p[0]-.6,p[1]+.6],[p[0]+.6,p[1]+.6],[p[0]+.45,p[1]-.6],[p[0]-.45,p[1]-.6]],'#2a1d17');
        k.effects.forge=[p[0],p[1]];
        if(k.lod<2)for(let r=0;r<4;r++)line(k.c,[p[0]-2.2,p[1]-.5-r*.5],[p[0]+2.2,p[1]-.5-r*.5],'#7f533a55',.12);
      });
    },
    slots:[[.85,.18],[.15,.72],[.4,.9],[.12,.94]],
    props:[
      (k,[x,y])=>{shadow(k.c,[x,y],1.8,.45);poly(k.c,[[x-1.8,y-.4],[x+1.4,y-1.95],[x+1.6,y-1.8],[x-1.6,y-.25]],'#8f6a44');for(let i=0;i<4;i++){const q=[x-1.3+i*.85,y-.75-i*.42];drum(k.c,q,.3,.65,i%2?'#b5835c':'#9e6c48','#6b4630');}},
      (k,p)=>mound(k.c,p,1.5,1,'#8e8a82','#6f6b64',k.seed+1,k.lod,'#a9a59c'),
      (k,p)=>logPile(k.c,p,k.seed+2,k.lod,3),
      (k,[x,y])=>{shadow(k.c,[x,y],1.3,.4);for(let i=0;i<3;i++){const q=[x+(i-1)*.8,y+i%2*.25];drum(k.c,q,.38,.9,'#b07c52','#6b4630');}},
    ],
  },
  // Bloomery: a tall clay shaft furnace glowing at its tapping arch, a lean-to
  // over the bellows, charcoal and ore heaps, slag, and a quench trough.
  bloomery:{
    build(k,add){
      add(.28,.26,()=>shed(k,[.08,.08,.48,.42],4.4,3.2,{under:()=>{const p=k.point(.28,.26);poly(k.c,[[p[0]-1.2,p[1]],[p[0]+.4,p[1]-.8],[p[0]+.4,p[1]-1.4],[p[0]-1.2,p[1]-.6]],'#6e5038');poly(k.c,[[p[0]-1.2,p[1]-.6],[p[0]+.4,p[1]-1.4],[p[0]+.1,p[1]-1.9],[p[0]-1.5,p[1]-1.1]],'#4a3626');}}));
      add(.66,.6,()=>{
        const p=k.point(.66,.6);castShadow(k.c,k.quad(.58,.52,.74,.68),7);
        poly(k.c,[[p[0]-1.8,p[1]],[p[0]+1.8,p[1]],[p[0]+.8,p[1]-6.4],[p[0]-.8,p[1]-6.4]],k.frozen?'#a99a8a':'#9a6a4c');
        poly(k.c,[[p[0],p[1]],[p[0]+1.8,p[1]],[p[0]+.8,p[1]-6.4],[p[0],p[1]-6.4]],'#7c523a');
        oval(k.c,[p[0],p[1]],1.8,.6,'#8a5d42');oval(k.c,[p[0],p[1]-6.4],.8,.3,'#5a3a29');oval(k.c,[p[0],p[1]-6.45],.5,.18,'#e07a36');
        if(k.lod<2)for(let r=1;r<5;r++){const w=1.8-r*.25;line(k.c,[p[0]-w,p[1]-r*1.3],[p[0]+w,p[1]-r*1.3],'#6b432e66',.14);}
        poly(k.c,[[p[0]-.55,p[1]+.25],[p[0]+.55,p[1]+.25],[p[0]+.4,p[1]-1.1],[p[0]-.4,p[1]-1.1]],'#2a1d17');
        k.effects.forge=[p[0],p[1]-.2];k.effects.smoke=[p[0],p[1]-6.6];
      });
    },
    slots:[[.15,.7],[.4,.9],[.9,.2],[.9,.9],[.15,.94]],
    props:[
      (k,p)=>mound(k.c,p,1.6,1,'#2a2622','#1d1a18',k.seed+1,k.lod,'#4a4540'),
      (k,p)=>mound(k.c,p,1.4,.9,'#7a4a36','#5e3829',k.seed+2,k.lod,'#a0603f'),
      (k,p)=>mound(k.c,p,1.2,.6,'#3b3533','#2a2523',k.seed+3,k.lod,'#5c534c'),
      (k,p)=>trough(k.c,p,k.frozen),
      (k,p)=>sackPile(k.c,p,k.seed+4,3),
    ],
  },
  // Blacksmith: a stone smithy with a wide open forge front, a stone chimney
  // and hood over the hearth, an anvil on its block outside, a quench trough,
  // cart wheels waiting for tyres and charcoal sacks.
  blacksmith:{
    build(k,add){
      const R=[.08,.06,.66,.56];castShadow(k.c,k.quad(...R),6.2);doorMud(k,.37,.62);
      add(.37,.31,()=>{
        hall(k,{rect:R,h:5.4,rise:4.2,alongT:true,upper:'stone',roof:'thatch',openings:(i,p,lit)=>{
          if(i===2){poly(k.c,[p(.18,0),p(.82,0),p(.82,3.9),p(.18,3.9)],'#1c1714');poly(k.c,[p(.36,.6),p(.64,.6),p(.64,1.5),p(.36,1.5)],'#3a2a22');oval(k.c,p(.5,1.6),.6,.25,'#ef8a3e');line(k.c,p(.15,4),p(.85,4),TIMBER,.55);k.effects.forge=p(.5,1.7);}
          else win(k,p,.5,2.4,lit,'shutter',.55,1.1);
        }});
        k.effects.smoke=chimney(k,.37,.14,8.2,3.4,.05);
      });
    },
    slots:[[.4,.86],[.12,.82],[.88,.4],[.88,.86]],
    props:[
      (k,[x,y])=>{stump(k.c,[x,y],false);poly(k.c,[[x-.8,y-.95],[x+.6,y-1.05],[x+.9,y-.85],[x+.6,y-.6],[x-.6,y-.55]],'#45464a');poly(k.c,[[x-.8,y-.95],[x+.6,y-1.05],[x+.9,y-.85],[x-.5,y-.8]],'#6a6c70');},
      (k,p)=>trough(k.c,p,k.frozen),
      (k,[x,y])=>{shadow(k.c,[x,y],1.4,.4);for(const dx of [-.4,.5]){k.c.beginPath();k.c.ellipse(x+dx,y-1.1,.5,1.1,0,0,Math.PI*2);k.c.strokeStyle='#4a3726';k.c.lineWidth=.3;k.c.stroke();for(let n=0;n<6;n++){const a=n*Math.PI/3;line(k.c,[x+dx,y-1.1],[x+dx+Math.cos(a)*.45,y-1.1+Math.sin(a)*1.05],'#6b4c31',.12);}}},
      (k,p)=>sackPile(k.c,p,k.seed+2,4),
    ],
  },
  // Storehouse: a long timber store on a stone plinth with a shingled roof, wide
  // double doors, a loft taking-in door with a hoist, and goods in the yard.
  storehouse:{
    build(k,add){
      const R=[.08,.06,.92,.66],h=7.2,rise=5.4;castShadow(k.c,k.quad(...R),h);doorMud(k,.5,.72);
      add(.5,.36,()=>hall(k,{rect:R,h,rise,alongT:false,plinth:1.2,upper:'studs',roof:'shingles',openings:(i,p,lit)=>{
        if(i===2){
          const a=.38,b=.62;poly(k.c,[p(a,0),p(b,0),p(b,4.6),p(a,4.6)],'#33271d');
          for(const [l,r] of [[a,.5],[.5,b]]){poly(k.c,[p(l+.005,0),p(r-.005,0),p(r-.005,4.4),p(l+.005,4.4)],lit?'#82603f':'#614731');if(k.lod<2){line(k.c,p(l+.01,.8),p(r-.01,3.6),DARK,.24);for(const z of [.8,3.6])line(k.c,p(l,z),p(r,z),DARK,.22);}}
          win(k,p,.5,5.6,lit,'louvre',.9,1.4);
          const m=p(.5,h+1.6),o=k.point(.5,.78),c0=k.point(.5,.66);line(k.c,m,[m[0]+(o[0]-c0[0]),m[1]+(o[1]-c0[1])],TIMBER,.45);
          for(const s of [.18,.82])win(k,p,s,2.4,lit,'shutter',.55,1.2);
        }else for(const s of [.3,.7])win(k,p,s,2.6,lit,'louvre',.5,1.3);
      }}));
    },
    slots:[[.12,.84],[.32,.9],[.7,.9],[.9,.84],[.5,.97]],
    props:[(k,p)=>crates(k.c,p,k.seed+1,k.lod),(k,p)=>sackPile(k.c,p,k.seed+2,5),(k,p)=>{barrel(k.c,p,1.45,.62);barrel(k.c,[p[0]+1.35,p[1]+.4],1.3,.56);},(k,p)=>cart(k.c,p),(k,p)=>crates(k.c,p,k.seed+3,k.lod)],
  },
  'market-stall':{
    build(k,add){
      const {c,point,quad}=k;
      castShadow(c,quad(.10,.14,.90,.71),stallFrame.front);
      const posts=[.13,.87].flatMap(s=>[
        {p:point(s,.14),height:stallFrame.back+.19},{p:point(s,.66),height:stallFrame.front+.16},
      ]).sort((a,b)=>a.p[1]-b.p[1]);
      const post=({p,height})=>line(c,p,up(p,height),TIMBER,.40);
      add(.50,.41,()=>{
        posts.slice(0,2).forEach(post);
        stallCounter(k);
        posts.slice(2).forEach(post);
        stallCanopy(k,k.stallCanopy);
        stallSign(k);
      });
    },
    slots:[[.17,.88],[.83,.86],[.78,.22]],
    props:[
      (k,p)=>{shadow(k.c,p,.61,.26);barrel(k.c,p,.97,.39);},
      (k,p)=>sackPile(k.c,[p[0]+.60,p[1]],k.seed+4,1),
      (k,p)=>crate(k.c,p,.49),
    ],
  },
  // Trade house: a market hall with a timber-framed upper floor raised on an
  // open arcade of posts, stalls trading underneath, a shingled roof, awning
  // stalls in the yard and a stone market cross.
  'trade-house':{
    build(k,add){
      const R=[.12,.1,.88,.6],base=3.6,h=4.8,rise=5;castShadow(k.c,k.quad(...R),base+h);
      add(.5,.35,()=>{
        const g=k.quad(...R);poly(k.c,g,'#8c7f6a');
        if(k.lod<2){const p=k.point(.5,.35);for(let i=0;i<3;i++){const q=[p[0]+(i-1)*3,p[1]+i%2*.6];box(k.c,diamond(q,1.2,.6),0,1,0,['#6e4f34','#8f6a44','#a98457']);basket(k.c,up(q,.95));}}
        const posts=[];for(let i=0;i<=5;i++)for(const t of [R[1],R[3]])posts.push(k.point(R[0]+(R[2]-R[0])*i/5,t));
        for(const t of [.35])for(const s of [R[0],R[2]])posts.push(k.point(s,t));
        for(const q of posts.sort((a,b)=>a[1]-b[1])){line(k.c,q,up(q,base),'#4c3828',.6);if(k.lod<2)line(k.c,up(q,base-.6),up([q[0]+.5,q[1]],base),'#5b4331',.2);}
        hall(k,{rect:R,base,h,rise,alongT:false,grow:.02,upper:'studs',roof:'shingles',openings:(i,p,lit)=>{
          poly(k.c,[p(0,-.35),p(1,-.35),p(1,0),p(0,0)],'#5b4331');
          for(const s of (i%2===0?[.2,.4,.6,.8]:[.35,.65]))win(k,p,s,1.4,lit,'shutter',.55,1.4);
        }});
      });
      add(.5,.86,()=>{const p=k.point(.5,.86);shadow(k.c,p,1.1,.4);box(k.c,diamond(p,1,.5),0,.6,0,['#7f7a6e','#a39d8f','#c1bbac']);line(k.c,up(p,.6),up(p,4.4),'#a39d8f',.6);line(k.c,[p[0]-.7,p[1]-3.6],[p[0]+.7,p[1]-3.6],'#a39d8f',.45);});
    },
    slots:[[.14,.84],[.85,.84],[.3,.94],[.7,.94]],
    props:[
      (k,[x,y])=>{shadow(k.c,[x,y],1.8,.5);for(const dx of [-1.4,1.2])line(k.c,[x+dx,y-(dx+1.4)*.4],[x+dx,y-2.8-(dx+1.4)*.4],TIMBER,.28);const cols=['#b5473b','#e2d2a6'];for(let n=0;n<4;n++)poly(k.c,[[x-1.6+n*.75,y-2.9-n*.37],[x-.85+n*.75,y-3.27-n*.37],[x-.85+n*.75,y-2.4-n*.37],[x-1.6+n*.75,y-2-n*.37]],cols[n%2]);box(k.c,diamond([x,y-.1],1.1,.55),0,.9,0,['#6e4f34','#8f6a44','#a98457']);for(let i=0;i<3;i++)oval(k.c,[x-.6+i*.6,y-1.15-i*.15],.22,.15,['#c8462f','#d9b84a','#7b9a3c'][i]);},
      (k,p)=>crates(k.c,p,k.seed+1,k.lod),
      (k,p)=>{barrel(k.c,p,1.45,.62);barrel(k.c,[p[0]+1.35,p[1]+.4],1.3,.56);},
      (k,p)=>cart(k.c,p),
    ],
  },
  // Tavern: a two-storey timber-framed alehouse with a jettied upper floor,
  // a stone chimney, an ale-stake with its bush and a hanging sign, benches
  // and a trestle table outside, barrels and a horse trough.
  tavern:{
    build(k,add){
      const R=[.1,.08,.78,.58],h1=4.2,h2=4,rise=5;castShadow(k.c,k.quad(...R),h1+h2+2);doorMud(k,.44,.64);
      add(.44,.33,()=>{
        hall(k,{rect:R,h:h1,rise:0,alongT:false,plinth:.6,upper:'plaster',noRoof:true,salt:3,openings:(i,p,lit)=>{
          if(i===2){doorAt(k,p,.5,1.1,3.4);for(const s of [.18,.82])win(k,p,s,1.8,lit,'shutter',.6,1.3);}else for(const s of [.3,.7])win(k,p,s,1.8,lit,'shutter',.55,1.2);
        }});
        const {ridge}=hall(k,{rect:R,base:h1,grow:.025,h:h2,rise,alongT:false,upper:'studs',roof:'thatch',salt:9,openings:(i,p,lit)=>{
          poly(k.c,[p(0,-.3),p(1,-.3),p(1,0),p(0,0)],'#4f3a29');
          if(k.lod<2)for(let n=1;n<8;n++){const q=p(n/8,-.3);line(k.c,q,up(q,-.25),DARK,.14);}
          for(const s of (i===2?[.25,.5,.75]:[.35,.65]))win(k,p,s,1.4,lit,'shutter',.55,1.3);
          if(i===2){
            const o=k.point(.5,.72),c0=k.point(.5,.6),dx=o[0]-c0[0],dy=o[1]-c0[1],root=p(.3,-.2),tip=[root[0]+dx*1.6,root[1]+dy*1.6-.3];
            line(k.c,root,tip,TIMBER,.4);const b=[tip[0],tip[1]+1];line(k.c,tip,b,TIMBER,.1);
            for(let n=0;n<(k.lod===0?12:6);n++){const a=hash(k.seed,n,81)*Math.PI*2,r=Math.sqrt(hash(k.seed,n,82))*.6;oval(k.c,[b[0]+Math.cos(a)*r,b[1]+Math.sin(a)*r*.85],.26,.22,k.frozen?'#8a9686':n%3?'#5f7a43':'#7d9150');}
            const s0=p(.72,-.2),s1=[s0[0]+dx*.9,s0[1]+dy*.9];line(k.c,s0,s1,TIMBER,.3);
            poly(k.c,[up(s1,-.3),up([s1[0]+dx*.6,s1[1]+dy*.6],-.3),up([s1[0]+dx*.6,s1[1]+dy*.6],-1.7),up(s1,-1.7)],'#6e4f34');
            if(k.lod<2)oval(k.c,up([s1[0]+dx*.3,s1[1]+dy*.3],-1),.3,.35,'#d9b84a');
          }
        }});
        k.effects.smoke=chimney(k,.13,.33,h1+h2+rise*.55,3,.05);
        void ridge;
      });
    },
    slots:[[.15,.86],[.5,.92],[.85,.86],[.92,.3]],
    props:[
      (k,p)=>{table(k.c,p);bench(k.c,[p[0]-.4,p[1]+1.1]);},
      (k,p)=>bench(k.c,p),
      (k,p)=>{barrel(k.c,p,1.45,.62);barrel(k.c,[p[0]+1.35,p[1]+.4],1.3,.56);barrel(k.c,[p[0]+.6,p[1]-1.3],1.3,.56);},
      (k,p)=>trough(k.c,p,k.frozen),
    ],
  },
};

function c2(k,draw){draw();}
function slitV(k,p,s,z,h){poly(k.c,[p(s-.04,z),p(s+.04,z),p(s+.04,z+h),p(s-.04,z+h)],'#1c1714');}
function bucketAt(k,q){bucket(k.c,[q[0],q[1]+.6],'#5e5040');}

function waterTurn(building){
  // Turn the local frame so the t = 1 (front) edge faces the detected water.
  const edge=building.waterEdge;
  return Number.isInteger(edge)&&edge>=0&&edge<4?(edge-2)&3:(building.rotation??0)&3;
}

export const TRADE_TYPES=Object.freeze(Object.keys(SPECS));

export function makeTradeSurface(building,frozen,lod=0,seed=0){
  const spec=SPECS[building.type];
  const rotation=spec.waterSide?waterTurn(building):building.rotation;
  const L=layout({...building,rotation}),effects={};
  const surface=structureSurface(buildingBounds(building),c=>{
    const k={c,L,point:L.point,quad:L.quad,turn:L.turn,frozen,lod,seed,effects,stallCanopy:building.stallCanopy};
    if(spec.gravelPatches)paintGravelPatches(k,spec.gravelPatches);
    const items=[];
    const add=(s,t,draw)=>items.push({y:L.point(s,t)[1],draw});
    spec.build(k,add);
    if(lod<2&&spec.props){
      const o=Math.floor(hash(seed,0,801)*spec.props.length);
      spec.slots.forEach((s,n)=>{
        if(hash(seed,n,802)>.72)return;
        const p=L.point(...s),draw=spec.props[(n+o)%spec.props.length];
        items.push({y:p[1],draw:()=>draw(k,p)});
      });
    }
    items.sort((a,b)=>a.y-b.y).forEach(item=>item.draw());
  },(spec.resolution??[4,2,1])[lod]??1);
  return {...surface,effects};
}
