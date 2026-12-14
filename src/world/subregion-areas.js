import ClipperLib from "../../vendor/clipper.mjs";
import { politicalCoast } from "./political-coast.js";
import { TILE_HEIGHT, TILE_WIDTH } from "./grid.js";
import { TERRAIN_TILE_SPAN, TERRAIN_TILE_WIDTH } from "../config.js";

const {Clipper, ClipperOffset, ClipType, EndType, JoinType, PolyType, PolyFillType, PolyTree, JS} = ClipperLib;
// Integer intersections keep both owners on the same edge, including where
// a refined river boundary touches a parent realm at a shallow angle.
const PRECISION = 4;
const TILE_AREA = TILE_WIDTH * TILE_HEIGHT * TERRAIN_TILE_SPAN ** 2 * PRECISION ** 2 / 2;
const pack = ring => ring.map(([x, y]) => ({X: Math.round(x * PRECISION), Y: Math.round(y * PRECISION)}));
const unpack = ring => ring.map(({X, Y}) => [X / PRECISION, Y / PRECISION]);

function oriented(ring, outer) {
  const path = pack(ring);
  if (Clipper.Orientation(path) !== outer) path.reverse();
  return path;
}

function clip(subject, operation, mask = [], strictlySimple = true) {
  if (!subject.length || (operation === ClipType.ctIntersection && !mask.length)) return [];
  const clipper = new Clipper(strictlySimple ? Clipper.ioStrictlySimple : 0);
  clipper.AddPaths(subject, PolyType.ptSubject, true);
  clipper.AddPaths(mask, PolyType.ptClip, true);
  const output = new PolyTree();
  const fill = PolyFillType.pftNonZero;
  return clipper.Execute(operation, output, fill, fill) ? JS.PolyTreeToExPolygons(output) : [];
}

const paths = polygons => polygons.flatMap(({outer, holes}) => [outer, ...holes]);
const packArea = ([outer, ...holes]) => ({outer: oriented(outer, true), holes: holes.map(hole => oriented(hole, false))});
const unpackArea = ({outer, holes}) => [outer, ...holes].map(unpack);
const area = ({outer, holes}) => Math.abs(Clipper.Area(outer))
  - holes.reduce((sum, hole) => sum + Math.abs(Clipper.Area(hole)), 0);

function closeSurveySeams(polygons) {
  const survey = polygons.flatMap(({rings}) => rings.map((ring, j) => oriented(ring, j === 0)));
  if (polygons.length < 2) return survey;
  // Some county surveys digitised the two sides of a seam separately.
  // Weld near-coincident edges before selecting the connected territory.
  const offset = (input, delta) => {
    const clipper = new ClipperOffset(2);
    clipper.AddPaths(input, JoinType.jtMiter, EndType.etClosedPolygon);
    const output = [];
    clipper.Execute(output, delta);
    return output;
  };
  const width = PRECISION * 1.5;
  return offset(offset(survey, width), -width);
}

function partBounds({outer}) { return Clipper.GetBounds([outer]); }
const inBounds = (p, box) => p.X >= box.left && p.X <= box.right && p.Y >= box.top && p.Y <= box.bottom;
function contains({outer, holes}, p) {
  return Clipper.PointInPolygon(p, outer) !== 0 && !holes.some(hole => Clipper.PointInPolygon(p, hole) === 1);
}

function islandFor(part, islands) {
  const {outer} = part;
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i], b = outer[(i + 1) % outer.length];
    const dx = b.X - a.X, dy = b.Y - a.Y, length = Math.hypot(dx, dy);
    if (!length) continue;
    // Classify from the interior. Two islands can share a coastline vertex
    // at a diagonal contact without sharing any actual land.
    const p = {X: (a.X + b.X) / 2 - dy / length, Y: (a.Y + b.Y) / 2 + dx / length};
    if (!contains(part, p)) continue;
    const island = islands.findIndex(({shape, box}) => inBounds(p, box) && contains(shape, p));
    if (island >= 0) return island;
  }
  return -1;
}

function mainParts(parts, islands, minimum = TILE_AREA * 8) {
  if (parts.length < 2) return parts;
  const ordered = [...parts].sort((a, b) => area(b) - area(a));
  // A region has one continuous territory per geographic island. Tiny
  // detached survey fragments and clipped mainland enclaves become available
  // to their neighbours. Retain substantial pieces on real offshore islands.
  const seen = new Set([islandFor(ordered[0], islands)]);
  return ordered.filter((part, i) => {
    if (!i) return true;
    if (area(part) < minimum) return false;
    const island = islandFor(part, islands);
    if (island < 0 || seen.has(island)) return false;
    seen.add(island);
    return true;
  });
}

// A broad survey gap can meet several districts. Grow their existing edges
// into it on a coarse grid, then cut the result back to the exact gap.
function splitGap(gap, box, contacts, owners) {
  const size = TERRAIN_TILE_WIDTH * PRECISION;
  const left = Math.floor(box.left / size) * size - size;
  const top = Math.floor(box.top / size) * size - size;
  const width = Math.ceil((box.right - left) / size) + 1;
  const height = Math.ceil((box.bottom - top) / size) + 1;
  const cells = new Int16Array(width * height).fill(-2);
  const queue = new Int32Array(cells.length);
  let tail = 0;
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    if (contains(gap, {X: left + (x + .5) * size, Y: top + (y + .5) * size})) cells[y * width + x] = -1;
  }
  for (const {owner, point: [x, y]} of contacts) {
    const id = owners.indexOf(owner);
    if (id < 0) continue;
    const col = Math.floor((x - left) / size), row = Math.floor((y - top) / size);
    let best = -1, distance = Infinity;
    for (let v = row - 1; v <= row + 1; v++) for (let u = col - 1; u <= col + 1; u++) {
      if (u <= 0 || u >= width - 1 || v <= 0 || v >= height - 1) continue;
      const index = v * width + u;
      if (cells[index] !== -1) continue;
      const delta = (left + (u + .5) * size - x) ** 2 + (top + (v + .5) * size - y) ** 2;
      if (delta < distance) { best = index; distance = delta; }
    }
    if (best >= 0) { cells[best] = id; queue[tail++] = best; }
  }
  if (!tail) return [];
  const spread = outside => {
    for (let head = 0; head < tail; head++) {
      const i = queue[head], column = i % width;
      const adjacent = [column > 0 ? i - 1 : -1, column < width - 1 ? i + 1 : -1, i - width, i + width];
      for (const j of adjacent) {
        if (j < 0 || j >= cells.length || cells[j] >= 0 || (!outside && cells[j] !== -1)) continue;
        cells[j] = cells[i];
        queue[tail++] = j;
      }
    }
  };
  spread(false);
  // Extend the grid to cover the bits of the vector polygon between cell
  // centres. These cells are clipped away again outside the survey gap.
  spread(true);
  const strips = owners.map(() => []);
  for (let y = 0; y < height; y++) {
    let start = 0;
    for (let x = 1; x <= width; x++) {
      const id = cells[y * width + start];
      if (x < width && cells[y * width + x] === id) continue;
      const a = left + start * size, b = top + y * size, c = left + x * size, d = b + size;
      strips[id].push([{X:a,Y:b},{X:c,Y:b},{X:c,Y:d},{X:a,Y:d}]);
      start = x;
    }
  }
  const round = ring => {
    let points = ring.flatMap((a, i) => {
      const b = ring[(i + 1) % ring.length], dx = b.X - a.X, dy = b.Y - a.Y;
      const steps = Math.round((Math.abs(dx) + Math.abs(dy)) / size);
      return Array.from({length: steps}, (_, j) => ({X: a.X + dx * j / steps, Y: a.Y + dy * j / steps}));
    });
    // Owners visit a shared edge in opposite directions. Freeze the same
    // junctions on either side and apply the same symmetric rounding.
    const fixed = points.map(p => {
      const x = (p.X - left) / size, y = (p.Y - top) / size;
      if (x === 0 || x === width || y === 0 || y === height) return true;
      const cell = y * width + x;
      const nw = cells[cell - width - 1], ne = cells[cell - width], sw = cells[cell - 1], se = cells[cell];
      return new Set([nw, ne, sw, se]).size > 2 || (nw === se && ne === sw);
    });
    for (let pass = 0; pass < 6; pass++) {
      points = points.map((p, i) => {
        if (fixed[i]) return p;
        const a = points[(i + points.length - 1) % points.length], b = points[(i + 1) % points.length];
        return {X: Math.round((a.X + 2 * p.X + b.X) / 4), Y: Math.round((a.Y + 2 * p.Y + b.Y) / 4)};
      });
    }
    return points;
  };
  return strips.flatMap((rows, i) => {
    if (!rows.length) return [];
    const mask = paths(clip(rows, ClipType.ctUnion)).map(round);
    return [[owners[i], clip([gap.outer, ...gap.holes], ClipType.ctIntersection, mask)]];
  });
}

function fillGaps(remaining, claimants, {splitBroadGaps = false} = {}) {
  const indexed = claimants.flatMap(owner => owner.parts.map(part => ({owner, part, box: partBounds(part)})));
  const additions = new Map();
  const append = (owner, parts) => {
    if (!additions.has(owner)) additions.set(owner, []);
    additions.get(owner).push(...parts);
  };
  for (const gap of remaining) {
    const box = partBounds(gap);
    const neighbours = indexed.filter(({box: other}) =>
      box.left <= other.right + 12 && other.left <= box.right + 12
      && box.top <= other.bottom + 12 && other.top <= box.bottom + 12);
    const weights = new Map(), contacts = [];
    for (const ring of [gap.outer, ...gap.holes]) {
      if (!neighbours.length) break;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        const dx = b.X - a.X, dy = b.Y - a.Y, length = Math.hypot(dx, dy);
        if (!length) continue;
        const steps = Math.ceil(length / (64 * PRECISION));
        for (let k = 0; k < steps; k++) {
          const t = (k + .5) / steps, x = a.X + dx * t, y = a.Y + dy * t;
          // The clockwise outer ring and reversed holes both put neighboring
          // territory on the same side of an edge.
          [1, 3, 8, 16].some(probe => {
            const p = {X: Math.round(x + dy * probe / length), Y: Math.round(y - dx * probe / length)};
            const match = neighbours.find(({part, box: extent}) => inBounds(p, extent) && contains(part, p));
            if (!match) return false;
            weights.set(match.owner, (weights.get(match.owner) ?? 0) + length / steps);
            contacts.push({owner: match.owner, point: [x, y]});
            return true;
          });
        }
      }
    }
    const ranked = [...weights].sort((a, b) => b[1] - a[1]);
    let owner = ranked[0]?.[0];
    if (!owner) {
      // A real offshore island can have no land contact. Match it to the
      // nearest district of its own realm (or the nearest surveyed realm).
      let best = Infinity;
      const x = (box.left + box.right) / 2, y = (box.top + box.bottom) / 2;
      for (const {owner: candidate, box: other} of indexed) {
        const d = Math.hypot(Math.max(other.left - x, x - other.right, 0),
          Math.max(other.top - y, y - other.bottom, 0));
        if (d < best) { best = d; owner = candidate; }
      }
    }
    if (!owner) continue;
    const substantial = ranked.filter(([, shared]) => shared >= ranked[0][1] * .16).map(([owner]) => owner);
    if (splitBroadGaps && area(gap) > 650 * TILE_AREA && substantial.length > 1) {
      const partition = splitGap(gap, box, contacts, substantial);
      if (partition.length) {
        for (const [region, parts] of partition) append(region, parts);
        append(owner, clip([gap.outer, ...gap.holes], ClipType.ctDifference, partition.flatMap(([, parts]) => paths(parts))));
        continue;
      }
    }
    append(owner, [gap]);
  }
  for (const [owner, gaps] of additions) {
    owner.parts = clip([...paths(owner.parts), ...paths(gaps)], ClipType.ctUnion, [], false);
  }
}

export function closeRealmAreas(realms, realmRings, land) {
  const coast = clip(politicalCoast(land).map(pack), ClipType.ctUnion);
  const islands = coast.map(shape => ({shape, box: partBounds(shape)}));
  if (!islands.length) return {territories: realms.map(() => []), coast: []};
  const territories = realmRings.map(() => ({parts: []}));
  let unclaimed = coast;
  for (let i = realmRings.length - 1; i >= 0; i--) {
    const rings = realmRings[i].map(ring => oriented(ring, true));
    territories[i].parts = clip(paths(unclaimed), ClipType.ctIntersection, rings);
    unclaimed = clip(paths(unclaimed), ClipType.ctDifference, rings);
  }
  // Open-water closing edges can slice off a piece of the mainland. Keep
  // each realm's principal mainland piece, and keep the Norse island realm
  // offshore. Return the pieces to their adjoining mainland realms.
  fillGaps(unclaimed, territories);
  const mainland = islands.indexOf(islands.reduce((biggest, island) => area(island.shape) > area(biggest.shape) ? island : biggest));
  const offshore = islands.map(() => new Map());
  const fragments = [];
  for (const [i, territory] of territories.entries()) {
    const land = [];
    const offshoreParts = new Set();
    for (const part of territory.parts) {
      const island = islandFor(part, islands);
      if (island === mainland) land.push(part);
      else if (island >= 0) {
        const claims = offshore[island];
        claims.set(territory, (claims.get(territory) ?? 0) + area(part));
        offshoreParts.add(part);
      }
    }
    const principal = realms[i].id === "isles" ? null : land.reduce((best, part) => !best || area(part) > area(best) ? part : best, null);
    const detached = land.filter(part => part !== principal);
    territory.parts = territory.parts.filter(part => !offshoreParts.has(part) && !detached.includes(part));
    fragments.push(...detached);
  }
  // A sea route can divide several adjoining fragments from their owners.
  // Reunite those pieces before comparing land contact with the main realms.
  fillGaps(clip(paths(fragments), ClipType.ctUnion), territories);
  // Political closing edges in the water should not split another island
  // into slivers. Give each island to its principal surveyed realm.
  const unnamedIslands = [];
  for (const [i, claims] of offshore.entries()) {
    if (i === mainland) continue;
    const owner = [...claims].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (owner) owner.parts.push(islands[i].shape);
    else unnamedIslands.push(islands[i].shape);
  }
  fillGaps(unnamedIslands, territories);
  return {territories: territories.map(territory => territory.parts.map(unpackArea)), coast: coast.map(unpackArea)};
}

export function closeSubregionAreas(regions, realmAreas, coast) {
  const islands = coast.map(packArea).map(shape => ({shape, box: partBounds(shape)}));
  const result = regions.map(region => ({region, parts: []}));
  for (let i = realmAreas.length - 1; i >= 0; i--) {
    let remaining = realmAreas[i].map(packArea);
    const local = result.filter(({region}) => region.parent === i).sort((a, b) =>
      Number(b.region.kind === "Island group") - Number(a.region.kind === "Island group"));
    // Survey polygons can overlap, or run past their realm. Assign each piece
    // once, in the same priority order as the region lookup.
    for (const entry of local) {
      const survey = closeSurveySeams(entry.region.polygons);
      entry.parts = mainParts(clip(survey, ClipType.ctIntersection, paths(remaining)), islands);
      if (entry.parts.length) remaining = clip(paths(remaining), ClipType.ctDifference, paths(entry.parts));
    }
    fillGaps(remaining, local, {splitBroadGaps: true});
    // Partitioning a broad gap can leave a tiny piece at a clipped junction.
    // Treat adjoining remnants as one gap before attaching them to a
    // district, so two loose pieces can't claim each other in succession.
    const detached = [];
    for (const district of local) {
      const keep = mainParts(district.parts, islands, 0);
      detached.push(...district.parts.filter(part => !keep.includes(part)));
      district.parts = keep;
    }
    fillGaps(clip(paths(detached), ClipType.ctUnion), local);
  }
  // Keep the exact shared edges. Cleaning each district separately can
  // shave one side of a junction and reopen a gap.
  return result.map(({region, parts}) => ({...region, polygons: parts.map(unpackArea)}));
}
