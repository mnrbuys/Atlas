import { BRITAIN_COAST, geoToTerrain } from "./britain.js";
import { removeSmallFrontierLoops } from "./frontier-path.js";
import { connectRiverSections, riverAnchor } from "./frontier-river-links.js";
import { projectTerrain, unprojectTerrain } from "./grid.js";
import { makeFrontierRefiner } from "./realm-frontiers.js";
import { REALMS, realmAtPosition, realmIndexAt, realmRings } from "./realms.js";
import { buildDistrictCoverage } from "./district-coverage.js";
import { TERRAIN_TILE_SPAN, TERRAIN_WIDTH } from "../config.js";

const ISLAND_REALMS = {
  Orkney: "orkney", Shetland: "orkney", "Inner Hebrides": "isles", "Outer Hebrides": "isles",
};
export const SUBREGION_LABEL_ZOOM = .014;
// Outline fragments shorter than this (world units, about one terrain cell)
// are crumbs left where a district edge grazes the coast or a frontier.
const MIN_BORDER_LENGTH = 128;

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
  const vote = (density, requireLand) => {
    for (const polygon of polygons) {
      const [left, top, right, bottom] = polygon.box;
      const weight = (right - left) * (bottom - top);
      for (let i = 0; i < density; i++) for (let j = 0; j < density; j++) {
        const x = left + (right - left) * (i + .5) / density;
        const y = top + (bottom - top) * (j + .5) / density;
        if ((requireLand && !landAt(x, y)) || !inPolygon(polygon, x, y)) continue;
        const realm = realmAtPosition(x, y);
        if (realm >= 0) votes[realm] += weight;
      }
    }
  };
  vote(13, true);
  // Thin coastal parcels can fall between the coarse samples. Without a
  // fallback they would have no realm and silently leave a hole in the map.
  if (!votes.some(Boolean)) vote(41, false);
  if (!votes.some(Boolean)) {
    for (const {rings} of polygons) for (const [x, y] of rings[0]) {
      const realm = realmAtPosition(x, y);
      if (realm >= 0) votes[realm]++;
    }
  }
  const best = votes.indexOf(Math.max(...votes));
  return votes[best] > 0 ? best : -1;
}

const polygonWithBounds = rings => ({rings, box: bounds(rings[0])});

function subregionIndex(regions) {
  const bins = new Map(), size = 1536;
  const key = (x, y) => x + "," + y;
  regions.forEach((region, id) => {
    for (const polygon of region.polygons) {
      const [left, top, right, bottom] = polygon.box.map(n => Math.floor(n / size));
      for (let v = top; v <= bottom; v++) for (let u = left; u <= right; u++) {
        const cell = key(u, v), local = bins.get(cell) ?? [];
        local.push({id, region, polygon});
        bins.set(cell, local);
      }
    }
  });
  return (x, y, parent) => bins.get(key(Math.floor(x / size), Math.floor(y / size)))
    ?.find(({region, polygon}) => region.parent === parent && inPolygon(polygon, x, y));
}

function surveyLandLookup() {
  const rows = new Map(), rowHeight = 512;
  for (const ring of BRITAIN_COAST.map(ring => ring.map(point => projectTerrain(...point)))) {
    for (let i = 0; i < ring.length; i++) {
      const [a, b] = ring[i], [c, d] = ring[(i + 1) % ring.length];
      if (b === d) continue;
      const edge = [a, b, c, d];
      for (let row = Math.floor(Math.min(b, d) / rowHeight); row <= Math.floor(Math.max(b, d) / rowHeight); row++) {
        if (!rows.has(row)) rows.set(row, []);
        rows.get(row).push(edge);
      }
    }
  }
  return (x, y) => {
    let land = false;
    for (const [a, b, c, d] of rows.get(Math.floor(y / rowHeight)) ?? []) {
      if ((b > y) !== (d > y) && x < a + (c - a) * (y - b) / (d - b)) land = !land;
    }
    return land;
  };
}

const runLength = run => run.reduce((sum, [x, y], i) =>
  i ? sum + Math.hypot(x - run[i - 1][0], y - run[i - 1][1]) : 0, 0);

function inlandBorders(regions, at, shoreline, landAt) {
  const borders = [], coast = {};
  const surveyLandAt = surveyLandLookup();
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
          // Outer rings and holes wind in opposite directions, so find which
          // side of this edge is the district before looking across it.
          // Otherwise enclaves and holes lose their outline.
          const ahead = at(a + nx, b + ny, parent), behind = at(a - nx, b - ny, parent);
          const side = behind?.id === id ? 1 : ahead?.id === id ? -1 : 0;
          if (!side) return false;
          const other = side > 0 ? ahead : behind;
          const ox = a + nx * side, oy = b + ny * side;
          // Close the outline across unsurveyed inland territory as well.
          // The realm frontier and coastline already close the territory.
          // Creeks and estuaries that the coast survey counts as land but the
          // terrain shows as water are not a district edge, so they are not inked.
          const inland = other ? other.id > id
            : surveyLandAt(ox, oy) && landAt(ox, oy) && inRealm([ox, oy], parent);
          return inland && inRealm([a, b], parent);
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
        const append = (a, b, split) => {
          const mid = (a + b) / 2;
          if (!visible(mid)) { finish(); return; }
          const start = clipEnd(a, mid), end = clipEnd(b, mid);
          if (split && [.25, .5, .75].some(t => !inRealm(point(start + (end - start) * t), parent))) {
            for (let k = 0; k < 4; k++) append(a + (b - a) * k / 4, a + (b - a) * (k + 1) / 4, false);
            return;
          }
          if (start !== a) finish();
          if (!run.length) run.push(point(start));
          run.push(point(end));
          if (end !== b) finish();
        };
        for (let j = 0; j < steps; j++) append(j / steps, (j + 1) / steps, true);
      }
      finish();
    }
  });
  return borders.filter(run => runLength(run) >= MIN_BORDER_LENGTH);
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
    worker.postMessage({surveys, realmRings});
  });
  return result.finally(() => worker.terminate());
}

// Summarise boundary consistency in the console. Add ?boundaryAudit to the
// page address for the full tables.
function reportBoundaries(audit) {
  if (!audit) return;
  const name = index => REALMS[index]?.name ?? "none";
  const detailed = typeof location !== "undefined" && /[?&]boundaryAudit\b/.test(location.search);
  const unassigned = audit.unassigned.reduce((sum, gap) => sum + gap.tiles, 0);
  const orphaned = audit.orphanLand.reduce((sum, piece) => sum + piece.tiles, 0);
  console.info(`Boundary audit: ${audit.orphanLand.length} land pieces outside every realm ring (${orphaned} cells, reassigned); `
    + `${audit.unassigned.length} unassigned areas inside realms (${unassigned} cells); `
    + `${audit.crossings.length} district surveys cross a realm frontier; `
    + `${audit.slivers ?? 0} slivers reassigned; `
    + `${audit.empty.length} districts without area; ${audit.unparented.length} without a realm.`);
  if (!detailed) return;
  console.groupCollapsed("Boundary audit details");
  if (audit.orphanLand.length) console.table(audit.orphanLand.map(({realm, tiles}) => ({realm: name(realm), cells: tiles})));
  if (audit.unassigned.length) console.table(audit.unassigned.map(({realm, tiles, centre}) =>
    ({realm: name(realm), cells: tiles, x: Math.round(centre[0]), y: Math.round(centre[1])})));
  if (audit.crossings.length) console.table(audit.crossings.map(({name: district, realm, outsideTiles, share}) =>
    ({district, realm: name(realm), cellsOutside: outsideTiles, shareOutside: share})));
  if (audit.empty.length) console.log("Districts without area:", audit.empty.join(", "));
  if (audit.unparented.length) console.log("Districts without a realm:", audit.unparented.join(", "));
  console.groupEnd();
}

// Report how much land hover would have missed without the per-cell map.
function reportCoverage(stats) {
  const name = index => REALMS[index]?.name ?? "none";
  const detailed = typeof location !== "undefined" && /[?&]boundaryAudit\b/.test(location.search);
  const outside = stats.landCells - stats.outlined;
  console.info(`District coverage: ${stats.landCells} land cells; ${outside} lay outside every district outline `
    + `(${stats.grown} joined a neighbouring district, ${stats.rescued} in ${stats.pieces.length} detached pieces joined the nearest district); `
    + `${stats.uncovered} cells in ${stats.unresolved.length} pieces have no district.`);
  if (!detailed) return;
  console.groupCollapsed("District coverage details (tile U/V as shown in the HUD)");
  const rows = [...stats.pieces].sort((a, b) => b.cells - a.cells).slice(0, 100);
  if (rows.length) console.table(rows.map(({cells, realm, tileU, tileV, district, sameRealm}) =>
    ({cells, realm: name(realm), tileU, tileV, district, sameRealm})));
  if (stats.unresolved.length) console.table(stats.unresolved.map(({cells, realm, tileU, tileV}) =>
    ({cells, realm: name(realm), tileU, tileV})));
  console.groupEnd();
}

export async function buildSubregions(data, terrain, waterways, shoreline) {
  if (!data) return {labels: [], borders: [], find: () => null};
  const refine = makeFrontierRefiner(terrain, waterways, shoreline, {connectMeanders: true});
  const landAt = (x, y) => {
    const [u, v] = unprojectTerrain(x, y);
    const tile = terrain.sampleIndex(Math.floor(u), Math.floor(v));
    return terrain.land[tile] && !terrain.lake[tile];
  };
  const junction = riverAnchor(waterways, OUSE_JUNCTION);
  const cantrefArcs = new Set(data.regions.filter(([,kind]) => kind === "Cantref").flatMap(([, , parts]) =>
    parts.flat(2).map(ref => ref >= 0 ? ref : ~ref)));
  const arcs = data.arcs.map(([shared, points], index) => {
    const endpoints = points[0] + "/" + points.at(-1);
    const interior = SURVEY_CONTROLS[endpoints];
    const guide = interior ? [points[0], ...interior, points.at(-1)] : points;
    const control = guide.map(point => junction && point.join(",") === "0.42582,52.43974" ? junction : geoToTerrain(...point));
    const [a, b] = control[0], [c, d] = control.at(-1);
    const inlandCantref = cantrefArcs.has(index) && Math.hypot(c - a, d - b) > 7
      && control.every(point => (shoreline?.sampleWorld(...projectTerrain(...point), {}).distance ?? Infinity) > 4);
    // The county and cantref surveys already define narrow geographic corridors.
    const river = SURVEY_RIVERS[endpoints];
    const alignment = shared || inlandCantref || INLAND_SURVEY_ARCS.has(endpoints) ? refine(control, 3.5, 3) : null;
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
  const closed = await closeSubregionAreas(surveys);
  // Older workers returned the region list on its own.
  const {regions: clipped, audit = null} = Array.isArray(closed) ? {regions: closed} : closed;
  reportBoundaries(audit);
  const regions = clipped.map(region => ({
    ...region, polygons: region.polygons.map(polygonWithBounds),
  }));
  const at = subregionIndex(regions);
  const borders = inlandBorders(regions, at, shoreline, landAt);
  // Every land cell gets a district, including strips the outlines miss
  // along realm frontiers, rivers and the coast.
  const coverage = buildDistrictCoverage(regions, terrain, i =>
    realmIndexAt((i % TERRAIN_WIDTH + .5) * TERRAIN_TILE_SPAN, (Math.floor(i / TERRAIN_WIDTH) + .5) * TERRAIN_TILE_SPAN));
  reportCoverage(coverage.stats);

  const labels = regions.flatMap(region => {
    const {name, kind, polygons, parent, realmId} = region;
    const point = labelPoint(polygons, (x, y) => landAt(x, y) && realmAtPosition(x, y) === parent);
    region.point = point;
    return point ? [{name, kind, point, realmId}] : [];
  });
  return {
    labels, borders, audit, coverage: coverage.stats,
    find(x, y) {
      if (!landAt(x, y)) return null;
      const parent = realmAtPosition(x, y);
      const region = parent >= 0 ? at(x, y, parent)?.region : null;
      if (region) return region;
      // Outside every outline: use the per-cell district map.
      const id = coverage.at(...unprojectTerrain(x, y), parent);
      return id >= 0 ? regions[id] : null;
    },
  };
}
