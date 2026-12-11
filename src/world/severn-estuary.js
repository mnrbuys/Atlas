import { TERRAIN_WIDTH as W } from "../config.js";
import { geoToTerrain } from "./britain.js";
import { BRISTOL_WATERCOURSES } from "./bristol-watercourses.js";
import { hasElevation } from "./elevation.js";
import { Cover } from "./habitat.js";
import { mix } from "../math.js";

const BANKS = [[-2.706, 51.584], [-2.553, 51.600], [-2.469, 51.674],
  [-2.406, 51.710], [-2.470, 51.754], [-2.565, 51.714], [-2.655, 51.661]]
  .map(([lon, lat]) => geoToTerrain(lon, lat));
const NEIGHBORS = [-1, 1, -W, W];

function inEstuary(x, y) {
  let inside = false;
  for (let i = 0, j = BANKS.length - 1; i < BANKS.length; j = i++) {
    const [ax, ay] = BANKS[i], [bx, by] = BANKS[j];
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) inside = !inside;
  }
  return inside;
}

function mappedChannel() {
  const course = BRISTOL_WATERCOURSES.find(({id}) => id === "lower-severn");
  const samples = course.points.map(([lon, lat]) => geoToTerrain(lon, lat));
  const wet = new Set();
  for (let i = 1; i < samples.length; i++) {
    const [a, b] = [samples[i - 1], samples[i]];
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 4));
    for (let j = 0; j <= steps; j++) {
      const u = Math.floor(mix(a[0], b[0], j / steps));
      const v = Math.floor(mix(a[1], b[1], j / steps));
      const cell = v * W + u;
      wet.add(cell);
      for (const offset of NEIGHBORS) wet.add(cell + offset);
    }
  }
  return wet;
}

export function restoreSevernEstuary(land, heights, cover) {
  const fallback = !heights || !cover ? mappedChannel() : null;
  const cols = BANKS.map(([u]) => u);
  const rows = BANKS.map(([, v]) => v);
  const [u, v] = geoToTerrain(-2.645, 51.609).map(Math.floor);
  const ocean = v * W + u;
  const candidates = new Set(), suppressed = new Set();
  for (let y = Math.floor(Math.min(...rows)); y <= Math.ceil(Math.max(...rows)); y++) {
    for (let x = Math.floor(Math.min(...cols)); x <= Math.ceil(Math.max(...cols)); x++) {
      if (!inEstuary(x + .5, y + .5)) continue;
      const i = y * W + x;
      if (!land[i]) {
        candidates.add(i);
        continue;
      }
      if (fallback) {
        if (fallback.has(i)) candidates.add(i);
        continue;
      }
      if (!hasElevation(heights, i) || heights[i] > 14) continue;
      suppressed.add(i);
      const wet = j => cover[j] === Cover.WATER || !land[j];
      const gap = heights[i] < 8 && [1, W, W - 1, W + 1].some(axis => wet(i - axis) && wet(i + axis));
      if (cover[i] === Cover.WATER || gap) candidates.add(i);
    }
  }
  // Flood from the open Bristol Channel. The survey reconnects the tidal
  // basin across the dry gap left by the rasterized coastline.
  if (land[ocean] || !candidates.delete(ocean)) return null;
  const queue = [ocean];
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    land[i] = 0;
    for (const offset of NEIGHBORS) {
      const j = i + offset;
      if (candidates.delete(j)) queue.push(j);
    }
  }
  return {tidalSea: queue, suppressed};
}
