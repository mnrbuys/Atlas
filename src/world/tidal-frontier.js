import { clamp, mix } from "../math.js";
import { geoToTerrain } from "./britain.js";
import { roundFrontier, roundWaterFrontier } from "./frontier-path.js";
import { projectTerrain } from "./grid.js";

export function tidalCentre(shoreline, guide, range = .065, spacing = .001) {
  if (!shoreline) return [];
  const coast = {};
  const distance = (lon, lat) => shoreline.sampleWorld(...projectTerrain(...geoToTerrain(lon, lat)), coast).distance;
  const result = [];
  for (let i = 1; i < guide.length; i++) {
    const a = guide[i - 1], b = guide[i];
    const steps = Math.ceil((b[0] - a[0]) / spacing);
    for (let k = 0; k < steps; k++) {
      const lon = mix(a[0], b[0], k / steps), lat = mix(a[1], b[1], k / steps);
      let entry, best, score = Infinity;
      let previous = distance(lon, lat - range);
      for (let j = 1; j <= Math.round(2 * range / .001); j++) {
        const sample = lat - range + j * .001, depth = distance(lon, sample);
        if ((depth < 0) !== (previous < 0)) {
          const bank = sample - .001 + .001 * previous / (previous - depth);
          if (depth < 0) entry = bank;
          else if (entry !== undefined) {
            const middle = (entry + bank) / 2;
            const rank = Math.abs(middle - lat);
            if (rank < score) { best = middle; score = rank; }
            entry = undefined;
          }
        }
        previous = depth;
      }
      result.push(geoToTerrain(lon, best ?? lat));
    }
  }
  return roundWaterFrontier(result, point => shoreline.sampleWorld(...projectTerrain(...point), coast).distance < 0);
}

// Measure banks outward from the existing channel, so a creek beyond the
// first bank cannot pull the frontier off the estuary.
export function centreTidalFrontier(shoreline, guide) {
  if (!shoreline) return guide;
  const coast = {};
  const isWet = point => shoreline.sampleWorld(...projectTerrain(...point), coast).distance < 0;
  const offset = ([u, v], [a, b], amount) => [u + a * amount, v + b * amount];
  const normals = guide.map((_, i) => {
    const a = guide[Math.max(0, i - 3)], b = guide[Math.min(guide.length - 1, i + 3)];
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy) || 1;
    return [-dy / length, dx / length];
  });
  const targets = guide.map((point, i) => {
    if (!i || i === guide.length - 1 || !isWet(point)) return [0, 0];
    const bank = direction => {
      for (let step = 1; step <= 40; step++) {
        if (!isWet(offset(point, normals[i], step * direction))) return (step - .5) * direction;
      }
      return null;
    };
    const left = bank(-1), right = bank(1);
    return [left === null || right === null ? 0 : clamp((left + right) / 2, -7, 7), 0];
  });
  const smooth = roundFrontier(targets, new Set(), 27);
  for (const strength of [1, .65, .35]) {
    const centred = guide.map((point, i) => {
      const candidate = offset(point, normals[i], smooth[i][0] * strength);
      return isWet(candidate) ? candidate : point;
    });
    const wetSpan = centred.slice(1).every((b, i) => [.25, .5, .75].every(t =>
      isWet([mix(centred[i][0], b[0], t), mix(centred[i][1], b[1], t)])));
    if (wetSpan) return centred;
  }
  return guide;
}
