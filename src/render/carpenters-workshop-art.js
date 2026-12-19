import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { box, layout, line, mix, oval, poly, up, walls } from './brewing-art.js';
import { roofFaceLit, weatheredRoof } from './roof-weathering.js';

const WALL = [.13,.12,.87,.76], ROOF = [.075,.075,.925,.83];
const EAVE = 5.1, RISE = 3.65;

function paintFront(c,L,p,lit,lod,seed){
  const {point,quad,turn}=L, oak=lit?'#654c34':'#4c3b2b';
  poly(c,[p(.10,0),p(.90,0),p(.90,4.35),p(.10,4.35)],'#362d24');
  for(const s of [.10,.90]){
    line(c,p(s,0),p(s,.66),'#8e8470',.64);
    line(c,p(s,.66),p(s,4.55),oak,.55);
    line(c,p(s,3.38),p(s<.5?s+.14:s-.14,4.36),oak,.36);
  }
  line(c,p(.08,4.42),p(.92,4.42),oak,.58);
  if(lod===2)return;
  const at=(s,t,z=0)=>up(point(s,t),z);
  // Keep the centre approach clear. The split stock and workbench sit to either side.
  const bench=()=>{
    for(const s of [.19,.35])for(const t of [.80,.92])line(c,at(s,t),at(s,t,1.35),oak,.29);
    box(c,quad(.16,.78,.38,.94),1.31,.24,turn,['#6d5037','#8d6a47','#ae8d60']);
    const a=at(.22,.86,1.6),b=at(.22,.86,2.52);
    line(c,a,b,'#7f8278',.29);
    line(c,b,at(.32,.86,2.55),'#94714b',.23);
    if(lod===0){
      line(c,at(.27,.90,1.62),at(.35,.90,1.62),'#c4a374',.18);
      line(c,at(.28,.875,1.63),at(.28,.925,1.63),'#79583b',.35);
      for(let i=0;i<11;i++){
        const s=.15+hash(seed,i,31)*.23,t=.88+hash(seed,i,32)*.10;
        line(c,at(s,t),at(s+.018,t+.009,.05),i%2?'#b59869':'#8c724f',.12);
      }
    }
  };
  const stock=()=>{
    const n=lod===0?5:3;
    for(let i=0;i<n;i++){
      const shift=(i%2)*.012;
      box(c,quad(.66+shift,.80,.85,.91-shift),.14+i*.20,.15,turn,
        ['#775b40','#96744f',i%2?'#b19266':'#c0a376']);
    }
    if(lod===0){
      const a=at(.74,.82,.39),b=at(.75,.72,.39),end=a[1]>b[1]?a:b;
      line(c,a,b,'#624b36',.58);oval(c,end,.29,.21,'#b79566');oval(c,end,.14,.10,'#94744f');
    }
  };
  const props=[[at(.27,.86)[1],bench],[at(.75,.86)[1],stock]];
  props.sort((a,b)=>a[0]-b[0]).forEach(([,draw])=>draw());
}

export function makeCarpentersWorkshopSurface(building,frozen,lod=0,seed=0){
  const L=layout(building),{quad,turn}=L;
  const g=quad(...WALL),e=g.map(p=>up(p,EAVE));
  const ridge=[up(mix(e[0],e[3],.5),RISE),up(mix(e[1],e[2],.5),RISE)];
  const surface=structureSurface(buildingBounds(building),c=>{
    castShadow(c,g,EAVE+RISE);
    walls(c,{g,e,h:EAVE,turn,gables:[1,3],ridgeFor:i=>ridge[i===1?1:0],rise:RISE,
      plinth:.64,upper:'plaster',lod,seed,openings:(i,p,lit)=>{
        if(i===2){paintFront(c,L,p,lit,lod,seed);return;}
        if(i===1||i===3){
          for(const [a,b] of [[.06,.24],[.94,.76]])line(c,p(a,4.84),p(b,3.57),lit?'#72563c':'#574331',.34);
          poly(c,[p(.43,2.45),p(.57,2.45),p(.57,3.46),p(.43,3.46)],'#3b3128');
        }
      }});
    const r=quad(...ROOF).map(p=>up(p,EAVE));
    const a=up(mix(r[0],r[3],.5),RISE),b=up(mix(r[1],r[2],.5),RISE);
    const faces=[[r[0],r[1],b,a],[r[3],r[2],b,a]];
    faces.sort((x,y)=>x[0][1]+x[1][1]-y[0][1]-y[1][1]);
    for(const [i,face] of faces.entries()){
      const lit=roofFaceLit(face,RISE);
      weatheredRoof(c,face,{material:'honey',lit,frozen,lod,seed:seed+19*i});
      const [l,r]=face;
      line(c,l,r,frozen?'#b5c2c2':lit?'#8a7147':'#6d593b',.54);
      if(!frozen&&lod<2)for(let k=0;k<(lod===0?25:12);k++){
        const n=lod===0?25:12,t=(k+.5)/n;
        const q=mix(l,r,t),tip=[q[0]+(hash(seed+i,k,45)-.5)*.23,q[1]+.17+hash(seed+i,k,46)*.26];
        line(c,up(q,.19),tip,lit?'#b59a62':'#8b754e',.13);
      }
    }
    line(c,a,b,frozen?'#dce4e4':'#76613e',.62);
    line(c,up(a,.16),up(b,.16),frozen?'#e1e9e9':'#aa8e59',.32);
  },[4,2,1][lod]??1);
  return {...surface,effects:{}};
}
