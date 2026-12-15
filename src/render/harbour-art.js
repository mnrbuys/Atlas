import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { mix, up, poly, line, oval, shadow, layout, barrel } from './brewing-art.js';

// Timber quay (1 × 1) and wooden jetty (2 × 4).
//
// A quay is drawn in an unturned frame (s along u, t along v) so its sides
// match the model edges recorded in `joins`. All quays share one deck level
// and their planks are laid in world coordinates, so joined quays continue
// the same boards with no fascia, seam or shadow between them. Open edges
// facing the viewer get a fascia and a regular line of piles in front of
// it; over water the piles run down into the water, on the bank they are
// short stumps.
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

// Piles that stand in front of a deck edge the viewer can see: drawn after
// the deck, from the deck surface down past the fascia into the water (or
// onto the bank), with a lit face, a waterline ring and cross-bracing
// between neighbours. `at` lists positions along the edge (0..1).
function edgePiles(k, a, b, at, {z, bottom, ground = bottom * .45, brace: braced = k.wet}) {
  const {c, lod, frozen, seed} = k;
  const feet = at.map((f, n) => {
    const p = mix(a, b, f), lean = (hash(seed, n, 880) - .5) * .18;
    return {p, foot: [p[0] + lean, p[1]], n};
  });
  if (braced && lod < 2 && feet.length > 1) for (let n = 1; n < feet.length; n++) {
    const p = feet[n - 1].p, q = feet[n].p;
    line(c, up(p, z - .35), up(q, bottom * .55), '#4a3828', .16);
    line(c, up(q, z - .35), up(p, bottom * .55), '#4a3828', .16);
  }
  for (const {p, foot, n} of feet) {
    const w = .44 + hash(seed, n, 881) * .1;
    line(c, up(foot, bottom), up(p, z + .08), frozen ? '#4a4038' : PILE, w);
    if (lod < 2) line(c, up([foot[0] + w * .22, foot[1]], bottom), up([p[0] + w * .22, p[1]], z + .08), '#6b5340', w * .35);
    if (lod < 2 && !frozen) oval(c, up(p, z + .1), w * .55, w * .25, '#7d6248');
    if (lod === 0 && !frozen && k.wet) {
      oval(c, up(foot, ground), .55, .17, '#2c3b3a55');
      oval(c, up(foot, ground + .05), .48, .13, '#d4e2df66');
    }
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

// Quay planking laid in world coordinates, so neighbouring quays continue
// the same boards: QUAY_BOARDS rows per cell across t, each plank running
// three cells along s with butt joints staggered from row to row. Joined
// sides run exactly to the cell edge (a hair over, to hide seams).
const QUAY_BOARDS = 6;
function quayDeck(k, z, laid, open) {
  const {c, lod, frozen, cell: [ci, cj]} = k;
  const S0 = open(3) ? .03 : -.01, S1 = open(1) ? .97 : 1.01;
  const T0 = open(0) ? .03 : -.01, T1 = open(2) ? .97 : 1.01;
  const rows = Math.ceil(QUAY_BOARDS * laid);
  for (let i = 0; i < rows; i++) {
    const a = i === 0 ? T0 : Math.max(T0, i / QUAY_BOARDS);
    const b = i + 1 === QUAY_BOARDS ? T1 : Math.min(T1, (i + 1) / QUAY_BOARDS + .004);
    if (b <= a) continue;
    const row = cj * QUAY_BOARDS + i, shift = Math.floor(hash(row, 3, 891) * 3);
    const plank = Math.floor((ci + shift) / 3), joint = (ci + shift) % 3 === 0;
    const tone = frozen ? SNOW : DECK_TONES[Math.floor(hash(row, plank, 892) * DECK_TONES.length)];
    const g = k.quad(S0, a, S1, b).map(p => up(p, z));
    poly(c, g, tone);
    if (lod > 1 || frozen) continue;
    // Board edge and, at a plank end, the butt joint with its two nails.
    if (i + 1 < QUAY_BOARDS || !open(2)) line(c, g[3], g[2], '#4a3626aa', .1);
    if (joint && !open(3)) {
      line(c, g[0], g[3], '#3f2e20', .12);
      if (lod === 0) for (const f of [.3, .7]) oval(c, mix(mix(g[0], g[1], .06), mix(g[3], g[2], .06), f), .07, .04, '#2d241c');
    }
    if (lod === 0) {
      const f = .3 + hash(row, ci, 893) * .4;
      line(c, mix(g[0], g[3], f), mix(mix(g[0], g[3], f), mix(g[1], g[2], f), .25 + hash(row, ci, 894) * .5), '#6e523566', .07);
    }
  }
  return k.quad(S0, T0, S1, T1).map(p => up(p, z));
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

// At most one small item per quay, on about one in five of them.
function oddment(k, z) {
  const n = hash(k.seed, 830, 1);
  if (k.lod > 1 || n > .2) return;
  const s = .3 + hash(k.seed, 831, 1) * .4, t = .3 + hash(k.seed, 832, 1) * .4;
  if (n < .06) barrel(k.c, up(k.point(s, t), z), 1.3, .55);
  else if (n < .11) sack(k, s, t, z);
  else if (n < .16) crate(k, s, t, z);
  else ropeCoil(k, s, t, z);
}

const PAINT = {
  'timber-quay'(k, stage) {
    // Every quay shares one deck level, wet or dry, so joined quays form one
    // flat platform. Over water the piles reach down into it; on the bank
    // they are short stumps into the ground.
    const open = side => !(k.joins & (1 << side));
    const wet = k.wet, z = .75, bottom = wet ? -(1.3 + (k.depth ?? 1) * .35) : -.15;
    const fascia = .35;
    // Only an unjoined quay casts its own shadow; a joined platform would
    // otherwise darken its neighbours cell by cell.
    if (stage !== 1 && !k.joins) castShadow(k.c, k.quad(0, 0, 1, 1), z);
    const g = k.quad(0, 0, 1, 1).map(p => up(p, z));
    const front = frontEdges(g).filter(open);
    if (stage === 1) {
      // Piles driven, no deck yet: a pile at each corner and mid-edge.
      piles(k, [[.06, .06], [.94, .06], [.06, .94], [.94, .94], [.5, .06], [.5, .94]], {z, bottom, width: .5});
      return;
    }
    const top = quayDeck(k, z, stage === 2 ? .5 : 1, open);
    for (const i of front) {
      const a = top[i], b = top[(i + 1) & 3];
      poly(k.c, [a, b, up(b, -fascia), up(a, -fascia)], k.frozen ? SNOW_SIDE : i % 2 ? '#5f4630' : '#6e5236');
      if (k.lod < 2 && !k.frozen) line(k.c, up(a, -fascia), up(b, -fascia), '#3d2e21', .12);
    }
    // Piles along every open edge facing the viewer, evenly spaced so a run
    // of quays reads as one continuous pile line.
    for (const i of front) edgePiles(k, top[i], top[(i + 1) & 3], [.25, .75], {z: 0, bottom: bottom - z, ground: -z});
    if (stage) return;
    if (wet) for (const side of [0, 1, 2, 3]) {
      if (!open(side) || hash(k.seed, side, 860) > .4) continue;
      const [s, t] = [[.5, .07], [.93, .5], [.5, .93], [.07, .5]][side];
      bollard(k, s, t, z, hash(k.seed, side, 861) > .5);
    }
    oddment(k, z);
  },
  'wooden-jetty'(k, stage) {
    const z = .75, bottom = -(1 + (k.depth ?? 1) * .35), fascia = .35;
    k.span = 4;
    if (stage !== 1) castShadow(k.c, k.quad(.04, 0, .96, 1), z);
    // Hidden back row of piles first; the front-facing ones go after the deck.
    const g = k.quad(.04, 0, .96, 1).map(p => up(p, z));
    const front = frontEdges(g);
    const along = [.1, .35, .6, .85];
    if (stage === 1) {
      piles(k, along.flatMap(t => [[.06, t], [.94, t]]), {z, bottom, slope: .6, width: .5});
      return;
    }
    piles(k, along.flatMap(t => [[.06, t], [.94, t]]), {z, bottom, slope: .6, width: .45});
    deck(k, .04, .96, 0, 1, {z, laid: stage === 2 ? .45 : 1, rough: .3, fascia, faces: i => i !== 0});
    for (const i of front) {
      if (i === 0) continue;
      const a = g[i], b = g[(i + 1) & 3];
      // Long sides get four piles; the far end gets its two corner piles.
      edgePiles(k, a, b, i === 2 ? [.03, .97] : [.1, .35, .6, .85], {z: 0, bottom: bottom - z - .4, ground: -z});
    }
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
      depth: building.waterDepth, wet: building.wet ?? true, joins: building.joins ?? 0,
      cell: building.cell ?? [0, 0]};
    paint?.(k, building.stage ?? 0);
  }, [4, 2, 1][lod] ?? 1);
  return {...surface, effects: {}};
}
