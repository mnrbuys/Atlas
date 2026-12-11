import { TERRAIN_WIDTH as W, TERRAIN_SCALE } from "../config.js";
import { geoToTerrain } from "./britain.js";
import { Cover } from "./habitat.js";

const RECENT_RESERVOIRS = [
  [-2.51,55.18,18], [-0.65,52.66,12], [-1.75,53.40,6], [-2.02,53.42,6],
  [-3.64,52.26,9], [-3.70,52.45,6], [-3.69,52.95,10], [-4.23,51.96,7],
  [-3.91,51.80,6], [-1.64,52.27,5], [-1.63,53.05,5], [-2.22,53.61,6],
].map(([lon,lat,radius])=>[...geoToTerrain(lon,lat),radius * TERRAIN_SCALE / 4]);

// Flat lake surfaces in the elevation product may have no measurable fill depth.
// Use an observed water body or a deep connected basin inland of tidal reaches.
export function findStandingWater(land, elevation, filled, coast, estuary, cover, flow, tidalCorridor, guidedWater) {
  const cells = new Uint8Array(land.length);
  for (let i = 0; i < land.length; i++) {
    if (!land[i] || estuary[i] || coast[i] < 24) continue;
    if (tidalCorridor?.has(i) || guidedWater?.has(i)) continue;
    const depth = filled[i] - elevation[i];
    if (cover?.[i] === Cover.WATER && coast[i] >= 43 && (elevation[i] >= 7 || coast[i] >= 125)) {
      cells[i] = 2;
    } else if (coast[i] > 75 && elevation[i] > 15 && elevation[i] < 625 && depth > 2.4) {
      cells[i] = 1;
    }
  }
  // Omit selected large modern reservoirs from the modern land-cover baseline.
  for (const [u,v,radius] of RECENT_RESERVOIRS) {
    for (let y = Math.floor(v-radius); y < v+radius; y++) {
      for (let x = Math.floor(u-radius); x < u+radius; x++) {
        if ((x-u)**2 + (y-v)**2 <= radius**2) cells[y*W+x] = 0;
      }
    }
  }
  const lake = new Uint8Array(land.length);
  const pond = new Uint8Array(land.length);
  const directions = [-1, 1, -W, W];
  const surveyDirections = [...directions, -W - 1, -W + 1, W - 1, W + 1];
  const queue = [];
  for (let i = 0; i < cells.length; i++) {
    if (!cells[i]) continue;
    queue.length = 0;
    queue.push(i);
    const observed = cells[i] === 2;
    const candidate = cells[i];
    let maxFlow = 0;
    let depthSum = 0;
    let deepest = 0;
    const level = filled[i];
    cells[i] = 0;
    for (let head = 0; head < queue.length; head++) {
      const index = queue[head];
      const depth = filled[index] - elevation[index];
      deepest = Math.max(deepest, depth);
      depthSum += depth;
      maxFlow = Math.max(maxFlow, flow[index]);
      for (const offset of observed ? surveyDirections : directions) {
        const next = index + offset;
        if (cells[next] !== candidate || (!observed && Math.abs(filled[next] - level) > 1.45)) continue;
        if (observed && Math.abs(offset) > 1 && Math.abs(offset) !== W
          && Math.abs(elevation[index] - elevation[next]) > 5) continue;
        cells[next] = 0;
        queue.push(next);
      }
    }
    if (queue.length === 1) {
      if (observed || (deepest > 4.5 && deepest < 18 && maxFlow > 2.8)) {
        pond[i] = Math.round(14 + Math.min(deepest, 15) * .85);
      }
      continue;
    }
    if (!observed && (deepest < 5.5 || depthSum / queue.length < 5.15
        || maxFlow < 3 || queue.length > 28)) continue;
    for (const index of queue) lake[index] = 1;
  }
  return {lake, pond};
}
