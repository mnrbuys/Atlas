import { mix } from "../math.js";

// The surveys vary in vertex density. Sampling by distance gives the same
// amount of rounding to a sparsely drawn realm and a detailed county arc.
export function sampleFrontier(points) {
  const distances = [0];
  for (let i = 1; i < points.length; i++) {
    distances.push(distances.at(-1) + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  }
  const total = distances.at(-1);
  if (!total) return points;

  const samples = [points[0]];
  const count = Math.ceil(total / 1.2);
  let segment = 1;
  for (let i = 1; i < count; i++) {
    const distance = i * total / count;
    while (distances[segment] <= distance) segment++;
    const a = points[segment - 1], b = points[segment];
    const fraction = (distance - distances[segment - 1]) / (distances[segment] - distances[segment - 1]);
    samples.push([mix(a[0], b[0], fraction), mix(a[1], b[1], fraction)]);
  }
  samples.push(points.at(-1));
  return samples;
}

export function roundFrontier(points, fixed, passes) {
  // Pin junctions and exact water geometry. Only the intervening dry runs
  // relax, so rounding can never shortcut a pinned river bend.
  const locked = points.map((point, i) => !i || i === points.length - 1 || fixed.has(point));
  for (let pass = 0; pass < passes; pass++) {
    points = points.map((point, i) => {
      if (locked[i]) return point;
      const a = points[i - 1], b = points[i + 1];
      return [mix(point[0], (a[0] + b[0]) / 2, .48), mix(point[1], (a[1] + b[1]) / 2, .48)];
    });
  }
  return points;
}

export function roundWaterFrontier(points, isWet, maxShift = .65) {
  const rounded = roundFrontier(points, new Set(), 7);
  const wet = points.map(isWet);
  const safe = points.map((point, i) => {
    const next = rounded[i];
    if (!wet[i] || next === point) return point;
    const fraction = Math.min(1, maxShift / Math.hypot(next[0] - point[0], next[1] - point[1]));
    const candidate = [mix(point[0], next[0], fraction), mix(point[1], next[1], fraction)];
    return isWet(candidate) ? candidate : point;
  });
  // Keep a bend if the rounded chord would come out of the water.
  const limits = new Set();
  for (let i = 1; i < safe.length; i++) {
    if (!wet[i - 1] || !wet[i]) continue;
    const a = safe[i - 1], b = safe[i];
    if (a === points[i - 1] && b === points[i]) continue;
    if ([.25, .5, .75].some(t => !isWet([mix(a[0], b[0], t), mix(a[1], b[1], t)]))) {
      limits.add(i - 1);
      limits.add(i);
    }
  }
  return safe.map((point, i) => limits.has(i) ? points[i] : point);
}

function crossing([x, y], [u, v], [a, b], [c, d]) {
  const dx = u - x, dy = v - y, ex = c - a, ey = d - b;
  const determinant = dx * ey - dy * ex;
  if (Math.abs(determinant) < 1e-8) return null;
  const ox = a - x, oy = b - y;
  const t = (ox * ey - oy * ex) / determinant, s = (ox * dy - oy * dx) / determinant;
  return t > 1e-6 && t < 1 - 1e-6 && s > 1e-6 && s < 1 - 1e-6
    ? [x + dx * t, y + dy * t] : null;
}

export function removeSmallFrontierLoops(points) {
  const clean = [points[0]];
  const distances = [0];
  const append = point => {
    const [x, y] = clean.at(-1);
    distances.push(distances.at(-1) + Math.hypot(point[0] - x, point[1] - y));
    clean.push(point);
  };
  // A short crossing can occur when a survey line enters and leaves a
  // meander. Remove only proper self-crossings within the local stretch;
  // closed enclave rings and shared survey endpoints keep their shape.
  for (const point of points.slice(1)) {
    for (let i = clean.length - 3; i >= 0 && distances.at(-1) - distances[i + 1] < 14; i--) {
      const join = crossing(clean.at(-1), point, clean[i], clean[i + 1]);
      if (!join) continue;
      clean.length = distances.length = i + 1;
      append(join);
    }
    append(point);
  }
  return clean;
}
