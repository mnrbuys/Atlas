import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { mix, up, poly, line, oval, shadow, layout, gabled, door, windowOpening, leanTo, sackPile, barrel, basket } from './brewing-art.js';

// A rake and spade leaning together.
function tools(c,[x,y],lod){
  shadow(c,[x,y],1,.35);
  c.save();c.translate(x,y);c.scale(.55,.55);
  line(c,[-1.2,0],[.6,-5.3],'#a28255',.53);
  line(c,[-.1,-5.45],[1.4,-5.05],'#777b72',.57);
  if(lod===0)for(const d of [0,.45,.9])line(c,[-.03+d,-5.43+d*.26],[-.2+d,-4.87+d*.26],'#62675d',.25);
  line(c,[.85,0],[-.25,-3.85],'#715638',.42);
  poly(c,[[.42,-.9],[1.28,-.65],[1.43,.22],[.66,.28]],'#777970');
  c.restore();
}
function woodpile(c,[x,y],lod){
  shadow(c,[x,y],1.8,.5);
  c.save();c.translate(x,y);c.scale(.55,.55);
  for(let row=0;row<3;row++)for(let col=0;col<4-row%2;col++){
    const q=[(col-1.5+(row%2)*.5)*1.13,-.45-row*.8];
    line(c,[q[0]+1.65,q[1]-.88],q,'#765536',.87);
    oval(c,q,.5,.39,'#bb9667');if(lod===0)oval(c,q,.19,.14,'#916943');
  }
  c.restore();
}
// Conical hay rick on a low drum, typical of an English farmyard.
function hayRick(c,[x,y],seed,frozen,lod){
  shadow(c,[x+.5,y+.15],2.3,.75);
  const r=1.9,base=1.1,h=3.1,tip=[x,y-base-h];
  poly(c,[[x-r,y-base],[x+r,y-base],[x+r*.92,y],[x-r*.92,y]],frozen?'#c9d0cd':'#a88d55');
  poly(c,[[x-r*1.08,y-base],tip,[x+r*1.08,y-base]],frozen?'#e4eaea':'#c2a668');
  poly(c,[[x,y-base],tip,[x+r*1.08,y-base]],frozen?'#c3cccc':'#a98f58');
  if(lod<2&&!frozen)for(let i=0;i<(lod===0?20:9);i++){
    const a=[x+(hash(seed,i,201)-.5)*2*r,y-base];
    line(c,a,mix(a,tip,.45+hash(seed,i,202)*.35),i%2?'#8a7144':'#dcc283',.16);
  }
  line(c,tip,up(tip,.6),'#5b4331',.2);
}
// Ivy kept to the wall corners, clear of every door and window.
function ivy(c,p,s,h,seed,frozen,lod){
  if(lod===2)return;
  const top=h*(.5+hash(seed,0,211)*.35),n=lod===0?14:8;
  let prev=p(s,0);
  for(let i=1;i<=n;i++){
    const q=p(s+Math.sin(i*1.3+(seed&7))*.012,top*i/n);
    line(c,prev,q,'#4e5e37',.28);
    for(let j=0;j<(lod===0?3:2);j++){
      const a=hash(seed,i*5+j,212)*Math.PI*2;
      oval(c,[q[0]+Math.cos(a)*.42,q[1]+Math.sin(a)*.28],.24,.17,frozen?'#7f8a6f':j%2?'#5f7a43':'#7d9150');
    }
    prev=q;
  }
}

// Farmhouse (5 x 6): timber-framed, thatched hall on a stone plinth with
// opposed cross-passage doors, shuttered windows between the studs, and an
// attached timber store. Farmyard props and ivy vary by site. No chimney.
export function makeFarmhouseSurface(building,frozen,lod=0,seed=0){
  const L=layout(building),{point,quad,turn}=L;
  const surface=structureSurface(buildingBounds(building),c=>{
    const hallRect=[.08,.10,.70,.80],storeRect=[.70,.47,.88,.78],h=7,rise=5.6;
    castShadow(c,quad(...hallRect),h);
    castShadow(c,quad(...storeRect),4.2);
    for(const [k,t] of [.73,.78,.83].entries())oval(c,point(t,.366),1.1-k*.25,.45,'#7c5c4466');
    for(const [k,t] of [.05,.02].entries())oval(c,point(t,.366),1-k*.25,.42,'#7c5c4466');
    const hall=()=>gabled(c,L,{rect:hallRect,h,rise,alongT:true,plinth:1.2,upper:'plaster',roof:'thatch',lod,frozen,seed,openings:(i,p,lit)=>{
      if(hash(seed,i,213)<.6)ivy(c,p,hash(seed,i,214)<.5?.045:.955,h,seed+i*31,frozen,lod);
      const doorAt=i===1?.38:i===3?.62:null;
      if(doorAt!==null){
        door(c,p,doorAt,.09,4.4,lod);
        for(const s of [.14,.38,.62,.86])if(s!==doorAt)windowOpening(c,p,s,.055,4.15,1.6,lit,lod,'shutter');
      }else for(const s of [.38,.62])windowOpening(c,p,s,.055,4.15,1.6,lit,lod,'shutter');
    }});
    const store=()=>leanTo(c,L,storeRect,5,3.4,frozen,lod,seed+40);
    // The store is attached to the hall's side wall (edge 1). When that wall
    // faces away from the camera the store sits behind the hall and must be
    // painted first, otherwise it overlays the rear roof slope.
    const face=(1+turn)&3,storeInFront=face===1||face===2;
    const hallY=point(.39,.45)[1];
    const items=[{y:hallY,draw:storeInFront?()=>{hall();store();}:()=>{store();hall();}}];
    const hay=p=>hayRick(c,p,seed+5,frozen,lod);
    const sacks=p=>sackPile(c,p,seed+6,lod===2?3:4+Math.floor(hash(seed,1,220)*3));
    const wood=p=>woodpile(c,p,lod);
    const baskets=p=>{basket(c,p);if(lod<2)basket(c,[p[0]+1.4,p[1]+.35]);};
    const yardKinds=[hay,sacks,wood,baskets],smallKinds=[p=>tools(c,p,lod),p=>barrel(c,p,1.45,.6),baskets];
    const o1=Math.floor(hash(seed,0,220)*4),o2=Math.floor(hash(seed,1,221)*3);
    [[.18,.91],[.47,.93],[.80,.91]].forEach((s,k)=>{
      if(hash(seed,k,222)>=.85)return;
      const p=point(...s);items.push({y:p[1],draw:()=>yardKinds[(k+o1)%4](p)});
    });
    if(lod<2)[[.94,.24],[.40,.035]].forEach((s,k)=>{
      if(hash(seed,k,223)>=.75)return;
      const p=point(...s);items.push({y:p[1],draw:()=>smallKinds[(k+o2)%3](p)});
    });
    items.sort((a,b)=>a.y-b.y).forEach(item=>item.draw());
  },[4,2,1][lod]??1);
  return {...surface,effects:{}};
}
