import { makeRoadPainter, roadFootprintCells } from './roads.js';
import { Road } from '../world/roads.js';
import { PLACEMENT_CELL_SIZE as size } from '../world/grid.js';
import { hash } from '../math.js';

const stampSize = 48;
const feather = 9;
const bucketSize = 64;
const key = (x, y) => `${x},${y}`;
// In cell coordinates: left, right, top, bottom.
const sides = [[-1, 0], [1, 0], [0, -1], [0, 1]];

function makeStamp(surface, tier, variant, exposed) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = stampSize;
  const ctx = canvas.getContext('2d');
  const n = stampSize;
  const stone = surface === Road.STONE;
  ctx.fillStyle = stone ? '#77786c' : '#786047';
  ctx.fillRect(0, 0, n, n);
  if (tier && stone) {
    const tones = ['#9b9d91', '#aaa99a', '#8a8e83', '#b6b09e'];
    const step = n / 4;
    for (let row = 0; row < 4; row++) {
      for (let col = -1; col < 4; col++) {
        const i = row * 5 + col + 1;
        const x = (col + (row % 2) * .5) * step + 1;
        const y = row * step + 1;
        const w = step - 1.8 - hash(variant, i, 31) * 1.2;
        const h = step - 1.7;
        ctx.fillStyle = tones[Math.floor(hash(variant, i, 32) * tones.length)];
        ctx.beginPath();
        ctx.moveTo(x + 2, y); ctx.lineTo(x + w - 2, y + .5);
        ctx.lineTo(x + w, y + 2.5); ctx.lineTo(x + w - .7, y + h - 2);
        ctx.lineTo(x + w - 2.5, y + h); ctx.lineTo(x + 1, y + h - .6);
        ctx.lineTo(x, y + 2); ctx.closePath(); ctx.fill();
      }
    }
  } else if (tier) {
    // The old muddy track's brown palette and non-directional mottling.
    for (let i = 0; i < (tier === 2 ? 18 : 7); i++) {
      const x = n * hash(variant, i, 14), y = n * hash(variant, i, 15);
      const r = 1.1 + 3.2 * hash(variant, i, 16);
      ctx.fillStyle = hash(variant, i, 17) > .55 ? '#5b4938' : '#987657';
      ctx.beginPath(); ctx.ellipse(x, y, r, r * .8, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Mask the stamp, never the underlying terrain. Shared road edges stay opaque.
  ctx.globalCompositeOperation = 'destination-out';
  const strips = [
    [0, 0, feather, 0, 0, 0, feather, n],
    [n, 0, n - feather, 0, n - feather, 0, feather, n],
    [0, 0, 0, feather, 0, 0, n, feather],
    [0, n, 0, n - feather, 0, n - feather, n, feather],
  ];
  for (let i = 0; i < strips.length; i++) {
    if (!(exposed & (1 << i))) continue;
    const [x0, y0, x1, y1, x, y, w, h] = strips[i];
    const fade = ctx.createLinearGradient(x0, y0, x1, y1);
    fade.addColorStop(0, '#000');
    fade.addColorStop(1, 'transparent');
    ctx.fillStyle = fade;
    ctx.fillRect(x, y, w, h);
  }
  return canvas;
}

export function makeCellRoadPainter(roads, waterways, landAt) {
  const base = makeRoadPainter(roads, waterways, landAt);
  const ground = new Set();
  const cells = new Map(), buckets = new Map(), stamps = new Map();
  let dirty = true;

  function updateGround({segments}, adding) {
    for (const segment of segments) {
      if (segment.ramp || segment.clearance !== undefined) continue;
      if (adding) ground.add(segment);
      else ground.delete(segment);
    }
    dirty = true;
  }
  for (const {prepared} of base.existing) updateGround(prepared, true);

  function rebuild() {
    const bySurface = new Map([[Road.STONE, []], [Road.GRAVEL, []], [Road.MUD, []]]);
    for (const segment of ground) bySurface.get(segment.surface)?.push(segment);
    cells.clear(); buckets.clear();
    // Highest tier claims each cell first, independent of placement order.
    for (const [surface, segments] of bySurface) {
      for (const cell of roadFootprintCells(segments)) {
        const u = Math.round(cell.u / size), v = Math.round(cell.v / size);
        const id = key(u, v);
        if (!cells.has(id)) cells.set(id, {...cell, surface, col: u, row: v});
      }
    }
    for (const cell of cells.values()) {
      const [l, t, r, b] = cell.bounds;
      const id = key(Math.floor((l + r) / (2 * bucketSize)), Math.floor((t + b) / (2 * bucketSize)));
      if (!buckets.has(id)) buckets.set(id, []);
      buckets.get(id).push(cell);
    }
    dirty = false;
  }

  function paintCell(ctx, {corners, col, row, surface}, tier) {
    let exposed = 0;
    for (const [i, [du, dv]] of sides.entries()) {
      if (!cells.has(key(col + du, row + dv))) exposed |= 1 << i;
    }
    const variant = tier ? Math.floor(hash(col, row, 19) * 8) : 0;
    const style = surface === Road.STONE ? Road.STONE : Road.GRAVEL;
    const id = `${style},${tier},${variant},${exposed}`;
    if (!stamps.has(id)) stamps.set(id, makeStamp(style, tier, variant, exposed));
    const [[x, y], [ux, uy], , [vx, vy]] = corners;
    ctx.save();
    ctx.transform(ux - x, uy - y, vx - x, vy - y, x, y);
    ctx.drawImage(stamps.get(id), 0, 0, 1, 1);
    ctx.restore();
  }

  return {...base,
    paint(ctx, bounds, crossings, tier) {
      if (crossings) return base.paint(ctx, bounds, true, tier);
      if (dirty) rebuild();
      const [left, top, right, bottom] = bounds;
      for (let y = Math.floor((top - 12) / bucketSize); y <= Math.floor((bottom + 12) / bucketSize); y++) {
        for (let x = Math.floor((left - 12) / bucketSize); x <= Math.floor((right + 12) / bucketSize); x++) {
          for (const cell of buckets.get(key(x, y)) ?? []) {
            const [l, t, r, b] = cell.bounds;
            if (l <= right && r >= left && t <= bottom && b >= top) paintCell(ctx, cell, tier);
          }
        }
      }
    },
    add(prepared) { base.add(prepared); updateGround(prepared, true); },
    remove(section) { base.remove(section); updateGround(section, false); },
  };
}
