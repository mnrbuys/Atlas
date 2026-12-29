import {hash, mix} from "../math.js";
import {toScene} from "./terrain-data.js";

const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
const unit=v=>{
  const n=Math.hypot(...v)||1;
  return v.map(x=>x/n);
};

// Shared ring vertices give Babylon smooth radial lighting. The centreline
// is in world tiles, so trees do not face the camera as it rotates.
export function woodTube(batch,knots,colour,seed,segments=8,birch=false,capBase=false){
  const first=batch.positions.length/3;
  const path=knots.map(([u,v,y])=>toScene(u,v,y));
  const phase=hash(seed,19)*Math.PI*2;
  const ridges=Array.from({length:segments},(_,i)=>.86+hash(i,seed,21)*.28);
  for(let j=0;j<knots.length;j++){
    const prev=path[Math.max(0,j-1)],next=path[Math.min(j+1,path.length-1)];
    const axis=unit(next.map((x,i)=>x-prev[i]));
    const normal=unit(cross(Math.abs(axis[2])<.85?[0,0,1]:[1,0,0],axis));
    const side=cross(axis,normal);
    for(let i=0;i<segments;i++){
      const a=phase+i*2*Math.PI/segments,c=Math.cos(a),s=Math.sin(a);
      const radius=knots[j][3]*ridges[i];
      batch.positions.push(...path[j].map((x,k)=>x+radius*(normal[k]*c+side[k]*s)));
      const streak=.87+.26*hash(i,seed,22);
      const grain=.93+.14*hash(i,j,seed+23);
      const scar=birch&&hash(i,j,seed+25)<.16?.54:1;
      batch.colors.push(...colour.map(x=>Math.min(1,x*streak*grain*scar/255)),1);
    }
  }
  for(let j=1;j<knots.length;j++)for(let i=0;i<segments;i++){
    const a=first+(j-1)*segments+i,b=first+(j-1)*segments+(i+1)%segments;
    const c=a+segments,d=b+segments;
    batch.indices.push(a,c,b,b,c,d);
  }
  // Separate cap vertices preserve the round side normals at cut ends.
  function cap(j,reverse){
    const tip=batch.positions.length/3;
    const c=colour.map(x=>Math.min(255,x*1.14)/255);
    batch.positions.push(...path[j]);batch.colors.push(...c,1);
    for(let i=0;i<segments;i++){
      const at=3*(first+j*segments+i);
      batch.positions.push(...batch.positions.slice(at,at+3));
      batch.colors.push(...c,1);
    }
    for(let i=0;i<segments;i++){
      const a=tip+1+i,b=tip+1+(i+1)%segments;
      batch.indices.push(tip,...(reverse?[a,b]:[b,a]));
    }
  }
  cap(knots.length-1,false);
  if(capBase)cap(0,true);
}

// Species share a stable root but differ in taper, lean and bark. Keep
// the height of the existing canopy so nearby tree silhouettes still match.
export function trunkProfile(u,v,y,h,radius,seed,species,detail){
  const lean=h*(species==="pine"?.025:species==="willow"?.15:.08)*(.65+.7*hash(seed,71));
  const angle=hash(seed,72)*Math.PI*2,dx=Math.cos(angle),dz=Math.sin(angle);
  const at=t=>[u+dx*lean*t*t,v+dz*lean*t*t,y+h*t];
  const flare=species==="pine"?1.16:1.38;
  const rings=detail?[[0,flare],[.07,1],[.32,.76],[.67,.40]]:
    [[0,flare],[.12,.94],[.67,.40]];
  const knots=rings.map(([t,r],j)=>{
    const point=at(t);
    if(j===0)point[2]-=.009;
    return [...point,radius*r];
  });
  function centre(t){
    const hi=rings.findIndex(([k])=>k>=t);
    if(hi<=0)return knots[hi===0?0:knots.length-1].slice(0,3);
    const f=(t-rings[hi-1][0])/(rings[hi][0]-rings[hi-1][0]);
    return knots[hi-1].slice(0,3).map((x,k)=>mix(x,knots[hi][k],f));
  }
  return {knots,centre};
}
