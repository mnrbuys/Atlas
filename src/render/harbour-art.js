import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { mix, up, poly, line, oval, shadow, layout, barrel } from './brewing-art.js';

// Waterfront structures: landing stage, wooden jetty, timber wharf and stone
// quay. As with the fishery, the local frame is turned so t = 0 is the bank
// and t = 1 faces the detected water, whatever rotation was chosen; s runs
// along the shore. Decks run edge to edge across the plot so neighbouring
// sections butt together into one platform. Piles lengthen towards the water
// side and with the recorded depth, so the deck stays level above the water.
// During construction (`stage` 1–3) the same painter shows piles, then a
// part-laid deck, then the finished work without its cargo.

const TIMBER = '#5b4331', PILE = '#3e2f22', ROPE = '#b49a70';
const DECK_TONES = ['#9a7650', '#8d6b47', '#a47f57', '#86663f', '#977250'];
const SNOW = '#dfe6e6', SNOW_SIDE = '#b9c3c3';
const STONE = ['#8d8576', '#7f786b', '#958d7c', '#736c61', '#9a907d'];

export function harbourTurn(building) {
  const edge = building.waterEdge;
  return Number.isInteger(edge) && edge >= 0 && edge < 4 ? (edge - 2) & 3 : (building.rotation ?? 0) & 3;
}

// Quad edges whose outward side faces the viewer (down the screen) get a
// visible fascia; the others are hidden behind the deck.
function frontEdges(g) {
  const cy = (g[0][1] + g[1][1] + g[2][1] + g[3][1]) / 4;
  return [0, 1, 2, 3].filter(i => (g[i][1] + g[(i + 1) & 3][1]) / 2 > cy + 1e-6);
}

function piles(k, S0, S1, T0, T1, {z, stepS, stepT, drop, heavy = false}) {
  const {c, lod, frozen, seed} = k, list = [];
  for (let t = T1; t >= T0 - 1e-6; t -= stepT)
    for (let s = S0; s <= S1 + 1e-6; s += stepS) list.push([s, t]);
  // Far piles first; the deck hides most of them.
  list.sort((a, b) => k.point(...a)[1] - k.point(...b)[1]);
  const width = heavy ? .5 : .4;
  for (const [s, t] of list) {
    const p = k.point(s, t), lean = (hash(seed, s * 97, t * 89) - .5) * .25;
    const bottom = -(.35 + t * drop);
    line(k.c, up([p[0] + lean, p[1]], bottom), up(p, z), PILE, width);
    if (lod === 0 && !frozen && t > .25) oval(c, up(p, bottom), .55, .18, '#c8d6d455');
  }
  // Cross-bracing on the outermost row of piles, where it shows.
  if (lod < 2) for (let s = S0; s < S1 - 1e-6; s += stepS) {
    const a = k.point(s, T1), b = k.point(Math.min(S1, s + stepS), T1), bottom = -(.35 + T1 * drop) * .6;
    line(c, up(a, z - .15), up(b, bottom), '#4a3828', .18);
    line(c, up(b, z - .15), up(a, bottom), '#4a3828', .18);
  }
}

// Weathered plank deck: individual boards with varied tone, grain and the odd
// short or missing board. Boards run along s (parallel to the bank).
function deck(k, S0, S1, T0, T1, {z, laid = 1, rough = .5, fascia = .3}) {
  const {c, lod, frozen, seed} = k;
  const boards = Math.max(2, Math.round((T1 - T0) * 26));
  const last = Math.ceil(boards * laid);
  for (let i = 0; i < last; i++) {
    const a = T0 + (T1 - T0) * i / boards, b = T0 + (T1 - T0) * (i + 1) / boards;
    const n = hash(seed, i, 811);
    // Rough decks have ragged board ends; finished wharves are trimmed square.
    const s0 = S0 + (n < rough * .3 ? (T1 - T0) * .02 * hash(seed, i, 812) : 0);
    const s1 = S1 - (n > 1 - rough * .3 ? (T1 - T0) * .03 * hash(seed, i, 813) : 0);
    const g = k.quad(s0, a, s1, b).map(p => up(p, z));
    poly(c, g, frozen ? SNOW : DECK_TONES[Math.floor(hash(seed, i, 814) * DECK_TONES.length)]);
    if (lod < 2 && !frozen) {
      line(c, g[3], g[2], '#4a3626', .1);
      if (lod === 0) for (let j = 0; j < 2; j++) {
        const f = .3 + j * .35 + hash(seed, i, 815 + j) * .1;
        line(c, mix(g[0], g[3], f), mix(mix(g[0], g[3], f), mix(g[1], g[2], f), .35 + hash(seed, i, 817) * .4), '#7a5a3a66', .07);
      }
    }
  }
  const g = k.quad(S0, T0, S1, T0 + (T1 - T0) * last / boards).map(p => up(p, z));
  for (const i of frontEdges(g)) {
    const a = g[i], b = g[(i + 1) & 3];
    poly(c, [a, b, up(b, -fascia), up(a, -fascia)], frozen ? SNOW_SIDE : '#6e5236');
  }
  return g;
}

function bollard(k, s, t, z, coil = true) {
  const {c, lod, frozen} = k, p = k.point(s, t);
  line(c, up(p, z), up(p, z + 1.05), TIMBER, .42);
  oval(c, up(p, z + 1.05), .22, .1, frozen ? SNOW : '#6b4c31');
  if (coil && lod < 2) oval(c, up(p, z + .12), .34, .14, ROPE);
}

function ropeCoil(k, s, t, z) {
  const {c, lod} = k, p = up(k.point(s, t), z);
  oval(c, p, .55, .24, '#8f7650');
  oval(c, p, .38, .16, ROPE);
  if (lod === 0) oval(c, p, .16, .07, '#6f5a3c');
}

function sack(k, s, t, z) {
  const {c, frozen} = k, p = up(k.point(s, t), z);
  oval(c, [p[0], p[1] - .35], .5, .42, frozen ? '#e3e6e4' : '#c2ad84');
  oval(c, [p[0], p[1] - .7], .22, .12, '#a18c66');
}

function crate(k, s, t, z, size = .045) {
  const {c, frozen} = k;
  const base = k.quad(s - size, t - size, s + size, t + size).map(p => up(p, z));
  const top = base.map(p => up(p, 1.1));
  const front = frontEdges(base);
  shadow(c, mix(base[0], base[2], .5), 1.1, .35);
  for (const i of front) poly(c, [base[i], base[(i + 1) & 3], top[(i + 1) & 3], top[i]], i % 2 ? '#7d5f3c' : '#6a4f33');
  poly(c, top, frozen ? SNOW : '#9b7a50');
  line(c, mix(top[0], top[1], .5), mix(top[3], top[2], .5), '#5d4430', .08);
}

function cargo(k, z, spots) {
  const {c, lod, seed} = k;
  if (lod > 1) return;
  for (const [i, [s, t]] of spots.entries()) {
    const n = hash(seed, i, 830);
    if (n < .25) continue;
    if (n < .5) { const p = up(k.point(s, t), z); barrel(c, p, 1.3, .55); if (n > .4) barrel(c, [p[0] + 1.1, p[1] + .3], 1.2, .5); }
    else if (n < .7) { sack(k, s, t, z); sack(k, s + .05, t + .03, z); }
    else if (n < .88) crate(k, s, t, z);
    else ropeCoil(k, s, t, z);
  }
}

function rowingBoat(k, s, t) {
  const {c, lod, frozen} = k;
  const ring = (rs, rt, z) => Array.from({length: 14}, (_, i) => {
    const a = i / 14 * Math.PI * 2;
    return up(k.point(s + Math.cos(a) * rs, t + Math.sin(a) * rt), z);
  });
  if (!frozen && lod === 0) poly(c, ring(.12, .05, -.12), '#2f4a5255');
  poly(c, ring(.1, .035, -.05), '#5e4632');
  poly(c, ring(.105, .04, .45), '#7a5b3c');
  poly(c, ring(.085, .028, .3), frozen ? '#d6dddd' : '#3e2f22');
  if (lod < 2) line(c, up(k.point(s, t - .03), .45), up(k.point(s, t + .03), .45), '#8a6a48', .2);
}

// Stone retaining wall along the seaward edge of a quay, in rough coursed
// rubble — irregular blocks, no polished ashlar.
function quayWall(k, S0, S1, T, z, drop) {
  const {c, lod, frozen, seed} = k;
  const a = k.point(S0, T), b = k.point(S1, T), bottom = -drop;
  poly(c, [up(a, z), up(b, z), up(b, bottom), up(a, bottom)], frozen ? '#c9cdcc' : '#7a7366');
  if (lod > 1) return;
  const courses = lod === 0 ? 5 : 3, height = z - bottom;
  for (let r = 0; r < courses; r++) {
    const z0 = bottom + height * r / courses, z1 = bottom + height * (r + 1) / courses;
    let f = (r % 2) * .04;
    for (let i = 0; f < 1; i++) {
      const w = .07 + hash(seed, r * 31 + i, 840) * .09, f1 = Math.min(1, f + w);
      const p0 = mix(a, b, f), p1 = mix(a, b, f1), sag = (hash(seed, r, i + 841) - .5) * .12;
      poly(c, [up(p0, z0 + .05), up(p1, z0 + .05 + sag), up(p1, z1 - .05), up(p0, z1 - .05 + sag)],
        frozen ? '#d4d8d7' : STONE[Math.floor(hash(seed, r * 17 + i, 842) * STONE.length)]);
      f = f1;
    }
  }
  // Weed and a dark tide line where the wall meets the water.
  if (!frozen) line(c, up(a, bottom + .25), up(b, bottom + .25), '#3f4a3a99', .5);
}

function quaySteps(k, s, T, z, drop) {
  const {c, frozen} = k, n = 4;
  for (let i = 0; i < n; i++) {
    const t0 = T + i * .04, zz = z - (z + drop) * (i + 1) / (n + 1);
    const g = k.quad(s, t0, s + .12, t0 + .04).map(p => up(p, zz));
    poly(c, g, frozen ? '#e0e4e3' : STONE[i % STONE.length]);
    for (const e of frontEdges(g)) poly(c, [g[e], g[(e + 1) & 3], up(g[(e + 1) & 3], -.35), up(g[e], -.35)], frozen ? '#c3c8c7' : '#6d665b');
  }
}

function gravelSurface(k, g) {
  const {c, lod, frozen, seed} = k;
  poly(c, g, frozen ? SNOW : '#a39276');
  if (lod > 1 || frozen) return;
  for (let i = 0; i < (lod === 0 ? 90 : 30); i++) {
    const p = mix(mix(g[0], g[1], hash(seed, i, 850)), mix(g[3], g[2], hash(seed, i, 850)), hash(seed, i, 851));
    oval(c, p, .18 + hash(seed, i, 852) * .2, .08, hash(seed, i, 853) > .5 ? '#7d6e57aa' : '#c2b497aa');
  }
}

const PAINT = {
  'landing-stage'(k, stage) {
    const z = .55, drop = 1.2, T1 = .98;
    if (stage !== 1) castShadow(k.c, k.quad(.15, .3, .85, T1), z);
    piles(k, .18, .82, .35, T1, {z, stepS: .64, stepT: .31, drop});
    if (stage === 1) return;
    // A short rough deck on the bank and out over the shallows, with a
    // crude ramp from the shore.
    deck(k, .15, .85, .3, T1, {z, laid: stage === 2 ? .5 : 1, rough: 1, fascia: .25});
    if (stage) return;
    const ramp = k.quad(.3, .05, .7, .3);
    poly(k.c, [up(ramp[0], 0), up(ramp[1], 0), up(ramp[2], z), up(ramp[3], z)], k.frozen ? SNOW : '#8a6a48');
    bollard(k, .2, T1 - .03, z);
    bollard(k, .8, T1 - .03, z, false);
    if (k.lod < 2) { rowingBoat(k, .5, 1.07); ropeCoil(k, .3, .55, z); }
  },
  'wooden-jetty'(k, stage) {
    const z = .7, drop = 1.6;
    if (stage !== 1) castShadow(k.c, k.quad(.25, 0, .75, 1), z);
    piles(k, .26, .74, .1, 1, {z, stepS: .48, stepT: .18, drop});
    if (stage === 1) return;
    deck(k, .25, .75, 0, 1, {z, laid: stage === 2 ? .45 : 1, rough: .6});
    if (stage) return;
    for (const s of [.27, .73]) { bollard(k, s, .97, z); bollard(k, s, .55, z, false); }
    if (k.lod < 2) ropeCoil(k, .62, .3, z);
  },
  'timber-wharf'(k, stage) {
    const z = .75, drop = 1.5 + (k.depth ?? 1) * .35;
    if (stage !== 1) castShadow(k.c, k.quad(0, 0, 1, 1), z);
    piles(k, .03, .97, .12, .98, {z, stepS: .235, stepT: .28, drop, heavy: true});
    if (stage === 1) return;
    deck(k, 0, 1, 0, 1, {z, laid: stage === 2 ? .5 : 1, rough: .15});
    if (stage) return;
    for (const s of [.08, .5, .92]) bollard(k, s, .96, z, s !== .5);
    cargo(k, z, [[.18, .3], [.42, .22], [.7, .35], [.85, .18], [.3, .6]]);
  },
  'stone-quay'(k, stage) {
    const z = .9, drop = 1.4 + (k.depth ?? 2) * .35;
    if (stage === 1) {
      // Foundations: the first courses of the wall and a timber cofferdam.
      quayWall(k, 0, 1, .92, -.2, drop);
      piles(k, 0, 1, .98, .98, {z: .2, stepS: .1, stepT: 1, drop});
      return;
    }
    castShadow(k.c, k.quad(0, 0, 1, .92), z);
    const top = k.quad(0, 0, 1, .92).map(p => up(p, z));
    if (stage === 2) { quayWall(k, 0, 1, .92, z * .5, drop); return; }
    gravelSurface(k, top);
    // Timber edge beam along the wall head.
    const beam = k.quad(0, .88, 1, .92).map(p => up(p, z + .05));
    poly(k.c, beam, k.frozen ? SNOW : '#7a5b3c');
    quayWall(k, 0, 1, .92, z, drop);
    if (stage) return;
    quaySteps(k, .78, .92, z, drop);
    for (const s of [.08, .4]) bollard(k, s, .9, z);
    cargo(k, z, [[.15, .3], [.4, .25], [.65, .4], [.82, .2], [.3, .62]]);
  },
};

export function makeHarbourSurface(building, frozen, lod = 0, seed = 0) {
  const L = layout({...building, rotation: harbourTurn(building)});
  const paint = PAINT[building.type];
  const surface = structureSurface(buildingBounds(building), c => {
    const k = {c, point: L.point, quad: L.quad, turn: L.turn, frozen, lod, seed, depth: building.waterDepth};
    paint?.(k, building.stage ?? 0);
  }, [4, 2, 1][lod] ?? 1);
  return {...surface, effects: {}};
}
