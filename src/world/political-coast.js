import { TERRAIN_WIDTH as W, TERRAIN_HEIGHT as H } from "../config.js";
import { projectTerrain } from "./grid.js";

// Trace the coast of the terrain actually being played, including its
// estuary cuts. At a diagonal contact keep the two land components separate.
export function politicalCoast(land) {
  const edges = new Set(), stride = W + 1;
  const offsets = [1, stride, -1, -stride];
  for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) {
    const i = v * W + u;
    if (!land[i]) continue;
    const vertex = v * stride + u;
    if (!v || !land[i - W]) edges.add(4 * vertex);
    if (u === W - 1 || !land[i + 1]) edges.add(4 * (vertex + 1) + 1);
    if (v === H - 1 || !land[i + W]) edges.add(4 * (vertex + stride + 1) + 2);
    if (!u || !land[i - 1]) edges.add(4 * (vertex + stride) + 3);
  }
  const rings = [];
  for (const start of edges) {
    const bends = [];
    let edge = start;
    do {
      edges.delete(edge);
      const from = Math.floor(edge / 4), direction = edge % 4;
      const to = from + offsets[direction];
      const next = [(direction + 1) % 4, direction, (direction + 3) % 4]
        .map(turn => 4 * to + turn).find(candidate => candidate === start || edges.has(candidate));
      if (next === undefined) break;
      if (next % 4 !== direction) bends.push([to % stride, Math.floor(to / stride)]);
      edge = next;
    } while (edge !== start);
    if (edge === start && bends.length >= 4) rings.push(bends.map(point => projectTerrain(...point)));
  }
  return rings;
}
