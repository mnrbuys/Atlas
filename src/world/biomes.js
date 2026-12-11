import { Biome, TERRAIN_WIDTH, TERRAIN_HEIGHT, TERRAIN_SCALE, TERRAIN_TILE_SPAN } from "../config.js";
import { clamp, mix } from "../math.js";
import { geoToTerrain } from "./britain.js";
import { Cover } from "./habitat.js";

export function districts(records) {
  return records.map(([lon, lat, width, height, strength = 1]) =>
    [...geoToTerrain(lon, lat), width * TERRAIN_SCALE, height * TERRAIN_SCALE, strength]);
}

export function influence(u, v, zones) {
  let result = 0;
  for (const [x, y, width, height, strength] of zones) {
    const radius = ((u - x) / width) ** 2 + ((v - y) / height) ** 2;
    if (radius < 9) result = Math.max(result, strength * Math.exp(-radius));
  }
  return result;
}

export const chalk = districts([
  [-1.83, 51.15, 44, 28], [-0.51, 50.94, 64, 15], [0.45, 51.28, 44, 15],
  [-0.69, 51.77, 28, 32], [-0.37, 53.86, 24, 48],
]);

const limestone = districts([
  [-2.31, 54.21, 30, 36], [-1.77, 53.24, 25, 34], [-2.70, 51.30, 29, 15],
  [-2.00, 51.85, 24, 32], [-4.98, 58.12, 14, 25],
]);

export const fens = districts([
  [0.22, 52.56, 42, 39], [-0.67, 53.61, 31, 23], [-2.92, 51.13, 29, 22],
  [-3.53, 54.88, 23, 18],
]);

const royalWoodland = districts([
  [-1.60, 50.87, 16, 22], [-2.56, 51.79, 15, 20], [-1.07, 53.22, 17, 20],
  [-1.25, 51.78, 16, 15], [-0.04, 51.66, 12, 12],
]);

const pineDistricts = districts([
  [-3.65,57.18,23,28], [-4.98,57.23,22,19], [-4.36,56.68,18,15], [-5.15,57.63,13,16],
]);

const peatDistricts = districts([
  [-3.94, 58.38, 52, 30], [-4.71, 56.66, 25, 18], [-1.88, 53.52, 20, 34],
  [-3.95, 50.62, 19, 18, .76], [-3.35, 52.52, 22, 32, .68],
]);

const moorDistricts = districts([
  [-3.93, 50.58, 25, 20], [-3.86, 51.13, 25, 15], [-4.57, 50.55, 19, 15],
  [-3.55, 51.86, 31, 19], [-1.32, 54.42, 32, 19], [-3.41, 55.45, 32, 24],
]);

// These gradients are in surveyed metres per source sample. Rendering may
// exaggerate relief, but treelines, slope and drainage use geographic units.
const SAMPLE_METRES = 1324 / TERRAIN_SCALE;
const ANCHOR = Math.round(1700 / SAMPLE_METRES);
const W = TERRAIN_WIDTH;
const BANK_DISTANCE = 9;

export function makeBiomeClassifier(terrain, tide, cover, noise) {
  const { land, elevation, moisture, coast, lakeDistance, streamDistance } = terrain;

  return (index, u, v) => {
    const center = elevation[index];
    const heightAt = i => land[i] ? elevation[i] : center;
    const x = Math.floor(u), y = Math.floor(v), i = y * W + x;
    const a = u - x, b = v - y;
    const sample = field => mix(mix(field[i], field[i + 1], a), mix(field[i + W], field[i + W + 1], a), b);
    const nw = heightAt(i), ne = heightAt(i + 1), sw = heightAt(i + W), se = heightAt(i + W + 1);
    const height = mix(mix(nw, ne, a), mix(sw, se, a), b);
    const gx = mix((heightAt(index + 1) - heightAt(index - 1)) * .5, mix(ne - nw, se - sw, b), .48);
    const gy = mix((heightAt(index + W) - heightAt(index - W)) * .5, mix(sw - nw, se - ne, a), .48);
    const slope = Math.hypot(gx, gy) / SAMPLE_METRES * 100;
    const rim = (heightAt(index - ANCHOR) + heightAt(index + ANCHOR)
      + heightAt(index - ANCHOR * W) + heightAt(index + ANCHOR * W)) * .25;
    const ridge = clamp((height - rim) / 65, -1, 1);
    const north = 1 - v / TERRAIN_HEIGHT;
    const southAspect = clamp((gx * .225 - gy * .974) / 55, -1, 1);
    const shore = sample(coast) / 10;
    const bank = Math.min(sample(streamDistance), sample(lakeDistance)) / 10;
    const riparian = clamp(1 - bank / BANK_DISTANCE, 0, 1);
    const wind = clamp(.30 + ridge * .54 + (1 - Math.min(shore / 26, 1)) * .32, 0, 1);
    const patch = noise(u / (18 * TERRAIN_SCALE) + 11, v / (22 * TERRAIN_SCALE) - 9);
    const local = noise(u * TERRAIN_TILE_SPAN / 9, v * TERRAIN_TILE_SPAN / 9);
    const peat = height > 45 && slope < 12 ? influence(u, v, peatDistricts) : 0;
    const moor = height > 165 ? influence(u, v, moorDistricts) : 0;
    const wet = clamp(sample(moisture) - ridge * .11 - southAspect * .07 + riparian * .10
      + peat * .16 + moor * .13, 0, 1);
    const observed = cover?.[index];
    const trees = observed === Cover.TREES;
    const wetCover = observed === Cover.WETLAND || observed === Cover.MOSS;
    const openCover = observed === Cover.GRASS || observed === Cover.SHRUBS;
    const fen = height < 44 && slope < 3.4 ? influence(u, v, fens) : 0;
    const tidal = tide[index] < 150;
    if (height < 11 && slope < 2.7 && shore < 13 && (tidal || wetCover || fen > .40)) return Biome.SALT_MARSH;
    if (height < 31 && slope < 2.6 && (fen > .39 || wetCover && (ridge < .18 || riparian > .5))) return Biome.FEN;

    const treeline = 676 - north * 160 - wind * 88 + southAspect * 29 + patch * 36;
    if (height > 145 && height < 720 && influence(u, v, limestone) > .48
      && (observed === Cover.BARE || slope > 10 && ridge > -.26)) return Biome.LIMESTONE_PAVEMENT;
    if (height > 355 && slope > (observed === Cover.BARE ? 19 : 30) && (height > treeline || ridge > .3)) return Biome.CRAG;
    if (height > treeline + 175 || observed === Cover.BARE && height > treeline + 75) return Biome.MOUNTAIN;
    if (height > treeline) return slope < 10 && wet > .73 && ridge < .31 ? Biome.BLANKET_BOG : Biome.MONTANE_GRASS;

    if (peat > .52 && height > 56 && slope < 8.5 && wet + patch * .10 > .68 && ridge < .38
      && (!trees || north > .84 && peat > .75)) return Biome.BLANKET_BOG;
    if (height < 110 && slope < 3.8 && (wetCover || wet > .73 && riparian > .59 && ridge < .04)) {
      return (trees || height > 14 && wetCover && local > .34) && shore > 3 ? Biome.WET_WOODLAND : Biome.MARSH;
    }
    if (height > 155 && slope < 9.2 && ridge < .37 && (wetCover || !trees && wet + patch * .09 > .731)) return Biome.BLANKET_BOG;
    const pine = height > 125 && slope < 27 && wind < .76 ? influence(u, v, pineDistricts) : 0;
    if (pine > .32 && wet < .86 && (trees || patch + local * .42 > .12)) return Biome.PINEWOOD;
    if (height > 232 + patch * 55 && (wet > .56 || moor + local * .16 > .49)
      && (wind > .48 || openCover && (!trees || moor > .75))) return Biome.HEATHER_MOOR;

    const chalkGround = height > 32 && height < 325 ? influence(u, v, chalk) : 0;
    if (chalkGround > .37 && !trees && wet < .67 && (ridge > -.19 || slope > 3.8)) return Biome.CHALK_DOWNS;
    if (height < 350 && !trees && (observed === Cover.SHRUBS || (wind > .42 && wet < .61 && patch + local * .24 > .24))) return Biome.GORSE_HEATH;

    const canopy = noise(u / (15 * TERRAIN_SCALE), v / (17 * TERRAIN_SCALE) + 5) * .49
      + patch * .13 + local * .065 + wet * .31 - wind * .16 + (trees ? .25 : openCover ? -.032 : 0);
    if (height < 155 && slope < 8.2 && wet > .66 && riparian > .57 && ridge < .02 && shore > 2
      && canopy + wet * .19 > .33) return Biome.WET_WOODLAND;
    const royal = influence(u, v, royalWoodland);
    if (royal > .39 && canopy + royal * .36 > .37 && height < 275) return Biome.ROYAL_FOREST;
    if (shore > 2 && canopy > .30) {
      if (height > 215 && (north > .46 || wet > .69)) return Biome.UPLAND_BIRCH;
      if (north < .41 && (chalkGround > .12 || wet < .58 && southAspect > .05)) return Biome.BEECH_WOODLAND;
      return Biome.OAK_WOODLAND;
    }
    if (height > 280 && wet > .58 && !trees) return Biome.HEATHER_MOOR;
    if (height < 250 && wet > .44 && wet < .77 && (riparian > .18 || slope < 2.8 && ridge < .08)
      && patch + local * .25 > -.16) return Biome.HAY_MEADOW;
    return Biome.GRASSLAND;
  };
}
