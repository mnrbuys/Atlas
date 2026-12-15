import { PLACEMENT_CELL_SIZE as C } from "../world/grid.js";

// Harbour & Maritime — waterfront works.
//
// Two structures, both placed square to the grid:
//   · Timber quay (1 × 1 cell). Stands on dry ground or over water. Quays
//     placed side by side read as one continuous deck. Three quays in a
//     straight line, with open water along one side of that line, create a
//     mooring berth on that side.
//   · Wooden jetty (2 × 4 cells). Runs from the bank (or from a quay) out
//     over the water and offers a berth along each long side.
// Everything here is plain data and pure functions; BuildingManager stores
// the results on ordinary buildings so construction, demolition, saving and
// rendering reuse the existing systems.

// Lightweight navigability classes. LAND is the bank; UNUSABLE is anything a
// keel cannot use (marsh, off-map). Depth is a class, not a sounding.
export const DEPTH = Object.freeze({UNUSABLE: -1, LAND: 0, SHALLOW: 1, MEDIUM: 2, DEEP: 3});
export const DEPTH_NAMES = Object.freeze({[-1]: "unusable ground", 0: "dry ground", 1: "shallow water", 2: "medium-depth water", 3: "deep water"});

export const QUAY = "timber-quay";
export const JETTY = "wooden-jetty";
export const HARBOUR_TYPES = Object.freeze([QUAY, JETTY]);
export const isHarbourStructure = type => HARBOUR_TYPES.includes(type);
// Quays in one straight line needed for a single berth.
export const BERTH_RUN = 3;

// Vessels plausible for England c. 1066. `draft` is the shallowest class the
// hull can float in. Ships arrive in a later phase; berths record depth now.
export const VESSELS = Object.freeze({
  "river-boat": {name: "Small Riverboat", draft: DEPTH.SHALLOW, cargo: 8},
  "coastal-trader": {name: "Coastal Trading Vessel", draft: DEPTH.MEDIUM, cargo: 30},
  "merchant-ship": {name: "Large Merchant Vessel", draft: DEPTH.DEEP, cargo: 80},
});
export const vesselsFor = depth => Object.entries(VESSELS).filter(([, v]) => depth >= v.draft).map(([id]) => id);

const isWater = depth => depth >= DEPTH.SHALLOW;
const key = (i, j) => i + "," + j;
export const cellOf = (u, v) => [Math.round(u / C), Math.round(v / C)];
const centreOf = (i, j) => [(i + .5) * C, (j + .5) * C];
const depthAt = (probe, i, j) => probe(...centreOf(i, j));
// Model edges: 0 v = min, 1 u = max, 2 v = max, 3 u = min.
const EDGE_STEP = [[0, -1], [1, 0], [0, 1], [-1, 0]];

export function structureCells({u0, v0, u1, v1}) {
  const [i0, j0] = cellOf(u0, v0), [i1, j1] = cellOf(u1, v1), cells = [];
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) cells.push([i, j]);
  return cells;
}

// Every grid cell covered by a harbour structure.
export function harbourGrid(structures) {
  const grid = new Map();
  for (const b of structures) for (const [i, j] of structureCells(b)) grid.set(key(i, j), b);
  return grid;
}

// Bit e is set when the quay's edge e meets another harbour deck.
export function quayJoins(rect, grid) {
  const [i, j] = cellOf(rect.u0, rect.v0);
  let mask = 0;
  EDGE_STEP.forEach(([di, dj], e) => {
    const other = grid.get(key(i + di, j + dj));
    if (other && other !== rect) mask |= 1 << e;
  });
  return mask;
}

const describe = berths => berths.length
  ? `${berths.length} berth${berths.length === 1 ? "" : "s"} · ${vesselsFor(Math.max(...berths.map(b => b.depth))).map(id => VESSELS[id].name).join(", ")}`
  : "";

function berth(kind, id, edge, a, b, out, depths, cells) {
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  return {key: `${kind}:${id}`, kind, edge, a, b, out, cells, length: cells.length,
    at: [mid[0] + out[0] * C * 1.5, mid[1] + out[1] * C * 1.5], depth: Math.min(...depths), occupant: null};
}

// Berths along straight runs of quays. Each run is split into groups of
// three from its first cell; a group gains a berth on any side where all
// three neighbouring cells are open water that no other harbour work covers.
export function quayBerths(structures, probe) {
  const grid = harbourGrid(structures), berths = [];
  const quays = structures.filter(b => b.type === QUAY);
  for (const axis of [0, 1]) {
    // axis 0: runs along u (rows of fixed j); axis 1: runs along v.
    const lines = new Map();
    for (const q of quays) {
      const [i, j] = cellOf(q.u0, q.v0), line = axis ? i : j;
      if (!lines.has(line)) lines.set(line, []);
      lines.get(line).push(axis ? j : i);
    }
    for (const [line, list] of lines) {
      list.sort((a, b) => a - b);
      let start = 0;
      for (let n = 1; n <= list.length; n++) {
        if (n < list.length && list[n] === list[n - 1] + 1) continue;
        const run = list.slice(start, n);
        start = n;
        for (let k = 0; k + BERTH_RUN <= run.length; k += BERTH_RUN) {
          const group = run.slice(k, k + BERTH_RUN);
          const cells = group.map(p => axis ? [line, p] : [p, line]);
          for (const side of [-1, 1]) {
            const beside = group.map(p => axis ? [line + side, p] : [p, line + side]);
            if (beside.some(([a, b]) => grid.has(key(a, b)))) continue;
            const depths = beside.map(([a, b]) => depthAt(probe, a, b));
            if (!depths.every(isWater)) continue;
            const edge = axis ? (side < 0 ? 3 : 1) : (side < 0 ? 0 : 2);
            const at = line + (side < 0 ? 0 : 1), first = group[0], last = group.at(-1) + 1;
            const a = axis ? [at * C, first * C] : [first * C, at * C];
            const b = axis ? [at * C, last * C] : [last * C, at * C];
            berths.push(berth("quay", `${axis}:${line}:${first}:${side}`, edge, a, b, axis ? [side, 0] : [0, side], depths, cells));
          }
        }
      }
    }
  }
  return berths;
}

// A quay can stand on any dry ground or water a keel could reach.
export function assessQuay(rect, probe, others = []) {
  const [i, j] = cellOf(rect.u0, rect.v0);
  const depth = depthAt(probe, i, j);
  if (depth === DEPTH.UNUSABLE) return {reason: "Marsh or broken ground — choose firm ground or open water."};
  const site = {...rect, type: QUAY};
  const all = [...others, site];
  const berths = quayBerths(all, probe).filter(b => b.cells.some(([a, c]) => a === i && c === j));
  const where = depth === DEPTH.LAND ? "On dry ground" : "Over " + DEPTH_NAMES[depth];
  return {reason: "", wet: depth !== DEPTH.LAND, waterDepth: Math.max(0, depth),
    joins: quayJoins(site, harbourGrid(all)), berths,
    status: where + (berths.length ? " · Completes " + describe(berths) : " · Line up three quays beside open water for a berth")};
}

// The jetty's short end nearest the bank is its landward end; the other
// end and both long sides face the water.
export function assessJetty(rect, probe, others = []) {
  const grid = harbourGrid(others);
  const [i0, j0] = cellOf(rect.u0, rect.v0), [i1, j1] = cellOf(rect.u1, rect.v1);
  const range = (a, b) => Array.from({length: b - a}, (_, n) => a + n);
  const alongV = j1 - j0 > i1 - i0;
  const cells = structureCells(rect), depths = cells.map(([a, b]) => depthAt(probe, a, b));
  if (depths.includes(DEPTH.UNUSABLE)) return {reason: "Marsh or broken ground — choose firm ground or open water."};
  if (depths.filter(isWater).length < cells.length / 2) return {reason: "Run the jetty out over the water — at least half of it must stand in water."};
  // Rows just outside (and just inside) each short end, and columns beside each long side.
  const ends = alongV
    ? [[0, range(i0, i1).map(i => [i, j0 - 1]), range(i0, i1).map(i => [i, j0])], [2, range(i0, i1).map(i => [i, j1]), range(i0, i1).map(i => [i, j1 - 1])]]
    : [[3, range(j0, j1).map(j => [i0 - 1, j]), range(j0, j1).map(j => [i0, j])], [1, range(j0, j1).map(j => [i1, j]), range(j0, j1).map(j => [i1 - 1, j])]];
  const solid = ([a, b]) => grid.has(key(a, b)) || depthAt(probe, a, b) === DEPTH.LAND;
  const share = (list, test) => list.filter(test).length / list.length;
  const score = ([, outside, inside]) => share(outside, solid) * 2 + share(inside, c => depthAt(probe, ...c) === DEPTH.LAND);
  const [land, sea] = score(ends[0]) >= score(ends[1]) ? ends : [ends[1], ends[0]];
  if (!land[1].some(solid) && !land[2].some(c => depthAt(probe, ...c) === DEPTH.LAND))
    return {reason: "The landward end must reach the bank or a quay."};
  if (share(sea[1], c => !grid.has(key(...c)) && isWater(depthAt(probe, ...c))) < .5)
    return {reason: "Point the far end of the jetty out towards open water."};
  const sides = alongV
    ? [[3, range(j0, j1).map(j => [i0 - 1, j]), i0, [-1, 0]], [1, range(j0, j1).map(j => [i1, j]), i1, [1, 0]]]
    : [[0, range(i0, i1).map(i => [i, j0 - 1]), j0, [0, -1]], [2, range(i0, i1).map(i => [i, j1]), j1, [0, 1]]];
  const berths = [];
  for (const [edge, beside, at, out] of sides) {
    const open = beside.filter(([a, b]) => !grid.has(key(a, b)) && isWater(depthAt(probe, a, b)));
    if (open.length < BERTH_RUN) continue;
    const a = alongV ? [at * C, j0 * C] : [i0 * C, at * C];
    const b = alongV ? [at * C, j1 * C] : [i1 * C, at * C];
    berths.push(berth("jetty", `${i0}:${j0}:${edge}`, edge, a, b, out, open.map(c => depthAt(probe, ...c)), cells));
  }
  const waterDepth = Math.max(...depths);
  return {reason: "", waterEdge: sea[0], landEdge: land[0], waterDepth, wet: true, berths,
    status: "Wooden jetty over " + DEPTH_NAMES[waterDepth] + (berths.length ? " · " + describe(berths) : " · No clear water alongside for a berth")};
}

// Recompute deck joins and berths after any harbour work changes. Berths
// keep their occupant (a ship, later) when the same berth still exists.
export function harbourLayout(structures, probe, previous = []) {
  const grid = harbourGrid(structures);
  const joins = new Map(structures.filter(b => b.type === QUAY).map(b => [b, quayJoins(b, grid)]));
  const held = new Map(previous.map(b => [b.key, b.occupant]));
  const berths = probe ? quayBerths(structures, probe) : [];
  if (probe) for (const jetty of structures.filter(b => b.type === JETTY)) {
    const result = assessJetty(jetty, probe, structures.filter(b => b !== jetty));
    berths.push(...(result.berths ?? []));
  }
  for (const b of berths) b.occupant = held.get(b.key) ?? null;
  const byStructure = new Map(structures.map(s => [s, []]));
  for (const b of berths) {
    const owners = new Set(b.cells.map(([i, j]) => grid.get(key(i, j))));
    for (const owner of owners) byStructure.get(owner)?.push(b);
  }
  return {joins, berths, byStructure};
}
