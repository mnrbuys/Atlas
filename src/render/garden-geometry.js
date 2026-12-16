import { fieldPoly } from '../systems/field-shape.js';
import { PLACEMENT_CELL_SIZE as CELL } from '../world/grid.js';

// Geometry in map coordinates, before isometric projection. The longest
// boundary determines the direction of the cultivation strips, including
// diagonal (45 degree) plot edges.
export function gardenAxes(plot) {
  const poly = fieldPoly(plot);
  let best = [1, 0], longest = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
    if (length > longest + 1e-8) { longest = length; best = [dx / length, dy / length]; }
  }
  // Stable orientation under clockwise/counterclockwise vertex ordering.
  if (best[0] < -1e-8 || (Math.abs(best[0]) < 1e-8 && best[1] < 0)) best = best.map(x => -x);
  const across = [-best[1], best[0]];
  return {along: best, across, polygon: poly};
}
export function insidePolygon(poly, x, y) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
export function edgeDistance(poly, x, y) {
  let closest = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    closest = Math.min(closest, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy));
  }
  return closest;
}
export function gardenRows(plot, reserved = [], margin = CELL * .34) {
  const {along, across, polygon} = gardenAxes(plot);
  const dot = (p, axis) => p[0] * axis[0] + p[1] * axis[1];
  const lo = Math.min(...polygon.map(p => dot(p, along)));
  const hi = Math.max(...polygon.map(p => dot(p, along)));
  const min = Math.min(...polygon.map(p => dot(p, across)));
  const max = Math.max(...polygon.map(p => dot(p, across)));
  const point = (s, t) => [along[0] * s + across[0] * t, along[1] * s + across[1] * t];
  const rows = [];
  const rowSpacing = CELL * .36, plantSpacing = CELL * .25;
  // Bound iterations even for a malformed imported polygon.
  for (let r = 0, t = min + margin + rowSpacing / 2; t < max - margin && r < 120; r++, t += rowSpacing) {
    let run = null;
    for (let i = 0, s = lo + margin; s <= hi - margin + 1e-9 && i < 250; i++, s += plantSpacing) {
      const [x, y] = point(s, t);
      const valid = insidePolygon(polygon, x, y) && edgeDistance(polygon, x, y) >= margin
        && !reserved.some(([u, v]) => x >= u && x < u + CELL && y >= v && y < v + CELL);
      if (valid) {
        if (!run) run = {index: r, points: []};
        run.points.push([x, y]);
      } else if (run) { if (run.points.length >= 2) rows.push(run); run = null; }
    }
    if (run && run.points.length >= 2) rows.push(run);
  }
  return {rows, polygon, along, across, margin};
}
