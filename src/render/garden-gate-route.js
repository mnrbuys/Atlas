import { project, unproject } from '../world/grid.js';
import { fieldPoly } from '../systems/field-shape.js';
import { gardenFenceGate } from './garden-gate-location.js';
import { validGardenTrip } from './garden-route-validation.js';

export function gardenGate(field,house){return gardenFenceGate(field,house).gate;}
const toMap=path=>path.map(p=>unproject(...p));
const toScreen=path=>path.map(p=>project(...p));

// The actual Footpaths A* returns cell-centre coordinates. Connect these
// explicitly to the exact gate waypoints, then validate every segment,
// including those connectors, before permitting the trip.
function legs(findPath,house,garden,spot,returning){
  const gate=gardenGate(garden,house);
  if(!gate)return [];
  const poly=fieldPoly(garden);
  const outer=returning?findPath(gate.outside,house):findPath(house,gate.outside);
  const inner=returning?findPath(spot,gate.inside):findPath(gate.inside,spot);
  if(outer.length<2||inner.length<1)return [];
  const outside=toMap(outer),inside=toMap(inner);
  if(returning){
    // Reverse both paths for validation: outside -> gate and gate -> inside.
    outside.reverse();inside.reverse();
    outside.push(gate.outside);
    inside.unshift(gate.inside);
  }else{
    outside.push(gate.outside);
    inside.unshift(gate.inside);
  }
  if(!validGardenTrip(outside,inside,gate,poly))return [];
  if(returning){
    // Work -> inner waypoint -> gate -> outer waypoint -> house.
    return toScreen([...inside.slice().reverse(),gate.mid,...outside.slice().reverse()]);
  }
  return toScreen([...outside,gate.mid,...inside]);
}
export function gardenRoute(findPath,house,garden,spot){
  return legs(findPath,house,garden,spot,false);
}
export function gardenReturnRoute(findPath,house,garden,spot){
  return legs(findPath,house,garden,spot,true);
}
