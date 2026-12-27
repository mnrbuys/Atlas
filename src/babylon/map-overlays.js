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
    const vertices=indices.slice(i,i+3).map(index=>positions.slice(index*3,index*3+3));
    const ys=vertices.map(p=>p[1]);
    for(let k=Math.max(1,Math.ceil(Math.min(...ys)/interval));k<=Math.floor(Math.max(...ys)/interval);k++){
      const level=k*interval,points=[];
      for(let n=0;n<3;n++){
        const a=vertices[n],b=vertices[(n+1)%3];
        if((a[1]<level)===(b[1]<level))continue;
        const t=(level-a[1])/(b[1]-a[1]);
        points.push([a[0]+(b[0]-a[0])*t,level+offset,a[2]+(b[2]-a[2])*t]);
      }
      if(points.length===2)lines.push(points);
    }
  }
  return lines;
}
