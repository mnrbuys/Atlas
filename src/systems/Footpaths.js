import { mix } from "../math.js";
import { entranceSegment } from "./BuildingManager.js";
import { HARBOUR_TYPES, isHarbourStructure } from "./harbour.js";
import { PLACEMENT_CELLS_PER_TILE as GRID, project, unproject } from "../world/grid.js";

// Placement cells per day for workers walking to fields and building sites.
// Halved from 8 so figures stroll rather than hurry across the map.
export const WALK_SPEED = 4;
// Each cell owns half of the step on either side of its centre. Spend
// the time budget up to each boundary before changing speed. Extra time
// at the destination is for visiting or working, at the normal rate.
export function walkPath(path, distance, budget, speedAt) {
  const end = path.length-1;
  while (budget>0 && distance<end) {
    const cell = Math.round(distance);
    const next = Math.min(end,cell+.5);
    const speed = speedAt?.(path[cell]) ?? 1;
    const cost = (next-distance)/speed;
    if (budget<cost) return {distance:distance+budget*speed,remaining:0};
    budget -= cost;
    distance = next;
  }
  return {distance,remaining:budget};
}

export function travel(task, days, speedAt) {
  const {distance,remaining} = walkPath(task.path,task.travel,days*WALK_SPEED,speedAt);
  task.travel = distance;
  const i = Math.floor(task.travel);
  const a = task.path[i], b = task.path[i+1] ?? a;
  task.position = a.map((x,j)=>mix(x,b[j],task.travel-i));
  task.left = b[0]<a[0];
  return days-remaining/WALK_SPEED;
}

const outdoor = new Set(["market-stall","cow-pasture","horse-pasture","sheep-pasture","fish-pond","surface-mine",...HARBOUR_TYPES]);
export const hasInterior = site => !!site?.type && !outdoor.has(site.type);
// A finished quay or jetty is a walkway, even where it stands over water.
const deck = site => !!site && !site.construction && isHarbourStructure(site.type);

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

export function makeFootpaths(buildings, roadManager, roads, water, landAt) {
  const bankDistance = water.waterDistance ?? water.distance;
  const costs = new Map(), routes = new Map(), doors = new Map();
  const fieldRoutes = new Map(), speeds = new Map();
  function clear() {
    speeds.clear(); costs.clear(); routes.clear(); doors.clear(); fieldRoutes.clear();
    findPath.revision++;
  }
  buildings.addEventListener("footprintchange", clear);
  // A quay opens as a walkway once its builders hand it over.
  buildings.addEventListener("completed", ({detail}) => { if (isHarbourStructure(detail?.type)) clear(); });
  roadManager.addEventListener("roadplaced", clear);
  roadManager.addEventListener("roaddemolished", clear);

  function speed(a,b) {
    const key = id(a,b);
    if (!speeds.has(key)) speeds.set(key,roads.walkingSpeed?.(...world(a,b)) ?? 1);
    return speeds.get(key);
  }
  function cost(a,b) {
    const key = id(a,b);
    if (!costs.has(key)) {
      const [x,y] = world(a,b);
      const site = buildings.buildingAt((a+.5)/GRID,(b+.5)/GRID);
      const blocked = deck(site) ? false : site
        || ((!landAt(x,y) || bankDistance(x,y) < .4) && !roads.bridgeAt(x,y));
      // Scale travel time so even stone costs at least one A* unit.
      costs.set(key, blocked ? 0 : 1.5/speed(a,b));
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
  function findPath(from,to) {
    if (Array.isArray(from) || Array.isArray(to)) {
      const a = endpoint(from), b = endpoint(to);
      if (!a || !b || !cost(...b)) return [];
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
  }

  // Active trips outlive the route cache. Keep the current fractional step
  // and every unobstructed trip, including the time spent inside a building.
  findPath.speedAt = point => speed(...endpoint(unproject(...point)));
  findPath.revision = 0;
  findPath.repair = (path,distance,from,to) => {
    const last = path.length-1-Number(hasInterior(to));
    const start = Math.max(Math.ceil(distance),Number(hasInterior(from)));
    if (start > last) return path;
    const cell = i => endpoint(unproject(...path[i]));
    const origin = cell(start);
    let [x,y] = origin;
    for (let i=start;i<=last;i++) {
      const [a,b] = cell(i);
      if (!cost(a,b) || (x!==a && y!==b && (!cost(x,b) || !cost(a,y)))) {
        const end = endpoint(to);
        if (!end) return null;
        // Construction can cover the walker. Let them walk out of that
        // footprint without opening it to other pedestrians.
        const cover = buildings.buildingAt(...unproject(...path[start]));
        const weight = cover ? (u,v)=>buildings.buildingAt((u+.5)/GRID,(v+.5)/GRID)===cover ? 3 : cost(u,v) : cost;
        const detour = route(origin,end,weight);
        if (!detour.length) return null;
        if (hasInterior(to)) detour.push(path.at(-1));
        return path.slice(0,start).concat(detour);
      }
      x=a; y=b;
    }
    return path;
  };
  return findPath;
}
