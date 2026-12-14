import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { paintFieldstone } from './fieldstone.js';
import { mix, up, poly, line, oval, shadow, layout, gabled, door } from './brewing-art.js';

// Parish churches (4 x 6), drawn in the shared style. Both have a tall west
// tower on the entrance side (t = 0) with the doorway in its base, a nave,
// and a lower, narrower chancel at the far end, plus a few graves.
//
// Stone church: an Anglo-Saxon / early Norman church of rough rubble with
// long-and-short quoins, round-headed windows, a belfry stage with paired
// openings, a pyramidal stone-slate cap and a grey stone-slate roof, and a
// churchyard yew.
// Timber church: walls of upright split logs on a rubble sill (like
// Greensted), a steep thatched roof, and a boarded timber tower with louvred
// belfry and a tall shingled broach spire.
const visible=(i,turn)=>{const f=(i+turn)&3;return f===1||f===2;};
const wallLen=p=>Math.hypot(p(1,0)[0]-p(0,0)[0],p(1,0)[1]-p(0,0)[1])||1;
const OAK='#46331f';

// Round-headed window: a dark opening in a lighter stone surround.
export function roundWindow(c,p,s,w,z,h,lit,lod,frame=lit?'#b6ab92':'#8a8170'){
  const arch=(ww,zz,hh)=>{const pts=[p(s-ww,zz),p(s+ww,zz)];
    for(let i=0;i<=6;i++){const a=i/6*Math.PI;pts.push(p(s+Math.cos(a)*ww,zz+hh-ww*2.2+Math.sin(a)*ww*2.2));}return pts;};
  if(lod<2)poly(c,arch(w*1.35,z-.2,h+.4),frame);
  poly(c,arch(w,z,h),'#221d19');
}
// Upright split logs or boards, following a gable top when `rise` is set.
export function uprights(c,p,{base,h,rise=0,lod,seed,lit,len,width=.7}){
  const top=s=>h+(rise?2*rise*Math.min(s,1-s):0);
  const sun=['#7a6146','#6e563e','#836a4d','#735a41'],shade=['#57452f','#4e3e2c','#5e4a34','#523f2d'];
  const pal=lit?sun:shade;
  if(lod===2){const n=8,pts=[];for(let i=0;i<=n;i++)pts.push(p(i/n,top(i/n)));poly(c,[p(0,base),p(1,base),...pts.reverse()],pal[0]);return;}
  const n=Math.max(4,Math.round(len/width));
  for(let i=0;i<n;i++){
    const s0=i/n,s1=(i+1)/n,m=(s0+s1)/2;
    poly(c,[p(s0,base),p(s1,base),p(s1,top(s1)),p(m,top(m)+.12),p(s0,top(s0))],pal[Math.floor(hash(seed,i,81)*pal.length)]);
    line(c,p(s0,base),p(s0,top(s0)),'#2c221a99',.12);
    if(lod===0){const z=base+(top(m)-base)*(.2+hash(seed,i,82)*.6);line(c,p(m-.25/n,z),p(m-.2/n,z+1.1),'#00000022',.1);}
  }
}
// Long-and-short quoins at a wall's two corners.
function quoins(c,p,h,lit,len){
  const col=lit?'#b8ae97':'#8c8472',w=.35/len;
  for(let z=0,i=0;z<h-.3;i++){const tall=i%2===0,hh=tall?1.1:.45,ww=tall?w:w*2.2;
    for(const [a,b] of [[0,ww],[1-ww,1]])poly(c,[p(a,z),p(b,z),p(b,Math.min(h,z+hh)),p(a,Math.min(h,z+hh))],col);
    z+=hh+.05;}
}
// Pyramid or broach spire over the top corners `e`, peaking at height `rise`.
function cap(k,e,rise,{sun,shade,lines}){
  const cen=mix(mix(e[0],e[1],.5),mix(e[3],e[2],.5),.5),eave=e.map(q=>[cen[0]+(q[0]-cen[0])*1.12,cen[1]+(q[1]-cen[1])*1.12+.2]),peak=up(cen,rise);
  const order=[0,1,2,3].sort((a,b)=>mix(eave[a],eave[(a+1)&3],.5)[1]-mix(eave[b],eave[(b+1)&3],.5)[1]);
  for(const i of order){
    const a=eave[i],b=eave[(i+1)&3],lit=mix(a,b,.5)[0]<peak[0];
    poly(k.c,[a,b,peak],k.frozen?(lit?'#e6ecec':'#bcc7c8'):lit?sun:shade);
    if(k.lod<2&&!k.frozen)for(let r=1;r<lines;r++){const t=r/lines;line(k.c,mix(a,peak,t),mix(b,peak,t),'#00000030',.1);}
    line(k.c,a,b,'#2a221c',.25);
  }
  // Iron cross and weathercock.
  line(k.c,peak,up(peak,1.8),'#2f2a26',.18);line(k.c,up(peak,1.25),[peak[0]+.45,peak[1]-1.25],'#2f2a26',.14);
  return peak;
}
export function tower(k,rect,h,{timber}){
  const g=k.quad(...rect),e=g.map(q=>up(q,h)),c=k.c;
  for(let i=0;i<4;i++){
    if(!visible(i,k.turn))continue;
    const j=(i+1)&3,lit=((i+k.turn)&3)===2,p=(s,z)=>up(mix(g[i],g[j],s),z),len=wallLen(p);
    if(timber){
      poly(c,[p(0,0),p(1,0),p(1,1),p(0,1)],lit?'#857b6b':'#625a4e');paintFieldstone(c,p,1,0,k.seed+90+i,lit?1.05:.78,k.lod);
      uprights(c,p,{base:1,h,lod:k.lod,seed:k.seed+70+i,lit,len,width:.5});
      line(c,p(0,1),p(1,1),OAK,.45);line(c,p(0,h-.1),p(1,h-.1),OAK,.45);
      // Louvred belfry.
      poly(c,[p(.3,h-3.4),p(.7,h-3.4),p(.7,h-1),p(.3,h-1)],'#221d19');
      if(k.lod<2)for(let z=h-3.1;z<h-1.1;z+=.45)line(c,p(.3,z),p(.7,z+.18),lit?'#7a6146':'#57452f',.16);
    }else{
      poly(c,[p(0,0),p(1,0),p(1,h),p(0,h)],lit?'#857b6b':'#625a4e');
      paintFieldstone(c,p,h,0,k.seed+90+i,lit?1.06:.8,k.lod);
      if(k.lod<2)quoins(c,p,h,lit,len);
      // String course under the belfry and paired belfry openings.
      line(c,p(0,h-4.2),p(1,h-4.2),lit?'#b8ae97':'#8c8472',.35);
      for(const s of [.36,.64])roundWindow(c,p,s,.32/len,h-3.6,2.4,lit,k.lod);
      if(k.lod<2)line(c,p(.5,h-3.6),p(.5,h-1.6),lit?'#b8ae97':'#8c8472',.22);
      roundWindow(c,p,.5,.18/len,h*.45,1.6,lit,k.lod);
    }
    if(i===0){
      // West doorway in the base of the tower.
      if(!timber&&k.lod<2)roundWindow(c,p,.5,.95/len,0,3.6,lit,k.lod);
      door(c,p,.5,.75/len,3.1,k.lod);
    }
  }
  return e;
}
// Re-roof a gabled block in stone slates (grey, small coursed slates).
function slateRoof(k,L,rect,h,rise){
  const g=L.quad(...rect),e=g.map(q=>up(q,h));
  const ridge=[up(mix(e[0],e[1],.5),rise),up(mix(e[3],e[2],.5),rise)];
  const faces=[[e[0],e[3],ridge[1],ridge[0]],[e[1],e[2],ridge[1],ridge[0]]].sort((a,b)=>(a[0][1]+a[1][1])-(b[0][1]+b[1][1]));
  for(const [a,b,d,f] of faces){
    const lit=mix(a,b,.5)[0]<mix(f,d,.5)[0];
    poly(k.c,[a,b,d,f],k.frozen?(lit?'#e2eaeb':'#b9c6c7'):lit?'#77756f':'#5a5955');
    if(k.lod<2&&!k.frozen){
      const at=(s,t)=>mix(mix(a,b,s),mix(f,d,s),t),rows=k.lod===0?11:6,cols=k.lod===0?14:7;
      for(let r=1;r<rows;r++)line(k.c,at(0,r/rows),at(1,r/rows),'#2e2d2b80',.14);
      if(k.lod===0)for(let r=0;r<rows;r++)for(let m=1;m<cols;m++){const s=(m+(r%2)*.5)/cols;if(s<1)line(k.c,at(s,r/rows),at(s,(r+1)/rows),'#9a978f55',.09);}
    }
    line(k.c,a,b,'#2f2c29',.4);
  }
  line(k.c,...ridge,k.frozen?'#e8eded':'#8e8b84',.5);
}
function grave(k,s,t,seed,timber){
  const [x,y]=k.point(s,t);
  if(timber||hash(seed,0,83)>.6){line(k.c,[x,y],[x,y-1.5],'#5b4331',.2);line(k.c,[x-.45,y-1.1],[x+.45,y-1.1],'#5b4331',.18);}
  else{shadow(k.c,[x,y],.5,.18);poly(k.c,[[x-.35,y],[x+.35,y],[x+.35,y-1],[x,y-1.25],[x-.35,y-1]],k.frozen?'#d9dedd':'#8f897b');}
  oval(k.c,[x,y+.35],.55,.22,k.frozen?'#e9eeee':'#5f6b45');
}
function yew(k,s,t){
  const [x,y]=k.point(s,t);
  shadow(k.c,[x+1.2,y],2.6,.9);
  line(k.c,[x,y],[x,y-1.4],'#4a3424',.5);
  for(const [dx,dy,r,col] of [[0,-3.2,2.2,'#24361f'],[-.7,-2.6,1.6,'#2c4226'],[.8,-2.8,1.5,'#1f2f1b'],[.1,-4.3,1.4,'#2f472a']])
    oval(k.c,[x+dx,y+dy],r,r*.85,k.frozen?(dy<-3?'#e5ebea':'#41543c'):col);
}

function church(building,frozen,lod,seed,timber){
  const L=layout(building);
  return structureSurface(buildingBounds(building),c=>{
    const k={c,point:L.point,quad:L.quad,turn:L.turn,frozen,lod,seed};
    const T=[.3,.03,.7,.27],N=[.13,.25,.87,.72],C=[.25,.7,.75,.95];
    const tH=timber?13.5:19.5,nH=timber?7:8.2,nRise=timber?7.5:6.4,cH=timber?6:6.6,cRise=timber?6:5.2;
    castShadow(c,k.quad(.13,.03,.87,.95),nH+nRise*.7);
    const items=[],add=(s,t,draw)=>items.push({y:k.point(s,t)[1],draw});
    const openings=(sideWindows,eastWindow)=>(i,p,lit)=>{
      const len=wallLen(p);
      if(i===1||i===3)for(const s of sideWindows)
        timber?roundWindow(c,p,s,.22/len,3,1.2,lit,lod,lit?'#6e563e':'#4e3e2c'):roundWindow(c,p,s,.3/len,3.3,2.5,lit,lod);
      if(i===2&&eastWindow){timber?roundWindow(c,p,.5,.25/len,3,1.4,lit,lod,lit?'#6e563e':'#4e3e2c'):roundWindow(c,p,.5,.4/len,2.6,3.2,lit,lod);
        if(!timber&&lod<2)oval(c,p(.5,nH-.6),.45,.45,'#221d19');}
    };
    const block=(rect,h,rise,windows,east)=>()=>{
      gabled(c,L,{rect,h,rise,alongT:true,roof:'thatch',lod,frozen,seed,
        ...(timber?{paintUpper:(c,p,{rise,lod,seed,lit})=>{
          poly(c,[p(0,0),p(1,0),p(1,1),p(0,1)],lit?'#857b6b':'#625a4e');
          paintFieldstone(c,p,1,0,seed,lit?1.05:.78,lod);
          uprights(c,p,{base:1,h,rise,lod,seed:seed+40,lit,len:wallLen(p)});
          line(c,p(0,1),p(1,1),OAK,.5);line(c,p(0,h-.1),p(1,h-.1),OAK,.45);
        }}:{upper:lod<2?'rubble':'stone'}),
        openings:openings(windows,east)});
      if(!timber)slateRoof(k,L,rect,h,rise);
    };
    add(.5,.83,block(C,cH,cRise,[.5],true));
    add(.5,.49,block(N,nH,nRise,[.2,.5,.8],false));
    add(.5,.15,()=>{
      const e=tower(k,T,tH,{timber});
      timber?cap(k,e,10,{sun:'#6e5a45',shade:'#4f4031',lines:12}):cap(k,e,5.2,{sun:'#77756f',shade:'#5a5955',lines:6});
    });
    if(lod<2){
      const spots=timber?[[.06,.42],[.07,.62],[.93,.5],[.12,.86],[.88,.84],[.94,.3]]:[[.06,.5],[.07,.7],[.93,.6],[.15,.88],[.86,.9],[.94,.38],[.08,.32]];
      for(const [n,[s,t]] of spots.entries())if(hash(seed,n,84)>.2)add(s,t,()=>grave(k,s,t,seed+n,timber));
      if(!timber)add(.88,.12,()=>yew(k,.88,.12));
    }
    items.sort((a,b)=>a.y-b.y).forEach(item=>item.draw());
  },[4,2,1][lod]??1);
}

export function makeChurchSurface(building,frozen,lod=0,seed=0){
  const surface=church(building,frozen,lod,seed,building.type==='timber-church');
  return {...surface,effects:{}};
}
