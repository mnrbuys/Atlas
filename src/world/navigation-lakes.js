import { TERRAIN_WIDTH as W } from "../config.js";

// Follow shared edges only. At a diagonal pinch the terrain generator
// retains a river ribbon, which is tested separately from open water.
function neighbours(i) {
  const cells = [i-W,i+W];
  if (i%W) cells.push(i-1);
  if (i%W<W-1) cells.push(i+1);
  return cells;
}

// Discover just the basins touched by candidate channels. The elevation
// grid records banks and water surfaces, not bathymetric soundings.
export function lakeSurvey(terrain, cellMetres, dimensions) {
  const {lake, lakeDistance, flow, elevation} = terrain;
  const surveyed = new Map();
  return function survey(index) {
    if (!lake[index]) return null;
    if (surveyed.has(index)) return surveyed.get(index);
    const basin = {cells:new Map()};
    const pending = [index];
    surveyed.set(index,basin);
    for (const i of pending) {
      for (const j of neighbours(i)) {
        if (!lake[j] || surveyed.has(j) || Math.abs(elevation[i]-elevation[j])>6) continue;
        surveyed.set(j,basin);
        pending.push(j);
      }
    }
    // Estimate the depth of a sheltered pool from its area and distance
    // to shore. The through-channel can keep a deeper course through silt.
    const area = pending.length * (cellMetres/1000)**2;
    for (const i of pending) {
      const clearance = Math.max(.5,-(lakeDistance?.[i] ?? -5)/10);
      // Keep silty one- and two-cell pools below 0.75 m at the bank
      // unless the river cuts a deeper passage through them.
      const pool = .40 + .5*clearance + .2*Math.sqrt(area);
      const depth = Math.max(pool, dimensions(flow[i]).depth - .35*Math.min(1,150/flow[i]));
      basin.cells.set(i,{i,depth,width:2*clearance*cellMetres,tier:0});
    }
    return basin;
  };
}

// Flood sideways from reachable courses. A shallow neck or a restrictive
// downstream route caps access even where the water deepens again.
export function chartLakes(routes, classify) {
  const pending = [];
  for (const route of routes) {
    const lakes = new Set();
    for (const reach of route.reaches) {
      if (reach.blockedLake) lakes.add(reach.blockedLake);
      if (!reach.basin) continue;
      lakes.add(reach.basin);
      pending.push({basin:reach.basin,i:reach.i,tier:reach.tier,route});
    }
    route.lakes = [...lakes];
  }
  for (const {basin,i,tier,route} of pending) {
    const cell = basin.cells.get(i);
    const access = classify(cell.width,cell.depth,0,tier);
    if (access<=cell.tier) continue;
    cell.tier = access;
    cell.river = route.name;
    for (const j of neighbours(i)) {
      const next = basin.cells.get(j);
      if (next && next.tier<access) pending.push({basin,i:j,tier:access,route});
    }
  }
}
