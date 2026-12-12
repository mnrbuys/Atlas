import { geoToTerrain } from "./britain.js";
import { projectTerrain, unproject, unprojectTerrain } from "./grid.js";
import { makeFrontierRefiner } from "./realm-frontiers.js";
import { REALMS, realmIndexAt } from "./realms.js";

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

export function buildSubregions(data, terrain, waterways, shoreline) {
  if (!data) return {labels: [], borders: [], find: () => null};
  const refine = makeFrontierRefiner(terrain, waterways, shoreline);
  const landAt = (x, y) => {
    const [u, v] = unprojectTerrain(x, y);
    const tile = terrain.sampleIndex(Math.floor(u), Math.floor(v));
    return terrain.land[tile] && !terrain.lake[tile];
  };
  const arcs = data.arcs.map(([shared, points]) => {
    const control = points.map(point => geoToTerrain(...point));
    // The county and cantref surveys already define narrow geographic corridors.
    const refined = shared ? refine(control, 2.75, 3) : {points: control};
    return {shared, points: refined.points.map(point => projectTerrain(...point))};
  });
  const regions = data.regions.map(([name, kind, parts]) => {
    const polygons = parts.map(polygon => {
      const rings = polygon.map(ring => ring.flatMap(ref => {
        const points = arcs[ref >= 0 ? ref : ~ref].points;
        return ref >= 0 ? points.slice(0, -1) : points.slice(1).reverse();
      }));
      return {rings, box: bounds(rings[0])};
    });
    return {name, kind, polygons};
  });

  const borders = [];
  for (const {shared, points} of arcs) {
    if (!shared) continue;
    let run = [];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const x = (a[0] + b[0]) * .5, y = (a[1] + b[1]) * .5;
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const length = Math.hypot(dx, dy) || 1;
      const [u, v] = unprojectTerrain(x, y);
      const tile = terrain.sampleIndex(Math.floor(u), Math.floor(v));
      // At the parent frontier the realm line takes precedence. In coastal
      // water continue only across short straits or estuaries.
      const normal = 34 / length;
      const first = realmIndexAt(...unproject(x - dy * normal, y + dx * normal));
      const second = realmIndexAt(...unproject(x + dy * normal, y - dx * normal));
      if ((!terrain.land[tile] && !(terrain.seaDepth[tile] < 30))
        || (first >= 0 && second >= 0 && first !== second)
        || (first < 0 && second < 0 && terrain.seaDepth[tile] > 20)) {
        if (run.length > 1) borders.push(run);
        run = [];
        continue;
      }
      if (!run.length) run.push(a);
      run.push(b);
    }
    if (run.length > 1) borders.push(run);
  }

  const labels = regions.flatMap(({name, kind, polygons}) => {
    const point = labelPoint(polygons, landAt);
    return point ? [{name, kind, point}] : [];
  });
  return {
    labels, borders,
    find(x, y) {
      if (!landAt(x, y)) return null;
      const realm = REALMS[realmIndexAt(...unproject(x, y))];
      const fits = ({polygons}) => polygons.some(polygon => inPolygon(polygon, x, y));
      if (realm?.id === "isles" || realm?.id === "orkney") {
        const island = regions.find(region => region.kind.startsWith("Island") && fits(region));
        if (island) return island;
      }
      return regions.find(fits) ?? null;
    },
  };
}
