import { project, unproject } from '../world/grid.js';
import { fieldPoly } from '../systems/field-shape.js';
import { gardenFenceGate } from './garden-gate-location.js';
import { validGardenTrip } from './garden-route-validation.js';

export function gardenGate(field,house){return gardenFenceGate(field,house).gate;}
const toMap=path=>path.map(p=>unproject(...p));
const toScreen=path=>path.map(p=>project(...p));

function legs(findPath,house,garden,spot,returning){
  const gate=gardenGate(garden,house);
  if(!gate||typeof findPath.gardenLeg!=='function')return [];
  const poly=fieldPoly(garden);
  // Search on the appropriate side of the fence, rather than computing an
  // unconstrained route and rejecting its first shortcut afterwards.
  const outer=returning?findPath.gardenLeg(gate.outside,house,poly,false)
    :findPath.gardenLeg(house,gate.outside,poly,false);
  const inner=returning?findPath.gardenLeg(spot,gate.inside,poly,true)
    :findPath.gardenLeg(gate.inside,spot,poly,true);
  if(outer.length<2||inner.length<1)return [];
  const outside=toMap(outer),inside=toMap(inner);
  if(returning){outside.reverse();inside.reverse();}
  // Include the exact gate connectors, which A* snaps to cell centres.
  outside.push(gate.outside);
  inside.unshift(gate.inside);
  if(!validGardenTrip(outside,inside,gate,poly))return [];
  return returning
    ?toScreen([...inside.slice().reverse(),gate.mid,...outside.slice().reverse()])
    :toScreen([...outside,gate.mid,...inside]);
}
export function gardenRoute(findPath,house,garden,spot){return legs(findPath,house,garden,spot,false);}
export function gardenReturnRoute(findPath,house,garden,spot){return legs(findPath,house,garden,spot,true);}
