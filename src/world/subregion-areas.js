import ClipperLib from "../../vendor/clipper.mjs";
import { BRITAIN_COAST } from "./britain.js";
import { projectTerrain, TILE_HEIGHT, TILE_WIDTH } from "./grid.js";
import { TERRAIN_TILE_SPAN } from "../config.js";

const {Clipper, ClipperOffset, ClipType, EndType, JoinType, PolyType, PolyFillType, PolyTree, JS} = ClipperLib;
// Integer intersections keep both owners on the same edge, including where
// a refined river boundary touches a parent realm at a shallow angle.
const PRECISION = 4;
const TILE_AREA = TILE_WIDTH * TILE_HEIGHT * TERRAIN_TILE_SPAN ** 2 * PRECISION ** 2 / 2;
// Approximate linear size of one terrain cell in packed units.
const CELL = Math.sqrt(TILE_AREA);
// Strips of a district narrower than twice this are treated as slivers and
// handed to the neighbour they lie against.
const SLIVER_HALF_WIDTH = CELL * 1.5;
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

function offset(input, delta, join = JoinType.jtMiter) {
  if (!input.length) return [];
  const clipper = new ClipperOffset(2, CELL * .25);
  clipper.AddPaths(input, join, EndType.etClosedPolygon);
  const output = [];
  clipper.Execute(output, delta);
  return output;
}

const paths = polygons => polygons.flatMap(({outer, holes}) => [outer, ...holes]);
const area = ({outer, holes}) => Math.abs(Clipper.Area(outer))
  - holes.reduce((sum, hole) => sum + Math.abs(Clipper.Area(hole)), 0);
const totalArea = polygons => polygons.reduce((sum, polygon) => sum + area(polygon), 0);
const tiles = value => Math.round(value / TILE_AREA);
const rect = ({left, top, right, bottom}, pad) => [[
  {X: left - pad, Y: top - pad}, {X: right + pad, Y: top - pad},
  {X: right + pad, Y: bottom + pad}, {X: left - pad, Y: bottom + pad},
]];

function closeSurveySeams(polygons) {
  const survey = polygons.flatMap(({rings}) => rings.map((ring, j) => oriented(ring, j === 0)));
  if (polygons.length < 2) return survey;
  // Some county surveys digitised the two sides of a seam separately.
  // Weld near-coincident edges before selecting the connected territory.
  const width = PRECISION * 1.5;
  return offset(offset(survey, width), -width);
}

function partBounds({outer}) { return Clipper.GetBounds([outer]); }
const inBounds = (p, box) => p.X >= box.left && p.X <= box.right && p.Y >= box.top && p.Y <= box.bottom;
function contains({outer, holes}, p) {
  return Clipper.PointInPolygon(p, outer) !== 0 && !holes.some(hole => Clipper.PointInPolygon(p, hole) === 1);
}
const boxGap = (a, b) => Math.max(0, a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom);

function mainParts(parts, islands) {
  if (parts.length < 2) return parts;
  const ordered = [...parts].sort((a, b) => area(b) - area(a));
  const islandFor = ({outer}) => islands.findIndex(({shape, box}) => outer.some(p =>
    inBounds(p, box) && contains(shape, p)));
  // A region has one continuous territory per geographic island. Tiny
  // detached survey fragments and clipped mainland enclaves become available
  // to their neighbours. Retain substantial pieces on real offshore islands.
  const seen = new Set([islandFor(ordered[0])]);
  return ordered.filter((part, i) => {
    if (!i) return true;
    if (area(part) < TILE_AREA * 8) return false;
    const island = islandFor(part);
    if (island < 0 || seen.has(island)) return false;
    seen.add(island);
    return true;
  });
}

// Measure which owners border a gap. Each sample looks a short way off the
// edge on both sides and keeps the side that is not the gap itself, so the
// result does not depend on ring orientation (outer rings and holes differ).
function gapContacts(gap, neighbours, exposedLimit) {
  const contacts = new Map();
  let exposed = 0;
  for (const ring of [gap.outer, ...gap.holes]) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const dx = b.X - a.X, dy = b.Y - a.Y, length = Math.hypot(dx, dy);
      if (!length) continue;
      const steps = Math.ceil(length / (64 * PRECISION));
      for (let k = 0; k < steps; k++) {
        const t = (k + .5) / steps;
        const mx = a.X + dx * t, my = a.Y + dy * t;
        let outside = null;
        for (const side of [1, -1]) {
          const p = {X: Math.round(mx + side * dy * 8 / length), Y: Math.round(my - side * dx * 8 / length)};
          if (!contains(gap, p)) { outside = p; break; }
        }
        if (!outside) continue;
        const owner = neighbours.find(({part, box}) => inBounds(outside, box) && contains(part, outside))?.owner;
        if (owner) {
          contacts.set(owner, (contacts.get(owner) ?? 0) + length / steps);
        } else if (ring === gap.outer) {
          exposed += length / steps;
          if (exposed > exposedLimit) return null;
        }
      }
    }
  }
  return {contacts, exposed};
}

// Share a gap between the owners that border it, growing each owner into the
// gap in small, equal steps. A strip left between two banks of a river (or
// between two separately digitised survey edges) is therefore divided along
// its middle instead of being handed whole to one side.
function splitGap(gap, contacts) {
  const order = [...contacts].sort((a, b) => b[1] - a[1]).map(([owner]) => owner);
  // Slivers below a couple of cells are not worth dividing.
  if (order.length === 1 || area(gap) < TILE_AREA * 2) return new Map([[order[0], [gap]]]);
  const box = partBounds(gap);
  const perimeter = gap.outer.reduce((length, point, i, ring) => {
    const next = ring[(i + 1) % ring.length];
    return length + Math.hypot(point.X - next.X, point.Y - next.Y);
  }, 0);
  // Twice area over perimeter approximates the width of a long strip.
  const width = perimeter ? 2 * area(gap) / perimeter : CELL;
  const step = Math.max(CELL * .5, width / 16);
  const rounds = Math.min(24, Math.ceil(width / step) + 2);
  const frame = rect(box, step * rounds + CELL);
  const local = new Map(order.map(owner => [owner, paths(clip(paths(owner.parts), ClipType.ctIntersection, frame))]));
  const claimed = new Map(order.map(owner => [owner, []]));
  let free = [gap];
  for (let round = 1; round <= rounds && free.length; round++) {
    for (const owner of order) {
      const base = local.get(owner);
      if (!base.length) continue;
      const piece = clip(paths(free), ClipType.ctIntersection, offset(base, step * round, JoinType.jtRound));
      if (!piece.length) continue;
      claimed.get(owner).push(...piece);
      free = clip(paths(free), ClipType.ctDifference, paths(piece));
      if (!free.length) break;
    }
  }
  // Anything still unreached sits closest to the dominant neighbour.
  if (free.length) claimed.get(order[0]).push(...free);
  for (const [owner, pieces] of claimed) if (!pieces.length) claimed.delete(owner);
  return claimed;
}

// Assign unowned pieces of a realm to the districts around them. Returns the
// pieces that could not be assigned. The closing (force) pass assigns every
// piece: a district map has no unowned land inside a realm.
function fillGaps(remaining, claimants, {force = false} = {}) {
  const indexed = claimants.map(owner => ({owner, parts: owner.parts.map(part => ({part, box: partBounds(part)}))}));
  const additions = new Map();
  const leftover = [];
  const add = (owner, pieces) => {
    const pending = additions.get(owner) ?? [];
    pending.push(...pieces);
    additions.set(owner, pending);
  };
  for (const gap of remaining) {
    const gapArea = area(gap);
    // These numerical slivers are below the resolution of the terrain survey.
    if (gapArea < TILE_AREA * .003) continue;
    const box = partBounds(gap);
    const near = 12 + (force ? CELL * 2 : 0);
    const neighbours = indexed.flatMap(({owner, parts}) => parts
      .filter(({box: other}) => boxGap(box, other) <= near)
      .map(part => ({owner, ...part})));
    const perimeter = gap.outer.reduce((length, point, i, ring) => {
      const next = ring[(i + 1) % ring.length];
      return length + Math.hypot(point.X - next.X, point.Y - next.Y);
    }, 0);
    // Clipping to a realm can leave a long, narrow strip beside its frontier,
    // and separately surveyed river banks leave strips along the water.
    // Absorb a gap when enough of its perimeter already touches named territory.
    const narrow = gapArea <= 350 * TILE_AREA && gapArea / perimeter <= TILE_WIDTH * TERRAIN_TILE_SPAN * PRECISION;
    const limit = force ? Infinity
      : gapArea <= 40 * TILE_AREA ? Infinity : perimeter * (narrow ? .45 : .05);
    const measured = neighbours.length ? gapContacts(gap, neighbours, limit) : null;
    if (measured?.contacts.size) {
      for (const [owner, pieces] of splitGap(gap, measured.contacts)) add(owner, pieces);
      continue;
    }
    // Land with no district along its edge (a strip between the realm
    // frontier and the surveyed districts, or a detached islet) joins the
    // nearest district of the same realm.
    if (force) {
      let best = null, distance = Infinity;
      for (const {owner, parts} of indexed) for (const {box: other} of parts) {
        const d = boxGap(box, other);
        if (d < distance) { distance = d; best = owner; }
      }
      if (best) { add(best, [gap]); continue; }
    }
    leftover.push(gap);
  }
  for (const [owner, gaps] of additions) {
    // These pieces already share an edge. The final union can keep point
    // contacts without the extra pass that splits rings at coincident vertices.
    owner.parts = clip([...paths(owner.parts), ...paths(gaps)], ClipType.ctUnion, [], false);
  }
  return leftover;
}

// Cut away the thin parts of each district: strips along a coast or realm
// frontier, and narrow tongues that run along another district's edge. The
// cut pieces are returned so they can be shared out again by adjacency, which
// gives them to the district they actually lie against.
function trimSlivers(local) {
  const cut = [];
  for (const entry of local) {
    if (!entry.parts.length) continue;
    const before = totalArea(entry.parts);
    const opened = offset(offset(paths(entry.parts), -SLIVER_HALF_WIDTH, JoinType.jtRound),
      SLIVER_HALF_WIDTH, JoinType.jtRound);
    if (!opened.length) continue;
    const kept = clip(paths(entry.parts), ClipType.ctIntersection, opened);
    // Leave small or genuinely narrow districts alone.
    if (totalArea(kept) < before * .6) continue;
    const slivers = clip(paths(entry.parts), ClipType.ctDifference, paths(kept))
      .filter(piece => area(piece) >= TILE_AREA * .5);
    if (!slivers.length) continue;
    entry.parts = clip(paths(entry.parts), ClipType.ctDifference, paths(slivers));
    cut.push(...slivers);
  }
  return cut;
}

// Pieces of a district cut off from its main territory on the same island
// (enclaves inside a neighbour) are reassigned to the districts around them.
function rerouteDetached(local, islands) {
  const leftover = [];
  for (let pass = 0; pass < 3; pass++) {
    const dropped = [];
    for (const entry of local) {
      const kept = mainParts(entry.parts, islands);
      if (kept.length === entry.parts.length) continue;
      dropped.push(...entry.parts.filter(part => !kept.includes(part)));
      entry.parts = kept;
    }
    if (!dropped.length) break;
    leftover.push(...fillGaps(dropped, local, {force: true}));
  }
  return leftover;
}

// Land inside the coastline that no realm ring covers would otherwise be
// left out of every district. Give each such piece to the realm it borders most.
function assignOrphanLand(coast, realms) {
  const covered = clip(realms.flat(), ClipType.ctUnion);
  const orphans = clip(paths(coast), ClipType.ctDifference, paths(covered));
  const extra = realms.map(() => []);
  const report = [];
  for (const orphan of orphans) {
    if (area(orphan) < TILE_AREA * .05) continue;
    const votes = new Float64Array(realms.length);
    const ring = orphan.outer;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const dx = b.X - a.X, dy = b.Y - a.Y, length = Math.hypot(dx, dy);
      if (!length) continue;
      for (const side of [1, -1]) {
        const p = {X: Math.round((a.X + b.X) / 2 + side * dy * 12 / length), Y: Math.round((a.Y + b.Y) / 2 - side * dx * 12 / length)};
        for (let r = realms.length - 1; r >= 0; r--) {
          if (realms[r].some(path => Clipper.PointInPolygon(p, path) !== 0)) { votes[r] += length; break; }
        }
      }
    }
    let best = -1;
    votes.forEach((vote, r) => { if (vote > 0 && (best < 0 || vote >= votes[best])) best = r; });
    if (best < 0) continue;
    extra[best].push(orphan);
    report.push({realm: best, tiles: tiles(area(orphan))});
  }
  return {extra, report};
}

export function closeSubregionAreas(regions, realmRings) {
  const coast = clip(BRITAIN_COAST.map(ring => oriented(ring.map(point => projectTerrain(...point)), true)), ClipType.ctUnion);
  const islands = coast.map(shape => ({shape, box: partBounds(shape)}));
  const realms = realmRings.map(rings => rings.map(ring => oriented(ring, true)));
  const {extra, report: orphanLand} = assignOrphanLand(coast, realms);
  const claimed = [];
  const result = regions.map(region => ({region, parts: []}));
  const audit = {orphanLand, unassigned: [], crossings: [], empty: [], unparented: [], slivers: 0};
  for (let i = realms.length - 1; i >= 0; i--) {
    const realm = realms[i];
    const land = paths(clip([...paths(clip(realm, ClipType.ctIntersection, paths(coast))), ...paths(extra[i])], ClipType.ctUnion));
    let remaining = clip(land, ClipType.ctDifference, claimed);
    const realmLand = remaining;
    claimed.push(...land);
    const local = result.filter(({region}) => region.parent === i).sort((a, b) =>
      Number(b.region.kind === "Island group") - Number(a.region.kind === "Island group"));
    // Survey polygons can overlap, or run past their realm. Assign each piece
    // once, in the same priority order as the region lookup.
    for (const entry of local) {
      const survey = closeSurveySeams(entry.region.polygons);
      const inside = clip(survey, ClipType.ctIntersection, paths(remaining));
      const surveyArea = totalArea(clip(survey, ClipType.ctUnion));
      const realmShare = totalArea(clip(survey, ClipType.ctIntersection, paths(realmLand)));
      // Note districts whose survey runs well past their realm frontier.
      if (surveyArea > 0 && surveyArea - realmShare > Math.max(TILE_AREA * 20, surveyArea * .05)) {
        audit.crossings.push({name: entry.region.name, realm: i, outsideTiles: tiles(surveyArea - realmShare),
          share: +(1 - realmShare / surveyArea).toFixed(3)});
      }
      entry.parts = mainParts(inside, islands);
      if (entry.parts.length) remaining = clip(paths(remaining), ClipType.ctDifference, paths(entry.parts));
    }
    if (!local.length) continue;
    remaining = fillGaps(remaining, local);
    // Fragments split off a district by the fill are rerouted to their
    // neighbours instead of being dropped, which would reopen a hole.
    remaining.push(...rerouteDetached(local, islands));
    // Close everything left inside the realm.
    remaining = fillGaps(clip(paths(remaining), ClipType.ctUnion), local, {force: true});
    // Thin strips along coasts and frontiers, and tongues of one district
    // lying along another, are shared out again by adjacency.
    const slivers = trimSlivers(local);
    audit.slivers += slivers.length;
    if (slivers.length) {
      remaining.push(...fillGaps(clip(paths(slivers), ClipType.ctUnion), local, {force: true}));
      remaining.push(...rerouteDetached(local, islands));
    }
    for (const gap of remaining) {
      const size = tiles(area(gap));
      if (size >= 4) {
        const {left, top, right, bottom} = partBounds(gap);
        audit.unassigned.push({realm: i, tiles: size,
          centre: [(left + right) / 2 / PRECISION, (top + bottom) / 2 / PRECISION]});
      }
    }
  }
  const output = result.map(({region, parts}) => ({...region,
    polygons: parts.flatMap(({outer, holes}) => {
      // Rounded intersections can leave sub-cell backtracks along a ring.
      const boundary = Clipper.CleanPolygon(outer, 2);
      const interior = Clipper.CleanPolygons(holes, 2).filter(ring => ring.length >= 3);
      return boundary.length >= 3 ? [[boundary, ...interior].map(unpack)] : [];
    }),
  }));
  for (const region of output) {
    if (region.parent < 0) audit.unparented.push(region.name);
    else if (!region.polygons.length) audit.empty.push(region.name);
  }
  return {regions: output, audit};
}
