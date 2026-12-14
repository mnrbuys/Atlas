import { entranceSegment } from "./BuildingManager.js";
import { PLACEMENT_CELLS_PER_TILE as GRID, project } from "../world/grid.js";

const outdoor = new Set(["market-stall","cow-pasture","horse-pasture","sheep-pasture","fish-pond","surface-mine"]);
export const hasInterior = site => !!site?.type && !outdoor.has(site.type);

const world = (a,b) => project((a+.5)/GRID, (b+.5)/GRID);
const id = (a,b) => a * 65536 + b;
const steps = [[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,1],[-1,-1],[1,-1]];

// A* on placement cell centres. Roads are cheaper, and diagonal moves
// cannot cut through the corners of two adjacent buildings.
export function route(start, end, cost) {
  const open = [], best = new Map();
  const [x,y] = end;
  function offer(a,b,g,prev) {
    const key = id(a,b);
    if ((best.get(key) ?? Infinity) <= g) return;
    best.set(key,g);
    const f = g + Math.hypot(x-a,y-b);
    let lo = 0, hi = open.length;
    while (lo < hi) {
      const mid = (lo+hi) >> 1;
      if (open[mid].f > f) lo = mid+1;
      else hi = mid;
    }
    open.splice(lo,0,{a,b,g,f,prev});
  }
  offer(...start,0,null);
  while (open.length && best.size < 6000) {
    const node = open.pop(), {a,b,g} = node;
    if (a === x && b === y) {
      const points = [];
      for (let n = node; n; n = n.prev) points.push(world(n.a,n.b));
      return points.reverse();
    }
    if (g > best.get(id(a,b))) continue;
    for (const [da,db] of steps) {
      const weight = cost(a+da,b+db);
      if (!weight || (da && db && (!cost(a+da,b) || !cost(a,b+db)))) continue;
      offer(a+da,b+db,g+weight*Math.hypot(da,db),node);
    }
  }
  return [];
}

export function makeFootpaths(buildings, roadManager, roads, water, landAt, scenery) {
  const costs = new Map(), routes = new Map(), doors = new Map();
  const fieldRoutes = new Map();
  function clear() { costs.clear(); routes.clear(); doors.clear(); fieldRoutes.clear(); }
  buildings.addEventListener("footprintchange", clear);
  roadManager.addEventListener("roadplaced", clear);
  roadManager.addEventListener("roaddemolished", clear);

  function cost(a,b) {
    const key = id(a,b);
    if (!costs.has(key)) {
      const [x,y] = world(a,b);
      const blocked = buildings.buildingAt((a+.5)/GRID,(b+.5)/GRID) || scenery.contains(x,y)
        || ((!landAt(x,y) || water.distance(x,y) < .4) && !roads.bridgeAt(x,y));
      costs.set(key, blocked ? 0 : roads.distance(x,y,5) < 4 ? 1 : 1.25);
    }
    return costs.get(key);
  }
  function door(site) {
    if (!doors.has(site)) {
      const {mid,out} = entranceSegment(site);
      const [a,b] = mid.map((v,i) => Math.floor(v*GRID + out[i]*.75));
      const options = [[a,b], ...steps.map(([i,j]) => [a+i,b+j])];
      doors.set(site,options.find(point => cost(...point)));
    }
    return doors.get(site);
  }
  // Only the last step crosses the footprint. Keep the street grid blocked
  // so other pedestrians cannot take a shortcut through the building.
  function visit(from,to,a,b) {
    const path = route(a,b,cost);
    if (!path.length || from === to) return path;
    if (hasInterior(from)) path.unshift(project(...entranceSegment(from).mid));
    if (hasInterior(to)) path.push(project(...entranceSegment(to).mid));
    return path;
  }
  // Field endpoints are world grid positions, not building IDs. Reuse the
  // same costs and door locations without retaining every individual row.
  const endpoint = site => Array.isArray(site) ? site.map(x=>Math.floor(x*GRID)) : door(site);
  return (from,to) => {
    if (Array.isArray(from) || Array.isArray(to)) {
      const a = endpoint(from), b = endpoint(to);
      if (!a || !b) return [];
      const key = (from.id ?? "cell"+id(...a)) + "/" + (to.id ?? "cell"+id(...b));
      // Also cache unsuccessful approaches until an obstacle changes.
      if (!fieldRoutes.has(key)) {
        if (fieldRoutes.size >= 128) fieldRoutes.delete(fieldRoutes.keys().next().value);
        fieldRoutes.set(key,visit(from,to,a,b));
      }
      return fieldRoutes.get(key);
    }
    const key = from.id + "/" + to.id;
    if (!routes.has(key)) {
      const a = door(from), b = door(to);
      const path = a && b ? visit(from,to,a,b) : [];
      routes.set(key,path);
      routes.set(to.id + "/" + from.id,[...path].reverse());
    }
    return routes.get(key);
  };
}
