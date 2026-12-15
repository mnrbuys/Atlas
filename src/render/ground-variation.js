import { Biome } from "../config.js";
import { clamp, hash, mix, perlin } from "../math.js";
import { unproject } from "../world/grid.js";

// Natural ground variation layered over the biome base colour.
//
// Every layer is a deterministic function of world position, so neighbouring
// chunks, reloads and zoom levels always agree:
//   · broad   – drier, yellower swathes and deeper, lusher hollows (all zooms)
//   · medium  – damp patches and sun-dried patches a few tiles across (all zooms)
//   · fine    – small patches of exposed earth in open ground, and leaf litter
//               under woodland (close zoom only, where they can be resolved)
//   · worn    – trampled earth around buildings, fading out with a broken,
//               uneven edge (all zooms; the edge is roughened up close)
// Strengths are deliberately restrained: the largest shift on a typical texel
// is around a tenth of the colour range, so the biome palette still reads.

const OPEN = {broad: 1, medium: 1, soil: 1, litter: 0};
const KINDS = {
  [Biome.GRASSLAND]: OPEN,
  [Biome.HAY_MEADOW]: {broad: 1, medium: .9, soil: .7, litter: 0},
  [Biome.CHALK_DOWNS]: {broad: 1, medium: .9, soil: 1.1, litter: 0},
  [Biome.MONTANE_GRASS]: {broad: .8, medium: .9, soil: .9, litter: 0},
  [Biome.GORSE_HEATH]: {broad: .8, medium: .9, soil: .8, litter: 0},
  [Biome.UPLAND_BIRCH]: {broad: .7, medium: .8, soil: .5, litter: .5},
  [Biome.OAK_WOODLAND]: {broad: .6, medium: .8, soil: 0, litter: 1},
  [Biome.BEECH_WOODLAND]: {broad: .6, medium: .8, soil: 0, litter: 1.1},
  [Biome.ROYAL_FOREST]: {broad: .6, medium: .8, soil: 0, litter: 1},
  [Biome.PINEWOOD]: {broad: .5, medium: .7, soil: 0, litter: .8},
  [Biome.WET_WOODLAND]: {broad: .5, medium: 1.1, soil: 0, litter: .6},
  [Biome.MARSH]: {broad: .5, medium: 1.2, soil: 0, litter: 0},
  [Biome.FEN]: {broad: .5, medium: 1.2, soil: 0, litter: 0},
  [Biome.SALT_MARSH]: {broad: .4, medium: 1, soil: 0, litter: 0},
  [Biome.BLANKET_BOG]: {broad: .5, medium: 1.1, soil: 0, litter: 0},
  [Biome.HEATHER_MOOR]: {broad: .6, medium: .8, soil: .5, litter: 0},
  [Biome.MOUNTAIN]: {broad: .3, medium: .4, soil: 0, litter: 0},
  [Biome.CRAG]: {broad: .3, medium: .4, soil: 0, litter: 0},
  [Biome.LIMESTONE_PAVEMENT]: {broad: .25, medium: .35, soil: 0, litter: 0},
};
export const groundKind = biome => KINDS[biome] ?? null;

const EARTH = [118, 105, 80];
const LITTER = [96, 77, 54];
const TRAMPLED = [124, 105, 78];
// Worn ground reaches this far (in map tiles) beyond a building's footprint.
export const WEAR_REACH = .5;

// Two octaves of Perlin noise, roughly in [-1, 1].
const fbm = (x, y, salt) => perlin(x, y, salt) * .67 + perlin(x * 2.1 + 17, y * 2.1 - 9, salt + 1) * .33;

// Trampled-ground weight (0..1) at map position (u, v) from footprints near
// the chunk. Each site is {u0, v0, u1, v1} in map tiles.
export function wearAt(u, v, sites, x, y, close) {
  let best = 0;
  for (const s of sites) {
    const du = Math.max(s.u0 - u, 0, u - s.u1), dv = Math.max(s.v0 - v, 0, v - s.v1);
    if (du > WEAR_REACH || dv > WEAR_REACH) continue;
    const d = Math.hypot(du, dv);
    if (d >= WEAR_REACH) continue;
    best = Math.max(best, (1 - d / WEAR_REACH) ** 1.6);
  }
  if (!best) return 0;
  // Break the edge up so it never reads as a neat ring around the footprint.
  const ragged = .55 + .45 * perlin(x / 23, y / 17, 611) + (close ? (hash(Math.floor(x / 3), Math.floor(y / 3), 612) - .5) * .25 : 0);
  return clamp(best * ragged * 1.15, 0, 1);
}

// Fraction (0..1) of bare earth showing at (x, y), for thinning grass tufts.
export function soilAt(x, y, kind) {
  if (!kind?.soil) return 0;
  // Patches cluster in some stretches of ground and are absent from others.
  const cluster = fbm(x / 150, y / 115, 621);
  if (cluster < -.05) return 0;
  const coarse = perlin(x / 24, y / 18, 622);
  if (coarse < -.12) return 0;
  const spot = coarse + perlin(x / 9, y / 7, 623) * .28;
  return clamp((spot - .3 + cluster * .3) * 2.6, 0, 1) * Math.min(1, kind.soil);
}

// Adjust the RGB texel at data[index..index+2] in place.
// `winter` softens everything (snow already covers the ground).
export function varyGround(data, index, x, y, kind, close, wear = 0, winter = false) {
  if (!kind && !wear) return;
  const k = kind ?? OPEN;
  const damp = winter ? .4 : 1;
  let r = data[index], g = data[index + 1], b = data[index + 2];
  // Broad: dry, yellow swathes (+) against deeper, lusher ground (−).
  const dry = perlin(x / 300, y / 220, 601) * k.broad * damp;
  if (dry > 0) { r += 22 * dry; g += 11 * dry; b -= 6 * dry; }
  else { r += 16 * dry; g += 7 * dry; b += 9 * dry; }
  // Medium: damp hollows and sun-dried patches.
  const m = fbm(x / 78, y / 60, 602) * k.medium * damp;
  if (m < -.14) {
    const w = Math.min(1, (-.14 - m) * 2.6);
    r *= 1 - .14 * w; g *= 1 - .08 * w; b *= 1 - .14 * w;
  } else if (m > .16) {
    const w = Math.min(1, (m - .16) * 2.6);
    r += 16 * w; g += 12 * w; b += 4 * w;
  }
  if (close && !winter) {
    // Fine: exposed earth in open ground, leaf litter under trees.
    const soil = soilAt(x, y, k);
    if (soil > 0) {
      const w = soil * .55;
      r = mix(r, EARTH[0], w); g = mix(g, EARTH[1], w); b = mix(b, EARTH[2], w);
    }
    if (k.litter) {
      const leaf = clamp((perlin(x / 22, y / 17, 631) + perlin(x / 7, y / 6, 632) * .4 - .18) * 2.2, 0, 1) * k.litter;
      const w = leaf * .34;
      r = mix(r, LITTER[0], w); g = mix(g, LITTER[1], w); b = mix(b, LITTER[2], w);
    }
  }
  if (wear > 0) {
    const w = wear * (winter ? .3 : .75);
    const speck = close ? (hash(Math.floor(x), Math.floor(y), 641) - .5) * 10 * wear : 0;
    r = mix(r, TRAMPLED[0], w) + speck; g = mix(g, TRAMPLED[1], w) + speck; b = mix(b, TRAMPLED[2], w) + speck * .7;
  }
  data[index] = r; data[index + 1] = g; data[index + 2] = b;
}

// Convenience for callers working in world coordinates.
export function wearAtWorld(x, y, sites, close) {
  if (!sites?.length) return 0;
  const [u, v] = unproject(x, y);
  return wearAt(u, v, sites, x, y, close);
}
