import { TERRAIN_WIDTH } from "../config.js";
import { geoToTerrain } from "./britain.js";
import { projectTerrain, unprojectTerrain } from "./grid.js";

// Survey corridors that run alongside a full meander can leave and rejoin
// it. These anchors select the connected waterway through the intervening bend.
const links = {
  merseyHumber: [
    [[-2.2552, 53.4186], [-2.1902, 53.4084]],
    [[-2.124, 53.4136], [-2.0278, 53.4349]],
  ],
  scotsMarch: [[[-2.9205, 55.0746], [-2.8167, 55.1739]]],
};

function nearestReach(waterways, [u, v]) {
  const [x, y] = projectTerrain(u, v);
  let nearest, distance = 220;
  for (const {index, points} of waterways.reachesIn([x - 220, y - 220, x + 220, y + 220])) {
    for (const [position, point] of points.entries()) {
      const delta = Math.hypot(point.x - x, point.y - y);
      if (delta < distance) { distance = delta; nearest = {index, position}; }
    }
  }
  return nearest;
}

export function riverAnchor(waterways, lonLat) {
  const match = waterways?.reachesIn && nearestReach(waterways, geoToTerrain(...lonLat));
  if (!match) return null;
  const {x, y} = waterways.centerline(match.index)[match.position];
  return unprojectTerrain(x, y);
}

function downstream(terrain, waterways, start, end) {
  const points = [], visited = new Set();
  for (let index = start.index; index >= 0 && !visited.has(index) && visited.size < 160; index = terrain.downstream[index]) {
    visited.add(index);
    const centreline = waterways.centerline(index);
    if (centreline) {
      const first = index === start.index ? start.position : 0;
      const last = index === end.index ? end.position + 1 : centreline.length;
      points.push(...centreline.slice(first, last).map(({x, y}) => unprojectTerrain(x, y)));
      if (index === end.index && points.length > 1) return points;
    } else if (terrain.lake[index]) {
      // Some lake cells suppress the river ribbon but still carry drainage.
      points.push([index % TERRAIN_WIDTH + .5, Math.floor(index / TERRAIN_WIDTH) + .5]);
    } else break;
  }
  return null;
}

export function traceRiverSection(terrain, waterways, upstream, downstreamEnd) {
  if (!waterways?.reachesIn) return null;
  const start = nearestReach(waterways, geoToTerrain(...upstream));
  const end = nearestReach(waterways, geoToTerrain(...downstreamEnd));
  return start && end ? downstream(terrain, waterways, start, end) : null;
}

export function connectFrontierMeanders(id, alignment, terrain, waterways) {
  return connectRiverSections(alignment, terrain, waterways, links[id] ?? []);
}

export function connectRiverSections(alignment, terrain, waterways, sections) {
  if (!sections.length || !waterways?.reachesIn) return alignment;
  const riverSpans = [...alignment.riverSpans];
  let points = alignment.points;
  const closest = target => {
    let nearest = 0, distance = Infinity;
    for (const [i, point] of points.entries()) {
      const delta = Math.hypot(point[0] - target[0], point[1] - target[1]);
      if (delta < distance) { distance = delta; nearest = i; }
    }
    return nearest;
  };
  for (const pair of sections) {
    const anchors = pair.map(point => geoToTerrain(...point));
    const [a, b] = anchors.map(anchor => nearestReach(waterways, anchor));
    if (!a || !b) continue;
    let path = downstream(terrain, waterways, a, b) ?? downstream(terrain, waterways, b, a)?.reverse();
    if (!path) continue;
    let [first, last] = anchors.map(closest);
    if (first > last) {
      [first, last] = [last, first];
      path.reverse();
    }
    const same = ([x, y], [u, v]) => Math.hypot(x - u, y - v) < 1e-7;
    // Only replace a shared endpoint if the caller has already placed it on
    // this river anchor. All incident surveys will then retain the junction.
    if (first >= last || (!first && !same(points[0], path[0]))
      || (last === points.length - 1 && !same(points[last], path.at(-1)))) continue;
    points = [...points.slice(0, first), ...path, ...points.slice(last + 1)];
    riverSpans.push(path);
  }
  const retained = new Set(points);
  return {...alignment, points, riverSpans: riverSpans.map(span => span.filter(point => retained.has(point)))};
}
