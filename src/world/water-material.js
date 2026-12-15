import { TERRAIN_TILE_SPAN } from "../config.js";
import { clamp, fade, mix, perlin } from "../math.js";

// Convert the sampled shoreline grid to the same world units as the channel ribbons.
export const SHORE_UNITS = 23 * TERRAIN_TILE_SPAN;

// Distances from the bank are visual depth cues for the atlas.
export const OPEN_WATER = [32, 65, 82];
export const WATER_SURFACE = [46, 84, 96];
export const WATER_SHOAL = [101, 128, 106];
const TIDAL_WATER = [71, 110, 109];

// Smooth the union of two banks, measured in the same world units. This
// rounds the corners where a flowing channel enters or leaves a lake.
export function joinWaterEdges(basin, channel) {
  const reach = Math.abs(basin - channel);
  const blend = reach < 8 ? (8 - reach) ** 2 / 32 : 0;
  return Math.min(basin, channel) - blend;
}

export function waterChannel(channel, depth, shallow = 0, tide = 0, bed = WATER_SHOAL) {
  const surface = mix(WATER_SURFACE[channel], OPEN_WATER[channel], depth);
  const tidal = mix(surface, TIDAL_WATER[channel], tide * (1 - depth) * .62);
  return mix(tidal, bed[channel], shallow);
}

export function waterGrain(u, v) {
  return perlin(u * 8 - v * 7, v * 1.18 + u * .42, 197) * 10
    + perlin(u * 19 + v * 12, v * 13 - u * 6, 198) * 4.5;
}

export function seaDepth(distance) {
  return fade(clamp((distance - .7) / 32, 0, 1));
}

export function lakeDepth(distance) {
  return fade(clamp((distance - .45) / 4.3, 0, 1));
}

export function paintWater(rgb, offset, depth, shallow, grain, tide = 0, bed = WATER_SHOAL) {
  for (let k = 0; k < 3; k++) rgb[offset + k] = waterChannel(k, depth, shallow, tide, bed) + grain;
}
