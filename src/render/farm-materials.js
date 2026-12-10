import { hash } from '../math.js';

const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
function stroke(c,a,b,color,width){c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=color;c.lineWidth=width;c.stroke();}

// Keep broad fibres at mid zoom and add fine strands at close zoom.
export function thatchGrain(c,a,b,d,e,seed,lod){
  if(lod>=2)return;
  c.save();c.beginPath();c.moveTo(...a);for(const p of [b,d,e])c.lineTo(...p);c.closePath();c.clip();
  const count=lod===0?112:48;
  for(let i=0;i<count;i++){
    const t=(i+hash(seed,i,121))/count,z=hash(seed,i,122);
    const ridge=mix(e,d,t),edge=mix(a,b,t);
    const start=mix(ridge,edge,z*.91),end=mix(ridge,edge,Math.min(1,z*.91+.18+hash(seed,i,123)*.31));
    stroke(c,start,end,i%2?'#d1b47691':'#503b2594',lod===0?.34:.53);
  }
  c.restore();
}

// Small, deterministic marks follow the wall plane rather than screen axes.
export function wallGrain(c,point,bottom,top,seed,lod,lit){
  if(lod>=2)return;
  const n=lod===0?54:24;
  for(let i=0;i<n;i++){
    const t=.04+hash(seed,i,131)*.84,end=Math.min(.96,t+.024+hash(seed,i,132)*.085);
    const ceiling=Math.min(top(t),top(end));
    const z=bottom+.18+hash(seed,i,133)*Math.max(0,ceiling-bottom-.44);
    stroke(c,point(t,z),point(end,z+.13),i%2?(lit?'#e0cba073':'#c6af8a65'):'#55443160',lod===0?.30:.47);
  }
}
