import { hash } from '../math.js';
import { project } from '../world/grid.js';
import { addBuildingYard } from './building-yard.js';

const slots=[[.07,.08],[.93,.08],[.93,.93],[.07,.93]];
const flowers=['#d7b661','#c98ca7','#e3d6b3','#aa98c2'];
function oval(c,x,y,rx,ry,color){c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fillStyle=color;c.fill();}

// Paint behind the existing artwork. Roots stay within the plot and off the
// water-facing edge; silhouettes cannot cover doors, props, or windows.
export function addBuildingGreenery(surface,building,seed,frozen,lod){
  // Step 4: yard props, kitchen beds and trodden earth inside the footprint.
  addBuildingYard(surface,building,seed,frozen,lod);
  const {context:c,canvas,left,top,width,height}=surface;
  const sx=canvas.width/width,sy=canvas.height/height;
  const {type,u1,v1,waterEdge}=building;
  const candidates=slots.map((p,i)=>({p,i})).filter(({i})=>i!==waterEdge&&i!==((waterEdge+1)&3));
  if(!candidates.length)return surface;
  const offset=Math.floor(hash(seed,0,161)*candidates.length);
  const compact=Math.min(u1,v1)<.45;
  const stall=type==='market-stall';
  c.save();
  try {
    c.setTransform(sx,0,0,sy,-left*sx,-top*sy);
    c.globalCompositeOperation='destination-over';
    for(let k=0;k<Math.min(candidates.length,stall?2:3);k++){
      const {p:[u,v],i}=candidates[(k+offset)%candidates.length];
      if(k===2&&hash(seed,i,162)<.36)continue;
      const [x,y]=project(u*u1,v*v1),r=hash(seed,i,163);
      const kind=(k+Math.floor(hash(seed,0,164)*3))%3;
      if(!stall&&kind===0&&r>.22){
        const h=(compact?2.3:3.3)+r*2.0,w=h*.36;
        for(let j=0;j<(lod===0?7:4);j++){
          const a=hash(seed,i*9+j,165)*Math.PI*2,d=hash(seed,i*9+j,166);
          oval(c,x+Math.cos(a)*w*d*.66,y-h*.72+Math.sin(a)*w*d*.52,w*(.38+d*.27),w*(.37+d*.23),frozen?(j%2?'#829286':'#536b5e'):(j%2?'#58794e':'#3e6346'));
        }
        oval(c,x,y-h*.70,w,w*.75,frozen?'#4c6256':'#38553c');
        c.fillStyle='#66513b';c.fillRect(x-.13,y-h*.65,.26,h*.65);
      }else if(kind===2&&lod<2&&!frozen){
        for(let j=0;j<(lod===0?8:5);j++){
          const a=hash(seed,i*11+j,167)*Math.PI*2,d=hash(seed,i*11+j,168);
          const dx=Math.cos(a)*d*.91,dy=Math.sin(a)*d*.43;
          oval(c,x+dx,y+dy-.22,.13,.11,flowers[(i+j+seed)%4]);
          oval(c,x+dx,y+dy,.11,.21,'#5d7748');
        }
      }else{
        const w=(.67+r*.43)*(stall?.65:1);
        oval(c,x-w*.35,y-.56,w*.59,w*.47,frozen?'#839285':'#6d8754');
        oval(c,x+w*.35,y-.50,w*.61,w*.49,frozen?'#687c6b':'#567346');
        oval(c,x,y-.34,w,w*.60,frozen?'#586b5d':'#435f3e');
      }
      oval(c,x+.35,y+.13,kind===0?1.12:.84,.31,'#1c271c48');
    }
  } finally { c.restore(); }
  return surface;
}
