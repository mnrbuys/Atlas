import { mix } from "../math.js";
import { geoToTerrain } from "./britain.js";
import { roundWaterFrontier } from "./frontier-path.js";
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
