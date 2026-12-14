import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { paintFieldstone } from './fieldstone.js';
import { roughWall } from './rough-timber.js';
import { up, poly, line, oval, shadow, layout, gabled, door, windowOpening, sackPile, barrel } from './brewing-art.js';

// Storehouses. Both use the shared wall, roof, shadow and prop painters so
// they match the granary, mills and salt house. The door is on the t = 1
// wall (the default entrance side), and they turn with `rotation`.
const wallLen=p=>Math.hypot(p(1,0)[0]-p(0,0)[0],p(1,0)[1]-p(0,0)[1])||1;
const BEAM='#45331f';

function crate(k,[x,y],s=1){
  shadow(k.c,[x,y],1.1*s,.4*s);
  const w=.8*s,h=1.25*s,q=[[x-w,y-w*.5],[x,y-w],[x+w,y-w*.5],[x,y]];
  poly(k.c,[q[3],q[2],up(q[2],h),up(q[3],h)],'#7a5a39');
  poly(k.c,[q[0],q[3],up(q[3],h),up(q[0],h)],'#946e47');
  poly(k.c,q.map(p=>up(p,h)),'#a9844f');
  if(k.lod===0)for(const f of [.3,.7]){line(k.c,up(q[0],h*f),up(q[3],h*f),'#5d4430',.14);line(k.c,up(q[3],h*f),up(q[2],h*f),'#4b3626',.14);}
}
function cratePile(k,p){crate(k,p);crate(k,[p[0]+1.5,p[1]+.45],.9);crate(k,up([p[0]+.55,p[1]+.1],1.25),.8);}
function barrels(k,[x,y]){shadow(k.c,[x,y],1.6,.5);barrel(k.c,[x-.7,y],1.4,.6);barrel(k.c,[x+.7,y+.3],1.3,.56);}
// Two-wheeled handcart left by the door.
function cart(k,[x,y]){
  shadow(k.c,[x,y],1.7,.5);
  poly(k.c,[[x-1.4,y-1.1],[x+1.2,y-1.6],[x+1.6,y-1.1],[x-1,y-.6]],'#7d5c3d');
  line(k.c,[x+1.2,y-1.4],[x+2.6,y-.6],'#5b4331',.25);
  oval(k.c,[x-.2,y-.55],.55,.62,'#4c3828');oval(k.c,[x-.2,y-.55],.3,.36,'#8e6c48');
  if(k.lod<2)sackPile(k.c,[x,y-1.3],k.seed+9,2);
}
const PROPS=[(k,p)=>sackPile(k.c,p,k.seed+1,k.lod===0?6:3),(k,p)=>cratePile(k,p),(k,p)=>barrels(k,p),(k,p)=>cart(k,p)];
function yard(k,slots,items){
  if(k.lod>=2)return;
  const o=Math.floor(hash(k.seed,0,901)*PROPS.length);
  slots.forEach((s,n)=>{
    if(hash(k.seed,n,902)>.8)return;
    const p=k.point(...s),draw=PROPS[(n+o)%PROPS.length];
    items.push({y:p[1],draw:()=>draw(k,p)});
  });
}

// Large storehouse (4 x 5): a two-storey store with a rubble-stone ground
// floor and a weatherboarded loft under a steep thatched roof. Wide double
// cart doors on the front, a loft taking-in door with a hoist beam above,
// and ventilation slits along the sides. Crates, sacks, barrels and a
// handcart are stacked in the yard.
export function makeStorehouseSurface(building,frozen,lod=0,seed=0){
  const L=layout(building);
  const surface=structureSurface(buildingBounds(building),c=>{
    const k={c,point:L.point,quad:L.quad,turn:L.turn,frozen,lod,seed};
    const R=[.12,.1,.88,.8],stone=3.6,h=8.6,rise=6;
    castShadow(c,k.quad(...R),h+rise*.62);
    const items=[];
    items.push({y:k.point(.5,.45)[1],draw:()=>gabled(c,L,{rect:R,h,rise,alongT:true,roof:'thatch',lod,frozen,seed,
      paintUpper:(c,p,{rise,lod,seed,lit})=>{
        poly(c,[p(0,0),p(1,0),p(1,stone),p(0,stone)],lit?'#857b6b':'#625a4e');
        paintFieldstone(c,p,stone,0,seed,lit?1.08:.8,lod);
        roughWall(c,p,{base:stone,h,rise,lod,seed:seed+60,lit});
        line(c,p(0,stone),p(1,stone),BEAM,.65);
        for(const s of [.02,.5,.98])line(c,p(s,stone),p(s,h),BEAM,.5);
        line(c,p(0,h-.1),p(1,h-.1),BEAM,.5);
        if(lod===0)for(const [a,b] of [[.04,.46],[.54,.96]])line(c,p(a,stone+.3),p(b,h-.4),'#5b4331',.32);
      },
      openings:(i,p,lit)=>{
        const len=wallLen(p);
        if(i===2){
          // Double cart doors in a timber frame, loft door and hoist above.
          const w=1.9/len;
          poly(c,[p(.5-w*1.12,0),p(.5+w*1.12,0),p(.5+w*1.12,4.1),p(.5-w*1.12,4.1)],'#4a3828');
          for(const side of [-1,1]){
            const a=.5+side*w*.04,b=.5+side*w;
            poly(c,[p(a,.05),p(b,.05),p(b,3.8),p(a,3.8)],side<0?'#7d5c3f':'#735438');
            if(lod<2){for(const f of [.25,.5,.75])line(c,p(a+(b-a)*f,.1),p(a+(b-a)*f,3.7),'#5a4130',.13);
              line(c,p(a,.6),p(b,3.2),'#5d4430',.28);for(const z of [.9,2.9])line(c,p(a,z),p(b,z),'#2f2a26',.2);}
          }
          windowOpening(c,p,.5,.6/len,5.2,2.2,lit,lod,'shutter');
          const centre=k.point(.5,.45),m=p(.5,0),dx=m[0]-centre[0],dy=m[1]-centre[1],l=Math.hypot(dx,dy)||1;
          const root=p(.5,h+1.2),tip=[root[0]+dx/l*2,root[1]+dy/l*2];
          line(c,root,tip,'#5b4331',.5);
          if(lod<2){line(c,tip,[tip[0],tip[1]+3],'#c9b085',.12);oval(c,[tip[0],tip[1]+3.2],.4,.32,'#b49a70');}
        }else{
          // Narrow vent slits: storehouses kept goods dry and cool.
          for(const s of [.25,.5,.75])poly(c,[p(s-.06/len,.9),p(s+.06/len,.9),p(s+.06/len,2.5),p(s-.06/len,2.5)],'#2b2520');
          for(const s of [.3,.7])windowOpening(c,p,s,.4/len,5.4,1.4,lit,lod,'louvre');
        }
      }})});
    for(const [n,d] of [0,.04,.08].entries())oval(c,k.point(.5,.86+d),1.9-n*.3,.62,'#7c5c4470');
    yard(k,[[.06,.9],[.85,.92],[.94,.4],[.05,.3],[.3,.95]],items);
    items.sort((a,b)=>a.y-b.y).forEach(item=>item.draw());
  },[4,2,1][lod]??1);
  return {...surface,effects:{}};
}

// Small storehouse (3 x 3): a basic single-storey board store raised on
// stone padstones to keep out damp and vermin, with a low thatched roof,
// one plank door up a step, and a few sacks and a barrel outside.
export function makeSmallStorehouseSurface(building,frozen,lod=0,seed=0){
  const L=layout(building);
  const surface=structureSurface(buildingBounds(building),c=>{
    const k={c,point:L.point,quad:L.quad,turn:L.turn,frozen,lod,seed};
    const R=[.16,.14,.84,.76],lift=.9,h=4.2,rise=3.6;
    castShadow(c,k.quad(...R),h+rise*.6);
    // Padstones under the corners and mid-points.
    const pads=[];for(const s of [R[0],.5,R[2]])for(const t of [R[1],(R[1]+R[3])/2,R[3]])pads.push(k.point(s,t));
    pads.sort((a,b)=>a[1]-b[1]).forEach(([x,y])=>{poly(c,[[x-.5,y],[x+.5,y],[x+.4,y-lift],[x-.4,y-lift]],'#8d8676');oval(c,[x,y-lift],.5,.22,'#a29b8a');});
    const items=[];
    // The model is lifted onto the padstones by drawing it at a raised base.
    const raised={...L,quad:(...r)=>L.quad(...r).map(p=>up(p,lift)),point:(s,t)=>up(L.point(s,t),lift)};
    items.push({y:k.point(.5,.45)[1],draw:()=>gabled(c,raised,{rect:R,h,rise,alongT:true,roof:'thatch',lod,frozen,seed,
      paintUpper:(c,p,{rise,lod,seed,lit})=>{
        roughWall(c,p,{base:0,h,rise,lod,seed:seed+70,lit});
        for(const s of [.02,.98])line(c,p(s,0),p(s,h),BEAM,.45);
        line(c,p(0,.05),p(1,.05),BEAM,.5);line(c,p(0,h-.1),p(1,h-.1),BEAM,.4);
      },
      openings:(i,p,lit)=>{
        const len=wallLen(p);
        if(i===2){
          door(c,p,.5,.85/len,3.1,lod);
          // Single stone step up to the raised floor.
          const a=up(p(.5-1/len,0),-lift),b=up(p(.5+1/len,0),-lift);
          poly(c,[a,b,up(b,lift*.55),up(a,lift*.55)],'#8d8676');
        }else poly(c,[p(.47,1.6),p(.53,1.6),p(.53,2.8),p(.47,2.8)],'#2b2520');
      }})});
    oval(c,k.point(.5,.84),1.1,.4,'#7c5c4470');
    yard(k,[[.08,.9],[.9,.88]],items);
    items.sort((a,b)=>a.y-b.y).forEach(item=>item.draw());
  },[4,2,1][lod]??1);
  return {...surface,effects:{}};
}
