import { MAP_HEIGHT, MAP_SCALE, MAP_WIDTH } from "../config.js";
import { clamp, fade, mix } from "../math.js";

// The light comes from the upper left in both map projections.
const SUN_U = -.89;
const SUN_V = -.347;
const SUN_Z = .295;
const SHADOW_STEPS = [1, 2, 4, 7, 11, 17, 26, 38, 54];

function smoothLand(terrain, radius) {
  const { land, elevation } = terrain;
  const totals = new Float32Array(land.length);
  const weights = new Float32Array(land.length);
  const result = new Float32Array(land.length);
  for (let v = 0; v < MAP_HEIGHT; v++) {
    for (let u = 0; u < MAP_WIDTH; u++) {
      const i = v * MAP_WIDTH + u;
      for (let dx = -radius; dx <= radius; dx++) {
        if (u + dx < 0 || u + dx >= MAP_WIDTH || !land[i + dx]) continue;
        const weight = radius + 1 - Math.abs(dx);
        totals[i] += elevation[i + dx] * weight;
        weights[i] += weight;
      }
    }
  }
  for (let v = 0; v < MAP_HEIGHT; v++) {
    for (let u = 0; u < MAP_WIDTH; u++) {
      const i = v * MAP_WIDTH + u;
      if (!land[i]) continue;
      let total = 0;
      let weight = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        if (v + dy < 0 || v + dy >= MAP_HEIGHT) continue;
        const next = i + dy * MAP_WIDTH;
        const factor = radius + 1 - Math.abs(dy);
        total += totals[next] * factor;
        weight += weights[next] * factor;
      }
      result[i] = total / weight;
    }
  }
  return result;
}

function heightAt(land, field, i, fallback) {
  return land[i] ? field[i] : fallback;
}

export function makeHillshade(terrain) {
  const { land, coast } = terrain;
  const local = smoothLand(terrain, 1);
  const regional = smoothLand(terrain, 6 * MAP_SCALE);
  const shade = new Float32Array(land.length);
  const horizontalSun = Math.hypot(SUN_U, SUN_V);
  const ray = SHADOW_STEPS.map(distance => [
    Math.round(SUN_U / horizontalSun * distance * MAP_SCALE),
    Math.round(SUN_V / horizontalSun * distance * MAP_SCALE), distance,
  ]);

  for (let v = 1; v < MAP_HEIGHT - 1; v++) {
    for (let u = 1; u < MAP_WIDTH - 1; u++) {
      const i = v * MAP_WIDTH + u;
      if (!land[i]) continue;
      const height = local[i];
      const broad = regional[i];
      const du = mix(heightAt(land, local, i + 1, height) - heightAt(land, local, i - 1, height),
        heightAt(land, regional, i + 1, broad) - heightAt(land, regional, i - 1, broad), .31);
      const dv = mix(heightAt(land, local, i + MAP_WIDTH, height) - heightAt(land, local, i - MAP_WIDTH, height),
        heightAt(land, regional, i + MAP_WIDTH, broad) - heightAt(land, regional, i - MAP_WIDTH, broad), .31);
      // A smaller factor in the lowlands brings out rolling hills as well as mountain faces.
      const scale = 3.5 + height * .008;
      const nx = -du * MAP_SCALE / (2 * scale);
      const ny = -dv * MAP_SCALE / (2 * scale);
      const light = (nx * SUN_U + ny * SUN_V + SUN_Z) / Math.hypot(nx, ny, 1) - SUN_Z;

      let horizon = 0;
      for (const [dx, dy, distance] of ray) {
        const x = u + dx;
        const y = v + dy;
        if (x < 0 || y < 0 || x >= MAP_WIDTH || y >= MAP_HEIGHT) continue;
        const next = y * MAP_WIDTH + x;
        if (land[next]) horizon = Math.max(horizon, (local[next] - height) / (distance * scale));
      }
      const shadow = fade(clamp((horizon - .31) / .94, 0, 1)) * .33;
      const valley = clamp((height - broad) / (37 + height * .073), -.28, .21);
      const shoreFade = .36 + .64 * fade(clamp(coast[i] / (28 * MAP_SCALE), 0, 1));
      shade[i] = clamp((light * 1.29 + valley - shadow) * shoreFade, -.82, .75);
    }
  }
  return shade;
}
