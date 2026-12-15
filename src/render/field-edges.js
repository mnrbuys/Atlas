import { clamp, hash, mix } from '../math.js';
import { PLACEMENT_CELL_SIZE, project } from '../world/grid.js';

// Step 5: weathered, irregular field margins. Grass and weeds creep in from
// every side by a varying amount, crops and furrows thin out towards the
// edge, the plough's turning ground at the ends of the furrows is trampled
// smooth, and the odd stone or field flower sits in the margin. All of it is
// painted inside the plot outline onto pixels the field already covers, so
// the footprint, hedges and gates are unchanged.

const GRASS = {
  summer: ['#5d7142', '#4b6038', '#768a50'],
  autumn: ['#77744a', '#5f5f3c', '#948a5a'],
  winter: ['#d5dee0', '#b9c5c7', '#eef3f4'],
  spring: ['#5f7a44', '#4a6436', '#7c9654'],
};
const FLOWERS = ['#b8443a', '#d9cf8a', '#e8e1cf', '#8f86b8'];

// Smooth 1D value noise along an edge, keyed to distance so neighbouring
// edges and fields do not repeat the same pattern.
function noise(seed, d, scale, salt) {
  const x = d / scale, i = Math.floor(x), t = x - i, s = t * t * (3 - 2 * t);
  return mix(hash(seed, i, salt), hash(seed, i + 1, salt), s);
}

function outline(field) {
  if (field.poly?.length >= 3) return field.poly;
  const {u0, v0, u1, v1} = field;
  return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
}

export function paintFieldEdges(ctx, field, {frozen, season, lod, soil, stage}) {
  if (lod >= 2) return;
  const shape = outline(field);
  const n = shape.length, seed = (field.id ?? 0) * 13 + 7;
  const tone = frozen ? GRASS.winter : GRASS[season] ?? GRASS.summer;
  const margin = PLACEMENT_CELL_SIZE / 2;
  // Signed area tells us which side of each edge is inside.
  let area = 0;
  for (let i = 0; i < n; i++) {
    const [a, b] = [shape[i], shape[(i + 1) % n]];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const inward = area > 0 ? 1 : -1;
  const alongU = field.u1 - field.u0 >= field.v1 - field.v0;
  const worked = stage === 'Plowed' || stage === 'Sown' || stage === 'Stubble';
  const crop = stage === 'Growing' || stage === 'Ripe';
  const step = lod === 0 ? .018 : .045;
  const verge = new Path2D(), headland = new Path2D();
  const tufts = [], flecks = [];
  let travelled = 0;
  for (let e = 0; e < n; e++) {
    const a = shape[e], b = shape[(e + 1) % n];
    const du = b[0] - a[0], dv = b[1] - a[1], length = Math.hypot(du, dv);
    if (!length) continue;
    const tu = du / length, tv = dv / length;
    const nu = -tv * inward, nv = tu * inward;
    const count = Math.max(2, Math.ceil(length / step));
    const outer = [], inner = [];
    for (let k = 0; k <= count; k++) {
      const t = k / count, d = travelled + length * t;
      // Corners are where the plough turns least, so grass reaches a little further in.
      const corner = Math.max(0, 1 - Math.min(t, 1 - t) * length / (margin * 3));
      // A thin, uneven margin: typically about a third of the half-cell
      // boundary strip, never more than three quarters of it.
      const reach = margin * (.12 + noise(seed, d, .55, 801) * .3 + noise(seed, d, .13, 802) * .12 + corner * .2);
      const u = a[0] + du * t, v = a[1] + dv * t;
      outer.push(project(u - nu * .01, v - nv * .01));
      inner.push(project(u + nu * reach, v + nv * reach));
      if (lod === 0 && hash(seed, k + e * 997, 803) < .32) {
        const into = reach * (.4 + hash(seed, k + e * 997, 804) * .7);
        tufts.push([...project(u + nu * into, v + nv * into), hash(seed, k + e * 997, 805)]);
      }
    }
    verge.moveTo(...outer[0]);
    for (const p of outer.slice(1)) verge.lineTo(...p);
    for (const p of inner.reverse()) verge.lineTo(...p);
    verge.closePath();
    // The headland: turning ground at the two ends of the furrows.
    const endEdge = alongU ? Math.abs(dv) > Math.abs(du) : Math.abs(du) > Math.abs(dv);
    if (worked && endEdge) {
      const depth = margin * 2.6, wob = [];
      for (let k = 0; k <= count; k++) {
        const t = k / count, d = travelled + length * t;
        const r = depth * (.8 + noise(seed, d, .7, 806) * .4);
        wob.push(project(a[0] + du * t + nu * r, a[1] + dv * t + nv * r));
      }
      headland.moveTo(...project(...a));
      headland.lineTo(...project(...b));
      for (const p of wob.reverse()) headland.lineTo(...p);
      headland.closePath();
    }
    if (lod === 0) {
      // Stones turned up by the plough, and flowers along crop margins,
      // both kept close to the edge.
      const stones = Math.round(length * (worked ? 7 : 3));
      for (let k = 0; k < stones; k++) {
        const t = hash(seed, k + e * 131, 811), into = margin * (.1 + hash(seed, k + e * 131, 812) * 1.1);
        flecks.push({kind: 'stone', at: project(a[0] + du * t + nu * into, a[1] + dv * t + nv * into),
          r: hash(seed, k + e * 131, 813)});
      }
      if (crop && !frozen && season !== 'autumn' && season !== 'winter') {
        const flowers = Math.round(length * 8);
        for (let k = 0; k < flowers; k++) {
          const t = hash(seed, k + e * 173, 821), into = margin * (.25 + hash(seed, k + e * 173, 822) * .5);
          flecks.push({kind: 'flower', at: project(a[0] + du * t + nu * into, a[1] + dv * t + nv * into),
            r: hash(seed, k + e * 173, 823)});
        }
      }
    }
    travelled += length;
  }
  ctx.save();
  if (worked) {
    ctx.globalAlpha = frozen ? .16 : .22;
    ctx.fillStyle = soil?.[1] ?? '#9c7d5c';
    ctx.fill(headland);
  }
  ctx.globalAlpha = lod === 0 ? .88 : .8;
  ctx.fillStyle = tone[0];
  ctx.fill(verge);
  if (lod === 0) {
    ctx.lineCap = 'round';
    for (const [x, y, r] of tufts) {
      const h = .55 + r * .9;
      ctx.globalAlpha = .75;
      ctx.strokeStyle = r > .5 ? tone[2] : tone[1];
      ctx.lineWidth = .28;
      ctx.beginPath();
      ctx.moveTo(x - .25, y); ctx.lineTo(x - .45, y - h);
      ctx.moveTo(x, y); ctx.lineTo(x + .05, y - h * 1.15);
      ctx.moveTo(x + .25, y); ctx.lineTo(x + .5, y - h * .9);
      ctx.stroke();
    }
    for (const {kind, at: [x, y], r} of flecks) {
      if (kind === 'stone') {
        const s = .22 + r * .3;
        ctx.globalAlpha = .9;
        ctx.fillStyle = '#8d877a';
        ctx.beginPath(); ctx.ellipse(x, y, s * 1.3, s * .8, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = frozen ? '#eef3f4' : '#b3ad9c';
        ctx.beginPath(); ctx.ellipse(x - s * .3, y - s * .25, s * .7, s * .4, 0, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.globalAlpha = .9;
        ctx.strokeStyle = tone[1]; ctx.lineWidth = .14;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - .9); ctx.stroke();
        ctx.fillStyle = FLOWERS[Math.floor(r * (r < .55 ? 1 : FLOWERS.length))];
        ctx.beginPath(); ctx.arc(x, y - .95, .26, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  ctx.restore();
}
