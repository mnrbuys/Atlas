import ClipperLib from "../../vendor/clipper.mjs";
import { BRITAIN_COAST } from "./britain.js";
import { projectTerrain, TILE_HEIGHT, TILE_WIDTH } from "./grid.js";
import { TERRAIN_TILE_SPAN } from "../config.js";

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

function fillGaps(remaining, claimants) {
  const indexed = new Map(claimants.map(owner => [owner, owner.parts.map(part => ({part, box: partBounds(part)}))]));
  const additions = new Map();
  gaps: for (const gap of remaining) {
    const gapArea = area(gap);
    // These numerical slivers are below the resolution of the terrain survey.
    if (gapArea < TILE_AREA * .003) continue;
    const box = partBounds(gap);
    const neighbours = [...indexed].flatMap(([owner, parts]) => parts.filter(({box: other}) =>
      box.left <= other.right + 12 && other.left <= box.right + 12
      && box.top <= other.bottom + 12 && other.top <= box.bottom + 12)
      .map(part => ({owner, ...part})));
    if (!neighbours.length) continue;
    const perimeter = gap.outer.reduce((length, point, i, ring) => {
      const next = ring[(i + 1) % ring.length];
      return length + Math.hypot(point.X - next.X, point.Y - next.Y);
    }, 0);
    // Clipping to a realm can leave a long, narrow strip beside its frontier.
    // Absorb it when most of the perimeter already touches named territory.
    const narrow = gapArea <= 350 * TILE_AREA && gapArea / perimeter <= TILE_WIDTH * TERRAIN_TILE_SPAN * PRECISION;
    const limit = gapArea <= 40 * TILE_AREA ? Infinity : perimeter * (narrow ? .45 : .05);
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
          const p = {X: Math.round(a.X + dx * t + dy * 8 / length), Y: Math.round(a.Y + dy * t - dx * 8 / length)};
          const neighbour = neighbours.find(({part, box: extent}) => inBounds(p, extent) && contains(part, p))?.owner;
          if (neighbour) {
            contacts.set(neighbour, (contacts.get(neighbour) ?? 0) + length / steps);
          } else if (ring === gap.outer) {
            exposed += length / steps;
            // An open gap has too much exposed perimeter to be an enclave.
            if (exposed > limit) continue gaps;
          }
        }
      }
    }
    // An enclosed gap is a survey artifact. Also absorb tiny slivers along
    // coastlines and realm edges, where only part of the gap touches a region.
    const owner = [...contacts].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (owner) {
      const pending = additions.get(owner) ?? [];
      pending.push(gap);
      additions.set(owner, pending);
    }
  }
  for (const [owner, gaps] of additions) {
    // These pieces already share an edge. The final union can keep point
    // contacts without the extra pass that splits rings at coincident vertices.
    owner.parts = clip([...paths(owner.parts), ...paths(gaps)], ClipType.ctUnion, [], false);
  }
}

export function closeSubregionAreas(regions, realmRings) {
  const coast = clip(BRITAIN_COAST.map(ring => oriented(ring.map(point => projectTerrain(...point)), true)), ClipType.ctUnion);
  const islands = coast.map(shape => ({shape, box: partBounds(shape)}));
  const claimed = [];
  const result = regions.map(region => ({region, parts: []}));
  for (let i = realmRings.length - 1; i >= 0; i--) {
    const realm = realmRings[i].map(ring => oriented(ring, true));
    const land = paths(clip(realm, ClipType.ctIntersection, paths(coast)));
    let remaining = clip(land, ClipType.ctDifference, claimed);
    claimed.push(...land);
    const local = result.filter(({region}) => region.parent === i).sort((a, b) =>
      Number(b.region.kind === "Island group") - Number(a.region.kind === "Island group"));
    // Survey polygons can overlap, or run past their realm. Assign each piece
    // once, in the same priority order as the region lookup.
    for (const entry of local) {
      const survey = closeSurveySeams(entry.region.polygons);
      entry.parts = mainParts(clip(survey, ClipType.ctIntersection, paths(remaining)), islands);
      if (entry.parts.length) remaining = clip(paths(remaining), ClipType.ctDifference, paths(entry.parts));
    }
    fillGaps(remaining, local);
  }
  return result.map(({region, parts}) => ({...region,
    polygons: mainParts(parts, islands).flatMap(({outer, holes}) => {
      // Rounded intersections can leave sub-cell backtracks along a ring.
      const boundary = Clipper.CleanPolygon(outer, 2);
      const interior = Clipper.CleanPolygons(holes, 2).filter(ring => ring.length >= 3);
      return boundary.length >= 3 ? [[boundary, ...interior].map(unpack)] : [];
    }),
  }));
}
