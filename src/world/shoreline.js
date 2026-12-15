import { Biome, TERRAIN_HEIGHT, TERRAIN_SCALE, TERRAIN_WIDTH, TERRAIN_TILE_HEIGHT, TERRAIN_TILE_SPAN, TERRAIN_TILE_WIDTH } from "../config.js";
import { clamp, fade, mix, perlin } from "../math.js";
import { joinWaterEdges, lakeDepth, seaDepth, SHORE_UNITS, WATER_SHOAL, waterChannel, waterGrain } from "./water-material.js";

export const Shore = Object.freeze({ SAND: 0, ROCK: 1, MARSH: 2 });

const TIDE_REACH = 13 * TERRAIN_SCALE;
const SAND = [172, 149, 103];
const ROCK = [106, 113, 103];
const MUD = [119, 117, 84];
const MARSH = [99, 117, 73];
const WET_EARTH = [75, 70, 52];
const LAKE_GRAVEL = [151, 144, 109];
const LAKE_BED = [104, 139, 120];
const SILT = [139, 139, 95];
const SEABED = [[111, 147, 130], [84, 123, 118], [111, 126, 100]];

function tileIndex(u, v) {
  return clamp(v, 0, TERRAIN_HEIGHT - 1) * TERRAIN_WIDTH + clamp(u, 0, TERRAIN_WIDTH - 1);
}

function tidalInfluence(terrain) {
  const distance = new Uint8Array(terrain.land.length).fill(255);
  const queue = new Int32Array(distance.length);
  let count = 0;
  for (let i = 0; i < distance.length; i++) {
    if (!terrain.estuary[i]) continue;
    queue[count++] = i;
    distance[i] = 0;
  }
  for (let head = 0; head < count; head++) {
    const i = queue[head];
    if (distance[i] >= TIDE_REACH) continue;
    const u = i % TERRAIN_WIDTH;
    const v = Math.floor(i / TERRAIN_WIDTH);
    for (const j of [tileIndex(u - 1, v), tileIndex(u + 1, v), tileIndex(u, v - 1), tileIndex(u, v + 1)]) {
      if (distance[j] !== 255) continue;
      if (terrain.land[j] && terrain.coast[j] > 22 * TERRAIN_SCALE && !terrain.estuary[j]) continue;
      distance[j] = distance[i] + 1;
      queue[count++] = j;
    }
  }
  return Float32Array.from(distance, value => 1 - fade(clamp(value / TIDE_REACH, 0, 1)));
}

function interpolate(field, index, x, y) {
  return mix(mix(field[index], field[index + 1], x),
    mix(field[index + TERRAIN_WIDTH], field[index + TERRAIN_WIDTH + 1], x), y);
}

function tint(rgb, offset, target, amount) {
  for (let channel = 0; channel < 3; channel++) {
    rgb[offset + channel] = mix(rgb[offset + channel], target[channel], amount);
  }
}

export function makeShoreline(terrain) {
  const distance = Float32Array.from(terrain.land, (land, i) =>
    land ? terrain.coast[i] * .1 - .5 : .5 - terrain.seaDepth[i] * .1);
  const influence = tidalInfluence(terrain);
  const rock = new Uint8Array(distance.length);
  const marsh = new Uint8Array(distance.length);

  for (let v = 1; v < TERRAIN_HEIGHT - 1; v++) {
    for (let u = 1; u < TERRAIN_WIDTH - 1; u++) {
      const i = v * TERRAIN_WIDTH + u;
      if (Math.abs(distance[i]) > 6) continue;
      const dx = distance[i + 1] - distance[i - 1];
      const dy = distance[i + TERRAIN_WIDTH] - distance[i - TERRAIN_WIDTH];
      const magnitude = Math.hypot(dx, dy) || 1;
      const inland = 3 * TERRAIN_SCALE + Math.max(0, -distance[i]);
      const next = tileIndex(Math.round(u + dx * inland / magnitude), Math.round(v + dy * inland / magnitude));
      const elevation = terrain.elevation[next];
      const patch = perlin(u / (11 * TERRAIN_SCALE), v / (11 * TERRAIN_SCALE), 75);
      const salt = terrain.biome[next] === Biome.SALT_MARSH || terrain.biome[i] === Biome.SALT_MARSH;
      const sheltered = fade(clamp((Math.max(influence[i], influence[next]) - .22) / .28, 0, 1));
      const wet = fade(clamp((terrain.moisture[next] - .49) / .19, 0, 1));
      const flat = 1 - fade(clamp((elevation - 6) / 18, 0, 1));
      const steep = fade(clamp((elevation - 12 - 12 * patch) / 27, 0, 1));
      const sediment = 1 - fade(clamp((patch - .06) / .32, 0, 1));
      const exposed = (1 - sheltered) * fade(clamp((patch - .17) / .31, 0, 1));
      const tidalMarsh = Math.max(salt ? .88 : 0, sheltered * flat * Math.max(wet, sediment));
      marsh[i] = Math.round(255 * tidalMarsh);
      rock[i] = Math.round(255 * Math.max(steep, exposed) * (1 - tidalMarsh));
    }
  }

  function sample(u, v, result) {
    const x = clamp(Math.floor(u), 0, TERRAIN_WIDTH - 2);
    const y = clamp(Math.floor(v), 0, TERRAIN_HEIGHT - 2);
    const dx = clamp(u - x, 0, 1);
    const dy = clamp(v - y, 0, 1);
    const index = tileIndex(x, y);

    result.distance = interpolate(distance, index, dx, dy);
    result.tide = interpolate(influence, index, dx, dy);
    if (Math.abs(result.distance) > 4.6) {
      result.rock = result.marsh = 0;
      result.width = 0;
      return result;
    }

    // At sub-tile scale the same coherent noise drives the bank line and its props.
    const edge = perlin(u / .49, v / .30, 93);
    result.distance += edge * .15 + perlin(u * 8, v * 8, 95) * .065;
    // Use continuous material weights for both the exposed bank and the
    // seabed. Nearest-cell lookup stamped diamond-shaped shoals into estuaries.
    result.rock = interpolate(rock, index, dx, dy) / 255;
    result.marsh = interpolate(marsh, index, dx, dy) / 255;
    result.width = .60 - result.rock * .14 + result.marsh * .31 + edge * .11;
    return result;
  }

  function freshwater(u, v) {
    const x = Math.floor(u), y = Math.floor(v);
    if (!terrain.lakeDistance || x < 0 || y < 0 || x >= TERRAIN_WIDTH - 1 || y >= TERRAIN_HEIGHT - 1) return Infinity;
    const index = y * TERRAIN_WIDTH + x;
    const centerU = Math.round(u), centerV = Math.round(v);
    const pond = terrain.pond?.[centerV * TERRAIN_WIDTH + centerU];
    const pondEdge = pond ? Math.hypot(u - centerU, v - centerV) - pond * .01 : Infinity;
    if (terrain.lakeDistance[index] > 50 && !pond) return Infinity;
    const distance = Math.min(pondEdge, interpolate(terrain.lakeDistance, index, u - x, v - y) * .1);
    return distance + perlin(u * 2.7, v * 2.7, 196) * (pond ? .074 : .17);
  }

  const pigment = {};
  const seabed = [0, 0, 0];
  return {
    influence,
    coastDistance: distance,
    freshwaterWorld(x, y) {
      return freshwater(x / TERRAIN_TILE_WIDTH + y / TERRAIN_TILE_HEIGHT - .5, y / TERRAIN_TILE_HEIGHT - x / TERRAIN_TILE_WIDTH - .5);
    },
    sampleWorld(x, y, result) {
      return sample(x / TERRAIN_TILE_WIDTH + y / TERRAIN_TILE_HEIGHT - .5,
        y / TERRAIN_TILE_HEIGHT - x / TERRAIN_TILE_WIDTH - .5, result);
    },
    paint(u, v, rgb, offset, step, channels, pixel, brightness = 0, detail) {
      const fresh = freshwater(u, v);
      const coast = sample(u, v, pigment);
      const lake = fresh < coast.distance;
      const shore = Math.min(fresh, coast.distance);
      const riverEdge = channels?.edge[pixel] ?? Infinity;
      const radius = Number.isFinite(riverEdge) ? channels.radius[pixel] : 0;
      const shorePixels = shore * SHORE_UNITS;
      const waterEdge = joinWaterEdges(shorePixels, riverEdge);
      if (detail) {
        detail.edges[pixel] = waterEdge;
        // Sheltered estuaries, lakes and channel mouths do not break like open sea.
        detail.exposure[pixel] = lake ? 0 : 255 * (1 - coast.marsh) * (1 - coast.tide)
          * fade(clamp((riverEdge - shorePixels) / 12, 0, 1));
      }

      if (shore >= 0) {
        if (fresh < .45) tint(rgb, offset, [104, 111, 82], fade(1 - fresh / .45) * .66);
        if (coast.distance < coast.width) {
          const edge = 1 - fade(clamp((coast.distance - coast.width * .64) / (coast.width * .36), 0, 1));
          for (let k = 0; k < 3; k++) {
            const material = SAND[k] + (ROCK[k] - SAND[k]) * coast.rock + (MARSH[k] - SAND[k]) * coast.marsh;
            rgb[offset + k] = mix(rgb[offset + k], material, edge);
          }
          if (coast.distance < .24) tint(rgb, offset, MUD, (1 - coast.distance / .24) * (.38 + coast.marsh * .43));
        }
        const bankWidth = detail && riverEdge < 9 ? 5.2 + perlin(u * 7, v * 7, 104) * 4 : 3;
        if (riverEdge >= 0 && riverEdge < bankWidth && shore > .03) {
          const wash = fade(1 - riverEdge / bankWidth) * (detail ? .78 : .32) * fade(clamp(shore * 3, 0, 1));
          for (let k = 0; k < 3; k++) rgb[offset + k] = mix(rgb[offset + k], channels.bankColor[pixel * 3 + k], wash);
        }
        if (detail && waterEdge >= 0 && waterEdge < 14) {
          const patch = perlin(u * 3.6, v * 3.6, 96);
          if (lake && shorePixels <= riverEdge) {
            tint(rgb, offset, LAKE_GRAVEL, .72 * fade(clamp(1 - waterEdge / (10 + patch * 6), 0, 1)));
          }
          // Dark saturated soil recedes into the dry beach or the grassy bank.
          const dampWidth = (riverEdge < shorePixels ? 2.85 : 6.5 + coast.marsh * 4) * (1 + patch * .55);
          tint(rgb, offset, WET_EARTH, .76 * fade(clamp(1 - waterEdge / dampWidth, 0, 1)));
        }
      }

      const shoreCoverage = fade(clamp(.5 - shorePixels / (step + 1.2), 0, 1));
      const riverCoverage = fade(clamp(.5 - riverEdge / (step + .9), 0, 1));
      const coverage = fade(clamp(.5 - waterEdge / (step + 1.2), 0, 1));
      if (coverage <= 0) return;
      // Measure depth through the full opening, including the part where the
      // river and the basin overlap. A separate depth would paint a dry bar.
      const shoreDepth = Math.max(0, -waterEdge / SHORE_UNITS);
      const shoalWidth = lake ? .94 : 1.7 + coast.marsh;
      const shallow = (1 - fade(clamp(shoreDepth / shoalWidth, 0, 1))) * (lake ? .72 : .75);
      const depth = lake ? lakeDepth(shoreDepth) : seaDepth(shoreDepth);
      const seaTide = lake ? 0 : coast.tide * (1 - shallow * .75);

      // The river and basin share one pigment. Just inside the shoreline the
      // channel takes on the basin's tint before its geometry fades away.
      const blendWidth = lake ? clamp(radius * 1.1, 7, 30) : Math.max(2.5, radius * .62);
      const inside = fade(clamp(.5 - shorePixels / (2 * blendWidth), 0, 1));
      const bankWeight = shoreCoverage * inside;
      const channelWeight = riverCoverage * (1 - inside);
      const weight = bankWeight + channelWeight;
      const blend = weight > 0 ? bankWeight / weight : (riverCoverage > 0 ? 0 : 1);
      const riverDepth = fade(clamp((-waterEdge / TERRAIN_TILE_SPAN - 1) / 23, 0, 1));
      const riverShoal = (1 - fade(clamp(-waterEdge / (Math.min(radius, 16 * TERRAIN_TILE_SPAN) * .57 + 1.3 * TERRAIN_TILE_SPAN), 0, 1))) * .59;
      const currentTide = radius ? channels.tide[pixel] : 0;
      const bars = detail ? perlin(u * 2.3 + v * 1.2, v * 3.8 - u * 3.6, 98) : 0;
      const shelf = detail ? 1 - fade(clamp(-waterEdge / (14 + bars * 7), 0, 1)) : 0;
      const sediment = detail && !lake ? coast.tide * (.27 + bars * .23 + shelf * .32) * (1 - depth) : 0;
      const grain = waterGrain(u * TERRAIN_TILE_SPAN, v * TERRAIN_TILE_SPAN) + bars * 10;
      const shoreTexture = brightness * .42 * (1 - fade(clamp(Math.abs(shore) / 1.5, 0, 1)));
      for (let k = 0; k < 3; k++) {
        const channel = waterChannel(k, riverDepth, riverShoal, currentTide);
        seabed[k] = SEABED[0][k] + (SEABED[1][k] - SEABED[0][k]) * coast.rock
          + (SEABED[2][k] - SEABED[0][k]) * coast.marsh;
        const bed = lake ? (detail ? LAKE_BED : WATER_SHOAL) : seabed;
        let basin = waterChannel(k, depth, shallow, seaTide, bed);
        if (detail) {
          basin = mix(basin, bed[k] + 19, shelf * .68);
          basin = mix(basin, SILT[k], sediment);
        }
        rgb[offset+k] = mix(rgb[offset+k], mix(channel, basin, blend) + grain + shoreTexture, coverage);
      }
    },
  };
}
