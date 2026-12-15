import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { mix, up, poly, line, oval, shadow, layout, roofFace, gabled, door, windowOpening, barrel } from './brewing-art.js';
import { roughBoards, roughWall } from './rough-timber.js';

// Sawyer's yard (5 x 6): a working timber yard of the 11th century.
//   · An open, timber-framed saw-pit shed under thatch: jowled posts on
//     sole plates, knee braces, wall plates and an open gable truss. A log
//     lies on bearers over the pit with the pit saw standing in the cut and
//     the first boards peeling off it.
//   · A plank store: a boarded back wall and open sides under a shingled
//     mono-pitch roof on a proper frame (posts, plates, braces and rafter
//     ends), with sawn boards stacked on stickers to season.
//   · A rough-boarded workroom under thatch.
//   · A stack of felled trunks on skids, held by stakes: barked, tapered
//     logs of uneven girth and length with sapwood, heartwood and rings on
//     the cut ends rather than plain discs.
// Uses the shared wall, roof, shadow and timber painters; door on t = 1.

const BARK = ['#5d4a38', '#665140', '#574636', '#6c5743', '#61503f'];
const BARK_DARK = ['#3f3226', '#463728', '#3b2f24', '#4a3a2b', '#43352a'];
const SAP = ['#cbb08a', '#c4a67c', '#d0b792'], HEART = ['#a8865d', '#9e7b53', '#b08e64'];
const SNOW = '#dfe6e6', FRAME = '#5a4330', FRAME_DARK = '#46352a';
const visible = (i, turn) => { const f = (i + turn) & 3; return f === 1 || f === 2; };
const norm = ([x, y]) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };

// A barked trunk lying from A to B with its centre `z` above the ground.
// The silhouette is offset across the trunk on screen; the visible cut end
// (the end nearer the viewer) shows bark, sapwood, heartwood and rings.
function trunk(k, A, B, r, z, seed) {
  const {c, lod, frozen} = k;
  const axis = norm([B[0] - A[0], B[1] - A[1]]);
  let n = [-axis[1], axis[0]];
  if (n[1] > 0) n = [-n[0], -n[1]];
  const taper = .86 + hash(seed, 1, 701) * .1;
  const near = A[1] > B[1] ? A : B, far = near === A ? B : A;
  const rNear = r, rFar = r * taper;
  const at = (p, rad, side) => up([p[0] + n[0] * rad * side, p[1] + n[1] * rad * side], z);
  const tone = Math.floor(hash(seed, 2, 702) * BARK.length);
  // Body: shaded underside, bark, and a lit upper band.
  poly(c, [at(far, rFar, 1), at(near, rNear, 1), at(near, rNear, -1), at(far, rFar, -1)], frozen ? '#7d776e' : BARK[tone]);
  poly(c, [at(far, rFar * .1, -1), at(near, rNear * .1, -1), at(near, rNear, -1), at(far, rFar, -1)], BARK_DARK[tone]);
  poly(c, [at(far, rFar, 1), at(near, rNear, 1), at(near, rNear * .45, 1), at(far, rFar * .45, 1)], frozen ? SNOW : BARK[(tone + 3) % BARK.length]);
  if (lod < 2 && !frozen) {
    // Bark fissures run along the trunk, broken and slightly wandering.
    for (let i = 0; i < (lod === 0 ? 7 : 3); i++) {
      const side = (hash(seed, i, 703) - .5) * 1.6, f0 = hash(seed, i, 704) * .6, f1 = f0 + .2 + hash(seed, i, 705) * .35;
      const p = mix(far, near, f0), q = mix(far, near, Math.min(.98, f1));
      line(c, at(p, r * side, 1), at(q, r * (side + (hash(seed, i, 706) - .5) * .2), 1), '#2f261d80', .09);
    }
    if (lod === 0 && hash(seed, 3, 707) > .55) {
      const p = mix(far, near, .3 + hash(seed, 4, 708) * .4);
      oval(c, at(p, r * .55, 1), r * .22, r * .14, '#8d9a6a88');
    }
  }
  // Cut end: an ellipse across the trunk, foreshortened along its length.
  const end = up(near, z), angle = Math.atan2(axis[1], axis[0]);
  const rx = rNear * .42, ry = rNear;
  c.beginPath(); c.ellipse(end[0], end[1], rx, ry, angle, 0, Math.PI * 2);
  c.fillStyle = frozen ? '#c9c2b6' : BARK_DARK[tone]; c.fill();
  c.beginPath(); c.ellipse(end[0], end[1], rx * .84, ry * .84, angle, 0, Math.PI * 2);
  c.fillStyle = frozen ? '#e1ddd3' : SAP[Math.floor(hash(seed, 5, 709) * SAP.length)]; c.fill();
  if (lod === 2) return;
  const off = [(hash(seed, 6, 710) - .5) * rx * .3, (hash(seed, 7, 711) - .5) * ry * .3];
  c.beginPath(); c.ellipse(end[0] + off[0], end[1] + off[1], rx * .52, ry * .52, angle, 0, Math.PI * 2);
  c.fillStyle = frozen ? '#d8d2c6' : HEART[Math.floor(hash(seed, 8, 712) * HEART.length)]; c.fill();
  if (lod === 0 && !frozen) {
    for (const f of [.28, .68]) {
      c.beginPath(); c.ellipse(end[0] + off[0] * f, end[1] + off[1] * f, rx * f * .8, ry * f * .8, angle, 0, Math.PI * 2);
      c.strokeStyle = '#7d5d3c55'; c.lineWidth = .05; c.stroke();
    }
    // A drying check from the pith outwards.
    const a = hash(seed, 9, 713) * Math.PI * 2;
    line(c, [end[0] + off[0], end[1] + off[1]], [end[0] + Math.cos(a) * rx * .7, end[1] + Math.sin(a) * ry * .7], '#4f3a2799', .06);
  }
}

// Felled trunks stacked on two skids, three tiers, held by driven stakes.
function logStack(k, [s0, t0, s1, t1], seed) {
  const {c, lod} = k;
  const ground = k.quad(s0, t0, s1, t1);
  shadow(c, mix(ground[0], ground[2], .55), 4.2, 1.2);
  // Two skids across the stack.
  for (const s of [s0 + (s1 - s0) * .22, s0 + (s1 - s0) * .78]) {
    const a = k.point(s, t0 - .01), b = k.point(s, t1 + .01);
    line(c, up(a, .18), up(b, .18), '#4b3a2b', .42);
  }
  // Screen length of one unit of t, to turn a radius into a t spacing.
  const p0 = k.point(s0, t0), q0 = k.point(s0, t0 + .1), perT = Math.hypot(q0[0] - p0[0], q0[1] - p0[1]) / .1;
  const tiers = lod === 2 ? [3, 2] : [4, 3, 2];
  const logs = [];
  const base = .5;
  tiers.forEach((count, tier) => {
    for (let i = 0; i < count; i++) {
      const id = tier * 10 + i, r = base * (.85 + hash(seed, id, 720) * .3);
      const tc = (t0 + t1) / 2 + (i - (count - 1) / 2) * (2 * base * 1.02) / perT;
      const z = .36 + r + tier * base * 1.72;
      const ds0 = (hash(seed, id, 721) - .5) * .05, ds1 = (hash(seed, id, 722) - .5) * .06;
      logs.push({A: k.point(s0 + .02 + ds0, tc), B: k.point(s1 - .02 + ds1, tc), r, z, id});
    }
  });
  // Stakes driven at both sides of the stack: those behind it first.
  const centreY = (ground[0][1] + ground[2][1]) / 2;
  const stakes = lod < 2 ? [t0 - .015, t1 + .015].flatMap(t => [s0 + (s1 - s0) * .22, s0 + (s1 - s0) * .78].map(s => k.point(s, t))) : [];
  const stake = f => line(c, f, up(f, 2.4), '#4e3c2c', .26);
  stakes.filter(f => f[1] < centreY).forEach(stake);
  // Back tiers and rows first; within a tier, those further back first.
  logs.sort((a, b) => (a.z - b.z) * 10 + (a.A[1] + a.B[1]) - (b.A[1] + b.B[1]));
  for (const {A, B, r, z, id} of logs) trunk(k, A, B, r, z, seed + id * 7);
  stakes.filter(f => f[1] >= centreY).forEach(stake);
}

// Boards drying on stickers: layers of sawn planks with thin cross-sticks
// between them, the ends ragged and of slightly different lengths.
function boardStack(k, [s0, t0, s1, t1], layers, seed) {
  const {c, lod, frozen} = k;
  const g = k.quad(s0, t0, s1, t1);
  shadow(c, mix(g[0], g[2], .5), 2.4, .7);
  const thick = .24, gap = .12;
  for (let n = 0; n < layers; n++) {
    const z = .25 + n * (thick + gap);
    const ds = (hash(seed, n, 730) - .5) * .04, dt = (hash(seed, n, 731) - .5) * .03;
    const q = k.quad(s0 + ds, t0 + dt, s1 + ds * .6, t1 + dt * .5).map(p => up(p, z));
    const top = q.map(p => up(p, thick));
    const tone = ['#b39469', '#a78a60', '#bd9e73', '#a08158'][Math.floor(hash(seed, n, 732) * 4)];
    for (let i = 0; i < 4; i++) if (visible(i, k.turn)) {
      const j = (i + 1) & 3, lit = ((i + k.turn) & 3) === 2;
      poly(c, [q[i], q[j], top[j], top[i]], lit ? '#9c7c55' : '#7d6243');
    }
    poly(c, top, frozen && n === layers - 1 ? SNOW : tone);
    if (lod < 2 && !frozen) for (let b = 1; b < 5; b++) line(c, mix(top[0], top[1], b / 5), mix(top[3], top[2], b / 5), '#7a5f4170', .07);
    // Stickers under the next layer.
    if (n < layers - 1 && lod < 2) for (const f of [.15, .5, .85]) {
      const a = up(mix(top[0], top[1], f), 0), b = up(mix(top[3], top[2], f), 0);
      line(c, up(a, gap * .5), up(b, gap * .5), '#5f4a36', .14);
    }
  }
}

// A framed post with a knee brace and a stone pad under it.
function post(k, foot, h, braceTo) {
  const {c, lod, frozen} = k;
  if (lod < 2) oval(c, foot, .38, .16, frozen ? '#c9cbc6' : '#8f8676');
  line(c, foot, up(foot, h), FRAME_DARK, .46);
  if (lod < 2) line(c, [foot[0] + .12, foot[1]], up([foot[0] + .12, foot[1]], h), '#7a5e43', .14);
  if (braceTo && lod < 2) for (const tip of braceTo) line(c, up(foot, h * .66), up(tip, h - .1), FRAME, .2);
}

// The saw-pit shed: open sides, a timber frame on four corner posts and
// two mid posts, a thatched gabled roof with its ridge along t and an open
// truss in each gable. `under` paints the pit and log beneath the roof.
function sawShed(k, [l, t, r, b], h, rise, under) {
  const {c, turn, lod, frozen, seed} = k;
  const g = k.quad(l, t, r, b), e = g.map(p => up(p, h));
  castShadow(c, g, h + rise * .5);
  const midS = [k.point(l, (t + b) / 2), k.point(r, (t + b) / 2)];
  const toward = (p, q) => mix(p, q, .18);
  const posts = [...g.map((foot, i) => ({foot, i})), {foot: midS[0], i: 4}, {foot: midS[1], i: 5}];
  // Posts above the middle of the shed on screen stand behind the pit.
  const middle = (g[0][1] + g[2][1]) / 2;
  const back = posts.filter(p => p.foot[1] < middle - .01), front = posts.filter(p => !back.includes(p));
  const braces = ({foot, i}) => {
    if (i === 4) return [toward(foot, g[0]), toward(foot, g[3])];
    if (i === 5) return [toward(foot, g[1]), toward(foot, g[2])];
    return [toward(foot, g[(i + 1) & 3]), toward(foot, g[(i + 3) & 3])];
  };
  for (const p of back) post(k, p.foot, h, braces(p));
  under();
  for (const p of front.sort((a, b) => a.foot[1] - b.foot[1])) post(k, p.foot, h, braces(p));
  // Wall plates and tie beams.
  for (let i = 0; i < 4; i++) line(c, e[i], e[(i + 1) & 3], i % 2 ? FRAME : FRAME_DARK, .42);
  // Roof with a little overhang all round.
  const ridge = [up(mix(e[0], e[1], .5), rise), up(mix(e[3], e[2], .5), rise)];
  const centre = mix(mix(e[0], e[2], .5), mix(e[1], e[3], .5), .5);
  const over = q => mix(centre, q, 1.1);
  const ro = ridge.map((q, n) => mix(ridge[1 - n], q, 1.06));
  const E = e.map(over);
  // Open gable trusses (seen under the roof), then the roof faces.
  for (const [i, a, bb, rp] of [[0, e[0], e[1], ridge[0]], [2, e[3], e[2], ridge[1]]]) {
    if (!visible(i, turn)) continue;
    poly(c, [a, bb, rp], '#2b241e');
    const m = mix(a, bb, .5);
    line(c, m, rp, FRAME, .3);
    if (lod < 2) {
      line(c, mix(a, rp, .55), mix(bb, rp, .55), FRAME, .22);
      line(c, m, mix(a, rp, .5), FRAME, .18);
      line(c, m, mix(bb, rp, .5), FRAME, .18);
    }
  }
  const faces = [[E[0], E[3], ro[1], ro[0]], [E[1], E[2], ro[1], ro[0]]];
  faces.sort((a, b) => (a[0][1] + a[1][1]) - (b[0][1] + b[1][1]));
  for (const [n, f] of faces.entries()) {
    roofFace(c, f, mix(f[0], f[1], .5)[0] < mix(f[3], f[2], .5)[0], frozen, lod, seed + 50 + n, 'thatch');
    // Thatch thickness at the eaves.
    line(c, f[0], f[1], frozen ? '#c6cfd0' : '#5f4b34', .6);
  }
  line(c, ...ro, frozen ? '#e8eded' : '#b29b6c', .55);
}

// The pit, two bearers, a squared log being sawn along its length, the
// first boards fallen away, and the long pit saw standing in the cut.
function sawPit(k, [l, t, r, b], seed) {
  const {c, lod, frozen} = k;
  const pit = k.quad(l, t, r, b);
  poly(c, pit, frozen ? '#9aa09f' : '#4d3f31');
  if (lod < 2) {
    const inner = k.quad(l + .02, t + .02, r - .02, b - .02);
    poly(c, inner, frozen ? '#7f8584' : '#2e261f');
    // Sawdust heaped in the bottom of the pit.
    if (!frozen) oval(c, mix(inner[0], inner[2], .55), 1.2, .4, '#a58a62aa');
  }
  const mid = (l + r) / 2, z = .7;
  for (const tt of [t + (b - t) * .18, t + (b - t) * .82]) line(c, up(k.point(l - .06, tt), z - .25), up(k.point(r + .06, tt), z - .25), '#4b3a2b', .4);
  // The log, squared on top where the sawyers marked their line.
  const A = k.point(mid, t + .01), B = k.point(mid, b - .01);
  trunk(k, A, B, .55, z + .3, seed + 300);
  if (lod < 2 && !frozen) line(c, up(mix(A, B, .02), z + .85), up(mix(A, B, .98), z + .85), '#cdb48a', .16);
  // Pit saw: a long frame standing upright in the cut.
  const cut = mix(A, B, .58);
  line(c, up(cut, -.9), up(cut, 4.1), '#8a8d8e', .12);
  if (lod < 2) {
    line(c, up([cut[0] - .45, cut[1]], 4.1), up([cut[0] + .45, cut[1]], 4.1), '#5b4331', .22);
    line(c, up([cut[0] - .35, cut[1]], -.9), up([cut[0] + .35, cut[1]], -.9), '#5b4331', .2);
  }
  // Two sawn boards leaning against the near bearer.
  if (lod < 2) for (const f of [.86, .93]) {
    const p = k.point(r + .05, t + (b - t) * f);
    poly(c, [p, [p[0] + .25, p[1] - .1], up([p[0] + .5, p[1] - .2], 2.6), up([p[0] + .25, p[1] - .1], 2.65)], frozen ? '#d4d0c7' : '#b39469');
  }
}

// Plank store: a boarded wall on the high side, open on the others, under
// a shingled mono-pitch roof carried on posts, plates and knee braces.
function plankStore(k, [l, t, r, b], high, low, seed) {
  const {c, turn, lod, frozen} = k;
  const g = k.quad(l, t, r, b), hs = [low, high, high, low], e = g.map((p, i) => up(p, hs[i]));
  castShadow(c, g, high * .7);
  // Boarded high wall (s = r) when it faces the viewer.
  if (visible(1, turn)) roughBoards(c, (s, z) => mix(mix(g[1], g[2], s), mix(e[1], e[2], s), z), {lod, seed: seed + 3, lit: ((1 + turn) & 3) === 2, count: 7});
  // Stacked boards inside.
  boardStack(k, [l + (r - l) * .14, t + (b - t) * .08, r - (r - l) * .12, t + (b - t) * .46], lod === 2 ? 3 : 6, seed + 10);
  boardStack(k, [l + (r - l) * .14, t + (b - t) * .54, r - (r - l) * .12, b - (b - t) * .08], lod === 2 ? 3 : 5, seed + 20);
  // Posts: four corners and two mid posts, with braces under the plates.
  const mids = [k.point(l, (t + b) / 2), k.point(r, (t + b) / 2)];
  const midH = [low, high];
  const feet = [...g.map((foot, i) => ({foot, h: hs[i]})), {foot: mids[0], h: midH[0]}, {foot: mids[1], h: midH[1]}];
  for (const {foot, h} of feet.sort((a, b) => a.foot[1] - b.foot[1])) post(k, foot, h, null);
  if (lod < 2) for (const [a, m, z] of [[g[0], mids[0], low], [g[3], mids[0], low], [g[1], mids[1], high], [g[2], mids[1], high]]) {
    line(c, up(mix(m, a, .02), z * .66), up(mix(m, a, .3), z - .1), FRAME, .18);
  }
  // Plates along both long sides, then the rafters' ends below the low eave.
  line(c, e[0], e[3], FRAME_DARK, .42);
  line(c, e[1], e[2], FRAME_DARK, .42);
  if (lod < 2) for (let n = 0; n <= 6; n++) {
    const q = mix(e[0], e[3], n / 6), dir = norm([e[0][0] - e[1][0], e[0][1] - e[1][1]]);
    line(c, q, [q[0] + dir[0] * .55, q[1] + dir[1] * .55 + .1], FRAME, .2);
  }
  // Shingled roof with an overhang past the low eave.
  const centre = mix(mix(e[0], e[2], .5), mix(e[1], e[3], .5), .5);
  const R = e.map(q => mix(centre, q, 1.09));
  const roof = [R[0], R[1], R[2], R[3]];
  poly(c, roof, frozen ? '#dfe7e8' : '#7c6b55');
  if (!frozen && lod < 2) {
    const rows = lod === 0 ? 9 : 5, cols = lod === 0 ? 10 : 6;
    // Rows run along the eave; each row of shingles is offset from the last.
    for (let n = 1; n <= rows; n++) {
      const a = mix(roof[0], roof[1], n / rows), d = mix(roof[3], roof[2], n / rows);
      line(c, a, d, '#4b3f3290', .12);
      const p0 = mix(roof[0], roof[1], (n - 1) / rows), d0 = mix(roof[3], roof[2], (n - 1) / rows);
      for (let m = 1; m < cols; m++) {
        const f = (m + (n % 2) * .5) / cols;
        if (f >= 1) continue;
        line(c, mix(p0, d0, f), mix(a, d, f), '#55483a70', .08);
      }
      if (lod === 0) for (let m = 0; m < cols; m++) if (hash(seed, n * 31 + m, 740) > .82) {
        const f = (m + .5 + (n % 2) * .5) / cols;
        if (f < 1) poly(c, [mix(p0, d0, f - .04), mix(p0, d0, f + .04), mix(a, d, f + .04), mix(a, d, f - .04)], hash(seed, n, m) > .5 ? '#8e7b62' : '#6a5b48');
      }
    }
  } else if (frozen && lod < 2) for (let n = 1; n < 6; n++) line(c, mix(roof[0], roof[1], n / 6), mix(roof[3], roof[2], n / 6), '#b9c6c7', .1);
  line(c, roof[0], roof[3], frozen ? '#c3cccd' : '#4b3d2f', .35);
  line(c, roof[3], roof[2], frozen ? '#c3cccd' : '#4b3d2f', .3);
}

// Trestle (sawhorse) with a short log and an axe in a chopping block.
function trestle(k, p, seed) {
  const {c, lod} = k;
  shadow(c, p, 1.6, .5);
  for (const dx of [-1, 1]) {
    line(c, [p[0] + dx - .3, p[1] + .1], up([p[0] + dx, p[1]], 1.4), '#5b4331', .22);
    line(c, [p[0] + dx + .3, p[1] - .1], up([p[0] + dx, p[1]], 1.4), '#4c3828', .2);
  }
  trunk(k, [p[0] - 1.6, p[1] + .6], [p[0] + 1.6, p[1] - .6], .42, 1.75, seed);
  if (lod < 2) {
    const b = [p[0] + 2.4, p[1] + .9];
    poly(c, [[b[0] - .45, b[1]], [b[0] + .45, b[1]], [b[0] + .45, b[1] - .7], [b[0] - .45, b[1] - .7]], '#6b5139');
    oval(c, [b[0], b[1] - .7], .45, .2, '#b99a6b');
    line(c, [b[0], b[1] - .75], [b[0] - .35, b[1] - 1.9], '#6b5139', .14);
    line(c, [b[0] - .1, b[1] - .8], [b[0] + .25, b[1] - .7], '#8a8d8e', .18);
  }
}

export function makeSawyerSurface(building, frozen, lod = 0, seed = 0) {
  const L = layout(building);
  const surface = structureSurface(buildingBounds(building), c => {
    const k = {c, point: L.point, quad: L.quad, turn: L.turn, frozen, lod, seed};
    // Trampled ground strewn with sawdust and chips.
    if (!frozen) {
      for (let i = 0; i < 16; i++) {
        const [x, y] = k.point(.1 + hash(seed, i, 750) * .8, .2 + hash(seed, i, 751) * .76), rr = 1.8 + hash(seed, i, 752) * 2.4;
        c.save(); c.globalAlpha = .2; oval(c, [x, y], rr, rr * .5, i % 3 ? '#b49b72' : '#c8b088'); c.restore();
      }
      if (lod === 0) for (let i = 0; i < 40; i++) {
        const [x, y] = k.point(.1 + hash(seed, i, 753) * .8, .5 + hash(seed, i, 754) * .45);
        line(c, [x, y], [x + .3, y - .08], i % 2 ? '#d1b98e' : '#9c7f58', .12);
      }
    }
    const items = [], add = (s, t, draw) => items.push({y: k.point(s, t)[1], draw});
    add(.27, .77, () => logStack(k, [.07, .66, .47, .88], seed + 100));
    add(.77, .21, () => gabled(c, L, {rect: [.6, .06, .94, .38], h: 4.2, rise: 3, alongT: false, plinth: .4,
      paintUpper: roughWall, roof: 'thatch', lod, frozen, seed: seed + 200, openings: (i, p, lit) => {
        const len = Math.hypot(p(1, 0)[0] - p(0, 0)[0], p(1, 0)[1] - p(0, 0)[1]) || 1;
        if (i === 2) door(c, p, .38, .9 / len, 3, lod);
        else windowOpening(c, p, .5, .35 / len, 2, 1, lit, lod, 'shutter');
      }}));
    add(.29, .32, () => sawShed(k, [.08, .1, .5, .56], 4.6, 3.4, () => sawPit(k, [.2, .15, .38, .51], seed + 300)));
    add(.77, .7, () => plankStore(k, [.6, .46, .95, .92], 5, 3.5, seed + 400));
    if (lod < 2) {
      add(.3, .61, () => trestle(k, k.point(.3, .61), seed + 500));
      if (hash(seed, 0, 760) > .4) add(.53, .96, () => { const p = k.point(.53, .96); shadow(c, p, 1, .4); barrel(c, p, 1.3, .55); });
    }
    items.sort((a, b) => a.y - b.y).forEach(item => item.draw());
  }, [4, 2, 1][lod] ?? 1);
  return {...surface, effects: {}};
}
