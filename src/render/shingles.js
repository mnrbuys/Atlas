import { clamp, hash, mix } from '../math.js';
import { path, polygon } from './chunk-surface.js';

// Sun-bleached and damp timber, nominal shingle width, exposure and edge wear.
// Roof-wide choices use the site seed. Individual slopes get their own grain.
const finishes = {
  oak:       [[155,122,84], [117,105,86], 1.16, 1.22, .65],
  chestnut:  [[142,95,65],  [108,82,65],  1.07, 1.38, .88],
  silver:    [[155,147,129],[116,115,105],1.24, 1.13, .52],
  smoke:     [[105,88,73],  [77,72,66],   .98,  1.18, .93],
  moss:      [[129,119,86], [91,91,72],   1.31, 1.38, 1],
  ash:       [[131,126,119],[86,91,90],   .94,  1.02, .46],
  walnut:    [[123,91,70],  [92,74,61],   1.24, 1.3,  .75],
  elm:       [[153,132,103],[104,100,88], 1.01, 1.17, .8],
};
const point = (a,b,t) => [mix(a[0],b[0],t),mix(a[1],b[1],t)];
const length = (a,b) => Math.hypot(a[0]-b[0], a[1]-b[1]);
function stroke(c,a,b,color,width) {
  c.strokeStyle=color;
  c.lineWidth=width;
  path(c,[a,b]);
  c.stroke();
}

export function shingleStyle(finish, seed) {
  const [dry, aged, width, exposure, wear] = finishes[finish];
  const age = hash(seed,0,811);
  return {
    wood:dry.map((v,i)=>mix(v,aged[i],age)),
    width:width*(.73+.26*hash(seed,1,811)),
    exposure:exposure*(1.13+.34*hash(seed,2,811)),
    wear:wear*(.66+.5*age),
    damp:hash(seed,3,811),
  };
}

// Work from eaves to ridge so each course covers the heads of the one below.
// A collapsed ridge also works for hips, vents and spires.
export function paintShingles(c,face,{finish='elm',lit,lod=0,seed=0,roofSeed=seed,modelScale=1,at,outline=face}) {
  const [a,b,d,f]=face;
  at ??= (s,t)=>point(point(a,b,s),point(f,d,s),t);
  const {wood,width,exposure,wear,damp}=shingleStyle(finish,roofSeed);
  const density=modelScale*[1,.63,.34][lod];
  const rows=clamp(Math.round(length(at(.5,0),at(.5,1))*density/exposure),2,[14,8,4][lod]);
  const cols=clamp(Math.round(length(a,b)*density/width),2,[24,13,6][lod]);
  const tone=(gain,green=0)=>{
    const k=gain*(lit?1.07:.76);
    return 'rgb('+wood.map((v,i)=>Math.round(k*v+green*[-5,4,-7][i])).join(',')+')';
  };
  c.save();
  c.globalAlpha=1;
  c.globalCompositeOperation='source-over';
  polygon(c,outline,tone(.73));
  c.clip();
  const stain=hash(seed,0,812);
  const taper=length(f,d)/Math.max(.001,length(a,b));
  for(let row=0;row<rows;row++){
    const offset=(row%2)*.5+.28*(hash(seed,row,813)-.5);
    const count=Math.max(2,Math.round(cols*mix(1,taper,row/rows)));
    const edge=i=>clamp((i+offset+.53*(hash(seed,row*41+i,814)-.5))/count,0,1);
    const head=Math.min(1,(row+1.3)/rows);
    const sag=s=>(row+.13*wear*Math.sin(s*6+row*.7))/rows;
    for(let i=-1;i<=count;i++){
      const l=edge(i),r=edge(i+1);
      if(r<=l)continue;
      const id=row*41+i, rand=n=>hash(seed,id,815+n);
      const slip=(rand(0)-.5)*.43*wear/rows;
      const t=row?sag(l)+slip:0, u=row?sag(r)+slip+(rand(1)-.5)*.16*wear/rows:0;
      const mid=mix(l,r,.35+.3*rand(2));
      const chip=(rand(3)<.23? .34:.08)*wear*rand(4)/rows;
      const toe=at(mid,(t+u)*.5+chip);
      const left=at(l,t),right=at(r,u);
      const wet=Math.max(0,1-row/rows*2.7-Math.abs(mid-stain)*1.7)*(.45+damp);
      const repair=rand(5)<.04? .21:0;
      const gain=1.08+(rand(6)-.5)*(.21+.17*wear)+repair-wet*.23;
      polygon(c,[left,toe,right,at(r,head),at(l,head)],tone(gain,wet));
      // A split face catches the light on one side of the grain.
      if(lod===0 && rand(11)>.3){
        polygon(c,[left,toe,at(mid+(r-l)*.09,head),at(l,head)],
          rand(12)>.5?'#e7d4aa2e':'#291e1830');
      }
      if(lod<2){
        stroke(c,left,at(l,head),'#271e195c',.11);
        if(lod===0){
          const x=mix(l,r,.18+.62*rand(7));
          stroke(c,at(x,t+.16/rows),at(x+(r-l)*.06,t+(.55+.43*rand(8))/rows),
            rand(9)<.53?'#33261c75':'#e0c89959',.12);
          if(chip>.09/rows)stroke(c,toe,at(mid,t+.68/rows),'#251d17aa',.12);
          if(rand(10)>.42)stroke(c,at(l,t+.1/rows),at(mid,(t+u)*.5+chip+.1/rows),'#ecd6a34d',.11);
        }
      }
      c.strokeStyle=lod===2?'#261e173d':'#271d177d';
      c.lineWidth=lod===0?.16:.21;
      path(c,[left,toe,right]);
      c.stroke();
    }
  }
  c.restore();
  c.strokeStyle='#382d24';
  c.lineWidth=.33/modelScale;
  path(c,Array.from({length:11},(_,i)=>at(i/10,0)));
  c.stroke();
}
