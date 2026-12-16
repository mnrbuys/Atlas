// Map-space polygon checks for garden paths. Reject touching, following or
// crossing a fence except for the explicit gate transition.
const EPS=1e-7;
const cross=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export function pointInGarden(poly,p){
  let inside=false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[j],b=poly[i];
    if(Math.abs(cross(a,b,p))<EPS&&p[0]>=Math.min(a[0],b[0])-EPS&&p[0]<=Math.max(a[0],b[0])+EPS&&p[1]>=Math.min(a[1],b[1])-EPS&&p[1]<=Math.max(a[1],b[1])+EPS)return true;
    if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return inside;
}
export function touchesGardenFence(a,b,poly){
  for(let i=0;i<poly.length;i++){
    const c=poly[i],d=poly[(i+1)%poly.length];
    const r=[b[0]-a[0],b[1]-a[1]],s=[d[0]-c[0],d[1]-c[1]];
    const den=r[0]*s[1]-r[1]*s[0],ca=[c[0]-a[0],c[1]-a[1]];
    if(Math.abs(den)<EPS){
      if(Math.abs(cross(a,b,c))<EPS){
        const rr=r[0]*r[0]+r[1]*r[1];if(rr<EPS*EPS)continue;
        const t0=(ca[0]*r[0]+ca[1]*r[1])/rr,t1=((d[0]-a[0])*r[0]+(d[1]-a[1])*r[1])/rr;
        if(Math.max(Math.min(t0,t1),0)<Math.min(Math.max(t0,t1),1)-EPS)return true;
      }
      continue;
    }
    const t=(ca[0]*s[1]-ca[1]*s[0])/den,u=(ca[0]*r[1]-ca[1]*r[0])/den;
    if(t>=-EPS&&t<=1+EPS&&u>=-EPS&&u<=1+EPS)return true;
  }
  return false;
}
export function validGardenSide(points,poly,inside){
  if(!Array.isArray(points)||!points.length)return false;
  for(let i=0;i<points.length;i++){
    if(pointInGarden(poly,points[i])!==inside)return false;
    if(i&&touchesGardenFence(points[i-1],points[i],poly))return false;
  }
  return true;
}
export function validGardenGate(gate,poly){
  if(!gate||pointInGarden(poly,gate.outside)||!pointInGarden(poly,gate.inside))return false;
  const a=poly[gate.edge],b=poly[(gate.edge+1)%poly.length];
  if(!a||!b||Math.abs(cross(a,b,gate.mid))>EPS)return false;
  if(!touchesGardenFence(gate.outside,gate.mid,poly)||!touchesGardenFence(gate.mid,gate.inside,poly))return false;
  for(let i=0;i<poly.length;i++)if(i!==gate.edge&&touchesGardenFence(gate.outside,gate.inside,[poly[i],poly[(i+1)%poly.length]]))return false;
  return distance(gate.outside,gate.mid)>EPS&&distance(gate.inside,gate.mid)>EPS;
}
// Path points must be map coordinates. Include the short connectors from
// A*'s snapped cell centres to the exact gate waypoints in each side path.
export function validGardenTrip(outside,inside,gate,poly){
  return validGardenGate(gate,poly)&&validGardenSide(outside,poly,false)&&validGardenSide(inside,poly,true)&&
    distance(outside.at(-1),gate.outside)<EPS&&distance(inside[0],gate.inside)<EPS;
}
