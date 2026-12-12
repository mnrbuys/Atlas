import { TERRAIN_WIDTH as W } from "../config.js";
import { clamp } from "../math.js";
import { geoToTerrain } from "./britain.js";
import { hasElevation } from "./elevation.js";
import { Cover } from "./habitat.js";

// The narrow reach at Dumbarton can disappear between coastline samples.
// Connect it to the Firth along the mapped tidal channel.
const channel = [
  [-4.444, 55.912], [-4.468, 55.923], [-4.498, 55.927],
  [-4.527, 55.931], [-4.554, 55.936], [-4.583, 55.942],
  [-4.611, 55.945], [-4.635, 55.942],
].map(point => geoToTerrain(...point));
const segments = channel.slice(1).map(([x, y], i) => {
  const [u, v] = channel[i];
  return [u, v, x - u, y - v];
});
const adjacent = [-1, 1, -W, W];

export function restoreClydeEstuary(land, heights, cover) {
  const east = channel.map(([u]) => u);
  const south = channel.map(([, v]) => v);
  const radius = 6;
  const candidates = new Set(), suppressed = new Set();
  for (let v = Math.floor(Math.min(...south) - radius); v <= Math.ceil(Math.max(...south) + radius); v++) {
    for (let u = Math.floor(Math.min(...east) - radius); u <= Math.ceil(Math.max(...east) + radius); u++) {
      const distance = Math.min(...segments.map(([x, y, dx, dy]) => {
        const a = u + .5 - x, b = v + .5 - y;
        const t = clamp((a * dx + b * dy) / (dx * dx + dy * dy), 0, 1);
        return Math.hypot(a - dx * t, b - dy * t);
      }));
      if (distance > radius) continue;
      const index = v * W + u;
      const low = !hasElevation(heights, index) || heights[index] <= 16;
      if (low) suppressed.add(index);
      // Retain the observed banks and open only the narrow core where a mixed
      // pixel breaks the water in the survey or the procedural map is in use.
      if (!land[index] || low && (cover?.[index] === Cover.WATER || distance < 1.15)) candidates.add(index);
    }
  }

  const [u, v] = channel.at(-1).map(Math.floor);
  const outlet = v * W + u;
  if (land[outlet] || !candidates.delete(outlet)) return null;
  const tidalSea = [outlet];
  for (let head = 0; head < tidalSea.length; head++) {
    const index = tidalSea[head];
    land[index] = 0;
    for (const offset of adjacent) {
      const next = index + offset;
      if (candidates.delete(next)) tidalSea.push(next);
    }
  }
  return {tidalSea, suppressed};
}
