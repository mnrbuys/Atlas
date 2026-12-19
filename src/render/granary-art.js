import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { mix, up, poly, line, oval, shadow, layout, box, roofFace, sackPile, barrel } from './brewing-art.js';
import { roughBoards } from './rough-timber.js';
import { roofFaceLit, weatheredRoof } from './roof-weathering.js';

const visible=(i,turn)=>{const f=(i+turn)&3;return f===1||f===2;};

// Staddle stone: a tapered stone pillar with a mushroom cap that stopped
// rats climbing into the grain.
function staddle(c,[x,y],floor,frozen){
  shadow(c,[x,y],.75,.28);
  const top=y-floor+.45;
  poly(c,[[x-.42,y],[x+.42,y],[x+.22,top],[x-.22,top]],'#8d8676');
  poly(c,[[x,y],[x+.42,y],[x+.22,top],[x,top]],'#6f6a5e');
  oval(c,[x,top],.78,.34,frozen?'#c9cfcd':'#a29b8a');
  oval(c,[x,top-.12],.7,.28,frozen?'#dfe5e4':'#b5ae9c');
}
function crates(c,L,s,t,seed,lod){
  shadow(c,L.point(s,t),1.7,.6);
  const n=lod===0?4+Math.floor(hash(seed,0,51)*3):3;
  for(let k=0;k<n;k++){
    const ds=(k%2)*.07,dt=((k>>1)%2)*.07,z=k>=4?.95:0;
    const g=L.quad(s-.035+ds-.035,t-.035+dt-.035,s+.035+ds-.035,t+.035+dt-.035);
    const e=box(c,g,z,.95,L.turn,['#6e4f34','#8f6a44','#a98457']);
    if(lod===0)line(c,mix(e[0],e[3],.5),mix(e[1],e[2],.5),'#5f442e',.12);
  }
}

// Granary (4 x 4): a weatherboarded timber store raised on nine staddle
// stones, with a shingled hipped roof, a loading door reached by a ladder,
// louvred vents and sacks, crates and barrels in the yard.
export function makeGranarySurface(building,frozen,lod=0,seed=0){
  const L=layout(building),{point,quad,turn}=L;
  const small=building.type==='small-granary';
  const rect=small?[.17,.17,.83,.83]:[.18,.18,.82,.82];
  const floor=small?1.65:2.4,wallH=small?4.25:5.2,roofRise=small?2.85:4.8;
  const ground=quad(...rect),g=ground.map(p=>up(p,floor)),e=g.map(p=>up(p,wallH));
  const ladderFront=visible(2,turn);
  const surface=structureSurface(buildingBounds(building),c=>{
    castShadow(c,ground,floor+wallH+roofRise*.625);
    for(const [k,t] of [.96,.99].entries())oval(c,point(.5,t),(1.1-k*.2)*(small?.55:1),small?.24:.42,'#7c5c4470');
    const ladder=()=>{
      const rails=(small?[.42,.58]:[.45,.55]).map(s=>[point(s,.97),up(point(s,rect[3]),floor+.05)]);
      const rungs=small?4:5;
      for(let n=1;n<rungs;n++){const [a,b]=rails.map(([f,h])=>mix(f,h,n/rungs));line(c,a,b,'#4c3828',small?.23:.3);}
      for(const [f,h] of rails)line(c,f,h,'#5b4331',small?.30:.42);
    };
    const center=point(.5,.5)[1];
    const props=[];
    if(small&&lod<2){
      const p=point(.86,.9);
      props.push({y:p[1],draw:()=>{
        c.save();c.translate(...p);c.scale(.55,.55);
        if(hash(seed,0,53)<.5)barrel(c,[0,0],1.45,.62);
        else sackPile(c,[0,0],seed,1);
        c.restore();
      }});
    }else if(lod<2){
      const slots=[[.06,.24],[.94,.26],[.08,.9],[.92,.9],[.26,.05]];
      const kinds=[
        p=>sackPile(c,p,seed+1,lod===0?5+Math.floor(hash(seed,1,52)*4):4),
        (p,s)=>crates(c,L,s[0],s[1],seed+2,lod),
        p=>{barrel(c,p,1.45,.62);if(lod===0)barrel(c,[p[0]+1.35,p[1]+.4],1.3,.56);},
      ];
      const o=Math.floor(hash(seed,0,53)*3);
      slots.forEach((s,k)=>{if(hash(seed,k,54)>.7)return;const p=point(...s);props.push({y:p[1],draw:()=>kinds[(k+o)%3](p,s)});});
    }
    props.filter(p=>p.y<center).sort((a,b)=>a.y-b.y).forEach(p=>p.draw());
    if(!ladderFront)ladder();
    // Staddle stones and the sill beam they carry.
    const positions=small?[.24,.76]:[.24,.5,.76],stones=[];
    for(const s of positions)for(const t of positions)stones.push(point(s,t));
    stones.sort((a,b)=>a[1]-b[1]).forEach(p=>{
      if(!small){staddle(c,p,floor,frozen);return;}
      c.save();c.translate(...p);c.scale(.55,.55);staddle(c,[0,0],floor/.55,frozen);c.restore();
    });
    for(let i=0;i<4;i++){
      if(!visible(i,turn))continue;
      const j=(i+1)&3,lit=((i+turn)&3)===2;
      const p=(s,z)=>up(mix(g[i],g[j],s),z),H=wallH;
      poly(c,[g[i],g[j],up(g[j],-.38),up(g[i],-.38)],'#594737');
      roughBoards(c,(s,z)=>p(s,z*H),{lod,seed:seed+i,lit,count:small?6:11});
      for(const s of (small?[.02,.98]:[.02,.5,.98])){
        line(c,p(s,0),p(s,H),'#4c3828',small?.32:.5);
      }
      if(i===2){
        const w=small?.19:.14,z=H*.69;
        poly(c,[p(.5-w,0),p(.5+w,0),p(.5+w,z),p(.5-w,z)],'#47372b');
        roughBoards(c,(d,s)=>p(.5+(s*2-1)*(w-.025),.10+d*(z-.24)),{lod,seed:seed+20,lit,count:4});
        if(lod<2)line(c,p(.53-w,z*.17),p(.47+w,z*.82),lit?'#68543e':'#493b30',.24);
      }else{
        poly(c,[p(.4,H*.44),p(.6,H*.44),p(.6,H*.75),p(.4,H*.75)],'#2f2a24');
        if(lod<2)for(const z of [.52,.60,.68])line(c,p(.41,z*H),p(.59,z*H),lit?'#8b7656':'#6a5540',.18);
      }
    }
    // Keep the existing hipped silhouette; only the full-size roof is shingled.
    const cen=up(point(.5,.5),floor+wallH);
    const eave=e.map(p=>[cen[0]+(p[0]-cen[0])*1.18,cen[1]+(p[1]-cen[1])*1.18+.55]);
    const peak=up(point(.5,.5),floor+wallH+roofRise);
    for(const i of [0,1,2,3].sort((a,b)=>mix(eave[a],eave[(a+1)&3],.5)[1]-mix(eave[b],eave[(b+1)&3],.5)[1])){
      const j=(i+1)&3,face=[eave[i],eave[j],peak,peak];
      if(small)roofFace(c,face,mix(eave[i],eave[j],.5)[0]<peak[0],frozen,lod,seed+i,'thatch');
      else weatheredRoof(c,face,{material:'shingles',finish:'silver',roofSeed:seed,lit:roofFaceLit(face,roofRise+.55),frozen,lod,seed:seed+i});
    }
    line(c,peak,up(peak,.5),frozen?'#e8eded':small?'#6f5638':'#574e41',.5);
    if(ladderFront)ladder();
    props.filter(p=>p.y>=center).sort((a,b)=>a.y-b.y).forEach(p=>p.draw());
  },[4,2,1][lod]??1);
  return {...surface,effects:{}};
}
