import { Biome, WOODLAND_BIOMES, TERRAIN_HEIGHT, TERRAIN_WIDTH } from "../config.js";
import { clamp, fade, hash, mix, perlin } from "../math.js";
import { unproject } from "../world/grid.js";

const MEADOW = new Set([Biome.GRASSLAND, Biome.HAY_MEADOW]);
const SNOW = [229, 237, 241];
const SUMMER_GREEN = [94, 121, 77];
const GOLD = [166, 151, 87];
const RUSSET = [112, 95, 67];
const DORMANT = [102, 99, 77];

export function seasonalLayers(calendar) {
  const {season} = calendar.period;
  const p = calendar.monthProgress;
  const intensity = calendar.seasonIntensity;
  const layers = [];
  function add(style, opacity) {
    const alpha = Math.round(clamp(opacity, 0, 1) * 40) / 40;
    if (alpha > 0) layers.push({style, alpha});
  }

  // Dormant vegetation carries through the winter, even during a thaw.
  const month = calendar.month;
  if (month === 11) {
    add("autumn", intensity * .90);
    add("dormant", fade(p) * .88);
  } else {
    const dormant = season === "winter" ? .88 : month === 3 ? .88 * (1 - fade(p)) : 0;
    add("dormant", dormant * (1 - intensity * .72));
    add(season, intensity);
  }
  return layers;
}

export function tintSeasonalLand(color, at, season, biome, shade, coverage = 1) {
  if (!season || !coverage) return;
  let palette, strength;
  if (season === "winter") {
    palette = SNOW;
    strength = .94;
  } else if (season === "summer") {
    if (biome === Biome.CHALK_DOWNS) { palette = GOLD; strength = .75; }
    else if (MEADOW.has(biome)) { palette = SUMMER_GREEN; strength = .56; }
  } else if (season === "autumn" && WOODLAND_BIOMES.has(biome)) {
    palette = RUSSET;
    strength = .42;
  } else if (season === "dormant") {
    palette = DORMANT;
    strength = .31;
  }
  if (!palette) return;
  for (let k = 0; k < 3; k++) {
    const tone = season === "winter" ? shade * (shade < 0 ? 93 : 24) : shade * 46;
    color[at+k] = mix(color[at+k], palette[k] + tone, strength * coverage);
  }
}

export function paintSpringFlowers(context, bounds, terrain, waterways, tier, inField) {
  const [left, top, right, bottom] = bounds;
  const step = tier === 0 ? 11 : tier === 1 ? 6 : 4.5;
  const colors = ["#bd5856c4", "#e1c45ebd", "#9c78b5b0"];
  for (let j = Math.floor(top / step); j <= bottom / step; j++) {
    for (let i = Math.floor(left / step); i <= right / step; i++) {
      const seed = hash(i, j, 521);
      const x = (i + hash(i, j, 522)) * step;
      const y = (j + hash(i, j, 523)) * step;
      if (inField?.(x, y) || seed < .63 - perlin(x / 44, y / 27, 524) * .49) continue;
      const [u, v] = unproject(x, y);
      const index = terrain.index(Math.floor(u), Math.floor(v));
      if (!MEADOW.has(terrain.biomeAt(Math.floor(u), Math.floor(v))) || terrain.estuary[index] || waterways.distance(x, y) < 2) continue;
      const size = (tier === 0 ? .84 : .46) + seed * .61;
      context.fillStyle = "#52603a96";
      context.fillRect(x, y, .32, .91);
      context.fillStyle = colors[Math.floor(hash(i, j, 525) * colors.length)];
      context.fillRect(x - .11, y - .64, size, size * .82);
      if (tier === 2 && seed > .86) {
        context.fillStyle = "#e3d8a8b0";
        context.fillRect(x + size * .28, y - .60, .27, .27);
      }
    }
  }
}

export function makeSeasonalAtlas(terrain, style) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(TERRAIN_WIDTH / 2);
  canvas.height = Math.ceil(TERRAIN_HEIGHT / 2);
  const context = canvas.getContext("2d");
  const image = context.createImageData(canvas.width, canvas.height);
  const colors = {winter: SNOW, summer: SUMMER_GREEN, autumn: RUSSET, dormant: DORMANT, spring: [146, 169, 96]};
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const i = y * 2 * TERRAIN_WIDTH + x * 2;
      const ids = [i,i+1,i+TERRAIN_WIDTH,i+TERRAIN_WIDTH+1];
      if (!ids.every(index => terrain.land[index] && !terrain.estuary[index] && !terrain.lake[index] && terrain.streamDistance[index] > 25)) continue;
      const biome = terrain.biome[i];
      if (style === "autumn" && !WOODLAND_BIOMES.has(biome)) continue;
      if ((style === "spring" || style === "summer") && !MEADOW.has(biome) && biome !== Biome.CHALK_DOWNS) continue;
      const color = style === "summer" && biome === Biome.CHALK_DOWNS ? GOLD : colors[style];
      const offset = (y * canvas.width + x) * 4;
      for (let k = 0; k < 3; k++) image.data[offset+k] = color[k] + terrain.hillshade[i] * 63;
      image.data[offset+3] = style === "winter" ? 181 : style === "spring" ? 54 : 99;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
}
