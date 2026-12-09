import { CHUNK_SIZE, TILE_WIDTH, TILE_HEIGHT, project } from "../world/grid.js";

export function path(context, points, close = false) {
  context.beginPath();
  for (let i = 0; i < points.length; i++) {
    if (i === 0) context.moveTo(...points[i]);
    else context.lineTo(...points[i]);
  }
  if (close) context.closePath();
}

export function polygon(context, points, fill, stroke) {
  path(context, points, true);
  context.fillStyle = fill;
  context.fill();
  if (stroke) {
    context.strokeStyle = stroke;
    context.stroke();
  }
}

// Each raster is clipped to the projected square of the same 16 by 16 world tiles.
export function makeChunkSurface(chunkU, chunkV, resolution, chunkSize = CHUNK_SIZE) {
  const [x, y] = project(chunkU * chunkSize, chunkV * chunkSize);
  const halfWidth = chunkSize * TILE_WIDTH / 2;
  const halfHeight = chunkSize * TILE_HEIGHT / 2;
  const gutter = 4;
  const width = halfWidth * 2 + gutter * 2;
  const height = halfHeight * 2 + gutter * 2;
  const left = x - halfWidth - gutter;
  const top = y - gutter;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * resolution);
  canvas.height = Math.ceil(height * resolution);
  const context = canvas.getContext("2d");
  context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  context.translate(-left, -top);
  const bleed = 2;
  path(context, [[x, y - bleed], [x + halfWidth + bleed * 2, y + halfHeight],
    [x, y + halfHeight * 2 + bleed], [x - halfWidth - bleed * 2, y + halfHeight]], true);
  context.clip();
  return {canvas, context, bounds: [left, top, left + width, top + height], left, top, width, height};
}
