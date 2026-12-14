import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { mix, up, poly, line, oval, shadow, layout, box, gabled, sackPile, barrel } from './brewing-art.js';

// Market hall (6 x 6), after the medieval English market and guild halls
// (Thaxted, Ledbury, Pembridge). The ground floor is an open arcade of oak
// posts on stone pads with curved braces, sheltering trestle stalls of cloth,
// cheese and produce on a flagged floor. Above it, a jettied timber-framed
// upper chamber with close studding, leaded windows and carved bargeboards,
// under an old, sagging clay-tile roof with a small bell turret on the ridge.
// In front, a stepped stone market cross, canopied stalls and market goods.
// The front (t = 1) is the entrance side; the arcade is open all round.
const visible=(i,turn)=>{const f=(i+turn)&3;return f===1||f===2;};
const wallLen=p=>Math.hypot(p(1,0)[0]-p(0,0)[0],p(1,0)[1]-p(0,0)[1])||1;
const scale=(hex,k)=>'#'+hex.slice(1,7).match(/../g).map(v=>Math.max(0,Math.min(255,Math.round(parseInt(v,16)*k))).toString(16).padStart(2,'0')).join('');
const OAK='#46331f',OAK_SHADE='#33261a';
const PLASTER=['#dccfb2','#d3c6a8','#e0d5bb','#d6c8a6'];
const TILES=['#9c5a3c','#8f5236','#a6653f','#87503a','#9a6142','#7d4a33','#a8704a','#8a5a40'];
const STONE=['#77715f','#8f8875','#9f9784'];

// Close-studded upper storey with a mid rail, jetty joist ends below the
// bressumer and, on the gables, studs rising to carved bargeboards.
function upperStorey(c,p,{h,rise,lod,seed,lit}){
  const len=wallLen(p),oak=lit?OAK:OAK_SHADE,k=lit?1:.78;
  const top=s=>h+(rise?2*rise*Math.min(s,1-s):0);
  const bays=Math.max(3,Math.round(len/1.6));
  for(let b=0;b<bays;b++){
    const s0=b/bays,s1=(b+1)/bays,col=scale(PLASTER[Math.floor(hash(seed,b,91)*PLASTER.length)],k);
    poly(c,[p(s0,0),p(s1,0),p(s1,top(s1)),...(rise&&s0<.5&&s1>.5?[p(.5,top(.5))]:[]),p(s0,top(s0))],col);
  }
  if(lod<2){
    // Damp and soot staining on the limewash.
    for(let i=0;i<Math.round(len/3);i++){const s=hash(seed,i,92),z=.3+hash(seed,i,93)*(h-1);
      line(c,p(s,z),p(s+.004,z-1.2),'#6e624d38',.45);}
  }
  const studs=Math.max(6,Math.round(len/(lod===0?.55:lod===1?.9:1.8)));
  for(let n=0;n<=studs;n++){const s=Math.min(.99,Math.max(.01,n/studs));line(c,p(s,0),p(s,top(s)-.05),oak,n===0||n===studs?.6:.3);}
  line(c,p(0,h*.46),p(1,h*.46),oak,.4);
  line(c,p(0,h-.08),p(1,h-.08),oak,.55);
  // Bressumer and the joist ends of the jetty beneath it.
  line(c,p(0,.05),p(1,.05),oak,.85);
  if(lod<2){const n=Math.round(len/.75);for(let i=0;i<n;i++){const s=(i+.5)/n;poly(c,[p(s-.12/len,0),p(s+.12/len,0),p(s+.12/len,-.38),p(s-.12/len,-.38)],oak);}}
  if(rise){
    // Carved bargeboards and a finial.
    line(c,p(-.02,h-.1),p(.5,h+rise+.2),oak,.6);line(c,p(1.02,h-.1),p(.5,h+rise+.2),oak,.6);
    if(lod===0)for(let i=1;i<8;i++){const t=i/8;for(const side of [0,1]){const q=mix(p(side?1.02:-.02,h-.1),p(.5,h+rise+.2),t);oval(c,[q[0],q[1]+.28],.12,.1,oak);}}
    line(c,p(.5,h+rise),p(.5,h+rise+1.1),oak,.3);
  }
}
// Leaded casement: oak frame, dark glass with diamond quarries and mullions.
function leaded(c,p,s,w,z,h,lit,lod){
  const len=wallLen(p),half=w/len/2;
  poly(c,[p(s-half-.15/len,z-.18),p(s+half+.15/len,z-.18),p(s+half+.15/len,z+h+.18),p(s-half-.15/len,z+h+.18)],lit?OAK:OAK_SHADE);
  poly(c,[p(s-half,z),p(s+half,z),p(s+half,z+h),p(s-half,z+h)],lit?'#4a545b':'#363e44');
  if(lod===0)for(let i=-3;i<=3;i++){const o=i*.18/len;
    line(c,p(s-half+Math.max(0,o),z+Math.max(0,-o)*len),p(s+half-Math.max(0,-o),z+h-Math.max(0,o)*len),'#9aa4a855',.06);}
  const m=Math.max(1,Math.round(w/.55));for(let i=1;i<m;i++)line(c,p(s-half+2*half*i/m,z),p(s-half+2*half*i/m,z+h),lit?OAK:OAK_SHADE,.16);
}
// An old clay-tile roof face: uneven courses with a sag, varied tile colour,
// slipped and missing tiles, lichen and moss near the eaves.
export function tileFace(k,[a,b,d,f],lit,seed){
  const c=k.c,ext=(p,q,t)=>[p[0]+(p[0]-q[0])*t,p[1]+(p[1]-q[1])*t];
  // Eaves and verge overhang.
  const a1=ext(a,f,.07),b1=ext(b,d,.07);
  const A=ext(a1,b1,.03),B=ext(b1,a1,.03),F=ext(f,d,.03),D=ext(d,f,.03);
  const at=(s,t)=>{const q=mix(mix(A,B,s),mix(F,D,s),t);return [q[0],q[1]+.38*Math.sin(Math.PI*s)*(.35+.65*t)];};
  const outline=[];for(let i=0;i<=10;i++)outline.push(at(i/10,0));for(let i=0;i<=10;i++)outline.push(at(1,i/10));
  for(let i=10;i>=0;i--)outline.push(at(i/10,1));for(let i=10;i>=0;i--)outline.push(at(0,i/10));
  const kk=lit?1:.72;
  if(k.frozen){
    poly(c,outline,lit?'#e2eaeb':'#b9c6c7');
    if(k.lod===0){const cols=16;for(let m=0;m<cols;m++)if(hash(seed,m,95)>.4){const s0=m/cols,s1=(m+1)/cols;poly(c,[at(s0,0),at(s1,0),at(s1,.05),at(s0,.05)],scale(TILES[m%TILES.length],kk*.9));}}
    line(c,at(0,0),at(1,0),'#3a2a22',.3);
    return at;
  }
  poly(c,outline,scale('#8c5238',kk));
  if(k.lod===2){for(const t of [.25,.6])poly(c,[at(0,t),at(1,t),at(1,t+.08),at(0,t+.08)],scale('#7a4630',kk));line(c,at(0,0),at(1,0),'#3a2a22',.35);return at;}
  const rows=k.lod===0?13:8,cols=k.lod===0?20:11;
  for(let r=0;r<rows;r++){
    const t0=r/rows,t1=Math.min(1,(r+1.15)/rows),off=r%2?.5:0;
    for(let m=-1;m<cols;m++){
      let s0=(m+off)/cols,s1=(m+1+off)/cols;if(s1<=0||s0>=1)continue;s0=Math.max(0,s0);s1=Math.min(1,s1);
      const n=r*37+m,roll=hash(seed,n,96);
      if(roll<.015){poly(c,[at(s0,t0),at(s1,t0),at(s1,t1),at(s0,t1)],'#2a1c16');continue;}
      let col=scale(TILES[Math.floor(hash(seed,n,97)*TILES.length)],kk*(.9+hash(seed,n,98)*.18));
      // Occasional moss-darkened tiles in the lowest courses.
      if(r<2&&hash(seed,n,99)<.14)col=scale('#7a6844',kk);
      const slip=roll>.96?(hash(seed,n,100)-.5)*.6/cols:0,drop=roll>.96?.03:0;
      poly(c,[at(s0+slip,t0-drop),at(s1+slip,t0-drop),at(s1+slip,t1),at(s0+slip,t1)],col);
      if(k.lod===0)line(c,at(s0+slip,t0-drop),at(s1+slip,t0-drop),'#2e1d1666',.12);
    }
  }
  if(k.lod===0)for(let i=0;i<34;i++){
    const q=at(hash(seed,i,101),hash(seed,i,102)*.9);
    c.save();c.globalAlpha=.55;oval(c,q,.16+hash(seed,i,103)*.3,.1+hash(seed,i,104)*.14,i%3?'#b7ae86':'#7e8450');c.restore();
  }
  line(c,at(0,0),at(1,0),'#3a2a22',.35);
  return at;
}
export function ridgeTiles(k,at0,at1){
  const c=k.c,n=12,col=k.frozen?'#e8eded':'#6e3b2a';
  const pts=[];for(let i=0;i<=n;i++){const p0=at0(i/n,1),p1=at1(i/n,1);pts.push(mix(p0,p1,.5));}
  for(let i=0;i<n;i++)line(c,up(pts[i],.15),up(pts[i+1],.15),col,.75);
  if(!k.frozen&&k.lod<2)for(let i=1;i<n;i++)line(c,up(pts[i],-.15),up(pts[i],.5),'#4f2a1e',.1);
}
// Louvred bell turret on the ridge with a little bell and a tiled cap.
function turret(k,s,t,z){
  const c=k.c,g=k.quad(s-.04,t-.04,s+.04,t+.04).map(q=>up(q,z)),H=2.4;
  const e=box(c,g,0,H,k.turn,[scale('#5b4331',.85),'#7a5a3c','#5b4331']);
  for(let i=0;i<4;i++){
    if(!visible(i,k.turn))continue;
    const j=(i+1)&3,p=(ss,zz)=>up(mix(g[i],g[j],ss),zz);
    poly(c,[p(.2,.5),p(.8,.5),p(.8,H-.4),p(.2,H-.4)],'#1e1814');
    if(((i+k.turn)&3)===2){const m=p(.5,1.1);poly(c,[[m[0]-.32,m[1]],[m[0]+.32,m[1]],[m[0]+.22,m[1]-.6],[m[0]-.22,m[1]-.6]],'#8b7442');oval(c,m,.32,.12,'#6f5c35');}
    if(k.lod<2)for(let zz=.75;zz<H-.4;zz+=.35)line(c,p(.2,zz),p(.8,zz+.12),'#6b4f35',.1);
  }
  const cen=mix(mix(e[0],e[1],.5),mix(e[3],e[2],.5),.5),eave=e.map(q=>[cen[0]+(q[0]-cen[0])*1.35,cen[1]+(q[1]-cen[1])*1.35+.2]),peak=up(cen,2);
  for(const i of [0,1,2,3].sort((x,y)=>mix(eave[x],eave[(x+1)&3],.5)[1]-mix(eave[y],eave[(y+1)&3],.5)[1])){
    const a=eave[i],b=eave[(i+1)&3],lit=mix(a,b,.5)[0]<peak[0];
    poly(c,[a,b,peak],k.frozen?(lit?'#e6ecec':'#bcc7c8'):lit?'#955a3e':'#6e4030');
  }
  line(c,peak,up(peak,1.5),'#2f2a26',.14);
  poly(c,[up(peak,1.45),[peak[0]+.7,peak[1]-1.35],up(peak,1.25)],'#2f2a26');
}
// Trestle stall with goods, in ground space so it turns with the plot.
function trestle(k,s,t,seed,kind){
  const c=k.c,g=k.quad(s-.07,t-.028,s+.07,t+.028),top=g.map(q=>up(q,1));
  shadow(c,mix(g[0],g[2],.5),1.8,.6);
  for(const f of [.12,.88]){const a=mix(g[0],g[1],f),b=mix(g[3],g[2],f);line(c,a,up(b,1),'#4c3828',.18);line(c,b,up(a,1),'#4c3828',.18);}
  poly(c,top,k.frozen?'#e4e8e7':'#8e6c48');
  if(k.lod>=2)return;
  for(let i=0;i<5;i++){
    const m=mix(mix(top[0],top[1],.12+i*.19),mix(top[3],top[2],.12+i*.19),.5);
    if(kind===0){const col=['#7a2f2a','#3c5a7a','#c9b37a','#4e6b3a','#8a6a9a'][Math.floor(hash(seed,i,105)*5)];
      poly(c,[[m[0]-.42,m[1]],[m[0]+.42,m[1]],[m[0]+.42,m[1]-.45],[m[0]-.42,m[1]-.45]],col);oval(c,[m[0]+.42,m[1]-.22],.1,.22,scale(col,1.25));}
    else if(kind===1){oval(c,[m[0],m[1]-.22],.38,.2,'#d9b85a');oval(c,[m[0],m[1]-.32],.36,.14,'#e9cf7a');}
    else{poly(c,[[m[0]-.38,m[1]-.5],[m[0]+.38,m[1]-.5],[m[0]+.28,m[1]],[m[0]-.28,m[1]]],'#9b7643');
      for(let j=0;j<3;j++)oval(c,[m[0]-.18+j*.18,m[1]-.56],.12,.1,['#a8322a','#c9a43a','#5e7d36'][Math.floor(hash(seed,i*3+j,106)*3)]);}
  }
}
// Open-air stall with a sloping cloth canopy on four poles.
function canopyStall(k,s,t,seed){
  const c=k.c,g=k.quad(s-.08,t-.045,s+.08,t+.045);
  trestle(k,s,t,seed,Math.floor(hash(seed,0,107)*3));
  const hb=2.7,hf=2.2,corn=[up(g[0],hb),up(g[1],hb),up(g[2],hf),up(g[3],hf)];
  for(const i of [0,1,2,3])line(c,g[i],corn[i],'#5b4331',.16);
  const cols=k.frozen?['#e6ebea','#d3dbda']:[['#7a2f2a','#d9c9a3'],['#3c5a7a','#d9c9a3'],['#5e6e3a','#cdbb8e']][Math.floor(hash(seed,1,108)*3)];
  const n=6;for(let i=0;i<n;i++){const a=i/n,b=(i+1)/n;
    poly(c,[mix(corn[0],corn[1],a),mix(corn[0],corn[1],b),mix(corn[3],corn[2],b),mix(corn[3],corn[2],a)],cols[i%2]);}
  if(k.lod===0)for(let i=0;i<=n;i++){const q=mix(corn[3],corn[2],i/n);line(c,q,[q[0],q[1]+.25],'#00000033',.12);}
}
// Stepped stone market cross.
function marketCross(k,s,t){
  const c=k.c,cols=[STONE[0],STONE[2],STONE[1]];
  const fz=k.frozen?['#c7cfce','#eef2f2','#e1e7e6']:cols;
  shadow(c,k.point(s,t),2.4,.8);
  let z=0;for(const [w,h] of [[.085,.4],[.062,.4],[.04,.4]]){box(c,k.quad(s-w,t-w,s+w,t+w).map(q=>up(q,z)),0,h,k.turn,fz);z+=h;}
  box(c,k.quad(s-.012,t-.012,s+.012,t+.012).map(q=>up(q,z)),0,4.2,k.turn,cols);
  const top=up(k.point(s,t),z+4.2);
  poly(c,[[top[0]-.32,top[1]],[top[0]+.32,top[1]],[top[0]+.32,top[1]-1.3],[top[0]-.32,top[1]-1.3]],STONE[1]);
  poly(c,[[top[0]-.9,top[1]-.75],[top[0]+.9,top[1]-.75],[top[0]+.9,top[1]-1.15],[top[0]-.9,top[1]-1.15]],STONE[2]);
  if(k.lod===0)line(c,[top[0]-.2,top[1]-.1],[top[0]-.2,top[1]-1.2],'#00000022',.1);
}

export function makeMarketHallSurface(building,frozen,lod=0,seed=0){
  const L=layout(building);
  const surface=structureSurface(buildingBounds(building),c=>{
    const k={c,point:L.point,quad:L.quad,turn:L.turn,frozen,lod,seed};
    const G=[.18,.13,.82,.59],U=[.14,.09,.86,.63],lift=4.3,h=4.4,rise=5.8;
    castShadow(c,k.quad(...U),lift+h+rise*.6);
    // Trodden market ground in front.
    if(!frozen)for(let i=0;i<14;i++){const [x,y]=k.point(.08+hash(seed,i,110)*.84,.64+hash(seed,i,111)*.32),r=2+hash(seed,i,112)*2.6;
      c.save();c.globalAlpha=.2;oval(c,[x,y],r,r*.5,'#8f7a57');c.restore();}
    // Flagged floor under the arcade, in the shade of the upper chamber.
    poly(c,k.quad(...G),frozen?'#aab0ae':'#6f685b');
    if(lod===0&&!frozen){for(let i=1;i<8;i++){line(c,k.point(G[0]+(G[2]-G[0])*i/8,G[1]),k.point(G[0]+(G[2]-G[0])*i/8,G[3]),'#4e493f',.1);}
      for(let i=1;i<6;i++)line(c,k.point(G[0],G[1]+(G[3]-G[1])*i/6),k.point(G[2],G[1]+(G[3]-G[1])*i/6),'#4e493f',.1);}
    const under=[],put=(s,t,draw)=>under.push({y:k.point(s,t)[1],draw});
    const ps=[.18,.393,.607,.82],pt=[.13,.36,.59];
    for(const s of ps)for(const t of pt){
      const edge=s===ps[0]||s===ps[3]||t===pt[0]||t===pt[2];
      put(s,t,()=>{
        const q=k.point(s,t);
        poly(c,[[q[0]-.42,q[1]],[q[0]+.42,q[1]],[q[0]+.34,q[1]-.5],[q[0]-.34,q[1]-.5]],STONE[1]);
        line(c,up(q,.45),up(q,lift),OAK,.62);line(c,[q[0]-.18,q[1]-.5],[q[0]-.18,q[1]-lift],'#6b4f35',.14);
        if(!edge||lod>=2)return;
        // Curved arch braces along the outer edges up to the bressumer.
        const dirs=[];if(t===pt[0]||t===pt[2]){if(s>ps[0])dirs.push([-.075,0]);if(s<ps[3])dirs.push([.075,0]);}
        if(s===ps[0]||s===ps[3]){if(t>pt[0])dirs.push([0,-.075]);if(t<pt[2])dirs.push([0,.075]);}
        for(const [ds,dt] of dirs){const pts=[];for(let i=0;i<=6;i++){const f=i/6;pts.push(up(k.point(s+ds*(1-Math.cos(f*Math.PI/2)),t+dt*(1-Math.cos(f*Math.PI/2))),lift-1.5+1.5*Math.sin(f*Math.PI/2)));}
          for(let i=0;i<6;i++)line(c,pts[i],pts[i+1],OAK,.3);}
      });
    }
    if(lod<2){put(.3,.28,()=>trestle(k,.3,.28,seed+1,0));put(.7,.3,()=>trestle(k,.7,.3,seed+2,1));put(.5,.47,()=>trestle(k,.5,.47,seed+3,2));
      put(.24,.5,()=>sackPile(c,k.point(.24,.5),seed+4,4));}
    const items=[],add=(s,t,draw)=>items.push({y:k.point(s,t)[1],draw});
    add(.5,.4,()=>{
      under.sort((a,b)=>a.y-b.y).forEach(item=>item.draw());
      const raised={...L,quad:(...r)=>L.quad(...r).map(q=>up(q,lift)),point:(s,t)=>up(L.point(s,t),lift)};
      gabled(c,raised,{rect:U,h,rise,alongT:false,roof:'tile',lod,frozen,seed,
        paintUpper:(c,p,{rise,lod,seed,lit})=>upperStorey(c,p,{h,rise,lod,seed,lit}),
        openings:(i,p,lit)=>{
          if(i===0||i===2)for(const s of [.17,.39,.61,.83])leaded(c,p,s,1.3,1.3,1.8,lit,lod);
          else{leaded(c,p,.5,1.5,1.3,1.8,lit,lod);leaded(c,p,.5,.7,h+1.2,1.1,lit,lod);}
        }});
      // Re-cover the roof in old, weathered tiles with eaves overhang.
      const g=raised.quad(...U),e=g.map(q=>up(q,h));
      const ridge=[up(mix(e[0],e[3],.5),rise),up(mix(e[1],e[2],.5),rise)];
      const faces=[[e[0],e[1],ridge[1],ridge[0]],[e[3],e[2],ridge[1],ridge[0]]].sort((x,y)=>(x[0][1]+x[1][1])-(y[0][1]+y[1][1]));
      const ats=faces.map((f,n)=>tileFace(k,f,mix(f[0],f[1],.5)[0]<mix(f[3],f[2],.5)[0],seed+300+n*50));
      ridgeTiles(k,ats[0],ats[1]);
      turret(k,.5,.36,lift+h+rise-.9);
    });
    if(lod<2){
      add(.22,.84,()=>marketCross(k,.22,.84));
      add(.82,.78,()=>canopyStall(k,.82,.78,seed+20));
      add(.84,.94,()=>{const p=k.point(.84,.94);shadow(c,p,1.4,.45);barrel(c,p,1.3,.55);barrel(c,[p[0]+1.1,p[1]+.3],1.2,.5);});
      add(.08,.7,()=>canopyStall(k,.1,.72,seed+30));
      add(.34,.96,()=>sackPile(c,k.point(.34,.96),seed+40,5));
    }else add(.22,.84,()=>marketCross(k,.22,.84));
    items.sort((a,b)=>a.y-b.y).forEach(item=>item.draw());
  },[4,2,1][lod]??1);
  return {...surface,effects:{}};
}
