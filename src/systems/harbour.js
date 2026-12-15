import { PLACEMENT_CELL_SIZE } from "../world/grid.js";

// Harbour & Maritime — foundation layer (Phase 1).
//
// Everything here is plain data and pure functions so the later phases can
// build on it without touching placement again:
//   · water depth classes used by placement now and by ship navigation later
//   · the waterfront structure table (landing stage, jetty, wharf, quay)
//   · placement assessment for structures that stand over water
//   · berth slots recorded on each placed structure for ships to claim
//   · vessel classes and the harbour development tiers
// Placed structures are ordinary BuildingManager buildings, so construction,
// demolition, rotation, selection and rendering reuse the existing systems.

// Lightweight navigability classes. LAND is the bank; UNUSABLE is anything a
// keel cannot use (marsh, off-map). Depth is a class, not a sounding.
export const DEPTH = Object.freeze({UNUSABLE: -1, LAND: 0, SHALLOW: 1, MEDIUM: 2, DEEP: 3});
export const DEPTH_NAMES = Object.freeze({[-1]: "unusable ground", 0: "land", 1: "shallow water", 2: "medium-depth water", 3: "deep water"});

// Vessels plausible for England c. 1066. `draft` is the shallowest class the
// hull can float in; `moorAt` lists the structures with a usable berth.
export const VESSELS = Object.freeze({
  "river-boat": {name: "Small Riverboat", draft: DEPTH.SHALLOW, length: 3, cargo: 8,
    moorAt: ["landing-stage", "wooden-jetty", "timber-wharf", "stone-quay"]},
  "coastal-trader": {name: "Coastal Trading Vessel", draft: DEPTH.MEDIUM, length: 6, cargo: 30,
    moorAt: ["wooden-jetty", "timber-wharf", "stone-quay"]},
  "merchant-ship": {name: "Large Merchant Vessel", draft: DEPTH.DEEP, length: 9, cargo: 80,
    moorAt: ["timber-wharf", "stone-quay"]},
});

// Waterfront structures. `water` is the least share of the footprint that must
// stand over water; `land` the most that may sit on the bank. `berthSides`
// says which edges (relative to the water side) offer moorings: "front" is the
// seaward edge, "sides" the two flanks a jetty projects between.
export const HARBOUR_STRUCTURES = Object.freeze({
  "landing-stage": {tier: 1, water: .4, land: .6, minDepth: DEPTH.SHALLOW, berthSides: ["front"], cargo: 4},
  "wooden-jetty": {tier: 1, water: .6, land: .4, minDepth: DEPTH.SHALLOW, berthSides: ["sides", "front"], cargo: 6},
  "timber-wharf": {tier: 2, water: .5, land: .5, minDepth: DEPTH.SHALLOW, berthSides: ["front"], cargo: 12},
  "stone-quay": {tier: 3, water: .35, land: .65, minDepth: DEPTH.MEDIUM, berthSides: ["front"], cargo: 20},
});
export const HARBOUR_TYPES = Object.freeze(Object.keys(HARBOUR_STRUCTURES));
export const isHarbourStructure = type => Object.hasOwn(HARBOUR_STRUCTURES, type);

const isWater = depth => depth >= DEPTH.SHALLOW;
const H = PLACEMENT_CELL_SIZE / 2;

// Corners in model-edge order (0: v = 0, 1: u = max, 2: v = max, 3: u = 0),
// matching entranceSegment() and the painters, for square and diagonal sites.
export function footprintCorners(rect) {
  const {u0, v0, u1, v1} = rect;
  return rect.poly ?? [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
}

// Points just inside (`side` < 0) or just outside (`side` > 0) one footprint
// edge, one per grid step along it.
export function edgeSamples(rect, edge, side) {
  const corners = footprintCorners(rect), a = corners[edge], b = corners[(edge + 1) & 3];
  const cx = corners.reduce((n, p) => n + p[0], 0) / 4, cy = corners.reduce((n, p) => n + p[1], 0) / 4;
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let nx = mid[0] - cx, ny = mid[1] - cy;
  const n = Math.hypot(nx, ny) || 1;
  nx /= n; ny /= n;
  const steps = Math.max(1, Math.round(length / PLACEMENT_CELL_SIZE));
  const reach = side * H * 1.05;
  return Array.from({length: steps}, (_, i) => {
    const t = (i + .5) / steps;
    return [a[0] + (b[0] - a[0]) * t + nx * reach, a[1] + (b[1] - a[1]) * t + ny * reach];
  });
}

const mean = values => values.length ? values.reduce((s, x) => s + x, 0) / values.length : 0;
const landShare = depths => depths.filter(d => d === DEPTH.LAND).length / Math.max(1, depths.length);
const waterShare = depths => depths.filter(isWater).length / Math.max(1, depths.length);

// Decide whether a waterfront structure can stand here. `cells` are the grid
// cells under the footprint ([u, v] of each cell's corner); `probe(u, v)`
// returns a DEPTH class; `adjoins` is true when the site touches an existing
// waterfront structure, which lets wharves be extended out from one another.
// Returns {reason} on failure, otherwise the seaward edge and the berths.
export function assessWaterfront(type, rect, cells, probe, adjoins = false) {
  const def = HARBOUR_STRUCTURES[type];
  if (!def) return {reason: "Choose a harbour structure."};
  const depths = cells.map(([u, v]) => probe(u + H, v + H));
  if (depths.some(d => d === DEPTH.UNUSABLE)) return {reason: "Marsh or broken ground — pick firmer bank or open water."};
  const water = waterShare(depths), land = landShare(depths);
  if (water < def.water) return {reason: "Needs to stand out over navigable water — move it further from the bank."};
  if (land > def.land) return {reason: "Too much of the footprint is on dry land."};
  // The landward edge is the one whose inner strip is driest; the water side
  // (the painters' t = 1) is opposite it.
  const inner = [0, 1, 2, 3].map(edge => edgeSamples(rect, edge, -1).map(([u, v]) => probe(u, v)));
  const outer = [0, 1, 2, 3].map(edge => edgeSamples(rect, edge, 1).map(([u, v]) => probe(u, v)));
  const dryness = edge => landShare(inner[edge]) * 2 + landShare(outer[edge]) - mean(outer[edge].map(d => Math.max(0, d))) * .1;
  const landEdge = [0, 1, 2, 3].reduce((best, edge) => dryness(edge) > dryness(best) + 1e-9 ? edge : best, 0);
  const waterEdge = (landEdge + 2) & 3;
  const bank = landShare(outer[landEdge]) >= .5 || landShare(inner[landEdge]) >= .5;
  if (!bank && !adjoins) return {reason: "Must start at the bank or join an existing wharf or jetty."};
  const front = outer[waterEdge];
  if (waterShare(front) < .5) return {reason: "The water side is blocked — face it towards open water."};
  const depth = Math.max(...front.filter(isWater), DEPTH.SHALLOW);
  if (depth < def.minDepth) return {reason: "Too shallow here — a stone quay needs medium-depth water alongside."};
  const berths = makeBerths(type, rect, waterEdge, outer, probe);
  return {reason: "", waterEdge, landEdge, depth, berths, status: waterfrontStatus(type, depth, berths)};
}

// Berths: mooring slots alongside water-facing edges, each with the depth
// that limits which hulls can use it. Ships (Phase 3) claim `occupant`.
export function makeBerths(type, rect, waterEdge, outer, probe) {
  const def = HARBOUR_STRUCTURES[type], corners = footprintCorners(rect), berths = [];
  const sides = new Set();
  if (def.berthSides.includes("front")) sides.add(waterEdge);
  if (def.berthSides.includes("sides")) { sides.add((waterEdge + 1) & 3); sides.add((waterEdge + 3) & 3); }
  for (const edge of sides) {
    const samples = outer[edge] ?? edgeSamples(rect, edge, 1).map(([u, v]) => probe(u, v));
    const wet = samples.filter(isWater);
    if (wet.length < samples.length * .5) continue;
    const a = corners[edge], b = corners[(edge + 1) & 3];
    const length = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / PLACEMENT_CELL_SIZE);
    const points = edgeSamples(rect, edge, 4);
    const at = points[Math.floor(points.length / 2)];
    berths.push({edge, length, depth: Math.min(...wet), at, occupant: null});
  }
  return berths;
}

// The largest vessel class a berth (or a structure) can take.
export function vesselsFor(type, depth, length = Infinity) {
  return Object.entries(VESSELS)
    .filter(([, vessel]) => vessel.moorAt.includes(type) && depth >= vessel.draft && length >= vessel.length * .5)
    .map(([id]) => id);
}

export function waterfrontStatus(type, depth, berths) {
  const names = [...new Set(berths.flatMap(berth => vesselsFor(type, berth.depth, berth.length)))].map(id => VESSELS[id].name);
  const moorings = berths.length ? `${berths.length} berth${berths.length === 1 ? "" : "s"}` : "no berths";
  return `Over ${DEPTH_NAMES[depth]} · ${moorings}` + (names.length ? " · " + names.join(", ") : "");
}

// Do two footprints share an edge or overlap a little (used to extend wharves)?
export function footprintsTouch(a, b, margin = PLACEMENT_CELL_SIZE * .5) {
  return a.u0 - margin < b.u1 && a.u1 + margin > b.u0 && a.v0 - margin < b.v1 && a.v1 + margin > b.v0;
}

// Harbour development is earned by infrastructure, not bought. The Phase 2
// buildings named here do not exist yet; until they do, tier 2 and 3 simply
// report what is missing.
export const HARBOUR_TIERS = Object.freeze([
  {tier: 1, name: "Riverside Landing", needs: [["Landing stage or jetty", s => s.stages + s.jetties >= 1]]},
  {tier: 2, name: "Trading Wharf", needs: [
    ["Timber wharf", s => s.wharves >= 1],
    ["Harbourmaster's house", s => s.harbourmaster >= 1],
    ["Dockside warehouse", s => s.warehouses >= 1],
    ["Road to the settlement", s => s.road],
  ]},
  {tier: 3, name: "Established Harbour", needs: [
    ["Several connected wharves or a stone quay", s => s.wharves >= 2 || s.quays >= 1],
    ["Harbourmaster's house", s => s.harbourmaster >= 1],
    ["Warehouse capacity for 120 goods", s => s.warehouseCapacity >= 120],
    ["Shipwright's yard", s => s.shipwrights >= 1],
    ["Road to the settlement", s => s.road],
  ]},
]);

export function harbourSummary(buildings, {road = false, capacity = () => 0} = {}) {
  const done = buildings.filter(b => !b.construction);
  const count = type => done.filter(b => b.type === type).length;
  const warehouses = done.filter(b => b.type === "dockside-warehouse");
  return {
    stages: count("landing-stage"), jetties: count("wooden-jetty"), wharves: count("timber-wharf"), quays: count("stone-quay"),
    harbourmaster: count("harbourmasters-house"), warehouses: warehouses.length,
    warehouseCapacity: warehouses.reduce((sum, b) => sum + capacity(b), 0),
    shipwrights: count("shipwrights-yard"), road,
    berths: done.filter(b => isHarbourStructure(b.type)).flatMap(b => b.berths ?? []),
  };
}

export function harbourTier(summary) {
  let reached = 0, missing = [];
  for (const level of HARBOUR_TIERS) {
    const gaps = level.needs.filter(([, test]) => !test(summary)).map(([label]) => label);
    if (gaps.length) { missing = gaps; break; }
    reached = level.tier;
  }
  return {tier: reached, name: HARBOUR_TIERS[reached - 1]?.name ?? "No harbour", missing};
}
