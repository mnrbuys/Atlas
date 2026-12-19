import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { box, layout, line, mix, oval, poly, up, walls } from './brewing-art.js';
import { roofFaceLit, weatheredRoof } from './roof-weathering.js';

// Model +t is the street front; the ridge runs along the five-cell width.
const WALL = [.09,.12,.91,.77], ROOF = [.055,.08,.945,.86];
const EAVE = 5.2, RISE = 2.85;

function paintRoof(c,L,frozen,lod,seed){
  const r=L.quad(...ROOF).map(p=>up(p,EAVE));
  const a=up(mix(r[0],r[3],.5),RISE),b=up(mix(r[1],r[2],.5),RISE);
  const faces=[[r[0],r[1],b,a],[r[3],r[2],b,a]];
  faces.sort((x,y)=>x[0][1]+x[1][1]-y[0][1]-y[1][1]);
  for(const [i,face] of faces.entries()){
    const lit=roofFaceLit(face,RISE),salt=seed+17*i;
    weatheredRoof(c,face,{material:'boards',lit,frozen,lod,seed:salt});
    if(frozen)continue;
    const [l,r,d,f]=face,at=(s,t)=>mix(mix(l,r,s),mix(f,d,s),t);
    const rows=[7,5,3][lod],cols=[15,9,5][lod];
    for(let j=0;j<rows;j++)for(let k=0;k<=cols;k++){
      const shift=(j%2)*.5,s=Math.max(0,(k-shift)/cols),e=Math.min(1,(k+1-shift)/cols);
      if(e<=s)continue;
      const t=j/rows,h=(j+1)/rows,m=(s+e)/2,n=j*(cols+1)+k;
      const toe=Math.max(0,t+(hash(salt,n,21)-.5)*.24/rows);
      poly(c,[at(s,t),at(m,toe),at(e,t),at(e,h),at(s,h)],hash(salt,n,22)>.5?'#c5a57a35':'#352c2542');
      line(c,at(s,t),at(m,toe),'#352b2488',.15);line(c,at(m,toe),at(e,t),'#352b2488',.15);
      if(lod<2&&s>0)line(c,at(s,t),at(s,h),'#392d2470',.13);
      if(lod===0)line(c,at(m,t+.15/rows),at(m+(e-s)*.12,h-.14/rows),lit?'#d4b68a60':'#a58a6750',.11);
    }
  }
  line(c,a,b,frozen?'#dce4e4':'#665643',.42);
}

function front(c,L,p,lit,lod,seed){
  const {point,quad,turn}=L,oak=lit?'#6a5037':'#4f3d2c';
  const face=(l,r,z,h,col)=>poly(c,[p(l,z),p(r,z),p(r,h),p(l,h)],col);
  // p runs right to left along this wall. The opening straddles s=.5.
  face(.35,.95,0,4.52,'#352b22');
  face(.05,.35,.64,4.52,lit?'#796046':'#5f4936');
  face(.07,.33,1.66,4.36,'#413326');
  face(.07,.33,.64,1.67,lit?'#8a6c4a':'#6d543b');
  for(const s of [.05,.35,.95]){
    line(c,p(s,0),p(s,.65),'#8c8370',.62);
    line(c,p(s,.65),p(s,4.7),oak,.55);
    if(lod===0)line(c,p(s,.8),p(s,4.62),'#ac8c636f',.12);
  }
  line(c,p(.04,4.55),p(.96,4.55),oak,.58);
  for(const [s,d] of [[.05,1],[.35,1],[.95,-1]])line(c,p(s,3.54),p(s+d*.09,4.5),oak,.35);
  if(lod===2)return;
  for(const s of [.115,.16,.205,.25,.295])line(c,p(s,.69),p(s,1.62),'#4d3a2a',.14);
  line(c,p(.06,1.68),p(.34,1.68),'#a38258',.24);
  // Stock is drawn against the face of the shuttered bay, behind its rail.
  for(let i=0;i<(lod===0?6:3);i++){
    const s=.092+i*(lod===0?.042:.085),h=2.35+hash(seed,i,31)*.72;
    line(c,p(s,1.75),p(s+.025,h),i%2?'#a18056':'#b2966b',.32);
    if(lod===0)oval(c,p(s+.025,h),.15,.09,'#c3a97b');
  }
  // Shaving bench and compact pole lathe sit to the left of the centre path.
  const at=(s,t,z=0)=>up(point(s,t),z);
  for(const s of [.18,.37])for(const t of [.83,.93])line(c,at(s,t),at(s,t,1.23),oak,.28);
  box(c,quad(.16,.82,.39,.945),1.20,.22,turn,['#6d5138','#876646','#ab8b60']);
  for(const s of [.24,.42])line(c,at(s,.80),at(s,.80,2.1),oak,.28);
  line(c,at(.23,.80,1.66),at(.43,.80,1.66),'#a9875c',.29);
  line(c,at(.28,.80,1.78),at(.37,.80,1.78),'#c3a275',.49);
  if(lod===0){
    const pole=[at(.22,.80,2.12),at(.29,.80,3.38),at(.38,.80,3.76),at(.45,.80,3.63)];
    for(let i=1;i<pole.length;i++)line(c,pole[i-1],pole[i],'#9c7d52',.19);
    line(c,pole[3],at(.37,.80,1.83),'#c5ad84',.12);
    line(c,at(.21,.89,1.47),at(.34,.89,1.47),'#96978a',.13);
    for(const s of [.19,.35])line(c,at(s,.875,1.47),at(s,.905,1.47),'#634830',.25);
    for(const s of [.19,.24,.29]){
      const q=at(s,.84,1.53);oval(c,q,.28,.13,'#ad8957');oval(c,up(q,.08),.24,.10,'#785d3f');
    }
    for(let i=0;i<14;i++){
      const s=.15+hash(seed,i,33)*.26,t=.89+hash(seed,i,34)*.09;
      const a=at(s,t),b=at(s+.013,t+.01),m=up(mix(a,b,.5),.09);
      line(c,a,m,'#bba176',.11);line(c,m,b,'#927754',.10);
    }
  }
}

export function makeWoodworkerSurface(building,frozen,lod=0,seed=0){
  const L=layout(building),{quad,turn}=L;
  const g=quad(...WALL),e=g.map(p=>up(p,EAVE));
  const ridge=[up(mix(e[0],e[3],.5),RISE),up(mix(e[1],e[2],.5),RISE)];
  const surface=structureSurface(buildingBounds(building),c=>{
    castShadow(c,g,EAVE+RISE);
    walls(c,{g,e,h:EAVE,turn,gables:[1,3],ridgeFor:i=>ridge[i===1?1:0],rise:RISE,
      plinth:.64,upper:'plaster',lod,seed,openings:(i,p,lit)=>{
        if(i===2){front(c,L,p,lit,lod,seed);return;}
        const oak=lit?'#6a5037':'#4f3d2c';
        for(const [a,b] of [[.05,.26],[.95,.74]])line(c,p(a,4.94),p(b,3.7),oak,.34);
        if(i===1||i===3){
          poly(c,[p(.43,2.45),p(.57,2.45),p(.57,3.4),p(.43,3.4)],'#3a3027');
          if(lod<2)line(c,p(.40,2.40),p(.60,2.40),'#8f7450',.24);
        }
      }});
    paintRoof(c,L,frozen,lod,seed);
  },[4,2,1][lod]??1);
  return {...surface,effects:{}};
}
