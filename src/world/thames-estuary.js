import { TERRAIN_WIDTH } from "../config.js";
import { geoToTerrain } from "./britain.js";
import { hasElevation } from "./elevation.js";
import { Cover } from "./habitat.js";

// The lower tidal reach from Woolwich to the seaward side of Canvey Island.
// These bounds select a geographic corridor; WorldCover supplies its banks.
const lower = [[.045,51.42], [.77,51.42], [.77,51.57], [.045,51.57]];
const upper = [[-.34,51.41], [.045,51.41], [.045,51.54], [-.34,51.54]];
const lowerCorners = lower.map(point => geoToTerrain(...point));
const corridor = [...lowerCorners, ...upper.map(point => geoToTerrain(...point))];
const rowOffsets = [-1, 0, 1];

function within(u, v, corners) {
  const [a,b,,d] = corners;
  const x = u - a[0], y = v - a[1];
  const east = [b[0] - a[0], b[1] - a[1]];
  const north = [d[0] - a[0], d[1] - a[1]];
  const along = x * east[0] + y * east[1], across = x * north[0] + y * north[1];
  return along >= 0 && along <= east[0] ** 2 + east[1] ** 2
    && across >= 0 && across <= north[0] ** 2 + north[1] ** 2;
}

export function restoreThamesEstuary(land, heights, cover) {
  if (!cover || !heights) return null;
  const points = corridor;
  const left = Math.floor(Math.min(...points.map(([u]) => u)));
  const right = Math.ceil(Math.max(...points.map(([u]) => u)));
  const top = Math.floor(Math.min(...points.map(([,v]) => v)));
  const bottom = Math.ceil(Math.max(...points.map(([,v]) => v)));
  const suppressed = new Set();
  const candidates = new Set(), tidalSea = new Set(), queue = [];
  const neighbors = (index, visit) => {
    for (const dy of rowOffsets) for (const dx of rowOffsets) {
      if (dx || dy) visit(index + dx + dy * TERRAIN_WIDTH);
    }
  };
  const upperCorners = corridor.slice(4);
  for (let v = top; v <= bottom; v++) for (let u = left; u <= right; u++) {
    const low = within(u + .5, v + .5, lowerCorners);
    if (!low && !within(u + .5, v + .5, upperCorners)) continue;
    const i = v * TERRAIN_WIDTH + u;
    if (!hasElevation(heights, i) || heights[i] > 17) continue;
    // A tidal channel or mudflat should never end up as a chain of freshwater lakes.
    suppressed.add(i);
    if (!low) continue;
    if (!land[i]) {
      tidalSea.add(i);
      queue.push(i);
    } else if (cover[i] === Cover.WATER) {
      candidates.add(i);
    }
  }
  // Fill a single low mixed pixel between two observed wet cells, where
  // resampling a meander narrowed it below the tile size.
  for (let v = top; v <= bottom; v++) for (let u = left; u <= right; u++) {
    const i = v * TERRAIN_WIDTH + u;
    if (!land[i] || heights[i] > 6 || !suppressed.has(i) || !within(u + .5, v + .5, lowerCorners)) continue;
    for (const axis of [1, TERRAIN_WIDTH, TERRAIN_WIDTH - 1, TERRAIN_WIDTH + 1]) {
      const wet = j => cover[j] === Cover.WATER || tidalSea.has(j);
      if (wet(i - axis) && wet(i + axis)) {
        candidates.add(i);
        break;
      }
    }
  }
  for (let head = 0; head < queue.length; head++) {
    neighbors(queue[head], next => {
      if (!candidates.delete(next)) return;
      land[next] = 0;
      tidalSea.add(next);
      queue.push(next);
    });
  }
  return {tidalSea, suppressed};
}
