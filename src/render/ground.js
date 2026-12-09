import { BIOME_PALETTES, Biome, COASTAL_SHELF, MAP_HEIGHT, MAP_SCALE, MAP_WIDTH, TILE_HEIGHT, TILE_WIDTH } from "../config.js";
import { clamp, fade, hash, mix, perlin } from "../math.js";
import { tintSeasonalLand } from "./seasonal.js";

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
  [Biome.ROYAL_FOREST]: [57, 79, 51],
  [Biome.CHALK_DOWNS]: [120, 127, 86],
  [Biome.GORSE_HEATH]: [100, 104, 62],
  [Biome.HEATHER_MOOR]: [95, 86, 87],
  [Biome.BLANKET_BOG]: [76, 83, 75],
  [Biome.MOUNTAIN]: [118, 114, 100],
  [Biome.CRAG]: [96, 105, 99],
  [Biome.LIMESTONE_PAVEMENT]: [135, 134, 112],
};

const DEEP_WATER = [52, 95, 109];
const ALTITUDE_TINT = [9, 5, 0];

// Warm highlights and cooler shadows preserve the underlying biome colours.
function litChannel(value, shade, channel) {
  if (shade > 0) return value + shade * (66 - channel * 10);
  return value * (1 + shade * (.85 - channel * .095));
}

export function terrainColor(terrain, index, u, v, color) {
  const biome = terrain.biome[index];
  const base = BIOME_PALETTES[biome].color;
  let light = (hash(u, v, 36) - .5) * 7;
  if (terrain.land[index]) {
    if (terrain.coast[index] < 16 * MAP_SCALE) light += 8;
  } else if (biome === Biome.SEA) {
    light += (1 - terrain.seaDepth[index] / COASTAL_SHELF) * 17;
  } else if (biome === Biome.DEEP_OCEAN) {
    light = light * .5 + 26 * Math.exp(-(terrain.seaDepth[index] - COASTAL_SHELF) / (235 * MAP_SCALE));
  }
  const shade = terrain.hillshade[index];
  for (let channel = 0; channel < 3; channel++) {
    color[channel] = clamp(Math.round(litChannel(base[channel], shade, channel) + light), 0, 255);
  }
}

function makeMaterialMap(terrain) {
  const data = new Uint8ClampedArray(terrain.biome.length * 3);
  for (let v = 0; v < MAP_HEIGHT; v++) {
    for (let u = 0; u < MAP_WIDTH; u++) {
      const index = v * MAP_WIDTH + u;
      const biome = terrain.biome[index];
      const land = terrain.land[index];
      const base = LAND_MATERIALS[biome] ?? (biome === Biome.ESTUARY ? [79, 116, 109] : DEEP_WATER);
      const depth = land ? 0 : Math.exp(-terrain.seaDepth[index] / 86);
      const light = land ? perlin(u / 6.5, v / 6.5, 36) * 10 + (hash(u, v, 36) - .5) * 4 : depth * 11;
      const shade = terrain.hillshade[index];
      const altitude = land ? fade(clamp((terrain.elevation[index] - 240) / 610, 0, 1)) : 0;
      for (let k = 0; k < 3; k++) {
        const material = base[k] + altitude * ALTITUDE_TINT[k];
        const shaded = shade < 0
          ? material * (1 + shade * (.76 - k * .13)) - Math.abs(shade) * (11 - k * 4)
          : material + shade * (82 - k * 14);
        data[index * 3 + k] = shaded + light;
      }
    }
  }
  return data;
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

function sampleMaterial(data, u, v, brightness, out, index) {
  if (u < 0 || v < 0 || u > MAP_WIDTH - 1 || v > MAP_HEIGHT - 1) {
    out[index] = DEEP_WATER[0];
    out[index + 1] = DEEP_WATER[1];
    out[index + 2] = DEEP_WATER[2];
    out[index + 3] = 255;
    return;
  }

  const x = Math.min(MAP_WIDTH - 2, Math.floor(u));
  const y = Math.min(MAP_HEIGHT - 2, Math.floor(v));
  const offset = (y * MAP_WIDTH + x) * 3;
  const below = offset + MAP_WIDTH * 3;
  const a = u - x;
  const b = v - y;
  for (let k = 0; k < 3; k++) {
    const top = mix(data[offset + k], data[offset + k + 3], a);
    const bottom = mix(data[below + k], data[below + k + 3], a);
    out[index + k] = mix(top, bottom, b) + brightness;
  }
  out[index + 3] = 255;
}

export function makeGroundPainter(terrain, shoreline, waterways) {
  const base = makeMaterialMap(terrain);
  const seasonalMaps = new Map();

  function materialsFor(season) {
    if (!season || season === "spring") return base;
    if (seasonalMaps.has(season)) return seasonalMaps.get(season);
    const data = new Uint8ClampedArray(base);
    for (let i = 0; i < terrain.land.length; i++) {
      if (!terrain.land[i] || terrain.estuary[i]) continue;
      const coverage = clamp(shoreline.coastDistance[i] * 1.45, 0, 1);
      tintSeasonalLand(data, i * 3, season, terrain.biome[i], terrain.hillshade[i], coverage);
    }
    seasonalMaps.set(season, data);
    return data;
  }
  const grain = makeGrain();
  const texture = document.createElement("canvas");
  const texels = texture.getContext("2d");
  return (context, [left, top, right, bottom], step, season) => {
    // Shared world-space texel origins keep noise and blending identical across chunk edges.
    const data = materialsFor(season);
    const startX = Math.floor(left / step) * step;
    const startY = Math.floor(top / step) * step;
    texture.width = Math.ceil((right - startX) / step) + 1;
    texture.height = Math.ceil((bottom - startY) / step) + 1;
    const image = texels.createImageData(texture.width, texture.height);
    for (let y = 0; y < texture.height; y++) {
      for (let x = 0; x < texture.width; x++) {
        const px = startX + (x + .5) * step;
        const py = startY + (y + .5) * step;
        const mottle = perlin(px / 62, py / 42, 41);
        const warp = perlin(px / 28 + 8, py / 22 - 5, 43);
        const u = px / TILE_WIDTH + py / TILE_HEIGHT - .5 + mottle * .26;
        const v = py / TILE_HEIGHT - px / TILE_WIDTH - .5 + warp * .27;
        const brightness = mottle * 9 + warp * 5
          + (hash(Math.floor(px / step), Math.floor(py / step), 52) - .5) * 6;
        const index = 4 * (x + y * texture.width);
        const coastU = px / TILE_WIDTH + py / TILE_HEIGHT - .5;
        const coastV = py / TILE_HEIGHT - px / TILE_WIDTH - .5;
        const nearest = terrain.index(Math.round(coastU), Math.round(coastV));
        // Let the original coastal and river materials show through under flowing water.
        const liquid = !terrain.land[nearest] || terrain.estuary[nearest]
          || (season === "winter" && terrain.streamDistance[nearest] < 52 && waterways.distance(px, py) < .3);
        sampleMaterial(liquid ? base : data, u, v, brightness, image.data, index);
        if (u >= 0 && v >= 0 && u < MAP_WIDTH - 1 && v < MAP_HEIGHT - 1) {
          shoreline.paint(coastU, coastV, image.data, index);
          if (Math.abs(shoreline.coastDistance[nearest]) < 1.5) {
            for (let channel = 0; channel < 3; channel++) image.data[index + channel] += brightness * .42;
          }
        }
      }
    }
    texels.putImageData(image, 0, 0);
    context.imageSmoothingEnabled = true;
    context.drawImage(texture, startX, startY, texture.width * step, texture.height * step);
    context.fillStyle = context.createPattern(grain, "repeat");
    context.fillRect(left, top, right - left, bottom - top);
  };
}
