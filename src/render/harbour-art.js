import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { mix, up, poly, line, oval, shadow, layout, barrel } from './brewing-art.js';

// Timber quay (1 × 1) and wooden jetty (2 × 4).
//
// A quay is drawn in an unturned frame (s along u, t along v) so its sides
// match the model edges recorded in `joins`. Each joined side runs its deck
// right to the cell edge with no fascia, so neighbouring quays read as one
// continuous platform; open sides get a fascia and, over water, the odd
// mooring post. Over water the deck stands on piles; on dry ground it sits
// on short timber stumps.
// The jetty's frame is turned so t = 0 is its landward end and t = 1 points
// out over the water. During construction (`stage` 1–3) both show piles,
// then a part-laid deck, then the finished deck without its fittings.

const TIMBER = '#5b4331', PILE = '#3e2f22', ROPE = '#b49a70';
const DECK_TONES = ['#9a7650', '#8d6b47', '#a47f57', '#86663f', '#977250'];
const SNOW = '#dfe6e6', SNOW_SIDE = '#b9c3c3';

export function harbourTurn(building) {
  if (building.type === 'timber-quay') return 0;
  const edge = building.waterEdge;
  return Number.isInteger(edge) && edge >= 0 && edge < 4 ? (edge - 2) & 3 : (building.rotation ?? 0) & 3;
}

// Quad edges whose outward side faces the viewer (down the screen).
function frontEdges(g) {
  const cy = (g[0][1] + g[1][1] + g[2][1] + g[3][1]) / 4;
  return [0, 1, 2, 3].filter(i => (g[i][1] + g[(i + 1) & 3][1]) / 2 > cy + 1e-6);
}

// Piles from the deck down into the water (or a little into the ground).
// `slope` lengthens them towards t = 1, for structures that run out from the bank.
function piles(k, points, {z, bottom, slope = 0, width = .45}) {
  const {c, lod, frozen, seed} = k;
  const list = [...points].sort((a, b) => k.point(...a)[1] - k.point(...b)[1]);
  for (const [s, t] of list) {
    const p = k.point(s, t), lean = (hash(seed, s * 97, t * 89) - .5) * .2;
    const foot = bottom - t * slope;
    line(c, up([p[0] + lean, p[1]], foot), up(p, z), PILE, width);
    if (lod === 0 && !frozen && k.wet) oval(c, up(p, foot), .5, .16, '#c8d6d455');
  }
}

function brace(k, a, b, z, bottom) {
  const pa = k.point(...a), pb = k.point(...b);
  line(k.c, up(pa, z - .15), up(pb, bottom * .6), '#4a3828', .18);
  line(k.c, up(pb, z - .15), up(pa, bottom * .6), '#4a3828', .18);
}

// Weathered plank deck. Boards run along s; `faces(side)` decides which
// sides get a visible fascia.
function deck(k, S0, S1, T0, T1, {z, laid = 1, rough = .2, fascia = .3, faces = () => true}) {
  const {c, lod, frozen, seed} = k;
  const boards = Math.max(2, Math.round((T1 - T0) * 6.5 * (k.span ?? 1)));
  const last = Math.ceil(boards * laid);
  for (let i = 0; i < last; i++) {
    const a = T0 + (T1 - T0) * i / boards, b = T0 + (T1 - T0) * (i + 1) / boards;
    const n = hash(seed, i, 811);
    const s0 = S0 + (faces(3) && n < rough * .3 ? (S1 - S0) * .03 * hash(seed, i, 812) : 0);
    const s1 = S1 - (faces(1) && n > 1 - rough * .3 ? (S1 - S0) * .04 * hash(seed, i, 813) : 0);
    const g = k.quad(s0, a, s1, b).map(p => up(p, z));
    poly(c, g, frozen ? SNOW : DECK_TONES[Math.floor(hash(seed, i, 814) * DECK_TONES.length)]);
    if (lod < 2 && !frozen) {
      line(c, g[3], g[2], '#4a3626', .1);
      if (lod === 0) {
        const f = .35 + hash(seed, i, 815) * .3;
        line(c, mix(g[0], g[3], f), mix(mix(g[0], g[3], f), mix(g[1], g[2], f), .3 + hash(seed, i, 817) * .4), '#7a5a3a66', .07);
      }
    }
  }
  const g = k.quad(S0, T0, S1, T0 + (T1 - T0) * last / boards).map(p => up(p, z));
  for (const i of frontEdges(g)) {
    if (!faces(i)) continue;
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

function crate(k, s, t, z, size = .14) {
  const {c, frozen} = k;
  const base = k.quad(s - size, t - size, s + size, t + size).map(p => up(p, z));
  const top = base.map(p => up(p, 1.1));
  shadow(c, mix(base[0], base[2], .5), 1.1, .35);
  for (const i of frontEdges(base)) poly(c, [base[i], base[(i + 1) & 3], top[(i + 1) & 3], top[i]], i % 2 ? '#7d5f3c' : '#6a4f33');
  poly(c, top, frozen ? SNOW : '#9b7a50');
  line(c, mix(top[0], top[1], .5), mix(top[3], top[2], .5), '#5d4430', .08);
}

// At most one small item per quay, on roughly a third of them.
function oddment(k, z) {
  const n = hash(k.seed, 830, 1);
  if (k.lod > 1 || n > .34) return;
  const s = .3 + hash(k.seed, 831, 1) * .4, t = .3 + hash(k.seed, 832, 1) * .4;
  if (n < .1) barrel(k.c, up(k.point(s, t), z), 1.3, .55);
  else if (n < .2) sack(k, s, t, z);
  else if (n < .27) crate(k, s, t, z);
  else ropeCoil(k, s, t, z);
}

const PAINT = {
  'timber-quay'(k, stage) {
    const open = side => !(k.joins & (1 << side));
    const wet = k.wet, z = wet ? .7 : .4, bottom = wet ? -(1.2 + (k.depth ?? 1) * .3) : -.1;
    // Open sides stop a whisker short so a lone quay has a crisp edge; joined
    // sides run to the cell edge and meet the neighbouring deck.
    const S0 = open(3) ? .02 : 0, S1 = open(1) ? .98 : 1, T0 = open(0) ? .02 : 0, T1 = open(2) ? .98 : 1;
    if (stage !== 1) castShadow(k.c, k.quad(S0, T0, S1, T1), z);
    const posts = [[.18, .18], [.82, .18], [.18, .82], [.82, .82]];
    piles(k, posts, {z, bottom, width: wet ? .5 : .55});
    if (wet && k.lod < 2) for (const side of [0, 1, 2, 3]) if (open(side)) {
      const [a, b] = [[0, 1], [1, 3], [3, 2], [2, 0]][side];
      brace(k, posts[a], posts[b], z, bottom);
    }
    if (stage === 1) return;
    deck(k, S0, S1, T0, T1, {z, laid: stage === 2 ? .5 : 1, fascia: wet ? .3 : .4, faces: open});
    if (stage) return;
    if (wet) for (const side of [0, 1, 2, 3]) {
      if (!open(side) || hash(k.seed, side, 860) > .45) continue;
      const [s, t] = [[.5, .07], [.93, .5], [.5, .93], [.07, .5]][side];
      bollard(k, s, t, z, hash(k.seed, side, 861) > .5);
    }
    oddment(k, z);
  },
  'wooden-jetty'(k, stage) {
    const z = .7, bottom = -(.9 + (k.depth ?? 1) * .3);
    k.span = 4;
    if (stage !== 1) castShadow(k.c, k.quad(.05, 0, .95, 1), z);
    const posts = [];
    for (let t = .12; t < 1; t += .25) posts.push([.12, t], [.88, t]);
    piles(k, posts, {z, bottom, slope: .6});
    if (k.lod < 2) for (let t = .12; t < .9; t += .25) brace(k, [.12, t], [.88, t], z, bottom - t * .6);
    if (stage === 1) return;
    deck(k, .05, .95, 0, 1, {z, laid: stage === 2 ? .45 : 1, rough: .5});
    if (stage) return;
    // Mooring posts down both long sides and a pair at the far end.
    for (const s of [.08, .92]) for (const t of [.38, .7, .96]) bollard(k, s, t, z, t > .9);
    if (k.lod < 2) { ropeCoil(k, .62, .22, z); if (hash(k.seed, 1, 870) > .5) barrel(k.c, up(k.point(.35, .12), z), 1.3, .55); }
  },
};

export function makeHarbourSurface(building, frozen, lod = 0, seed = 0) {
  const L = layout({...building, rotation: harbourTurn(building)});
  const paint = PAINT[building.type];
  const surface = structureSurface(buildingBounds(building), c => {
    const k = {c, point: L.point, quad: L.quad, turn: L.turn, frozen, lod, seed,
      depth: building.waterDepth, wet: building.wet ?? true, joins: building.joins ?? 0};
    paint?.(k, building.stage ?? 0);
  }, [4, 2, 1][lod] ?? 1);
  return {...surface, effects: {}};
}
