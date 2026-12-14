import { hash } from '../math.js';
import { line, oval, poly } from './brewing-art.js';

const sun = ['#8b7454','#78624a','#94795a','#77654f','#826d53','#9b8263'];
const shade = ['#624f3e','#57483b','#6b5541','#5b4d40','#605244','#735e4a'];

// The face coordinates run along the grain first, across the boards second.
export function roughBoards(c, at, {lod, seed, lit, count}) {
  const palette=lit?sun:shade;
  poly(c,[at(0,0),at(1,0),at(1,1),at(0,1)],palette[1]);
  if(lod===2)return;
  if(lod===1)count=Math.max(3,Math.round(count*.64));
  let left=0,right=0;
  for(let i=0;i<count;i++){
    const a=i===count-1?1:(i+1+(hash(seed,i,171)-.5)*.55)/count;
    const b=i===count-1?1:(i+1+(hash(seed,i,172)-.5)*.55)/count;
    const knot=.15+hash(seed,i,173)*.69,bow=(hash(seed,i,174)-.5)*.36/count;
    const edge=s=>left+(right-left)*s;
    poly(c,[at(0,left),at(knot,edge(knot)+bow),at(1,right),at(1,b),at(0,a)],
      palette[Math.floor(hash(seed,i,175)*palette.length)]);
    if(lod===0){
      for(let j=0;j<4;j++){
        const s=hash(seed,i*4+j,176)*.80,end=Math.min(.99,s+.08+hash(seed,i*4+j,177)*.25);
        const offset=(.26+j*.13)/count;
        line(c,at(s,edge(s)+offset),at(end,edge(end)+offset+(j%2?.05:-.05)/count),
          j%2?'#c8ad7759':'#392f275c',j%2?.13:.18);
      }
      if(hash(seed,i,178)>.38){
        const q=at(knot,edge(knot)+.54/count);
        oval(c,q,.24,.12,lit?'#554333':'#40342a');
        line(c,q,at(Math.min(.98,knot+.20),edge(knot+.2)+.43/count),'#3f332880',.14);
      }
    }
    if(i>0){
      line(c,at(0,left),at(knot,edge(knot)+bow),'#352b248e',.16);
      line(c,at(knot,edge(knot)+bow),at(1,right),'#352b248e',.16);
    }
    left=a;right=b;
  }
}

export function roughWall(c,p,{base=0,h,rise=0,lod,seed,lit}){
  const height=h-base;
  roughBoards(c,(s,t)=>p(s,base+t*height),{lod,seed,lit,count:Math.ceil(height/.55)});
  if(rise>0)roughBoards(c,(s,t)=>p(.5+(s-.5)*(1-t),h+t*rise),
    {lod,seed:seed+31,lit,count:Math.ceil(rise/.55)});
}
