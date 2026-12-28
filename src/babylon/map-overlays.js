// Chart the surface that is actually rendered, not a second approximate map.
import { RELIEF_PER_METRE } from "./terrain-data.js";
export function contourInterval(halfHeight){
  return halfHeight>2000?200:halfHeight>400?100:halfHeight>100?50:halfHeight>30?20:halfHeight>8?10:5;
}
// March the exact triangles emitted by the terrain geometry. Interpolation
// on a triangle is linear and adjacent faces meet on the same vertex.
export function contourSegments(positions,indices,metres,offset=.015){
  const interval=metres*RELIEF_PER_METRE,lines=[];
  if(!(interval>0))return lines;
  for(let i=0;i<indices.length;i+=3){
    const y0=positions[indices[i]*3+1],y1=positions[indices[i+1]*3+1],y2=positions[indices[i+2]*3+1];
    const first=Math.max(1,Math.ceil(Math.min(y0,y1,y2)/interval));
    const last=Math.floor(Math.max(y0,y1,y2)/interval);
    for(let k=first;k<=last;k++){
      const level=k*interval,points=[];
      for(let n=0;n<3;n++){
        const a=indices[i+n]*3,b=indices[i+(n+1)%3]*3;
        if((positions[a+1]<level)===(positions[b+1]<level))continue;
        const t=(level-positions[a+1])/(positions[b+1]-positions[a+1]);
        points.push([positions[a]+(positions[b]-positions[a])*t,level+offset,positions[a+2]+(positions[b+2]-positions[a+2])*t]);
      }
      if(points.length===2)lines.push(points);
    }
  }
  return lines;
}
