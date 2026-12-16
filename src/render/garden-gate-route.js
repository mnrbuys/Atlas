import { project, unproject } from '../world/grid.js';
import { fieldPoly } from '../systems/field-shape.js';
import { gardenFenceGate } from './garden-gate-location.js';
import { pointInGarden, validGardenGate, validGardenSide } from './garden-route-validation.js';

export function gardenGate(field,house){return gardenFenceGate(field,house).gate;}
const near=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<1e-7;

// Array endpoints are snapped by Footpaths. Keep the actual endpoints and
// validate the short connectors too. Check the origin cell as well: A* can
// otherwise expand out of a cell newly occupied by a building.
function side(findPath,from,to,poly,inside){
  if(Array.isArray(from)&&!findPath.gardenLeg(from,from,poly,inside).length)return [];
  const path=findPath.gardenLeg(from,to,poly,inside).map(p=>unproject(...p));
  if(!path.length)return [];
  if(Array.isArray(from)&&!near(from,path[0]))path.unshift(from);
  if(Array.isArray(to)&&!near(to,path.at(-1)))path.push(to);
  return validGardenSide(path,poly,inside)?path:[];
}
function plan(findPath,house,garden,spot,returning,origin){
  const gate=gardenGate(garden,house);
  if(!gate||typeof findPath.gardenLeg!=='function')return [];
  const poly=fieldPoly(garden),from=origin??(returning?spot:house);
  const to=returning?house:spot,targetInside=!returning;
  const atGate=Array.isArray(from)&&near(from,gate.mid);
  const fromInside=Array.isArray(from)&&pointInGarden(poly,from);
  const toScreen=points=>points.map(p=>project(...p));
  // Already across the gate? Stay on this side and do not walk back to it.
  if(!atGate&&fromInside===targetInside)return toScreen(side(findPath,from,to,poly,targetInside));
  if(!validGardenGate(gate,poly))return [];
  const entry=targetInside?gate.inside:gate.outside;
  const after=side(findPath,entry,to,poly,targetInside);
  if(!after.length)return [];
  if(atGate)return toScreen([from,...after]);
  const exit=targetInside?gate.outside:gate.inside;
  const before=side(findPath,from,exit,poly,!targetInside);
  return before.length?toScreen([...before,gate.mid,...after]):[];
}
export function gardenRoute(findPath,house,garden,spot){return plan(findPath,house,garden,spot,false);}
export function resumeGardenRoute(findPath,trip,origin){
  return plan(findPath,trip.house,trip.garden,trip.spot,trip.phase==='return',origin);
}
export function gardenReturnRoute(findPath,house,garden,spot){return plan(findPath,house,garden,spot,true);}
