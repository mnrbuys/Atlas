import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { paintFieldstone } from './fieldstone.js';
import { mix, up, poly, line, oval, shadow, layout, gabled, door } from './brewing-art.js';
import { solidSpire, weatheredGable } from './roof-weathering.js';

// Parish churches (4 x 6): stone slate or timber and thatch, with a west tower.
const visible=(i,turn)=>{const f=(i+turn)&3;return f===1||f===2;};
const wallLen=p=>Math.hypot(p(1,0)[0]-p(0,0)[0],p(1,0)[1]-p(0,0)[1])||1;
const OAK='#46331f';

export function roundWindow(c,p,s,w,z,h,lit,lod,frame=lit?'#b6ab92':'#8a8170'){
  const arch=(ww,zz,hh)=>{const pts=[p(s-ww,zz),p(s+ww,zz)];
    for(let i=0;i<=6;i++){const a=i/6*Math.PI;pts.push(p(s+Math.cos(a)*ww,zz+hh-ww*2.2+Math.sin(a)*ww*2.2));}return pts;};
  if(lod<2)poly(c,arch(w*1.35,z-.2,h+.4),frame);
  poly(c,arch(w,z,h),'#221d19');
}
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
function quoins(c,p,h,lit,len){
  const col=lit?'#b8ae97':'#8c8472',w=.35/len;
  for(let z=0,i=0;z<h-.3;i++){const tall=i%2===0,hh=tall?1.1:.45,ww=tall?w:w*2.2;
    for(const [a,b] of [[0,ww],[1-ww,1]])poly(c,[p(a,z),p(b,z),p(b,Math.min(h,z+hh)),p(a,Math.min(h,z+hh))],col);
    z+=hh+.05;}
}
function cap(k,e,rise,material){
  const cen=mix(mix(e[0],e[1],.5),mix(e[3],e[2],.5),.5),eave=e.map(q=>[cen[0]+(q[0]-cen[0])*1.12,cen[1]+(q[1]-cen[1])*1.12+.2]),peak=up(cen,rise);
  solidSpire(k.c,eave,peak,{material,frozen:k.frozen,lod:k.lod,seed:k.seed+103});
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
      poly(c,[p(.3,h-3.4),p(.7,h-3.4),p(.7,h-1),p(.3,h-1)],'#221d19');
      if(k.lod<2)for(let z=h-3.1;z<h-1.1;z+=.45)line(c,p(.3,z),p(.7,z+.18),lit?'#7a6146':'#57452f',.16);
    }else{
      poly(c,[p(0,0),p(1,0),p(1,h),p(0,h)],lit?'#857b6b':'#625a4e');
      paintFieldstone(c,p,h,0,k.seed+90+i,lit?1.06:.8,k.lod);
      if(k.lod<2)quoins(c,p,h,lit,len);
      line(c,p(0,h-4.2),p(1,h-4.2),lit?'#b8ae97':'#8c8472',.35);
      for(const s of [.36,.64])roundWindow(c,p,s,.32/len,h-3.6,2.4,lit,k.lod);
      if(k.lod<2)line(c,p(.5,h-3.6),p(.5,h-1.6),lit?'#b8ae97':'#8c8472',.22);
      roundWindow(c,p,.5,.18/len,h*.45,1.6,lit,k.lod);
    }
    if(i===0){
      if(!timber&&k.lod<2)roundWindow(c,p,.5,.95/len,0,3.6,lit,k.lod);
      door(c,p,.5,.75/len,3.1,k.lod);
    }
  }
  return e;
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
  const T=[.3,.03,.7,.27],N=[.13,.25,.87,.72],C=[.25,.7,.75,.95];
  const tH=timber?13.5:19.5,nH=timber?7:8.2,nRise=timber?7.5:6.4,cH=timber?6:6.6,cRise=timber?6:5.2;
  const rise=timber?10:5.2;
  const bounds=buildingBounds(building);
  const tip=up(L.point(.5,.15),tH+rise+1.8);
  bounds[1]=Math.min(bounds[1],tip[1]-1);
  return structureSurface(bounds,c=>{
    const k={c,point:L.point,quad:L.quad,turn:L.turn,frozen,lod,seed};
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
      weatheredGable(c,L,{rect,h,rise,material:timber?'dark':'slate',frozen,lod,seed:seed+(east?37:0)});
    };
    add(.5,.83,block(C,cH,cRise,[.5],true));
    add(.5,.49,block(N,nH,nRise,[.2,.5,.8],false));
    add(.5,.15,()=>cap(k,tower(k,T,tH,{timber}),rise,timber?'school':'slate'));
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
