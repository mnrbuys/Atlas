import { project, unproject } from '../world/grid.js';
import { fieldPoly } from '../systems/field-shape.js';
import { gardenFenceGate } from './garden-gate-location.js';

// The fence renderer and route planner now use precisely the same gate
// selection. Never substitute a pasture gate: it may be on another edge.
export function gardenGate(field,house,gates=[]){
  return gardenFenceGate(field,house,gates).gate;
}
function crossing(a,b,poly){
  const cross=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
  for(let i=0;i<poly.length;i++){
    const c=poly[i],d=poly[(i+1)%poly.length];
    const x=cross(a,b,c),y=cross(a,b,d),z=cross(c,d,a),w=cross(c,d,b);
    if(x*y< -1e-10&&z*w< -1e-10)return true;
  }
  return false;
}
function staysOnSide(path,poly){
  const points=path.map(p=>unproject(...p));
  return points.every((p,i)=>!i||!crossing(points[i-1],p,poly));
}
export function gardenRoute(findPath,house,garden,spot,gates=[]){
  const gate=gardenGate(garden,house,gates);
  if(!gate)return [];
  const poly=fieldPoly(garden),approach=findPath(house,gate.outside),interior=findPath(gate.inside,spot);
  if(approach.length<2||interior.length<1)return [];
  if(!staysOnSide(approach,poly)||!staysOnSide(interior,poly))return [];
  return [...approach,project(...gate.mid),project(...gate.inside),...interior.slice(1)];
}
export function gardenReturnRoute(findPath,house,garden,spot,gates=[]){
  const gate=gardenGate(garden,house,gates);
  if(!gate)return [];
  const poly=fieldPoly(garden),interior=findPath(spot,gate.inside),departure=findPath(gate.outside,house);
  if(interior.length<1||departure.length<2)return [];
  if(!staysOnSide(interior,poly)||!staysOnSide(departure,poly))return [];
  return [...interior,project(...gate.mid),...departure];
}
