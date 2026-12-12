import { geoToTerrain } from "./britain.js";
import { removeSmallFrontierLoops } from "./frontier-path.js";
import { projectTerrain, unprojectTerrain } from "./grid.js";
import { makeFrontierRefiner } from "./realm-frontiers.js";
import { REALMS, realmAtPosition, realmRings } from "./realms.js";

const ISLAND_REALMS = {
  Orkney: "orkney", Shetland: "orkney", "Inner Hebrides": "isles", "Outer Hebrides": "isles",
};

export async function loadSubregions() {
  try {
    const response = await fetch(new URL("../../assets/subregions.json", import.meta.url), {signal: AbortSignal.timeout(8000)});
    if (!response.ok) throw new Error("HTTP " + response.status);
    return await response.json();
  } catch (error) {
    console.warn("Historical sub-regions could not be loaded.", error);
    return null;
  }
}

function bounds(points) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const [x, y] of points) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return [left, top, right, bottom];
}

function contains(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[j], [c, d] = ring[i];
    if ((b > y) !== (d > y) && x < a + (c - a) * (y - b) / (d - b)) inside = !inside;
  }
  return inside;
}

function inPolygon({rings, box: [left, top, right, bottom]}, x, y) {
  return x >= left && x <= right && y >= top && y <= bottom
    && contains(rings[0], x, y) && !rings.slice(1).some(ring => contains(ring, x, y));
}

function labelPoint(polygons, landAt) {
  const ordered = [...polygons].sort(({box: a}, {box: b}) =>
    (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1]));
  for (const polygon of ordered) {
    const [left, top, right, bottom] = polygon.box;
    // Start at the centre and search the interior for an anchor on mapped land.
    let best, score = Infinity;
    for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
      const x = left + (right - left) * (i + .5) / 9;
      const y = top + (bottom - top) * (j + .5) / 9;
      const distance = (i - 4) ** 2 + (j - 4) ** 2;
      if (distance >= score || !landAt(x, y) || !inPolygon(polygon, x, y)) continue;
      best = [x, y];
      score = distance;
    }
    if (best) return best;
  }
  return null;
}

function parentRealm(polygons, landAt) {
  const votes = new Float64Array(REALMS.length);
  for (const polygon of polygons) {
    const [left, top, right, bottom] = polygon.box;
    const weight = (right - left) * (bottom - top);
    for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
      const x = left + (right - left) * (i + .5) / 13;
      const y = top + (bottom - top) * (j + .5) / 13;
      if (!landAt(x, y) || !inPolygon(polygon, x, y)) continue;
      const realm = realmAtPosition(x, y);
      if (realm >= 0) votes[realm] += weight;
    }
  }
  const best = votes.indexOf(Math.max(...votes));
  return votes[best] > 0 ? best : -1;
}

const overlaps = (a, b) => a[0] <= b[2] && a[1] <= b[3] && b[0] <= a[2] && b[1] <= a[3];
const polygonWithBounds = rings => ({rings, box: bounds(rings[0])});

function makeRealmClips() {
  const realmAreas = realmRings.map(rings => rings.map(ring => polygonWithBounds([ring])));
  return realmAreas.map((areas, i) => {
    // Use the same precedence as realmAtPosition for overlapping coastal rings.
    const overlay = realmAreas.slice(i + 1).flat().filter(polygon => areas.some(area => overlaps(area.box, polygon.box)));
    const edges = [...areas, ...overlay].flatMap(({rings: [ring]}) => ring.map((b, index) => {
      const a = ring[(index + ring.length - 1) % ring.length];
      return {a, b, box: bounds([a, b])};
    }));
    return {edges, contains: (x, y) => areas.some(area => inPolygon(area, x, y))
      && !overlay.some(area => inPolygon(area, x, y))};
  });
}

function clipBorder(points, mask, visible) {
  const paths = [];
  const extent = bounds(points);
  const edges = mask.edges.filter(edge => overlaps(edge.box, extent));
  let run = [];
  const flush = () => { if (run.length > 1) paths.push(run); run = []; };
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1], b = points[i];
    const dx = b[0] - x, dy = b[1] - y;
    if (!dx && !dy) continue;
    const box = bounds([points[i - 1], b]);
    const cuts = [0, 1];
    for (const {a, b, box: edgeBox} of edges) {
      if (!overlaps(box, edgeBox)) continue;
      const ex = b[0] - a[0], ey = b[1] - a[1];
      const cross = dx * ey - dy * ex;
      if (Math.abs(cross) < 1e-8) continue;
      const ax = a[0] - x, ay = a[1] - y;
      const t = (ax * ey - ay * ex) / cross, s = (ax * dy - ay * dx) / cross;
      if (t > 0 && t < 1 && s >= 0 && s <= 1) cuts.push(t);
    }
    cuts.sort((a, b) => a - b);
    const at = t => [x + dx * t, y + dy * t];
    for (let j = 1; j < cuts.length; j++) {
      const start = cuts[j - 1], end = cuts[j];
      if (end - start < 1e-8) continue;
      const middle = at((start + end) * .5);
      if (!visible(...middle) || !mask.contains(...middle)) { flush(); continue; }
      if (!run.length) run.push(at(start));
      run.push(at(end));
    }
  }
  flush();
  return paths;
}

export function buildSubregions(data, terrain, waterways, shoreline) {
  if (!data) return {labels: [], borders: [], find: () => null};
  const refine = makeFrontierRefiner(terrain, waterways, shoreline, {connectMeanders: true});
  const realmClips = makeRealmClips();
  const landAt = (x, y) => {
    const [u, v] = unprojectTerrain(x, y);
    const tile = terrain.sampleIndex(Math.floor(u), Math.floor(v));
    return terrain.land[tile] && !terrain.lake[tile];
  };
  const coast = {};
  const visible = (x, y) => {
    const tile = terrain.sampleIndex(...unprojectTerrain(x, y).map(Math.floor));
    if (terrain.land[tile] || terrain.seaDepth[tile] < 30) return true;
    if (!shoreline) return false;
    shoreline.sampleWorld(x, y, coast);
    return coast.distance < 0 && coast.tide > .26;
  };
  const arcs = data.arcs.map(([shared, points]) => {
    const control = points.map(point => geoToTerrain(...point));
    // The county and cantref surveys already define narrow geographic corridors.
    const boundary = shared ? removeSmallFrontierLoops(refine(control, 3.5, 3).points) : control;
    return {shared, points: boundary.map(point => projectTerrain(...point))};
  });
  const regions = data.regions.map(([name, kind, parts]) => {
    const polygons = parts.map(polygon => {
      const rings = polygon.map(ring => ring.flatMap(ref => {
        const points = arcs[ref >= 0 ? ref : ~ref].points;
        return ref >= 0 ? points.slice(0, -1) : points.slice(1).reverse();
      }));
      return polygonWithBounds(rings);
    });
    const parent = kind === "Island group" && Object.hasOwn(ISLAND_REALMS, name)
      ? REALMS.findIndex(realm => realm.id === ISLAND_REALMS[name]) : parentRealm(polygons, landAt);
    // Represent the intersection of the historical survey and the realm as
    // two exact tests. Polygon clipping of the full surveys can break on tiny
    // overlaps and touching island rings inherited from separate datasets.
    return {name, kind, parent, realmId: REALMS[parent]?.id, polygons};
  });

  const owners = arcs.map(() => new Set());
  data.regions.forEach(([, , parts], i) => {
    for (const ref of parts.flat(2)) owners[ref >= 0 ? ref : ~ref].add(i);
  });
  const borders = [];
  arcs.forEach(({shared, points}, index) => {
    if (!shared) return;
    const parents = [...owners[index]].map(owner => regions[owner].parent);
    // Neighbours of different realms meet on the parent frontier, painted once
    // by the realm layer. Only internal arcs need their own ink.
    for (const parent of new Set(parents.filter((realm, i) => realm >= 0 && parents.indexOf(realm) < i))) {
      borders.push(...clipBorder(points, realmClips[parent], visible));
    }
  });

  const labels = regions.flatMap(({name, kind, polygons, parent, realmId}) => {
    const point = labelPoint(polygons, (x, y) => landAt(x, y) && realmAtPosition(x, y) === parent);
    return point ? [{name, kind, point, realmId}] : [];
  });
  return {
    labels, borders,
    find(x, y) {
      if (!landAt(x, y)) return null;
      const parent = realmAtPosition(x, y);
      const fits = region => parent >= 0 && region.parent === parent && region.polygons.some(polygon => inPolygon(polygon, x, y));
      if (REALMS[parent]?.id === "isles" || REALMS[parent]?.id === "orkney") {
        const island = regions.find(region => region.kind.startsWith("Island") && fits(region));
        if (island) return {name: island.name, kind: island.kind, realmId: island.realmId};
      }
      const region = regions.find(fits);
      return region ? {name: region.name, kind: region.kind, realmId: region.realmId} : null;
    },
  };
}
