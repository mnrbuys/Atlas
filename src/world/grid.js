import { CHUNK_SIZE, MAP_HEIGHT, MAP_WIDTH, TERRAIN_TILE_SPAN, TILE_HEIGHT, TILE_WIDTH } from "../config.js";

export { CHUNK_SIZE, TILE_HEIGHT, TILE_WIDTH };

export const PLACEMENT_CELLS_PER_TILE = 8;
export const PLACEMENT_CELL_SIZE = 1 / PLACEMENT_CELLS_PER_TILE;

// Building painters work in an axis-aligned model space. A diagonal building
// is painted through a linear ground-plane frame so every wall, roof, shadow
// and prop turns 45° while heights stay vertical. Painters run synchronously,
// so the frame is scoped to one paint and never leaks into terrain drawing.
let groundFrame = null;
export const DIAGONAL_FRAME = Object.freeze([Math.SQRT1_2, Math.SQRT1_2, -Math.SQRT1_2, Math.SQRT1_2]);

export function withGroundFrame(frame, paint) {
  const previous = groundFrame;
  groundFrame = frame;
  try { return paint(); }
  finally { groundFrame = previous; }
}

export function terrainDetailTier(zoom, previous = 0) {
  // Hysteresis lets both terrain and fields reuse textures near the zoom cutoffs.
  return zoom >= (previous === 2 ? 2.40 : 2.66) ? 2
    : zoom >= (previous > 0 ? .72 : .82) ? 1 : 0;
}

export function snapPlacementCell(value) {
  return Math.floor(value * PLACEMENT_CELLS_PER_TILE) * PLACEMENT_CELL_SIZE;
}

export function snapPlacementCenter(value) {
  return snapPlacementCell(value) + PLACEMENT_CELL_SIZE / 2;
}

export function gridSideAllowed(a, b, tolerance = 1e-9) {
  const du = Math.abs(b[0] - a[0]), dv = Math.abs(b[1] - a[1]);
  return Math.max(du, dv) >= tolerance && (Math.min(du, dv) < tolerance || Math.abs(du - dv) < tolerance);
}

// Choose one of the eight grid directions, keeping the start's position
// within its cell. Roads use cell centres and field corners use grid vertices.
export function snapGridRun(from, point) {
  const du = point[0] - from[0], dv = point[1] - from[1];
  const angle = Math.round(Math.atan2(dv, du) / (Math.PI / 4)) * (Math.PI / 4);
  const u = Math.round(Math.cos(angle)), v = Math.round(Math.sin(angle));
  const distance = (du * u + dv * v) / (u * u + v * v);
  const length = Math.round(distance / PLACEMENT_CELL_SIZE) * PLACEMENT_CELL_SIZE;
  return [from[0] + u * length, from[1] + v * length];
}

export function project(u, v) {
  if (groundFrame) {
    const [a, b, c, d] = groundFrame, s = u;
    u = a * s + b * v;
    v = c * s + d * v;
  }
  return [(u - v) * TILE_WIDTH / 2, (u + v) * TILE_HEIGHT / 2];
}

export function unproject(x, y) {
  return [x / TILE_WIDTH + y / TILE_HEIGHT, y / TILE_HEIGHT - x / TILE_WIDTH];
}

export function projectTerrain(u, v) {
  return project(u * TERRAIN_TILE_SPAN, v * TERRAIN_TILE_SPAN);
}

export function unprojectTerrain(x, y) {
  const [u, v] = unproject(x, y);
  return [u / TERRAIN_TILE_SPAN, v / TERRAIN_TILE_SPAN];
}

// A viewport rectangle and an isometric chunk diamond share four separating axes:
// screen X/Y and tile U/V. Intersect their projection ranges before attaching a sprite.
export function visibleChunks([left, top, right, bottom], chunkSize = CHUNK_SIZE) {
  const [minU] = unproject(left, top);
  const [maxU] = unproject(right, bottom);
  const [, minV] = unproject(right, top);
  const [, maxV] = unproject(left, bottom);
  const halfWidth = chunkSize * TILE_WIDTH / 2;
  const height = chunkSize * TILE_HEIGHT;
  const chunks = new Map();
  const startU = Math.max(0, Math.floor(minU / chunkSize));
  const endU = Math.min(Math.ceil(MAP_WIDTH / chunkSize) - 1, Math.floor(maxU / chunkSize));
  const startV = Math.max(0, Math.floor(minV / chunkSize));
  const endV = Math.min(Math.ceil(MAP_HEIGHT / chunkSize) - 1, Math.floor(maxV / chunkSize));
  for (let u = startU; u <= endU; u++) {
    for (let v = startV; v <= endV; v++) {
      const [x, y] = project(u * chunkSize, v * chunkSize);
      if (x + halfWidth < left || x - halfWidth > right || y + height < top || y > bottom) continue;
      chunks.set(`${u},${v}`, [u, v]);
    }
  }
  return chunks;
}
