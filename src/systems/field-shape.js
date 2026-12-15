import { PLACEMENT_CELL_SIZE as CELL, PLACEMENT_CELLS_PER_TILE as PER_TILE, project, gridSideAllowed, snapGridRun } from "../world/grid.js";

// Fields and pastures are simple polygons on the placement grid. Every side
// runs along the grid or at 45° to it. A field without `poly` is a rectangle,
// so older saves and code that only sets u0..v1 keep working.

const snapGrid = value => Math.round(value * PER_TILE) / PER_TILE;
const same = (a, b) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;

export function fieldPoly(field) {
  if (field.poly) return field.poly;
  const {u0, v0, u1, v1} = field;
  return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
}

export function polyBounds(poly) {
  const us = poly.map(p => p[0]), vs = poly.map(p => p[1]);
  return {u0: Math.min(...us), v0: Math.min(...vs), u1: Math.max(...us), v1: Math.max(...vs)};
}

export function signedArea(poly) {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const [a, b] = poly[i], [c, d] = poly[(i + 1) % poly.length];
    sum += a * d - c * b;
  }
  return sum / 2;
}
export const polyArea = poly => Math.abs(signedArea(poly));
export const fieldArea = field => polyArea(fieldPoly(field));

export function pointInPoly(poly, u, v) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ui, vi] = poly[i], [uj, vj] = poly[j];
    if ((vi > v) !== (vj > v) && u < (uj - ui) * (v - vi) / (vj - vi) + ui) inside = !inside;
  }
  return inside;
}
export function fieldContains(field, u, v) {
  if (u < field.u0 || u >= field.u1 || v < field.v0 || v >= field.v1) return false;
  return field.poly ? pointInPoly(field.poly, u, v) : true;
}

// A cell belongs to the plot when its centre is inside. Diagonal sides pass
// exactly through cell centres, so the sample is nudged by a fixed amount;
// two plots sharing a diagonal side therefore never claim the same cell.
const NUDGE_U = CELL * .013, NUDGE_V = CELL * .0037;
const cellCache = new WeakMap();
export function fieldCells(field) {
  const cached = cellCache.get(field);
  if (cached && cached.key === fieldKey(field)) return cached.cells;
  const poly = fieldPoly(field), {u0, v0, u1, v1} = polyBounds(poly), cells = [];
  for (let v = v0; v < v1 - 1e-9; v += CELL) {
    for (let u = u0; u < u1 - 1e-9; u += CELL) {
      const cu = snapGrid(u), cv = snapGrid(v);
      if (pointInPoly(poly, cu + CELL / 2 + NUDGE_U, cv + CELL / 2 + NUDGE_V)) cells.push([cu, cv]);
    }
  }
  cellCache.set(field, {key: fieldKey(field), cells});
  return cells;
}
const fieldKey = field => fieldPoly(field).map(p => p.join(",")).join(";");
const cellKey = ([u, v]) => Math.round(u * PER_TILE) + "," + Math.round(v * PER_TILE);

export function cellSet(field) { return new Set(fieldCells(field).map(cellKey)); }

// The placement overlay queries many adjacent cells. Use the same coverage
// (including the diagonal tie-break) as fieldCells and rebuild after edits.
export function fieldHasCell(field,u,v) {
  if (u < field.u0 || u >= field.u1 || v < field.v0 || v >= field.v1) return false;
  const cells = fieldCells(field);
  const cached = cellCache.get(field);
  cached.keys ??= new Set(cells.map(cellKey));
  return cached.keys.has(cellKey([u,v]));
}

export function coversField(field,shape) {
  const keys = cellSet(field);
  return fieldCells(shape).every(cell => keys.has(cellKey(cell)));
}

export function fieldsOverlap(a, b) {
  if (a.u0 >= b.u1 || a.u1 <= b.u0 || a.v0 >= b.v1 || a.v1 <= b.v0) return false;
  const keys = cellSet(a);
  return fieldCells(b).some(cell => keys.has(cellKey(cell)));
}
export function fieldOverlapsRect(field, rect) {
  if (field.u0 >= rect.u1 || field.u1 <= rect.u0 || field.v0 >= rect.v1 || field.v1 <= rect.v0) return false;
  // Road and building guides query a whole patch of individual cells.
  if (rect.u1-rect.u0 === CELL && rect.v1-rect.v0 === CELL &&
      snapGrid(rect.u0) === rect.u0 && snapGrid(rect.v0) === rect.v0)
    return fieldHasCell(field,rect.u0,rect.v0);
  return fieldCells(field).some(([u, v]) => u < rect.u1 && u + CELL > rect.u0 && v < rect.v1 && v + CELL > rect.v0);
}

export const projectedPoly = field => fieldPoly(field).map(([u, v]) => project(u, v));

export const sideAllowed = gridSideAllowed;
// Snap a free point onto the nearest allowed direction from `from`.
export function constrain(from, point) {
  if (from[0] === point[0] && from[1] === point[1]) return [...from];
  return snapGridRun(from, point).map(snapGrid);
}
// Join `from` to `to` with at most one bend: a 45° run, then a straight run.
export function joinPath(from, to) {
  const du = to[0] - from[0], dv = to[1] - from[1];
  if (sideAllowed(from, to)) return [];
  const m = Math.min(Math.abs(du), Math.abs(dv));
  return [[snapGrid(from[0] + Math.sign(du) * m), snapGrid(from[1] + Math.sign(dv) * m)]];
}

// Remove repeated and collinear vertices.
export function simplify(poly) {
  let points = poly.filter((p, i) => !same(p, poly[(i + 1) % poly.length]));
  let changed = true;
  while (changed && points.length > 3) {
    changed = false;
    for (let i = 0; i < points.length; i++) {
      const a = points[(i + points.length - 1) % points.length], b = points[i], c = points[(i + 1) % points.length];
      if (Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) < 1e-12) {
        points.splice(i, 1); changed = true; break;
      }
    }
  }
  return points;
}

function segmentsTouch(p1, p2, p3, p4) {
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const on = (a, b, p) => Math.min(a[0], b[0]) - 1e-9 <= p[0] && p[0] <= Math.max(a[0], b[0]) + 1e-9
    && Math.min(a[1], b[1]) - 1e-9 <= p[1] && p[1] <= Math.max(a[1], b[1]) + 1e-9;
  const d1 = cross(p3, p4, p1), d2 = cross(p3, p4, p2), d3 = cross(p1, p2, p3), d4 = cross(p1, p2, p4);
  if (((d1 > 1e-12 && d2 < -1e-12) || (d1 < -1e-12 && d2 > 1e-12))
    && ((d3 > 1e-12 && d4 < -1e-12) || (d3 < -1e-12 && d4 > 1e-12))) return true;
  return (Math.abs(d1) < 1e-12 && on(p3, p4, p1)) || (Math.abs(d2) < 1e-12 && on(p3, p4, p2))
    || (Math.abs(d3) < 1e-12 && on(p1, p2, p3)) || (Math.abs(d4) < 1e-12 && on(p1, p2, p4));
}
export function isSimple(poly) {
  const n = poly.length;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (j === i + 1 || (i === 0 && j === n - 1)) continue;
    if (segmentsTouch(poly[i], poly[(i + 1) % n], poly[j], poly[(j + 1) % n])) return false;
  }
  return true;
}

// Each side with its outward normal in grid space.
export function polyEdges(poly) {
  const ccw = signedArea(poly) > 0;
  return poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length], du = b[0] - a[0], dv = b[1] - a[1], len = Math.hypot(du, dv) || 1;
    const out = ccw ? [dv / len, -du / len] : [-dv / len, du / len];
    return {a, b, out, cells: Math.round(Math.max(Math.abs(du), Math.abs(dv)) * PER_TILE)};
  });
}

// Shortest distance from (u, v) to the polygon boundary.
export function edgeDistance(poly, u, v) {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [au, av] = poly[i], [bu, bv] = poly[(i + 1) % poly.length];
    const du = bu - au, dv = bv - av, t = Math.max(0, Math.min(1, ((u - au) * du + (v - av) * dv) / (du * du + dv * dv || 1)));
    best = Math.min(best, Math.hypot(u - au - du * t, v - av - dv * t));
  }
  return best;
}

export function shapeFromPoly(poly) {
  const clean = simplify(poly.map(([u, v]) => [snapGrid(u), snapGrid(v)]));
  return {...polyBounds(clean), poly: clean};
}
