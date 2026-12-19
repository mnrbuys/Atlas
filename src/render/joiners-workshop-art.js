import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { box, layout, line, mix, poly, up, walls } from './brewing-art.js';
import { roofFaceLit, weatheredRoof } from './roof-weathering.js';

// Model +t is the entrance edge. The roof ridge follows the long axis.
const WALL = [.13, .09, .87, .83];
const ROOF = [.09, .055, .91, .89];
const EAVE = 5.3, RISE = 3.25;

function paintShingles(c, face, frozen, lod, seed) {
  const lit = roofFaceLit(face, RISE);
  weatheredRoof(c, face, { material: 'boards', lit, frozen, lod, seed });
  if (frozen) return;
  const [a,b,d,f] = face;
  const at = (s,t) => mix(mix(a,b,s), mix(f,d,s), t);
  const rows = [8,5,3][lod], cols = [13,8,4][lod];
  for (let j = 0; j < rows; j++) {
    const t = j / rows, next = (j + 1) / rows;
    for (let i = 0; i <= cols; i++) {
      const shift = (j % 2) * .5;
      const l = Math.max(0, (i - shift) / cols), r = Math.min(1, (i + 1 - shift) / cols);
      if (r <= l) continue;
      const n = j * (cols + 1) + i, mid = (l + r) / 2;
      const toe = Math.max(0, t + (hash(seed,n,11) - .5) * .24 / rows);
      poly(c, [at(l,t),at(mid,toe),at(r,t),at(r,next),at(l,next)],
        hash(seed,n,12) > .52 ? '#d2af7825' : '#312b2633');
      line(c, at(l,t), at(mid,toe), '#2c251e85', .15);
      line(c, at(mid,toe), at(r,t), '#2c251e85', .15);
      if (lod < 2 && l > 0) line(c, at(l,t), at(l,next), '#30281e80', .12);
      if (lod === 0) line(c, at(mid,t+.16/rows), at(mid+(r-l)*.08,next-.12/rows),
        lit ? '#d3b88a65' : '#ad927052', .11);
    }
  }
  line(c, a, b, '#453a2e', .32);
}

function workBay(c, L, p, lit, lod, seed) {
  const { point, quad, turn } = L;
  const jambs = [.19,.81], top = 4.1;
  poly(c, [p(.19,0),p(.81,0),p(.81,top),p(.19,top)], '#332c23');
  const beam = lit ? '#65503a' : '#4e3e30';
  for (const s of jambs) {
    line(c, p(s,0), p(s,top), beam, .48);
    if (lod === 0) line(c, p(s,.25), p(s,top-.12), '#ad8d645e', .13);
  }
  line(c, p(.17,top), p(.83,top), beam, .49);
  if (lod === 2) return;
  // Bench and stock flank the entry; neither occupies the centre approach.
  const bench = () => {
    for (const s of [.17,.34]) for (const t of [.84,.91])
      line(c, point(s,t), up(point(s,t),1.48), '#57432f', .30);
    box(c, quad(.15,.83,.36,.92), 1.45,.24,turn,['#6d5037','#866746','#a7875e']);
    if (lod === 0) {
      for (const t of [.85,.875,.90]) line(c,up(point(.16,t),1.70),up(point(.35,t),1.70),'#644c356d',.11);
      // Wooden mallet and a narrow iron chisel on the bench top.
      line(c,up(point(.19,.87),1.76),up(point(.25,.87),1.76),'#c1a477',.17);
      line(c,up(point(.20,.85),1.77),up(point(.20,.89),1.77),'#6b4c32',.32);
      line(c,up(point(.27,.88),1.73),up(point(.33,.90),1.73),'#93958b',.13);
    }
  };
  const rack = () => {
    for (const s of [.68,.83]) line(c,point(s,.87),up(point(s,.87),1.25),'#5a4531',.28);
    for (let i=0;i<(lod===0?4:2);i++) {
      const inset=(i%2)*.018;
      box(c,quad(.66+inset,.845,.85,.91-inset),.22+i*(lod===0?.23:.46),.18,turn,
        ['#71583f','#8e704f',i%2?'#a98b63':'#b29870']);
    }
  };
  const chest = () => {
    box(c,quad(.70,.927,.84,.978),0,.68,turn,['#725239','#92704c','#a48358']);
    box(c,quad(.69,.921,.85,.984),.68,.14,turn,['#6b5038','#886846','#b18e5f']);
  };
  const props = [[.25,.88,bench],[.76,.88,rack]];
  if (lod === 0) {
    props.push([.77,.96,chest]);
    for (let i=0;i<15;i++) {
      const s=.15+hash(seed,i,31)*.23,t=.87+hash(seed,i,32)*.105;
      const a=point(s,t),b=point(s+.012,t+.009),m=up(mix(a,b,.5),.09);
      line(c,a,m,'#bca174',.12);line(c,m,b,'#9b7e54',.10);
    }
  }
  props.sort((a,b)=>point(a[0],a[1])[1]-point(b[0],b[1])[1]);
  for (const [, , draw] of props) draw();
}

export function makeJoinersWorkshopSurface(building, frozen, lod=0, seed=0) {
  const L=layout(building), {quad,turn}=L;
  const g=quad(...WALL),e=g.map(p=>up(p,EAVE));
  const ridge=[up(mix(e[0],e[1],.5),RISE),up(mix(e[3],e[2],.5),RISE)];
  const surface=structureSurface(buildingBounds(building),c=>{
    castShadow(c,g,EAVE+RISE);
    walls(c,{g,e,h:EAVE,turn,gables:[0,2],ridgeFor:i=>ridge[i===0?0:1],rise:RISE,
      plinth:.64,upper:'plaster',lod,seed,openings:(i,p,lit)=>{
        if(i===2){workBay(c,L,p,lit,lod,seed);return;}
        if(i===1||i===3){
          for(const [a,b] of [[.06,.25],[.94,.75]])
            line(c,p(a,4.95),p(b,3.8),lit?'#70543b':'#534233',.35);
          poly(c,[p(.43,2.4),p(.57,2.4),p(.57,3.55),p(.43,3.55)],'#373027');
          if(lod<2)line(c,p(.41,2.36),p(.59,2.36),'#967b55',.25);
        }
      }});
    const r=quad(...ROOF).map(p=>up(p,EAVE));
    const a=up(mix(r[0],r[1],.5),RISE),b=up(mix(r[3],r[2],.5),RISE);
    const faces=[[r[0],r[3],b,a],[r[1],r[2],b,a]];
    faces.sort((x,y)=>x[0][1]+x[1][1]-y[0][1]-y[1][1]);
    for(const [i,face] of faces.entries())paintShingles(c,face,frozen,lod,seed+i*17);
    line(c,a,b,frozen?'#dce4e4':'#665643',.34);
  },[4,2,1][lod]??1);
  return {...surface,effects:{}};
}
