import { Biome, MAP_HEIGHT, MAP_SCALE, MAP_WIDTH, TILE_HEIGHT, TILE_WIDTH } from "../config.js";
import { clamp, fade, mix, perlin } from "../math.js";

export const Shore = Object.freeze({ SAND: 0, ROCK: 1, MARSH: 2 });

const TIDE_REACH = 13 * MAP_SCALE;
const WATER = [52, 95, 109];
const SAND = [172, 149, 103];
const ROCK = [106, 113, 103];
const MUD = [119, 117, 84];
const MARSH = [99, 117, 73];

function tileIndex(u, v) {
  return clamp(v, 0, MAP_HEIGHT - 1) * MAP_WIDTH + clamp(u, 0, MAP_WIDTH - 1);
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
    const u = i % MAP_WIDTH;
    const v = Math.floor(i / MAP_WIDTH);
    for (const j of [tileIndex(u - 1, v), tileIndex(u + 1, v), tileIndex(u, v - 1), tileIndex(u, v + 1)]) {
      if (distance[j] !== 255) continue;
      if (terrain.land[j] && terrain.coast[j] > 22 * MAP_SCALE && !terrain.estuary[j]) continue;
      distance[j] = distance[i] + 1;
      queue[count++] = j;
    }
  }
  return Float32Array.from(distance, value => 1 - fade(clamp(value / TIDE_REACH, 0, 1)));
}

function interpolate(field, index, x, y) {
  return mix(mix(field[index], field[index + 1], x),
    mix(field[index + MAP_WIDTH], field[index + MAP_WIDTH + 1], x), y);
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
  const kind = new Uint8Array(distance.length);
  const widths = new Float32Array(distance.length);

  for (let v = 1; v < MAP_HEIGHT - 1; v++) {
    for (let u = 1; u < MAP_WIDTH - 1; u++) {
      const i = v * MAP_WIDTH + u;
      if (Math.abs(distance[i]) > 6) continue;
      const dx = distance[i + 1] - distance[i - 1];
      const dy = distance[i + MAP_WIDTH] - distance[i - MAP_WIDTH];
      const magnitude = Math.hypot(dx, dy) || 1;
      const inland = 3 * MAP_SCALE + Math.max(0, -distance[i]);
      const next = tileIndex(Math.round(u + dx * inland / magnitude), Math.round(v + dy * inland / magnitude));
      const elevation = terrain.elevation[next];
      const patch = perlin(u / (11 * MAP_SCALE), v / (11 * MAP_SCALE), 75);
      const salt = terrain.biome[next] === Biome.SALT_MARSH || terrain.biome[i] === Biome.SALT_MARSH;
      const sheltered = influence[i] > .34 || influence[next] > .37;
      const wet = terrain.moisture[next] > .59;
      const steep = elevation > 24 + 12 * patch;
      kind[i] = (salt || (sheltered && elevation < 15 && (wet || patch < .22))) ? Shore.MARSH
        : steep || (!sheltered && patch > .31) ? Shore.ROCK : Shore.SAND;
      widths[i] = (kind[i] === Shore.MARSH ? .91 : kind[i] === Shore.ROCK ? .46 : .60) + patch * .26;
    }
  }

  function sample(u, v, result) {
    const x = clamp(Math.floor(u), 0, MAP_WIDTH - 2);
    const y = clamp(Math.floor(v), 0, MAP_HEIGHT - 2);
    const dx = clamp(u - x, 0, 1);
    const dy = clamp(v - y, 0, 1);
    const index = tileIndex(x, y);

    result.distance = interpolate(distance, index, dx, dy);
    result.tide = interpolate(influence, index, dx, dy);
    if (Math.abs(result.distance) > 4.6) return result;

    // At sub-tile scale the same coherent noise drives the bank line and its props.
    const edge = perlin(u / .49, v / .30, 93);
    result.distance += edge * .15 + perlin(u * 8, v * 8, 95) * .065;
    const nearest = tileIndex(Math.round(u), Math.round(v));
    result.kind = kind[nearest];
    result.width = interpolate(widths, index, dx, dy) + edge * .11;
    return result;
  }

  const pigment = {};
  return {
    influence,
    coastDistance: distance,
    kind,
    sampleWorld(x, y, result) {
      return sample(x / TILE_WIDTH + y / TILE_HEIGHT - .5,
        y / TILE_HEIGHT - x / TILE_WIDTH - .5, result);
    },
    paint(u, v, rgb, index) {
      const data = sample(u, v, pigment);
      if (data.distance > 3.2) return;
      const d = data.distance;
      if (d < 0) {
        const shallow = 1 - fade(clamp(-d / (data.kind === Shore.MARSH ? 2.4 : 1.4), 0, 1));
        const bed = data.kind === Shore.SAND ? [111, 147, 130] : data.kind === Shore.ROCK ? [84, 123, 118] : [111, 126, 100];
        tint(rgb, index, WATER, 1);
        tint(rgb, index, bed, shallow * .83);
        // The plume has a wide, feathered edge so it joins the open sea gradually.
        tint(rgb, index, [84, 120, 111], data.tide * (1 - shallow * .36) * .86);
        if (d > -.35 && data.kind === Shore.MARSH) tint(rgb, index, MUD, (1 + d / .35) * .69);
        return;
      }
      if (d >= data.width) return;
      const surface = data.kind === Shore.SAND ? SAND : data.kind === Shore.ROCK ? ROCK : MARSH;
      const edge = 1 - fade(clamp((d - data.width * .64) / (data.width * .36), 0, 1));
      tint(rgb, index, surface, edge);
      if (d < .24) tint(rgb, index, MUD, (1 - d / .24) * (data.kind === Shore.MARSH ? .81 : .38));
    },
  };
}
