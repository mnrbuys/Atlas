import { hash } from '../math.js';
import { PLACEMENT_CELL_SIZE, project } from '../world/grid.js';
import { entranceEdge } from '../systems/BuildingManager.js';

// Same palette as gravel and mud roads, so the apron reads as road surface.
const BASE='#786047',LIGHT='#987657',DARK='#5b4938',WET='#4e3f31';
const FROST=['#c9cdc8','#dfe3e2','#a9aca4'];

// A muddy gravel apron from the main door out to the footprint edge, where a
// road laid alongside will meet it. Painted beneath everything already on the
// surface, so walls, props and shadows sit on top of it. `building` is the
// local model (u0 = v0 = 0) the painters used, under the same ground frame.
export function addEntrancePath(surface,building,seed=0,frozen=false,lod=0){
  const edge=entranceEdge(building);
  if(edge===null)return surface;
  const {u1,v1}=building,cell=PLACEMENT_CELL_SIZE;
  const corners=[[0,0],[u1,0],[u1,v1],[0,v1]],a=corners[edge],b=corners[(edge+1)&3];
  const mid=[(a[0]+b[0])/2,(a[1]+b[1])/2],len=Math.hypot(b[0]-a[0],b[1]-a[1])||1;
  const along=[(b[0]-a[0])/len,(b[1]-a[1])/len];
  const centre=[u1/2,v1/2],inward=[centre[0]-mid[0],centre[1]-mid[1]],depth=Math.hypot(...inward)||1;
  const into=[inward[0]/depth,inward[1]/depth];
  // Reach under the wall (walls sit 14-20% in from the edge) and stop at the edge.
  const reach=Math.min(depth*.62,Math.max(cell*2.2,depth*.42)),half=Math.min(len*.3,cell*.95);
  const at=(t,s)=>project(mid[0]+into[0]*t+along[0]*s,mid[1]+into[1]*t+along[1]*s);
  const r=(i,k)=>hash(seed,i,k)-.5;
  const {context:c,canvas,left,top,width,height}=surface;
  const sx=canvas.width/width,sy=canvas.height/height;
  c.save();
  try{
    c.setTransform(sx,0,0,sy,-left*sx,-top*sy);
    c.globalCompositeOperation='destination-over';
    // Ragged outline that flares a little where it meets the road edge.
    const steps=7,sideA=[],sideB=[];
    for(let i=0;i<=steps;i++){
      const t=reach*(1-i/steps),flare=1+(1-t/reach)*.35;
      sideA.push(at(t,-half*flare*(1+r(i,201)*.22)));
      sideB.push(at(t,half*flare*(1+r(i,202)*.22)));
    }
    const outline=[...sideA,...sideB.reverse()];
    const fill=(points,color,alpha=1)=>{c.globalAlpha=alpha;c.beginPath();points.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));c.closePath();c.fillStyle=color;c.fill();};
    const blot=(t,s,rx,ry,color,alpha)=>{const [x,y]=at(t,s);c.globalAlpha=alpha;c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fillStyle=color;c.fill();};
    // destination-over paints back to front: detail first, base and verge last.
    if(lod<2){
      const stones=lod===0?46:18;
      for(let i=0;i<stones;i++){
        const t=reach*(.04+.92*hash(seed,i,203)),s=half*1.6*r(i,204),size=.14+hash(seed,i,205)*.34;
        const pick=hash(seed,i,206);
        blot(t,s,size,size*.7,frozen?FROST[i%3]:pick>.55?LIGHT:pick>.2?DARK:'#a08a6c',frozen?.55:.7);
      }
      // Wheel and foot ruts, and a damp puddle or two near the threshold.
      for(const side of [-.45,.45])for(let i=0;i<5;i++){
        const t0=reach*i/5,t1=reach*(i+1)/5;
        c.globalAlpha=frozen?.25:.42;c.strokeStyle=frozen?'#9fa39c':DARK;c.lineWidth=.34;c.lineCap='round';
        c.beginPath();c.moveTo(...at(t0,half*side+r(i,207)*.2));c.lineTo(...at(t1,half*side+r(i+1,207)*.2));c.stroke();
      }
      if(!frozen)for(let i=0;i<(lod===0?2:1);i++)
        blot(reach*(.18+.5*hash(seed,i,208)),half*.7*r(i,209),.9+hash(seed,i,210)*.6,.45,WET,.5);
    }
    fill(outline,frozen?FROST[1]:BASE,frozen?.92:.95);
    // Soft trodden verge into the grass.
    for(const [grow,alpha] of [[1.18,.22],[1.38,.1]]){
      const verge=[];for(let i=0;i<=steps;i++){const t=reach*(1-i/steps);verge.push(at(t,-half*grow));}
      for(let i=0;i<=steps;i++){const t=reach*(i/steps);verge.push(at(t,half*grow));}
      fill(verge,frozen?FROST[2]:DARK,alpha);
    }
  }finally{c.restore();}
  return surface;
}
