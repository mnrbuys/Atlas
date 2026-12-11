import { TERRAIN_WIDTH } from "../config.js";
import { geoToTerrain } from "./britain.js";
import { BRISTOL_WATERCOURSES } from "./bristol-watercourses.js";
import { mix } from "../math.js";

// Insert the mapped tidal courses into the drainage graph at tile scale.
// Preserve sub-tile water centres for drawing and later route queries.
export function buildRiverGuides(land) {
  const courses = new Map();
  const elevations = new Map();
  const waterCorridor = new Set();
  for (const {id, flow, points} of BRISTOL_WATERCOURSES) {
    const polyline = points.map(point => geoToTerrain(...point));
    const cells = [];
    const positions = new Map();
    let lastIndex = -1;
    let reachedSea = false;
    for (let i = 1; i < polyline.length && !reachedSea; i++) {
      const [a,b] = [polyline[i-1], polyline[i]];
      const steps = Math.max(1, Math.ceil(Math.hypot(a[0]-b[0], a[1]-b[1]) * 9));
      for (let k = 0; k <= steps; k++) {
        const u = mix(a[0], b[0], k/steps), v = mix(a[1], b[1], k/steps);
        const index = Math.floor(v) * TERRAIN_WIDTH + Math.floor(u);
        if (index !== lastIndex) {
          const again = positions.get(index);
          if (again !== undefined) {
            for (const {index: removed} of cells.splice(again + 1)) positions.delete(removed);
          } else {
            positions.set(index, cells.length);
            cells.push({index, samples: []});
          }
          lastIndex = index;
        }
        cells.at(-1).samples.push([u,v]);
        if (!land[index]) {
          reachedSea = true;
          break;
        }
      }
    }
    if (!reachedSea || cells.length < 2) continue;
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i], next = cells[i+1];
      const point = cell.samples[Math.floor(cell.samples.length / 2)];
      const index = cell.index;
      if (!next) {
        courses.set(index, {id, point});
        continue;
      }
      courses.set(index, {id, point, next: next.index, flow});
      // A shallow, monotone routing bed. Visual terrain heights stay sourced
      // from the DEM even when a narrow channel falls between DEM pixels.
      elevations.set(index, .12 + .77 * (1 - i / (cells.length - 1)));
      waterCorridor.add(index);
      waterCorridor.add(index - 1);
      waterCorridor.add(index + 1);
      waterCorridor.add(index - TERRAIN_WIDTH);
      waterCorridor.add(index + TERRAIN_WIDTH);
    }
  }
  return {courses, elevations, waterCorridor};
}
