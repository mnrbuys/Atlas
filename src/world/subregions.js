import { geoToTerrain } from "./britain.js";
import { removeSmallFrontierLoops } from "./frontier-path.js";
import { connectRiverSections, riverAnchor } from "./frontier-river-links.js";
import { projectTerrain, unprojectTerrain } from "./grid.js";
import { makeFrontierRefiner } from "./realm-frontiers.js";
import { REALMS, realmAtPosition, realmAreas, realmCoast } from "./realms.js";

const ISLAND_REALMS = {
  Orkney: "orkney", Shetland: "orkney", "Inner Hebrides": "isles", "Outer Hebrides": "isles",
};

// Water anchors on shared survey arcs whose mapped river takes a different
// course. Key each correction by its survey endpoints so it survives re-imports.
const OUSE_JUNCTION = [.40056, 52.44603];
const SURVEY_RIVERS = {
  "0.24628,52.5008/0.42582,52.43974": [
    [[.40550,52.43514],OUSE_JUNCTION], // Great Ouse, Cambridgeshire–Norfolk
  ],
  "0.15399,52.67824/0.24614,52.50098": [
    [[.22071,52.59910],[.24391,52.51220]], // Great Ouse and its tributary at the confluence
  ],
  "0.42582,52.43974/0.42952,52.25318": [
    [[.43356,52.35723],[.40831,52.42150]], // Great Ouse, Cambridgeshire–Suffolk
  ],
  "0.42582,52.43974/1.47998,52.47181": [
    [OUSE_JUNCTION,[.39502,52.46183]], // Great Ouse, Norfolk–Suffolk
    [[.73429,52.39485],[.71815,52.44303]], // Little Ouse, Norfolk–Suffolk
  ],
  "-1.98569,53.21405/-1.59639,52.6997": [
    [[-1.67368,52.7834],[-1.62034,52.81798]], // Trent, Staffordshire–Derbyshire
  ],
  "-4.54624,50.92826/-4.20619,50.51905": [
    [[-4.47350,50.67226],[-4.36050,50.65821]], // Tamar through the connected pools
  ],
  "-3.29,57.36/-2.84,57.75": [
    [[-3.18572,57.54161],[-3.10298,57.63594]], // Spey, Moray–Buchan
  ],
  "-2.23737,51.98574/-1.8509,52.12983": [
    [[-2.18262,51.97689],[-2.04711,52.127]], // Severn and Avon, Gloucestershire–Worcestershire
  ],
};

// Local survey corrections retain the common junctions at both endpoints.
const SURVEY_CONTROLS = {
  "-2.23737,51.98574/-1.8509,52.12983": [
    [-2.225,51.986],[-2.183,51.979],[-2.174,52.035],[-2.132,52.049],[-2.077,52.089],[-2.049,52.123],
    [-2.013,52.099],[-1.969,52.082],[-1.935,52.072],[-1.885,52.074],[-1.852,52.09],[-1.842,52.111],
  ],
  "-1.66261,52.16463/-1.66239,52.15786": [], // overlapping county parcels near the Avon
  "-1.66234,51.98785/-1.62723,52.03773": [
    [-1.65204,52.00],[-1.644,52.015],[-1.626,52.031],
  ],
  "-3.26595,51.46263/-3.16549,51.4462": [
    [-3.243,51.470],[-3.226,51.469],[-3.205,51.458],[-3.185,51.450],
  ], // Penychen–Senghenydd near the coast
  "-3.08442,51.68836/-2.73887,51.83667": [
    [-3.055,51.699],[-3.026,51.703],[-3.020,51.718],[-2.989,51.718],[-2.966,51.723],
    [-2.944,51.743],[-2.910,51.749],[-2.889,51.759],[-2.872,51.772],[-2.862,51.792],
    [-2.837,51.807],[-2.815,51.814],[-2.780,51.824],
  ], // Uwch Coed–Is Coed, meeting the realm frontier at the eastern end
  "-3.12589,52.07832/-3.06738,51.98314": [
    [-3.118,52.066],[-3.100,52.049],[-3.093,52.023],[-3.079,52.004],
  ], // Talgarth's eastern ridge
  "-3.06738,51.98314/-2.96779,51.90463": [
    [-3.052,51.969],[-3.031,51.953],[-3.013,51.935],[-2.991,51.925],[-2.977,51.916],
  ], // Ewias on the Welsh March
};
const INLAND_SURVEY_ARCS = new Set([
  "-4.64484,51.73404/-4.27868,51.86094", // Gwarthaf near the coastal Cydweli boundary
  "-4.25219,51.86202/-4.04977,51.7118", // Cydweli inland from the estuary
  "-2.96902,52.96452/-2.85813,53.03804", // Maelor–Shropshire
]);

export async function loadSubregions() {
  try {
    const response = await fetch(new URL("../../assets/subregions.json", import.meta.url), {signal: AbortSignal.timeout(8000)});
    if (!response.ok) throw new Error("HTTP " + response.status);
    return await response.json();
  } catch (error) {
    console.warn("Historic districts could not be loaded.", error);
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

const polygonWithBounds = rings => ({rings, box: bounds(rings[0])});

function subregionIndex(regions) {
  const bins = new Map(), byRealm = new Map(), size = 1536;
  const key = (x, y) => x + "," + y;
  regions.forEach((region, id) => {
    for (const polygon of region.polygons) {
      const entry = {id, region, polygon};
      if (!byRealm.has(region.parent)) byRealm.set(region.parent, []);
      byRealm.get(region.parent).push(entry);
      const [left, top, right, bottom] = polygon.box.map(n => Math.floor(n / size));
      for (let v = top; v <= bottom; v++) for (let u = left; u <= right; u++) {
        const cell = key(u, v), local = bins.get(cell) ?? [];
        local.push(entry);
        bins.set(cell, local);
      }
    }
  });
  const at = (x, y, parent) => bins.get(key(Math.floor(x / size), Math.floor(y / size)))
    ?.find(({region, polygon}) => region.parent === parent && inPolygon(polygon, x, y));
  const nearest = (x, y, parent) => {
    let closest, distance = Infinity;
    for (const {region, polygon: {box: [l, t, r, b], rings}} of byRealm.get(parent) ?? []) {
      if (Math.hypot(Math.max(l - x, x - r, 0), Math.max(t - y, y - b, 0)) >= distance) continue;
      const outer = rings[0];
      for (let i = 0; i < outer.length; i++) {
        const [a, b] = outer[i], [c, d] = outer[(i + 1) % outer.length];
        const dx = c - a, dy = d - b;
        const f = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1)));
        const delta = Math.hypot(a + dx * f - x, b + dy * f - y);
        if (delta < distance) { distance = delta; closest = region; }
      }
    }
    return closest;
  };
  return {at, nearest};
}

function inlandBorders(regions, at, shoreline) {
  const borders = [], coast = {};
  const inRealm = ([x, y], parent) => (!shoreline || shoreline.sampleWorld(x, y, coast).distance >= 0)
    && realmAtPosition(x, y) === parent;
  regions.forEach(({polygons, parent}, id) => {
    for (const {rings} of polygons) for (const ring of rings) {
      let run = [];
      const finish = () => { if (run.length > 1) borders.push(run); run = []; };
      for (let i = 0; i < ring.length; i++) {
        const [x, y] = ring[i], [xx, yy] = ring[(i + 1) % ring.length];
        const dx = xx - x, dy = yy - y, length = Math.hypot(dx, dy);
        if (!length) continue;
        const nx = dy * 3 / length, ny = -dx * 3 / length;
        const steps = Math.ceil(length / 24);
        const point = t => [x + dx * t, y + dy * t];
        const visible = t => {
          const [a, b] = point(t);
          const other = at(a + nx, b + ny, parent);
          if (!(other?.id > id) || at(a - nx, b - ny, parent)?.id !== id) return false;
          return inRealm([a, b], parent)
            && (!shoreline || (shoreline.sampleWorld(a + nx, b + ny, coast).distance >= 0
              && shoreline.sampleWorld(a - nx, b - ny, coast).distance >= 0));
        };
        const clipEnd = (outer, inner) => {
          if (inRealm(point(outer), parent)) return outer;
          for (let step = 0; step < 7; step++) {
            const mid = (outer + inner) / 2;
            if (inRealm(point(mid), parent)) inner = mid;
            else outer = mid;
          }
          return inner;
        };
        const append = (a, b) => {
          const mid = (a + b) / 2;
          if (!visible(mid)) { finish(); return; }
          const start = clipEnd(a, mid), end = clipEnd(b, mid);
          if ([.25, .5, .75].some(t => !inRealm(point(start + (end - start) * t), parent))) {
            if ((b - a) * length < .5) { finish(); return; }
            append(a, mid);
            append(mid, b);
            return;
          }
          if (start !== a) finish();
          if (!run.length) run.push(point(start));
          run.push(point(end));
          if (end !== b) finish();
        };
        for (let j = 0; j < steps; j++) append(j / steps, (j + 1) / steps);
      }
      finish();
    }
  });
  return borders;
}

function closeSubregionAreas(surveys) {
  const worker = new Worker(new URL("./subregion-worker.js", import.meta.url), {type: "module"});
  const result = new Promise((resolve, reject) => {
    worker.onmessage = event => resolve(event.data);
    worker.onerror = event => {
      event.preventDefault();
      reject(new Error(event.message || "Historical boundary worker failed to start."));
    };
    worker.onmessageerror = () => reject(new Error("Historical boundary results could not be read."));
    worker.postMessage({surveys, realmAreas, realmCoast});
  });
  return result.finally(() => worker.terminate());
}

export async function buildSubregions(data, terrain, waterways, shoreline) {
  if (!data) return {labels: [], borders: [], find: () => null};
  const refine = makeFrontierRefiner(terrain, waterways, shoreline, {connectMeanders: true});
  const coast = {};
  const landAt = (x, y) => {
    const [u, v] = unprojectTerrain(x, y);
    const tile = terrain.sampleIndex(Math.floor(u), Math.floor(v));
    return terrain.land[tile] && !terrain.lake[tile]
      && (!shoreline || shoreline.sampleWorld(x, y, coast).distance >= 0);
  };
  const junction = riverAnchor(waterways, OUSE_JUNCTION);
  const arcs = data.arcs.map(([shared, points]) => {
    const endpoints = points[0] + "/" + points.at(-1);
    const interior = SURVEY_CONTROLS[endpoints];
    const guide = interior ? [points[0], ...interior, points.at(-1)] : points;
    const control = guide.map(point => junction && point.join(",") === "0.42582,52.43974" ? junction : geoToTerrain(...point));
    const [a, b] = control[0], [c, d] = control.at(-1);
    const inland = Math.hypot(c - a, d - b) > 7
      && control.every(point => (shoreline?.sampleWorld(...projectTerrain(...point), {}).distance ?? Infinity) > 4);
    // The county and cantref surveys already define narrow geographic corridors.
    const river = SURVEY_RIVERS[endpoints];
    const alignment = shared || inland || INLAND_SURVEY_ARCS.has(endpoints) ? refine(control, 3.5, 3) : null;
    const boundary = alignment
      ? removeSmallFrontierLoops(connectRiverSections(alignment, terrain, waterways, river ?? []).points) : control;
    return boundary.map(point => projectTerrain(...point));
  });
  const surveys = data.regions.map(([name, kind, parts]) => {
    const polygons = parts.map(polygon => {
      const rings = polygon.map(ring => ring.flatMap(ref => {
        const points = arcs[ref >= 0 ? ref : ~ref];
        return ref >= 0 ? points.slice(0, -1) : points.slice(1).reverse();
      }));
      return polygonWithBounds(rings);
    });
    const parent = kind === "Island group" && Object.hasOwn(ISLAND_REALMS, name)
      ? REALMS.findIndex(realm => realm.id === ISLAND_REALMS[name]) : parentRealm(polygons, landAt);
    return {name, kind, parent, realmId: REALMS[parent]?.id, polygons};
  });
  const clipped = await closeSubregionAreas(surveys);
  const regions = clipped.map(region => ({
    ...region, polygons: region.polygons.map(polygonWithBounds),
  }));
  const {at, nearest} = subregionIndex(regions);
  const borders = inlandBorders(regions, at, shoreline);

  const labels = regions.flatMap(region => {
    const {name, kind, polygons, parent, realmId} = region;
    const point = labelPoint(polygons, (x, y) => landAt(x, y) && realmAtPosition(x, y) === parent);
    region.point = point;
    return point ? [{name, kind, point, realmId}] : [];
  });
  return {
    labels, borders,
    find(x, y) {
      if (!landAt(x, y)) return null;
      const parent = realmAtPosition(x, y);
      if (parent < 0) return null;
      // Terrain rounds the coast and restores narrow estuaries after the
      // historical survey. The remaining playable shore takes the closest
      // territory in its own realm.
      return at(x, y, parent)?.region ?? nearest(x, y, parent) ?? null;
    },
  };
}
