import { TERRAIN_HEIGHT as H, TERRAIN_TILE_SPAN, TERRAIN_WIDTH as W } from "../config.js";
import { unprojectTerrain } from "./grid.js";

// Hover asks which district a point is in by testing the district outlines.
// Those outlines are clipped to the surveyed coastline and the vector realm
// rings, while the map decides "land" and "realm" from the terrain raster. The
// two disagree along realm frontiers, river banks and the coast, which leaves
// strips of land that belong to no district. This builds a per-cell district
// map covering every land cell, so hover always finds a district.
//
// 1. Rasterise each district outline onto the terrain cells.
// 2. Grow districts outwards over unassigned land, only into cells of their
//    own realm, so each cell joins the nearest district of its realm.
// 3. Anything still unassigned (islets and realm fragments with no district
//    reachable over land) joins the nearest district of its realm, searching
//    across water, or failing that the nearest district of any realm.
export function buildDistrictCoverage(regions, terrain, realmOfCell) {
  const N = W * H;
  const isLand = i => terrain.land[i] && !terrain.lake[i];
  const district = new Int32Array(N).fill(-1);
  const parentOf = Int32Array.from(regions, region => region.parent);

  // Step 1: scanline fill in terrain cells, sampled at cell centres. Each
  // polygon fills with the even-odd rule over its outer ring and holes.
  regions.forEach((region, id) => {
    for (const {rings} of region.polygons) {
      const terrainRings = rings.map(ring => ring.map(([x, y]) => unprojectTerrain(x, y)));
      let top = Infinity, bottom = -Infinity;
      for (const ring of terrainRings) for (const [, v] of ring) { top = Math.min(top, v); bottom = Math.max(bottom, v); }
      const first = Math.max(0, Math.ceil(top - .5)), last = Math.min(H - 1, Math.floor(bottom - .5));
      if (last < first) continue;
      const rows = Array.from({length: last - first + 1}, () => []);
      for (const ring of terrainRings) {
        for (let k = 0; k < ring.length; k++) {
          const [ua, va] = ring[k], [ub, vb] = ring[(k + 1) % ring.length];
          if (va === vb) continue;
          const lo = Math.min(va, vb), hi = Math.max(va, vb);
          for (let r = Math.max(first, Math.ceil(lo - .5)); r <= Math.min(last, Math.ceil(hi - .5) - 1); r++) {
            const c = r + .5;
            rows[r - first].push(ua + (ub - ua) * (c - va) / (vb - va));
          }
        }
      }
      rows.forEach((xs, k) => {
        if (xs.length < 2) return;
        xs.sort((a, b) => a - b);
        const row = (first + k) * W;
        for (let j = 0; j + 1 < xs.length; j += 2) {
          const from = Math.max(0, Math.ceil(xs[j] - .5)), to = Math.min(W - 1, Math.ceil(xs[j + 1] - .5) - 1);
          for (let u = from; u <= to; u++) {
            const i = row + u;
            if (district[i] < 0 && isLand(i)) district[i] = id;
          }
        }
      });
    }
  });

  let outlined = 0, landCells = 0;
  const realm = new Int8Array(N).fill(-1);
  for (let i = 0; i < N; i++) {
    if (!isLand(i)) continue;
    landCells++;
    realm[i] = realmOfCell(i);
    if (district[i] >= 0) outlined++;
  }

  // Step 2: multi-source growth over land, within each realm.
  const queue = new Int32Array(N);
  let head = 0, tail = 0, grown = 0;
  for (let i = 0; i < N; i++) if (district[i] >= 0) queue[tail++] = i;
  while (head < tail) {
    const i = queue[head++], u = i % W, owner = district[i], parent = parentOf[owner];
    for (const j of [u > 0 ? i - 1 : -1, u < W - 1 ? i + 1 : -1, i - W, i + W]) {
      if (j < 0 || j >= N || district[j] >= 0 || !isLand(j) || realm[j] !== parent) continue;
      district[j] = owner;
      grown++;
      queue[tail++] = j;
    }
  }

  // Step 3: remaining pieces, one connected piece at a time.
  const stamp = new Int32Array(N);
  let mark = 0, rescued = 0;
  const pieces = [], unresolved = [];
  for (let start = 0; start < N; start++) {
    if (district[start] >= 0 || !isLand(start)) continue;
    // Collect the piece.
    mark++;
    head = tail = 0;
    queue[tail++] = start;
    stamp[start] = mark;
    while (head < tail) {
      const i = queue[head++], u = i % W;
      for (const j of [u > 0 ? i - 1 : -1, u < W - 1 ? i + 1 : -1, i - W, i + W]) {
        if (j < 0 || j >= N || stamp[j] === mark || district[j] >= 0 || !isLand(j)) continue;
        stamp[j] = mark;
        queue[tail++] = j;
      }
    }
    const cells = queue.slice(0, tail);
    const votes = new Map();
    for (const i of cells) votes.set(realm[i], (votes.get(realm[i]) ?? 0) + 1);
    const pieceRealm = [...votes].sort((a, b) => b[1] - a[1])[0][0];
    // Search outwards across any cell for the nearest district, preferring
    // the piece's own realm. The search is capped so a piece with no district
    // anywhere near cannot scan the whole map.
    head = 0;
    let same = -1, any = -1;
    const limit = Math.min(N, tail + 4_000_000);
    while (head < tail && same < 0 && tail < limit) {
      const i = queue[head++], u = i % W;
      for (const j of [u > 0 ? i - 1 : -1, u < W - 1 ? i + 1 : -1, i - W, i + W]) {
        if (j < 0 || j >= N || stamp[j] === mark) continue;
        stamp[j] = mark;
        const owner = district[j];
        if (owner >= 0) {
          if (parentOf[owner] === pieceRealm) { same = owner; break; }
          if (any < 0) any = owner;
          continue;
        }
        queue[tail++] = j;
      }
    }
    const owner = same >= 0 ? same : any;
    const [u0, v0] = [cells[0] % W, Math.floor(cells[0] / W)];
    const report = {cells: cells.length, realm: pieceRealm, tileU: u0 * TERRAIN_TILE_SPAN, tileV: v0 * TERRAIN_TILE_SPAN};
    if (owner < 0) { unresolved.push(report); continue; }
    for (const i of cells) district[i] = owner;
    rescued += cells.length;
    pieces.push({...report, district: regions[owner].name, sameRealm: same >= 0});
  }

  const lookup = (u, v) => {
    const cu = Math.floor(u), cv = Math.floor(v);
    if (cu < 0 || cv < 0 || cu >= W || cv >= H) return -1;
    return district[cv * W + cu];
  };
  return {
    // District under a terrain position, preferring one of the given realm
    // within a couple of cells when the cell itself belongs to another.
    at(u, v, parent) {
      const own = lookup(u, v);
      if (own < 0 || parent < 0 || parentOf[own] === parent) return own;
      for (let r = 1; r <= 2; r++) for (let dv = -r; dv <= r; dv++) for (let du = -r; du <= r; du++) {
        const other = lookup(u + du, v + dv);
        if (other >= 0 && parentOf[other] === parent) return other;
      }
      return own;
    },
    stats: {landCells, outlined, grown, rescued, pieces, unresolved,
      uncovered: unresolved.reduce((sum, piece) => sum + piece.cells, 0)},
  };
}
