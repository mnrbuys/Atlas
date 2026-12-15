import { hash } from '../math.js';
import { PLACEMENT_CELL_SIZE as CELL, project } from '../world/grid.js';
import { structureSurface } from './building-art.js';
import { fieldCells, fieldContains, fieldPoly, polyEdges } from '../systems/field-shape.js';

// House garden artwork. `garden` and `house` are in the garden's local map
// coordinates (bounding box from 0,0). The flat beds become one ground
// surface; the fence and the taller features are separate depth-sorted
// pieces so they sort with buildings like hedges do.

const SOIL = {Planting: '#6a4b33', Growing: '#5f4630', Harvest: '#5b4430', Dormant: '#5e4b39'};
const PATH = '#94805e';
const EDGING = '#6e5435';
const CROPS = ['worts', 'leeks', 'onions', 'beans', 'peas', 'herbs'];
// Features a cottager might keep on the toft. One to three per garden,
// chosen by the garden's seed.
const FEATURES = ['tree', 'skeps', 'coop', 'sty', 'midden', 'butt', 'tree'];

const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const up = ([x, y], z) => [x, y - z];
function stroke(c, a, b, color, width) {
  c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.strokeStyle = color; c.lineWidth = width; c.stroke();
}
function oval(c, [x, y], rx, ry, color) {
  c.beginPath(); c.ellipse(x, y, Math.max(.01, rx), Math.max(.01, ry), 0, 0, Math.PI * 2); c.fillStyle = color; c.fill();
}
function poly(c, points, color) {
  c.beginPath(); points.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.closePath(); c.fillStyle = color; c.fill();
}
const cellCorners = (u, v, inset = 0) => [[u + inset, v + inset], [u + CELL - inset, v + inset],
  [u + CELL - inset, v + CELL - inset], [u + inset, v + CELL - inset]].map(p => project(...p));
const centre = (u, v) => project(u + CELL / 2, v + CELL / 2);
// Screen length of one cell edge: the unit every detail is scaled by.
const unit = () => { const a = project(0, 0), b = project(CELL, 0); return Math.hypot(b[0] - a[0], b[1] - a[1]); };

function adjacentToHouse(house, u, v) {
  return [[-1, 0], [1, 0], [0, -1], [0, 1]].some(([du, dv]) =>
    fieldContains(house, u + (du + .5) * CELL, v + (dv + .5) * CELL));
}

// Lay the plot out: beds in strips along the longer side with a path every
// third row, and a few cells set aside for features, away from the house.
export function gardenLayout(garden, house, seed) {
  const cells = fieldCells(garden);
  const alongU = garden.u1 - garden.u0 >= garden.v1 - garden.v0;
  const across = Math.round((alongU ? garden.v1 - garden.v0 : garden.u1 - garden.u0) / CELL);
  const count = cells.length < 9 ? 1 : cells.length < 20 ? 2 : 3;
  const free = cells.filter(([u, v]) => !adjacentToHouse(house, u, v));
  const candidates = (free.length ? free : cells).map((cell, i) => ({cell, r: hash(seed, i, 901)}))
    .sort((a, b) => a.r - b.r);
  const features = [], taken = new Set();
  const kinds = [...FEATURES].sort((a, b) => hash(seed, a.length * 7 + a.charCodeAt(0), 902) - hash(seed, b.length * 7 + b.charCodeAt(0), 902));
  for (const {cell} of candidates) {
    if (features.length >= Math.min(count, cells.length - 2)) break;
    const key = cell.join(',');
    // Keep features a cell apart so they read as separate things.
    if ([...taken].some(k => { const [a, b] = k.split(',').map(Number); return Math.abs(a - cell[0]) < CELL * 1.5 && Math.abs(b - cell[1]) < CELL * 1.5; })) continue;
    const kind = kinds.find(k => !features.some(f => f.kind === k)) ?? 'midden';
    features.push({kind, cell});
    taken.add(key);
  }
  const beds = cells.filter(c => !taken.has(c.join(','))).map(([u, v]) => {
    const row = Math.round((alongU ? v - garden.v0 : u - garden.u0) / CELL);
    const path = across >= 3 && row % 3 === 2;
    const strip = Math.floor(row / 3) * 2 + (row % 3 === 1 ? 1 : 0);
    return {u, v, path, crop: CROPS[Math.floor(hash(seed, strip, 903) * CROPS.length)]};
  });
  return {beds, features};
}

function plant(c, crop, [x, y], k, phase, frozen, lod, r) {
  if (phase === 'Dormant' && crop !== 'worts' && crop !== 'leeks') return;
  const size = phase === 'Planting' ? .35 : phase === 'Growing' ? .75 : 1;
  const s = k * .22 * size;
  if (phase === 'Planting') {
    for (const dx of [-.25, .25]) oval(c, [x + dx * k, y], s * .6, s * .4, '#7f9a4a');
    return;
  }
  switch (crop) {
    case 'worts':
      for (const [dx, dy] of [[-.22, -.05], [.22, .06]]) {
        oval(c, [x + dx * k, y + dy * k], s * 1.3, s, frozen ? '#9fb1a6' : '#5f8467');
        oval(c, [x + dx * k - s * .3, y + dy * k - s * .3], s * .7, s * .5, frozen ? '#e3eaec' : '#86a986');
      }
      break;
    case 'leeks':
      for (const dx of [-.3, 0, .3]) {
        stroke(c, [x + dx * k, y], [x + dx * k - s * .3, y - s * 2.4], frozen ? '#9aa99a' : '#6f9a5a', k * .06);
        stroke(c, [x + dx * k, y], [x + dx * k + s * .4, y - s * 2], frozen ? '#b7c3b7' : '#8db36c', k * .05);
      }
      break;
    case 'onions':
      for (const dx of [-.28, .05, .32]) {
        oval(c, [x + dx * k, y], s * .5, s * .45, '#c9a96a');
        if (lod === 0) stroke(c, [x + dx * k, y - s * .4], [x + dx * k, y - s * 1.8], '#7ea25a', k * .04);
      }
      break;
    case 'beans':
    case 'peas': {
      // Hazel sticks with the crop climbing them.
      for (const dx of [-.25, .25]) {
        const base = [x + dx * k, y], top = up(base, s * 3.6);
        stroke(c, base, top, '#6b5236', k * .05);
        oval(c, up(base, s * 1.8), s * .75, s * 1.4, crop === 'beans' ? '#4f7a45' : '#6f9452');
        if (phase === 'Harvest' && lod === 0 && r > .4)
          oval(c, up(base, s * 1.4), s * .25, s * .45, crop === 'beans' ? '#3e5e34' : '#a7c27a');
      }
      break;
    }
    default: {
      // Herb bed: low clumps of sage, thyme and marigold.
      const tones = ['#6f8e5a', '#879c6c', '#5c7a50'];
      for (let i = 0; i < 3; i++) {
        const p = [x + (hash(r * 97, i, 911) - .5) * k * .7, y + (hash(r * 97, i, 912) - .5) * k * .25];
        oval(c, p, s * .8, s * .6, tones[i]);
        if (lod === 0 && phase !== 'Dormant' && i !== 1) oval(c, up(p, s * .5), s * .22, s * .2, i ? '#e0b43c' : '#9a7cb3');
      }
    }
  }
}

function paintBeds(c, layout, phase, frozen, lod, seed) {
  const k = unit();
  for (const bed of layout.beds) {
    const corners = cellCorners(bed.u, bed.v, CELL * .04);
    if (bed.path) { poly(c, corners, frozen ? '#d9dfe0' : PATH); continue; }
    poly(c, corners, frozen ? '#c9d0d1' : SOIL[phase]);
    if (lod === 0 && !frozen) {
      // Bed edging and furrow lines.
      c.lineWidth = k * .05; c.strokeStyle = EDGING;
      c.beginPath(); corners.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.closePath(); c.stroke();
    }
  }
  // Plants after all the soil so neighbouring cells do not cut into leaves.
  const beds = layout.beds.filter(b => !b.path).sort((a, b) => (a.u + a.v) - (b.u + b.v));
  for (const bed of beds) {
    const r = hash(seed, Math.round(bed.u / CELL) * 131 + Math.round(bed.v / CELL), 913);
    // A few cells already lifted at harvest time.
    if (phase === 'Harvest' && r < .2) continue;
    plant(c, bed.crop, centre(bed.u, bed.v), k, phase, frozen, lod, r);
    if (frozen && (bed.crop === 'worts' || bed.crop === 'leeks') && lod === 0) {
      const [x, y] = centre(bed.u, bed.v);
      oval(c, [x, y - k * .1], k * .3, k * .08, '#eef3f4');
    }
  }
}

// --- Features -------------------------------------------------------------
function tree(c, p, k, phase, frozen, lod, seed) {
  const h = k * 2.3, crown = up(p, h);
  oval(c, [p[0] + k * .5, p[1] + k * .15], k * .9, k * .3, '#1c271c40');
  stroke(c, p, up(p, h * .8), '#5a4430', k * .22);
  if (phase === 'Dormant' || frozen) {
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (i - 2.5) * .45;
      const base = up(p, h * (.6 + (i % 2) * .15));
      stroke(c, base, [base[0] + Math.cos(a) * k * 1.1, base[1] + Math.sin(a) * k * 1.1], '#5f4b38', k * .07);
    }
    if (frozen) oval(c, up(p, h * 1.05), k * .9, k * .18, '#eef3f4');
    return;
  }
  oval(c, crown, k * 1.05, k * .9, '#3f5f34');
  oval(c, [crown[0] - k * .25, crown[1] - k * .25], k * .7, k * .6, '#56763f');
  oval(c, [crown[0] - k * .42, crown[1] - k * .45], k * .3, k * .26, '#6f8c4c');
  if (lod > 0) return;
  // Blossom in spring, apples at harvest.
  const fruit = phase === 'Planting' ? '#f1e3e3' : phase === 'Harvest' ? '#b23a2a' : null;
  if (fruit) for (let i = 0; i < 9; i++)
    oval(c, [crown[0] + (hash(seed, i, 921) - .5) * k * 2, crown[1] + (hash(seed, i, 922) - .5) * k * 1.6], k * .1, k * .09, fruit);
}

function skeps(c, p, k, phase, frozen) {
  // A plank bench carrying two or three straw hives.
  const a = [p[0] - k * .8, p[1]], b = [p[0] + k * .8, p[1] - k * .1];
  for (const q of [a, b]) stroke(c, q, up(q, k * .45), '#4e3c2a', k * .1);
  stroke(c, up(a, k * .45), up(b, k * .45), '#7a6040', k * .18);
  for (const t of [.2, .55, .9]) {
    const q = up(mix(a, b, t), k * .5);
    poly(c, [[q[0] - k * .28, q[1]], [q[0] - k * .26, q[1] - k * .35], [q[0], q[1] - k * .55],
      [q[0] + k * .26, q[1] - k * .35], [q[0] + k * .28, q[1]]], frozen ? '#e0e4e2' : '#c6a560');
    if (!frozen) for (const z of [.15, .3]) stroke(c, [q[0] - k * .26, q[1] - k * z], [q[0] + k * .26, q[1] - k * z], '#9a7c40', k * .04);
    oval(c, [q[0], q[1] - k * .06], k * .06, k * .05, '#2e241a');
  }
}

function coop(c, p, k, phase, frozen, lod, seed) {
  const w = k * .6, h = k * .55;
  poly(c, [[p[0] - w, p[1]], [p[0] - w, p[1] - h], [p[0] + w, p[1] - h - k * .1], [p[0] + w, p[1] - k * .1]], '#7b6243');
  poly(c, [[p[0] - w * 1.15, p[1] - h], [p[0], p[1] - h - k * .55], [p[0] + w * 1.15, p[1] - h - k * .1]], frozen ? '#e5ebee' : '#b39356');
  poly(c, [[p[0] - k * .12, p[1]], [p[0] - k * .12, p[1] - k * .25], [p[0] + k * .12, p[1] - k * .27], [p[0] + k * .12, p[1] - k * .02]], '#2e241a');
  if (frozen || lod > 0) return;
  for (let i = 0; i < 3; i++) {
    const q = [p[0] + (hash(seed, i, 931) - .2) * k * 1.6, p[1] + hash(seed, i, 932) * k * .5 + k * .1];
    const col = i === 1 ? '#8a5a35' : '#e8e0cc';
    oval(c, q, k * .16, k * .11, col);
    oval(c, [q[0] + k * .13, q[1] - k * .1], k * .06, k * .06, col);
    oval(c, [q[0] + k * .15, q[1] - k * .17], k * .03, k * .03, '#b0332a');
  }
}

function sty(c, p, k, phase, frozen, lod, seed) {
  const w = k * .85;
  const corners = [[p[0] - w, p[1]], [p[0], p[1] - w * .5], [p[0] + w, p[1]], [p[0], p[1] + w * .5]];
  poly(c, corners, frozen ? '#d6dcdc' : '#6a5038');
  // Thatched shelter at the back corner, wattle hurdles round the pen.
  const back = corners[1];
  poly(c, [[back[0] - k * .45, back[1] + k * .1], [back[0] - k * .35, back[1] - k * .45], [back[0] + k * .35, back[1] - k * .5], [back[0] + k * .45, back[1] + k * .05]], frozen ? '#e5ebee' : '#a88c52');
  if (!frozen && lod === 0) {
    oval(c, [p[0] + k * .1, p[1] + k * .05], k * .35, k * .2, '#d9a49a');
    oval(c, [p[0] + k * .42, p[1] - k * .02], k * .14, k * .12, '#d09488');
  }
  for (let i = 0; i < 4; i++) {
    const a = corners[i], b = corners[(i + 1) % 4];
    if (i === 0) continue; // the open back edge sits behind the shelter
    stroke(c, up(a, k * .3), up(b, k * .3), '#7d6343', k * .14);
    for (let t = 0; t <= 1.001; t += .25) { const q = mix(a, b, t); stroke(c, q, up(q, k * .42), '#4e3c2a', k * .06); }
  }
}

function midden(c, p, k, phase, frozen) {
  poly(c, [[p[0] - k * .7, p[1]], [p[0] - k * .3, p[1] - k * .45], [p[0] + k * .2, p[1] - k * .55], [p[0] + k * .7, p[1] - k * .1], [p[0] + k * .5, p[1] + k * .12]], frozen ? '#dfe5e6' : '#4d3a28');
  if (!frozen) for (let i = 0; i < 5; i++) stroke(c, [p[0] + (i - 2) * k * .22, p[1] - k * .25], [p[0] + (i - 2) * k * .22 + k * .18, p[1] - k * .38], '#b59a5b', k * .05);
  stroke(c, [p[0] + k * .5, p[1]], [p[0] + k * .2, p[1] - k * 1.1], '#6b5236', k * .07);
}

function butt(c, p, k, phase, frozen) {
  const w = k * .3, h = k * .7;
  poly(c, [[p[0] - w, p[1]], [p[0] - w * 1.08, p[1] - h * .5], [p[0] - w, p[1] - h], [p[0] + w, p[1] - h], [p[0] + w * 1.08, p[1] - h * .5], [p[0] + w, p[1]]], '#76583a');
  for (const t of [.25, .75]) stroke(c, [p[0] - w * 1.06, p[1] - h * t], [p[0] + w * 1.06, p[1] - h * t], '#3b3126', k * .06);
  oval(c, [p[0], p[1] - h], w, w * .42, frozen ? '#e6edf0' : '#566e72');
}

const PAINT = {tree, skeps, coop, sty, midden, butt};
function featureHeight(kind, k) { return kind === 'tree' ? k * 4.2 : kind === 'skeps' ? k * 1.4 : k * 1.6; }

// --- Fence ----------------------------------------------------------------
// Split rails between posts with pales at close range, a gate with a brace.
function fence(c, a, b, frozen, lod, k) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (length < .01) return;
  const h = k * .95, posts = Math.max(1, Math.round(length / k));
  c.lineCap = 'round';
  stroke(c, [a[0] + k * .3, a[1] + k * .15], [b[0] + k * .3, b[1] + k * .15], '#1c271c30', k * .25);
  if (lod === 0) {
    const pales = Math.max(2, Math.round(length / (k * .3)));
    for (let i = 0; i <= pales; i++) {
      const q = mix(a, b, i / pales);
      stroke(c, up(q, k * .05), up(q, h * (.86 + (i % 3) * .05)), i % 2 ? '#8a7150' : '#7b6345', k * .07);
    }
  }
  for (const z of [.35, .78]) stroke(c, up(a, h * z), up(b, h * z), '#6f5639', k * (lod === 0 ? .08 : .14));
  for (let i = 0; i <= posts; i++) { const q = mix(a, b, i / posts); stroke(c, q, up(q, h * 1.08), '#4b3a29', k * .12); }
  if (frozen) stroke(c, up(a, h * .8), up(b, h * .8), '#eef3f4', k * .07);
}
function gate(c, a, b, frozen, k) {
  const h = k * 1;
  for (const p of [a, b]) stroke(c, p, up(p, h * 1.2), '#3f3123', k * .16);
  for (const z of [.3, .8]) stroke(c, up(a, h * z), up(b, h * z), '#9a7b52', k * .1);
  stroke(c, up(a, h * .3), up(b, h * .8), '#7a5d3c', k * .08);
  if (frozen) stroke(c, up(a, h * .82), up(b, h * .82), '#eef3f4', k * .06);
}

// Fence runs along each side except where it meets the house wall. The
// first gate from `gates` that lands on a fenced stretch is kept.
function fenceRuns(garden, house) {
  const runs = [];
  for (const [edge, {a, b, out, cells}] of polyEdges(fieldPoly(garden)).entries()) {
    const n = Math.max(1, cells);
    let start = -1;
    for (let i = 0; i <= n; i++) {
      let open = i < n;
      if (open) {
        const t = (i + .5) / n;
        const u = a[0] + (b[0] - a[0]) * t + out[0] * CELL * .5, v = a[1] + (b[1] - a[1]) * t + out[1] * CELL * .5;
        open = !fieldContains(house, u, v);
      }
      if (open) { if (start < 0) start = i; continue; }
      if (start >= 0) runs.push({edge, a: mix(a, b, start / n), b: mix(a, b, i / n), t0: start / n, t1: i / n});
      start = -1;
    }
  }
  return runs;
}

export function makeGardenArt(garden, house, {frozen, lod, phase, gates = [], seed = 1}) {
  const k = unit();
  const layout = gardenLayout(garden, house, seed);
  const res = [3.2, .91, .55][lod] ?? .55;
  const corners = fieldPoly(garden).map(p => project(...p));
  const xs = corners.map(p => p[0]), ys = corners.map(p => p[1]);
  const ground = structureSurface([Math.min(...xs) - 2, Math.min(...ys) - k * 3, Math.max(...xs) + 2, Math.max(...ys) + 2], c => {
    paintBeds(c, layout, phase, frozen, lod, seed);
  }, res);
  const pieces = [];
  if (lod < 2) for (const {kind, cell} of layout.features) {
    const p = centre(...cell), height = featureHeight(kind, k);
    const surface = structureSurface([p[0] - k * 2, p[1] - height, p[0] + k * 2, p[1] + k * .8],
      c => PAINT[kind](c, p, k, phase, frozen, lod, seed + cell[0] * 31 + cell[1] * 17), res);
    const at = [cell[0] + CELL / 2, cell[1] + CELL / 2];
    pieces.push({surface, a: at, b: at});
  }
  const runs = fenceRuns(garden, house);
  // One gate, on a road-facing stretch if there is one, otherwise the longest.
  let opening = null;
  for (const g of gates) {
    const run = runs.find(r => r.edge === g.edge && g.t > r.t0 + .05 && g.t < r.t1 - .05);
    if (run) { opening = {run, t: (g.t - run.t0) / (run.t1 - run.t0)}; break; }
  }
  if (!opening && runs.length) {
    const run = runs.reduce((best, r) => Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]) > Math.hypot(best.b[0] - best.a[0], best.b[1] - best.a[1]) ? r : best);
    opening = {run, t: .5};
  }
  for (const run of runs) {
    const tiles = Math.hypot(run.b[0] - run.a[0], run.b[1] - run.a[1]);
    const count = Math.max(1, Math.round(tiles / (CELL * 3)));
    for (let j = 0; j < count; j++) {
      const ua = mix(run.a, run.b, j / count), ub = mix(run.a, run.b, (j + 1) / count);
      const pa = project(...ua), pb = project(...ub);
      let gap = null;
      if (opening?.run === run) {
        const half = Math.min(.45, CELL * .6 / Math.max(tiles, 1e-6));
        const s = (opening.t - half) * count - j, e = (opening.t + half) * count - j;
        if (e > 0 && s < 1) gap = [Math.max(0, s), Math.min(1, e)];
      }
      const bounds = [Math.min(pa[0], pb[0]) - k, Math.min(pa[1], pb[1]) - k * 1.6, Math.max(pa[0], pb[0]) + k, Math.max(pa[1], pb[1]) + k * .6];
      const surface = structureSurface(bounds, c => {
        if (!gap) { fence(c, pa, pb, frozen, lod, k); return; }
        if (gap[0] > 0) fence(c, pa, mix(pa, pb, gap[0]), frozen, lod, k);
        gate(c, mix(pa, pb, gap[0]), mix(pa, pb, gap[1]), frozen, k);
        if (gap[1] < 1) fence(c, mix(pa, pb, gap[1]), pb, frozen, lod, k);
      }, res);
      pieces.push({surface, a: ua, b: ub});
    }
  }
  return {ground, pieces};
}
