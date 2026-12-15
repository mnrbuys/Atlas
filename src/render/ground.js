import { paintWaterDetail } from "./water-detail.js";
import { BIOME_PALETTES, Biome, TERRAIN_HEIGHT, TERRAIN_SCALE, TERRAIN_WIDTH, TERRAIN_TILE_HEIGHT, TERRAIN_TILE_WIDTH, TILE_HEIGHT, TILE_WIDTH } from "../config.js";
import { clamp, fade, hash, mix, perlin } from "../math.js";
import { tintSeasonalLand } from "./seasonal.js";
import { groundKind, varyGround, wearAt } from "./ground-variation.js";
import { lakeDepth, OPEN_WATER, paintWater, seaDepth, SHORE_UNITS, WATER_SURFACE } from "../world/water-material.js";

// The overview keeps the cartographic swatches. The close view uses these
// lower-saturation ground colours underneath the vegetation and rock scatter.
const LAND_MATERIALS = {
  [Biome.SALT_MARSH]: [88, 104, 77],
  [Biome.MARSH]: [78, 100, 64],
  [Biome.FEN]: [71, 95, 66],
  [Biome.GRASSLAND]: [95, 116, 75],
  [Biome.HAY_MEADOW]: [108, 126, 79],
  [Biome.OAK_WOODLAND]: [65, 87, 55],
  [Biome.BEECH_WOODLAND]: [76, 94, 57],
  [Biome.WET_WOODLAND]: [61, 91, 70],
  [Biome.ROYAL_FOREST]: [57, 79, 51],
  [Biome.PINEWOOD]: [58, 82, 67],
  [Biome.UPLAND_BIRCH]: [96, 108, 71],
  [Biome.MONTANE_GRASS]: [108, 106, 78],
  [Biome.FRESHWATER]: WATER_SURFACE,
  [Biome.CHALK_DOWNS]: [120, 127, 86],
  [Biome.GORSE_HEATH]: [100, 104, 62],
  [Biome.HEATHER_MOOR]: [95, 86, 87],
  [Biome.BLANKET_BOG]: [76, 83, 75],
  [Biome.MOUNTAIN]: [118, 114, 100],
  [Biome.CRAG]: [96, 105, 99],
  [Biome.LIMESTONE_PAVEMENT]: [135, 134, 112],
};

// Relative contributions from clumped ground cover, fine mottling and grain.
const TEXTURES = {
  [Biome.FRESHWATER]: [0, 1, 1],
  [Biome.SALT_MARSH]: [13, 6, 2],
  [Biome.MARSH]: [13, 7, 3],
  [Biome.FEN]: [17, 7, 3],
  [Biome.HAY_MEADOW]: [11, 4, 6],
  [Biome.CHALK_DOWNS]: [8, 8, 11],
  [Biome.HEATHER_MOOR]: [18, 9, 4],
  [Biome.GORSE_HEATH]: [16, 7, 8],
  [Biome.BLANKET_BOG]: [19, 12, 3],
  [Biome.OAK_WOODLAND]: [10, 8, 10],
  [Biome.BEECH_WOODLAND]: [8, 9, 10],
  [Biome.WET_WOODLAND]: [14, 8, 8],
  [Biome.PINEWOOD]: [14, 7, 9],
  [Biome.UPLAND_BIRCH]: [12, 8, 7],
  [Biome.MONTANE_GRASS]: [13, 9, 8],
  [Biome.CRAG]: [12, 14, 11],
  [Biome.LIMESTONE_PAVEMENT]: [9, 14, 14],
};
const DEFAULT_TEXTURE = [9, 5, 6];

const ALTITUDE_TINT = [9, 5, 0];

// Warm highlights and cooler shadows preserve the underlying biome colours.
function litChannel(value, shade, channel) {
  if (shade > 0) return value + shade * (66 - channel * 10);
  return value * (1 + shade * (.85 - channel * .095));
}

export function terrainColor(terrain, index, u, v, color, tide = 0) {
  const biome = terrain.biome[index];
  const grain = (hash(u, v, 36) - .5) * 7;
  if (terrain.lake[index]) {
    const distance = Math.max(0, -terrain.lakeDistance[index] * .1);
    paintWater(color, 0, lakeDepth(distance), .47 * (1 - fade(clamp(distance / 1.6, 0, 1))), grain);
    return;
  }
  if (!terrain.land[index]) {
    const distance = Math.max(0, terrain.seaDepth[index] * .1 - .5);
    paintWater(color, 0, seaDepth(distance), .55 * (1 - fade(clamp(distance / 2.5, 0, 1))), grain * .65,
      tide);
    return;
  }
  const base = BIOME_PALETTES[biome].color;
  const light = grain + (terrain.coast[index] < 16 * TERRAIN_SCALE ? 8 : 0);
  const shade = terrain.hillshade[index];
  for (let channel = 0; channel < 3; channel++) {
    color[channel] = clamp(Math.round(litChannel(base[channel], shade, channel) + light), 0, 255);
  }
}

function paintBaseMaterial(terrain, index, biome, u, v, data, offset) {
  const land = terrain.land[index];
  const base = LAND_MATERIALS[biome] ?? (biome === Biome.ESTUARY ? [79, 116, 109] : OPEN_WATER);
  const depth = land ? 0 : Math.exp(-terrain.seaDepth[index] / 86);
  const light = land ? perlin(u / 13, v / 13, 36) * 10 + (hash(u, v, 36) - .5) * 4 : depth * 11;
  const shade = terrain.lake[index] ? 0 : terrain.hillshade[index];
  const altitude = land ? fade(clamp((terrain.elevation[index] - 240) / 610, 0, 1)) : 0;
  for (let k = 0; k < 3; k++) {
    const material = base[k] + altitude * ALTITUDE_TINT[k];
    const shaded = shade < 0
      ? material * (1 + shade * (.76 - k * .13)) - Math.abs(shade) * (11 - k * 4)
      : material + shade * (82 - k * 14);
    data[offset + k] = shaded + light;
  }
}

function makeGrain() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 208;
  const context = canvas.getContext("2d");
  const image = context.createImageData(canvas.width, canvas.height);
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const tone = hash(x, y, 711);
      const i = (x + y * canvas.width) * 4;
      const light = tone > .53;
      image.data[i] = light ? 189 : 34;
      image.data[i + 1] = light ? 183 : 38;
      image.data[i + 2] = light ? 145 : 25;
      image.data[i + 3] = Math.min(46, Math.abs(tone - .5) * 73);
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

function blendTexels(data, offset, below, a, b) {
  return mix(mix(data[offset], data[offset + 3], a), mix(data[below], data[below + 3], a), b);
}

function sampleMaterial(data, pigments, width, u, v, mottle, warp, grain, out, index) {
  const x = Math.floor(u);
  const y = Math.floor(v);
  const offset = (y * width + x) * 3;
  const below = offset + width * 3;
  const a = u - x;
  const b = v - y;
  const brightness = mottle * blendTexels(pigments, offset, below, a, b)
    + warp * blendTexels(pigments, offset + 1, below + 1, a, b)
    + grain * blendTexels(pigments, offset + 2, below + 2, a, b);
  for (let k = 0; k < 3; k++) {
    out[index + k] = blendTexels(data, offset + k, below + k, a, b) + brightness;
  }
  out[index + 3] = 255;
  return brightness;
}

export function makeGroundPainter(terrain, shoreline, waterways) {
  function materialsFor(season, x, y, right, bottom) {
    // Include bilinear neighbors and texture warp in a chunk-local buffer on the playable grid.
    const leftTile = Math.floor(x / TILE_WIDTH + y / TILE_HEIGHT) - 2;
    const topTile = Math.floor(y / TILE_HEIGHT - right / TILE_WIDTH) - 2;
    const rightTile = Math.ceil(right / TILE_WIDTH + bottom / TILE_HEIGHT) + 2;
    const bottomTile = Math.ceil(bottom / TILE_HEIGHT - x / TILE_WIDTH) + 2;
    const width = rightTile - leftTile + 1;
    const pigments = new Uint8Array(width * (bottomTile - topTile + 1) * 3);
    const base = new Uint8ClampedArray(pigments.length);
    const tinted = season && season !== "spring" ? new Uint8ClampedArray(base.length) : base;
    for (let v = topTile; v <= bottomTile; v++) {
      for (let u = leftTile; u <= rightTile; u++) {
        const i = terrain.index(u, v);
        const cell = (v - topTile) * width + u - leftTile;
        const offset = cell * 3;
        const biome = terrain.biomeAt(u, v);
        pigments.set(TEXTURES[biome] ?? DEFAULT_TEXTURE, offset);
        if (i < 0) base.set(OPEN_WATER, offset);
        else paintBaseMaterial(terrain, i, biome, u, v, base, offset);
        if (tinted === base) continue;
        for (let k = 0; k < 3; k++) tinted[offset + k] = base[offset + k];
        if (season === "winter" ? i >= 0 && terrain.land[i]
          : terrain.land[i] && !terrain.estuary[i] && !terrain.lake[i]) {
          // Winter snow covers every land cell here; the snow line along water
          // is cut per pixel from smooth water-edge distances instead of
          // following the terrain grid, which left stepped diamonds.
          const coverage = season === "winter" ? 1 : clamp(shoreline.coastDistance[i] * 1.45, 0, 1);
          tintSeasonalLand(tinted, offset, season, biome, terrain.hillshade[i], coverage);
        }
      }
    }
    return {base, tinted, pigments, width, leftTile, topTile};
  }
  const grain = makeGrain();
  const texture = document.createElement("canvas");
  const texels = texture.getContext("2d");
  let waterGrid;
  const coastSample = {};
  // Fraction of the four surrounding terrain cells that are dry land.
  function dryFraction(cu, cv) {
    const x = Math.floor(cu), y = Math.floor(cv), a = cu - x, b = cv - y;
    const dry = (u, v) => {
      const i = terrain.sampleIndex(u, v);
      return terrain.land[i] && !terrain.estuary[i] && !terrain.lake[i] ? 1 : 0;
    };
    return mix(mix(dry(x, y), dry(x + 1, y), a), mix(dry(x, y + 1), dry(x + 1, y + 1), a), b);
  }
  // 0 = bare bank, 1 = full snow. Smooth in every direction, with a ragged
  // drift line so the edge does not read as an offset copy of the water line.
  function snowCover(px, py, cu, cv, riverEdge) {
    const ragged = perlin(px / 9, py / 6, 611) * .65 + perlin(px / 3.2, py / 2.4, 612) * .35;
    const dry = dryFraction(cu, cv);
    const inland = fade(clamp((dry - .06 + ragged * .1) / .22, 0, 1));
    if (!inland) return 0;
    shoreline.sampleWorld(px, py, coastSample);
    const shore = Math.min(coastSample.distance, shoreline.freshwaterWorld(px, py)) * SHORE_UNITS;
    const edge = Math.min(shore, riverEdge ?? Infinity);
    const margin = 1.2 + (ragged + .5) * 3.2;
    return inland * fade(clamp((edge - margin) / 4.5, 0, 1));
  }
  // `worn` lists building footprints ({u0, v0, u1, v1} in map tiles) near the
  // chunk; the ground around them is trampled to bare earth.
  return (context, [left, top, right, bottom], step, season, close, worn = []) => {
    // Shared world-space texel origins keep noise and blending identical across chunk edges.
    const startX = Math.floor(left / step) * step;
    const startY = Math.floor(top / step) * step;
    texture.width = Math.ceil((right - startX) / step) + 1;
    texture.height = Math.ceil((bottom - startY) / step) + 1;
    const {base, tinted, pigments, width, leftTile, topTile} =
      materialsFor(season, startX, startY, startX + texture.width * step, startY + texture.height * step);
    const image = texels.createImageData(texture.width, texture.height);
    const count = texture.width * texture.height;
    if (close) {
      if (!waterGrid || waterGrid.edges.length < count) {
        waterGrid = {edges: new Float32Array(count), exposure: new Uint8Array(count)};
      }
      waterGrid.edges.fill(Infinity, 0, count);
    }
    const winter = season === "winter";
    const channels = waterways.rasterChannels(startX, startY, texture.width, texture.height, step);
    for (let y = 0; y < texture.height; y++) {
      for (let x = 0; x < texture.width; x++) {
        const px = startX + (x + .5) * step;
        const py = startY + (y + .5) * step;
        const mottle = perlin(px / 62, py / 42, 41);
        const warp = perlin(px / 28 + 8, py / 22 - 5, 43);
        const u = px / TILE_WIDTH + py / TILE_HEIGHT - .5 - leftTile;
        const v = py / TILE_HEIGHT - px / TILE_WIDTH - .5 - topTile;
        const pixel = x + y * texture.width;
        const index = 4 * pixel;
        const coastU = px / TERRAIN_TILE_WIDTH + py / TERRAIN_TILE_HEIGHT - .5;
        const coastV = py / TERRAIN_TILE_HEIGHT - px / TERRAIN_TILE_WIDTH - .5;
        const nearest = terrain.sampleIndex(Math.round(coastU), Math.round(coastV));
        const grain = hash(Math.floor(px / step), Math.floor(py / step), 52) - .5;
        const su = u + mottle * .45, sv = v + warp * .48;
        let liquid, brightness;
        if (winter) {
          const snow = snowCover(px, py, coastU, coastV, channels?.edge[pixel]);
          liquid = snow < .5;
          brightness = sampleMaterial(base, pigments, width, su, sv, mottle, warp, grain, image.data, index);
          if (snow > 0) {
            const r = image.data[index], g = image.data[index + 1], b = image.data[index + 2];
            sampleMaterial(tinted, pigments, width, su, sv, mottle, warp, grain, image.data, index);
            image.data[index] = mix(r, image.data[index], snow);
            image.data[index + 1] = mix(g, image.data[index + 1], snow);
            image.data[index + 2] = mix(b, image.data[index + 2], snow);
          }
        } else {
          // Let the original coastal and river materials show through under flowing water.
          liquid = !terrain.land[nearest] || terrain.estuary[nearest] || terrain.lake[nearest];
          brightness = sampleMaterial(liquid ? base : tinted, pigments, width, su, sv,
            mottle, warp, grain, image.data, index);
        }
        // River channels and their banks are left to the shoreline painter.
        const inChannel = channels ? channels.edge[pixel] < .5 : false;
        if (!liquid && !inChannel) {
          const tu = u + leftTile + .5, tv = v + topTile + .5;
          const kind = groundKind(terrain.biomeAt(Math.floor(tu), Math.floor(tv)));
          const wear = worn.length ? wearAt(tu, tv, worn, px, py, close) : 0;
          varyGround(image.data, index, px, py, kind, close, wear, winter);
        }
        if (coastU >= 0 && coastV >= 0 && coastU < TERRAIN_WIDTH - 1 && coastV < TERRAIN_HEIGHT - 1) {
          shoreline.paint(coastU, coastV, image.data, index, step, channels, pixel, brightness, close ? waterGrid : null);
        }
      }
    }
    texels.putImageData(image, 0, 0);
    context.imageSmoothingEnabled = true;
    context.drawImage(texture, startX, startY, texture.width * step, texture.height * step);
    context.fillStyle = context.createPattern(grain, "repeat");
    context.fillRect(left, top, right - left, bottom - top);
    if (close) paintWaterDetail(context, waterGrid, waterways, startX, startY, texture.width, texture.height, step);
  };
}
