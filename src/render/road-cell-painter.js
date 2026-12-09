import { makeRoadPainter, roadFootprintCells } from './roads.js';
import { Road } from '../world/roads.js';
import { PLACEMENT_CELL_SIZE as size, project } from '../world/grid.js';
import { hash } from '../math.js';

// Keep the established bridge and selection renderer. Only the gravel ground pass changes.
export function makeCellRoadPainter(roads, waterways, landAt) {
  const base = makeRoadPainter(roads, waterways, landAt);
  const stone = makeRoadPainter([], waterways, landAt);
  const ground = new Set();
  const buckets = new Map();
  const bucketSize = 64;
  const key = (x, y) => `${x},${y}`;
  let dirty = true;

  function updateGround(prepared, adding) {
    const stoneSegments = [];
    for (const segment of prepared.segments) {
      if (segment.ramp || segment.clearance !== undefined) continue;
      if (segment.surface === Road.STONE) stoneSegments.push(segment);
      if (adding) ground.add(segment);
      else ground.delete(segment);
    }
    if (stoneSegments.length) {
      const entry = {segments: stoneSegments, bridges: []};
      if (adding) stone.add(entry);
      else stone.remove(entry);
    }
    dirty = true;
  }
  for (const {prepared} of base.existing) updateGround(prepared, true);

  function rebuild() {
    const gravel = [], cobbles = [];
    for (const segment of ground) {
      if (segment.surface === Road.GRAVEL) gravel.push(segment);
      else if (segment.surface === Road.STONE) cobbles.push(segment);
    }
    const cellKey = ({u, v}) => key(Math.round(u / size), Math.round(v / size));
    const stoneCells = new Set(Array.from(roadFootprintCells(cobbles), cellKey));
    buckets.clear();
    for (const cell of roadFootprintCells(gravel)) {
      if (stoneCells.has(cellKey(cell))) continue;
      const [x, y] = project(cell.u + size / 2, cell.v + size / 2);
      const id = key(Math.floor(x / bucketSize), Math.floor(y / bucketSize));
      if (!buckets.has(id)) buckets.set(id, []);
      buckets.get(id).push(cell);
    }
    dirty = false;
  }

  // Original tier-three muddy-track palette and mottling, without wheel ruts.
  function paintGravel(context, {u, v, corners, bounds}, tier) {
    context.save();
    context.beginPath();
    context.moveTo(...corners[0]);
    for (const corner of corners.slice(1)) context.lineTo(...corner);
    context.closePath();
    context.fillStyle = '#786047';
    context.fill();
    if (tier) {
      context.clip();
      const [left, top, right, bottom] = bounds;
      const x = Math.round(u / size), y = Math.round(v / size);
      for (let i = 0; i < (tier === 2 ? 18 : 7); i++) {
        const px = left + (right - left) * hash(x * 157 + y * 31, i, 14);
        const py = top + (bottom - top) * hash(x * 89 + y * 173, i, 15);
        const radius = .18 + hash(x + y, i, 16) * .48;
        context.fillStyle = hash(x * 7 + y, i, 17) > .55 ? '#5b4938' : '#987657';
        context.beginPath();
        context.ellipse(px, py, radius, radius * .7, 0, 0, Math.PI * 2);
        context.fill();
      }
    }
    context.restore();
  }

  return {...base,
    paint(context, bounds, crossings, tier) {
      if (crossings) return base.paint(context, bounds, true, tier);
      if (dirty) rebuild();
      const [left, top, right, bottom] = bounds;
      for (let y = Math.floor((top - 12) / bucketSize); y <= Math.floor((bottom + 12) / bucketSize); y++) {
        for (let x = Math.floor((left - 12) / bucketSize); x <= Math.floor((right + 12) / bucketSize); x++) {
          for (const cell of buckets.get(key(x, y)) ?? []) {
            const [a, b, c, d] = cell.bounds;
            if (a <= right && c >= left && b <= bottom && d >= top) paintGravel(context, cell, tier);
          }
        }
      }
      stone.paint(context, bounds, false, tier);
    },
    add(prepared) { base.add(prepared); updateGround(prepared, true); },
    remove(section) { base.remove(section); updateGround(section, false); },
  };
}
