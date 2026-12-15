import { hash } from '../math.js';
import { PLACEMENT_CELL_SIZE, project } from '../world/grid.js';
import { entranceEdge } from '../systems/BuildingManager.js';
import { isChurch } from './building-scale.js';

// Step 4: lived-in surroundings. Small yard props that suit each building,
// a kitchen bed beside farmhouses and hovels, and trodden earth under them.
// Everything sits inside the building's own footprint, in the strip between
// the walls and the plot edge, and never on the entrance or water-facing edge.
// The market hall is deliberately left bare.

const INWARD = [[0, 1], [-1, 0], [0, -1], [1, 0]];
// Edges 1 and 2 face the viewer; props there stand in front of the walls.
const FRONT = new Set([1, 2]);
// Painters that already draw their own work yards. Props here are tucked
// behind existing artwork rather than painted over it.
const OWN_YARD = new Set(['sawyer-yard', 'mason', 'blacksmith', 'bloomery', 'potters-workshop',
  'builders-workshop', 'fishery', 'water-mill', 'windmill']);
const NONE = new Set(['trade-house', 'market-stall', 'fish-pond', 'cow-pasture', 'sheep-pasture', 'horse-pasture']);

const KITS = {
  farmhouse: ['garden', 'woodpile', 'block'],
  'small-farmhouse': ['garden', 'woodpile', 'butt'],
  'hunters-lodge': ['hide', 'woodpile'],
  school: ['woodpile'],
  tavern: ['barrels', 'crates', 'barrels'],
  storehouse: ['crates', 'sacks', 'barrels'],
  'small-storehouse': ['crates', 'sacks'],
  'salt-house': ['sacks', 'barrels'],
  malthouse: ['sacks', 'barrels'],
  'brew-house': ['barrels', 'sacks', 'barrels'],
  bakery: ['woodpile', 'sacks'],
  barn: ['hay', 'hay'],
  granary: ['sacks', 'hay'],
  'small-granary': ['sacks'],
  'water-mill': ['sacks', 'sacks'],
  windmill: ['sacks'],
  blacksmith: ['coal', 'anvil'],
  bloomery: ['coal', 'stones'],
  mason: ['stones', 'stones'],
  'sawyer-yard': ['logs'],
  'builders-workshop': ['logs', 'stones'],
  'potters-workshop': ['pots', 'woodpile'],
  fishery: ['nets', 'baskets'],
};
function kitFor(type) {
  if (NONE.has(type) || isChurch(type)) return null;
  if (type.startsWith('hovel-')) return ['garden', 'woodpile', 'butt'];
  return KITS[type] ?? ['crates', 'barrels'];
}

function oval(c, x, y, rx, ry, color, alpha = 1) {
  c.globalAlpha = alpha; c.beginPath(); c.ellipse(x, y, Math.max(.01, rx), Math.max(.01, ry), 0, 0, Math.PI * 2);
  c.fillStyle = color; c.fill(); c.globalAlpha = 1;
}
function poly(c, points, color, alpha = 1) {
  c.globalAlpha = alpha; c.beginPath(); points.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p));
  c.closePath(); c.fillStyle = color; c.fill(); c.globalAlpha = 1;
}
function stroke(c, points, color, width, alpha = 1) {
  c.globalAlpha = alpha; c.beginPath(); points.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p));
  c.lineCap = 'round'; c.strokeStyle = color; c.lineWidth = width; c.stroke(); c.globalAlpha = 1;
}
const shadow = (c, x, y, w) => oval(c, x + w * .35, y + w * .12, w, w * .4, '#1c2018', .28);

function barrel(c, x, y, k, frozen) {
  const w = k * .42, h = k * .95;
  shadow(c, x, y, w * 1.2);
  poly(c, [[x - w, y], [x - w * 1.08, y - h * .5], [x - w, y - h], [x + w, y - h], [x + w * 1.08, y - h * .5], [x + w, y]], '#7a5a3a');
  poly(c, [[x + w * .2, y], [x + w * .2, y - h], [x + w, y - h], [x + w * 1.08, y - h * .5], [x + w, y]], '#5d4430');
  for (const t of [.22, .78]) stroke(c, [[x - w * 1.05, y - h * t], [x + w * 1.05, y - h * t]], '#3b3126', k * .09);
  oval(c, x, y - h, w, w * .45, frozen ? '#e4ebee' : '#9b7a52');
}

function crate(c, x, y, k, frozen, lift = 0) {
  const s = k * .5, h = k * .62;
  y -= lift;
  if (!lift) shadow(c, x, y, s * 1.3);
  poly(c, [[x - s, y - s * .5], [x, y], [x, y - h], [x - s, y - s * .5 - h]], '#9a7a50');
  poly(c, [[x, y], [x + s, y - s * .5], [x + s, y - s * .5 - h], [x, y - h]], '#76603f');
  poly(c, [[x - s, y - s * .5 - h], [x, y - h], [x + s, y - s * .5 - h], [x, y - s - h]], frozen ? '#e4ebee' : '#b4936a');
  stroke(c, [[x - s, y - s * .5 - h * .5], [x, y - h * .5], [x + s, y - s * .5 - h * .5]], '#5a4630', k * .06, .8);
}

function sack(c, x, y, k, i) {
  const w = k * (.36 + i * .03);
  oval(c, x, y - w * .8, w, w * .95, '#bfa982');
  oval(c, x + w * .35, y - w * .7, w * .55, w * .8, '#9d8a66', .7);
  stroke(c, [[x - w * .2, y - w * 1.7], [x + w * .2, y - w * 1.75]], '#6b5a40', k * .08);
}

function woodpile(c, x, y, k, dir, frozen, lod) {
  const len = k * .95, [dx, dy] = dir;
  shadow(c, x, y, len * 1.1);
  const rows = lod === 0 ? 3 : 2;
  for (let row = 0; row < rows; row++) {
    const logs = 4 - row;
    for (let i = 0; i < logs; i++) {
      const off = (i - (logs - 1) / 2) * k * .26;
      const bx = x - dy * off * .9 + dx * row * k * .02, by = y - row * k * .22 + dx * off * .35;
      stroke(c, [[bx - dx * len, by - dy * len], [bx + dx * len, by + dy * len]], '#6b5137', k * .24);
      if (lod === 0) oval(c, bx + dx * len, by + dy * len, k * .12, k * .11, '#c4a070');
    }
  }
  if (frozen) stroke(c, [[x - dx * len, y - dy * len - rows * k * .22], [x + dx * len, y + dy * len - rows * k * .22]], '#eef2f3', k * .2);
}

function logs(c, x, y, k, dir, frozen) {
  const len = k * 1.9, [dx, dy] = dir;
  shadow(c, x, y, len);
  for (let i = 0; i < 3; i++) {
    const off = (i - 1) * k * .32, by = y - (i === 1 ? k * .26 : 0);
    const bx = x - dy * off;
    stroke(c, [[bx - dx * len, by - dy * len + off * .3], [bx + dx * len, by + dy * len + off * .3]], '#5f4a33', k * .34);
    oval(c, bx + dx * len, by + dy * len + off * .3, k * .17, k * .16, '#c7a575');
  }
  if (frozen) stroke(c, [[x - dx * len, y - dy * len - k * .42], [x + dx * len, y + dy * len - k * .42]], '#eef2f3', k * .2);
}

function hay(c, x, y, k, frozen, lod, seed) {
  const w = k * .85, h = k * 1.25;
  shadow(c, x, y, w * 1.25);
  poly(c, [[x - w, y], [x - w * .95, y - h * .55], [x - w * .45, y - h * .95], [x, y - h], [x + w * .5, y - h * .9],
    [x + w * .95, y - h * .5], [x + w, y]], frozen ? '#c9cfc8' : '#c4a458');
  poly(c, [[x + w * .1, y], [x + w * .25, y - h * .95], [x + w * .5, y - h * .9], [x + w * .95, y - h * .5], [x + w, y]],
    frozen ? '#aab2ad' : '#a2863f');
  if (frozen) poly(c, [[x - w * .8, y - h * .62], [x - w * .45, y - h * .95], [x, y - h], [x + w * .5, y - h * .9], [x + w * .8, y - h * .6]], '#eef2f3');
  else if (lod === 0) for (let i = 0; i < 9; i++) {
    const t = hash(seed, i, 721) - .5, s = hash(seed, i, 722);
    stroke(c, [[x + t * w * 1.6, y - s * h * .8], [x + t * w * 1.6 + k * .06, y - s * h * .8 - k * .3]], '#e0c77e', k * .05, .8);
  }
}

function coal(c, x, y, k, frozen) {
  const w = k * .8;
  shadow(c, x, y, w);
  poly(c, [[x - w, y], [x - w * .5, y - k * .45], [x, y - k * .6], [x + w * .6, y - k * .38], [x + w, y]], '#2f2c29');
  for (let i = 0; i < 5; i++) oval(c, x - w * .6 + i * w * .3, y - k * (.1 + (i % 2) * .2), k * .07, k * .05, '#5b5650');
  if (frozen) poly(c, [[x - w * .45, y - k * .44], [x, y - k * .6], [x + w * .5, y - k * .4], [x, y - k * .48]], '#e4ebee');
}

function anvil(c, x, y, k) {
  shadow(c, x, y, k * .55);
  poly(c, [[x - k * .25, y], [x - k * .3, y - k * .5], [x + k * .3, y - k * .5], [x + k * .25, y]], '#6b5137');
  oval(c, x, y - k * .5, k * .3, k * .12, '#8d6c47');
  poly(c, [[x - k * .45, y - k * .58], [x + k * .25, y - k * .58], [x + k * .45, y - k * .7], [x - k * .3, y - k * .74]], '#3a3a3b');
  stroke(c, [[x - k * .45, y - k * .74], [x + k * .4, y - k * .74]], '#6d6d6e', k * .07);
}

function stones(c, x, y, k, frozen, seed) {
  shadow(c, x, y, k * .9);
  for (let i = 0; i < 3; i++) {
    const ox = (i - 1) * k * .45, oy = (i % 2) * k * .12, s = k * (.28 + hash(seed, i, 731) * .1);
    const bx = x + ox, by = y + oy, h = s * .8;
    poly(c, [[bx - s, by - s * .5], [bx, by], [bx, by - h], [bx - s, by - s * .5 - h]], '#a39d8c');
    poly(c, [[bx, by], [bx + s, by - s * .5], [bx + s, by - s * .5 - h], [bx, by - h]], '#837e70');
    poly(c, [[bx - s, by - s * .5 - h], [bx, by - h], [bx + s, by - s * .5 - h], [bx, by - s - h]], frozen ? '#e4ebee' : '#bdb7a5');
  }
}

function pots(c, x, y, k, frozen) {
  shadow(c, x, y, k * .8);
  for (let i = 0; i < 4; i++) {
    const px = x + (i - 1.5) * k * .32, py = y + (i % 2) * k * .1, w = k * .17;
    oval(c, px, py - w * 1.1, w, w * 1.1, '#a2603e');
    oval(c, px + w * .3, py - w * 1.1, w * .5, w, '#7e4a30', .7);
    oval(c, px, py - w * 2.1, w * .6, w * .25, frozen ? '#e4ebee' : '#4a2d20');
  }
}

function nets(c, x, y, k, dir, frozen) {
  const [dx, dy] = dir, len = k * .95, h = k * 1.05;
  const a = [x - dx * len, y - dy * len], b = [x + dx * len, y + dy * len];
  shadow(c, x, y, len);
  for (const p of [a, b]) stroke(c, [p, [p[0], p[1] - h]], '#5a4630', k * .1);
  stroke(c, [[a[0], a[1] - h], [b[0], b[1] - h]], '#6b5137', k * .08);
  for (let i = 0; i <= 6; i++) {
    const t = i / 6, top = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - h];
    const sag = Math.sin(t * Math.PI) * k * .18;
    stroke(c, [top, [top[0], top[1] + h * .7 + sag]], frozen ? '#c8cfcf' : '#6f6a55', k * .04, .85);
  }
  for (const f of [.3, .55]) {
    const pts = [];
    for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - h + h * f + Math.sin(t * Math.PI) * k * .14]); }
    stroke(c, pts, frozen ? '#c8cfcf' : '#6f6a55', k * .04, .85);
  }
}

function baskets(c, x, y, k, frozen) {
  shadow(c, x, y, k * .7);
  for (let i = 0; i < 2; i++) {
    const px = x + (i - .5) * k * .5, w = k * .26;
    poly(c, [[px - w, py(y, i, k) - w * 1.1], [px + w, py(y, i, k) - w * 1.1], [px + w * .8, py(y, i, k)], [px - w * .8, py(y, i, k)]], '#9a7b4b');
    oval(c, px, py(y, i, k) - w * 1.1, w, w * .35, frozen ? '#e4ebee' : '#5f6f73');
    stroke(c, [[px - w * .9, py(y, i, k) - w * .55], [px + w * .9, py(y, i, k) - w * .55]], '#73592f', k * .05);
  }
}
const py = (y, i, k) => y + (i % 2) * k * .12;

function hide(c, x, y, k, frozen) {
  const w = k * .55, h = k * 1.05;
  shadow(c, x, y, w * 1.2);
  stroke(c, [[x - w, y], [x - w, y - h]], '#5a4630', k * .09);
  stroke(c, [[x + w, y - w * .2], [x + w, y - h - w * .2]], '#5a4630', k * .09);
  poly(c, [[x - w * .8, y - h * .3], [x - w * .85, y - h * .9], [x, y - h * 1.02], [x + w * .82, y - h * .98 - w * .1],
    [x + w * .78, y - h * .35 - w * .2], [x, y - h * .2]], frozen ? '#d6dad6' : '#a07c58');
  stroke(c, [[x - w, y - h], [x + w, y - h - w * .2]], '#5a4630', k * .07);
}

// Flat kitchen bed along one wall, edged with a low wattle hurdle.
function garden(c, quad, k, frozen, lod, seed) {
  const [p0, p1, p2, p3] = quad; // p0-p1 along the plot edge, p3-p2 along the wall
  poly(c, quad, frozen ? '#d8dfe0' : '#5d4632');
  const at = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const rows = 3;
  for (let r = 0; r < rows; r++) {
    const f = (r + .6) / (rows + .2);
    const a = at(p0, p3, f), b = at(p1, p2, f);
    stroke(c, [a, b], frozen ? '#b9c3c4' : '#4a3727', k * .1, .8);
    if (frozen || lod > 0) continue;
    for (let i = 0; i < 9; i++) {
      const t = (i + .5) / 9 + (hash(seed, r * 9 + i, 741) - .5) * .05;
      const [x, y] = at(a, b, t), s = k * (.1 + hash(seed, r * 9 + i, 742) * .08);
      oval(c, x, y - s * .5, s * 1.2, s, r === 1 ? '#7d9a4a' : '#5b8a3e');
    }
  }
  // Wattle hurdle on the outer side, low enough not to hide the bed.
  const fenceH = k * .3, posts = 6;
  for (let i = 0; i <= posts; i++) {
    const p = at(p0, p1, i / posts);
    stroke(c, [p, [p[0], p[1] - fenceH * 1.2]], '#5a4630', k * .07);
  }
  for (const f of [.45, .85]) stroke(c, [[p0[0], p0[1] - fenceH * f], [p1[0], p1[1] - fenceH * f]], frozen ? '#c8cfcf' : '#8a6d47', k * .08);
}

function layerFor(surface) {
  const {canvas, left, top, width, height} = surface;
  const layer = document.createElement('canvas');
  layer.width = canvas.width; layer.height = canvas.height;
  const c = layer.getContext('2d');
  const sx = canvas.width / width, sy = canvas.height / height;
  c.setTransform(sx, 0, 0, sy, -left * sx, -top * sy);
  return {layer, c};
}

export function addBuildingYard(surface, building, seed, frozen, lod) {
  if (lod >= 2) return surface;
  const {type, u1, v1, waterEdge} = building;
  const kit = kitFor(type);
  if (!kit) return surface;
  const entrance = entranceEdge(building);
  const edges = [1, 2, 0, 3].filter(e => e !== entrance && e !== waterEdge);
  if (!edges.length) return surface;
  const corners = [[0, 0], [u1, 0], [u1, v1], [0, v1]];
  const span = e => e % 2 ? u1 : v1;
  const strip = e => span(e) * .13;
  const model = (e, t, d) => {
    const a = corners[e], b = corners[(e + 1) & 3], n = INWARD[e];
    return [a[0] + (b[0] - a[0]) * t + n[0] * d, a[1] + (b[1] - a[1]) * t + n[1] * d];
  };
  const screen = (e, t, d) => project(...model(e, t, d));
  const origin = project(0, 0);
  const px = r => Math.hypot(project(r, 0)[0] - origin[0], project(r, 0)[1] - origin[1]);

  // The kitchen bed takes a whole edge of its own; other props share the rest.
  let gardenEdge = null;
  const items = [];
  const props = kit.filter(kind => kind !== 'garden');
  if (kit.includes('garden') && edges.length > 1) gardenEdge = edges[0];
  const propEdges = edges.filter(e => e !== gardenEdge);
  props.forEach((kind, i) => items.push({kind, edge: propEdges[i % propEdges.length]}));
  const perEdge = new Map();
  for (const item of items) perEdge.set(item.edge, (perEdge.get(item.edge) ?? 0) + 1);
  const placed = new Map();
  const under = layerFor(surface), over = layerFor(surface);
  const draws = [];
  for (const [i, item] of items.entries()) {
    const {kind, edge} = item, count = perEdge.get(edge), slot = placed.get(edge) ?? 0;
    placed.set(edge, slot + 1);
    // Spread props along the middle of the edge, clear of the corner planting.
    // Back edges are mostly hidden by the building, so props there sit
    // towards the corner that stays in view.
    const spread = count === 1 ? .5 : slot / (count - 1);
    const t = (edge === 0 ? .66 + .14 * spread : edge === 3 ? .2 + .14 * spread : .26 + .48 * spread)
      + (hash(seed, i, 751) - .5) * .06;
    const r = Math.min(strip(edge) * .42, PLACEMENT_CELL_SIZE * .45);
    const d = strip(edge) * .5;
    const [x, y] = screen(edge, t, d);
    const a = screen(edge, 0, d), b = screen(edge, 1, d), len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const dir = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const k = px(r) * 1.9;
    const target = FRONT.has(edge) && !OWN_YARD.has(type) ? over : under;
    // Trodden earth where the yard work happens.
    for (let j = 0; j < 4; j++) {
      const ox = (hash(seed, i * 7 + j, 752) - .5) * k * 1.6, oy = (hash(seed, i * 7 + j, 753) - .5) * k * .5;
      oval(under.c, x + ox, y + oy, k * (.7 + hash(seed, i * 7 + j, 754) * .5), k * .32, frozen ? '#b8bfbd' : '#76654a', .32);
    }
    draws.push({y, target, paint: () => {
      const c = target.c;
      switch (kind) {
        case 'woodpile': woodpile(c, x, y, k, dir, frozen, lod); break;
        case 'logs': logs(c, x, y, k, dir, frozen); break;
        case 'block': oval(c, x, y - k * .3, k * .26, k * .1, '#a88a5e'); poly(c, [[x - k * .26, y - k * .3], [x + k * .26, y - k * .3], [x + k * .26, y], [x - k * .26, y]], '#6e5338');
          oval(c, x, y - k * .3, k * .26, k * .1, frozen ? '#e4ebee' : '#a88a5e'); stroke(c, [[x - k * .05, y - k * .32], [x + k * .2, y - k * .72]], '#5a4630', k * .06); break;
        case 'butt': barrel(c, x, y, k * .9, frozen); break;
        case 'barrels': barrel(c, x - dir[0] * k * .35, y - dir[1] * k * .35, k, frozen); barrel(c, x + dir[0] * k * .4, y + dir[1] * k * .4 + k * .05, k, frozen); break;
        case 'crates': crate(c, x, y, k, frozen); if (lod === 0) crate(c, x + k * .1, y, k * .85, frozen, k * .62); crate(c, x + dir[0] * k * .75, y + dir[1] * k * .75 + k * .08, k * .9, frozen); break;
        case 'sacks': for (let s = 0; s < 3; s++) sack(c, x + (s - 1) * dir[0] * k * .45, y + (s - 1) * dir[1] * k * .45 + (s % 2) * k * .08, k, s); break;
        case 'hay': hay(c, x, y, k, frozen, lod, seed + i); break;
        case 'coal': coal(c, x, y, k, frozen); break;
        case 'anvil': anvil(c, x, y, k); break;
        case 'stones': stones(c, x, y, k, frozen, seed + i); break;
        case 'pots': pots(c, x, y, k, frozen); break;
        case 'nets': nets(c, x, y, k, dir, frozen); break;
        case 'baskets': baskets(c, x, y, k, frozen); break;
        case 'hide': hide(c, x, y, k, frozen); break;
      }
    }});
  }
  if (gardenEdge !== null) {
    const s = strip(gardenEdge);
    const quad = [screen(gardenEdge, .24, s * .12), screen(gardenEdge, .76, s * .12),
      screen(gardenEdge, .76, s * .92), screen(gardenEdge, .24, s * .92)];
    const k = px(Math.min(s * .42, PLACEMENT_CELL_SIZE * .45)) * 1.9;
    garden(under.c, quad, k, frozen, lod, seed);
  }
  draws.sort((a, b) => a.y - b.y);
  for (const draw of draws) draw.paint();
  const {context: c} = surface;
  c.save();
  try {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'destination-over';
    c.drawImage(under.layer, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.drawImage(over.layer, 0, 0);
  } finally { c.restore(); }
  return surface;
}
