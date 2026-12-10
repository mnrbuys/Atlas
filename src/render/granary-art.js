import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { mix, up, poly, line, oval, shadow, layout, box, roofFace, walls, sackPile, barrel } from './brewing-art.js';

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
// stones, with a thatched hipped roof, a loading door reached by a ladder,
// louvred vents and sacks, crates and barrels in the yard.
export function makeGranarySurface(building,frozen,lod=0,seed=0){
  const L=layout(building),{point,quad,turn}=L;
  const rect=[.18,.18,.82,.82],floor=2.4,wallH=5.2;
  const ground=quad(...rect),g=ground.map(p=>up(p,floor)),e=g.map(p=>up(p,wallH));
  const ladderFront=visible(2,turn);
  const surface=structureSurface(buildingBounds(building),c=>{
    castShadow(c,ground,floor+wallH+3);
    for(const [k,t] of [.96,.99].entries())oval(c,point(.5,t),1.1-k*.2,.42,'#7c5c4470');
    const ladder=()=>{
      const rails=[.45,.55].map(s=>[point(s,.97),up(point(s,.82),floor+.05)]);
      for(let n=1;n<5;n++){const [a,b]=rails.map(([f,h])=>mix(f,h,n/5));line(c,a,b,'#4c3828',.3);}
      for(const [f,h] of rails)line(c,f,h,'#5b4331',.42);
    };
    const center=point(.5,.5)[1];
    const props=[];
    if(lod<2){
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
    const stones=[];for(const s of [.24,.5,.76])for(const t of [.24,.5,.76])stones.push(point(s,t));
    stones.sort((a,b)=>a[1]-b[1]).forEach(p=>staddle(c,p,floor,frozen));
    for(let i=0;i<4;i++)if(visible(i,turn)){const j=(i+1)&3;poly(c,[g[i],g[j],up(g[j],-.45),up(g[i],-.45)],'#5b4331');}
    walls(c,{g,e,h:wallH,turn,upper:'studs',lod,seed,openings:(i,p,lit,H)=>{
      poly(c,[p(0,0),p(1,0),p(1,H),p(0,H)],lit?'#94704b':'#6d5139');
      if(lod<2)for(let z=.5;z<H;z+=lod===0?.48:.78){
        line(c,p(0,z),p(1,z),lit?'#62462f':'#4f3829',.22);
        if(lod===0)line(c,p(.02,z+.12),p(.98,z+.12),lit?'#b68f62':'#8a6a4b',.11);
      }
      for(const s of [.02,.5,.98])line(c,p(s,0),p(s,H),'#4c3828',.5);
      line(c,p(0,0),p(1,0),'#4c3828',.6);line(c,p(0,H),p(1,H),'#4c3828',.45);
      if(i===2){
        poly(c,[p(.36,0),p(.64,0),p(.64,3.6),p(.36,3.6)],'#4a3627');
        poly(c,[p(.38,.1),p(.62,.1),p(.62,3.45),p(.38,3.45)],lit?'#7f5e3f':'#614832');
        if(lod<2){for(const s of [.44,.5,.56])line(c,p(s,.15),p(s,3.4),'#5a412d',.14);line(c,p(.39,.6),p(.61,3),'#a8845a',.2);}
      }else{
        poly(c,[p(.4,2.3),p(.6,2.3),p(.6,3.9),p(.4,3.9)],'#2f2a24');
        if(lod<2)for(const z of [2.7,3.1,3.5])line(c,p(.41,z),p(.59,z),lit?'#a5825a':'#7e6447',.18);
      }
    }});
    // Thatched hipped roof with generous eaves.
    const cen=up(point(.5,.5),floor+wallH);
    const eave=e.map(p=>[cen[0]+(p[0]-cen[0])*1.18,cen[1]+(p[1]-cen[1])*1.18+.55]);
    const peak=up(point(.5,.5),floor+wallH+4.8);
    for(const i of [0,1,2,3].sort((a,b)=>mix(eave[a],eave[(a+1)&3],.5)[1]-mix(eave[b],eave[(b+1)&3],.5)[1])){
      const j=(i+1)&3;
      roofFace(c,[eave[i],eave[j],peak,peak],mix(eave[i],eave[j],.5)[0]<peak[0],frozen,lod,seed+i,'thatch');
    }
    line(c,peak,up(peak,.5),frozen?'#e8eded':'#6f5638',.5);
    if(ladderFront)ladder();
    props.filter(p=>p.y>=center).sort((a,b)=>a.y-b.y).forEach(p=>p.draw());
  },[4,2,1][lod]??1);
  return {...surface,effects:{}};
}
