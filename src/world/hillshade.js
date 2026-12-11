import { TERRAIN_HEIGHT, TERRAIN_RELIEF_SCALE, TERRAIN_SCALE, TERRAIN_WIDTH } from "../config.js";
import { clamp, fade, mix } from "../math.js";

// The light comes from the upper left in both map projections.
const SUN_U = -.83;
const SUN_V = -.41;
const SUN_Z = .378;
const SHADOW_STEPS = [2, 4, 7, 11, 17, 26, 38, 54, 78];

function smoothLand(terrain, radius) {
  const { land, elevation } = terrain;
  const totals = new Float32Array(land.length);
  const weights = new Float32Array(land.length);
  const result = new Float32Array(land.length);
  for (let v = 0; v < TERRAIN_HEIGHT; v++) {
    for (let u = 0; u < TERRAIN_WIDTH; u++) {
      const i = v * TERRAIN_WIDTH + u;
      for (let dx = -radius; dx <= radius; dx++) {
        if (u + dx < 0 || u + dx >= TERRAIN_WIDTH || !land[i + dx]) continue;
        const weight = radius + 1 - Math.abs(dx);
        totals[i] += elevation[i + dx] * weight;
        weights[i] += weight;
      }
    }
  }
  for (let v = 0; v < TERRAIN_HEIGHT; v++) {
    for (let u = 0; u < TERRAIN_WIDTH; u++) {
      const i = v * TERRAIN_WIDTH + u;
      if (!land[i]) continue;
      let total = 0;
      let weight = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        if (v + dy < 0 || v + dy >= TERRAIN_HEIGHT) continue;
        const next = i + dy * TERRAIN_WIDTH;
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
  const hillside = smoothLand(terrain, TERRAIN_SCALE);
  const regional = smoothLand(terrain, 4 * TERRAIN_SCALE);
  const shade = new Float32Array(land.length);
  const horizontalSun = Math.hypot(SUN_U, SUN_V);
  const tileScale = TERRAIN_SCALE / 4;
  const ray = SHADOW_STEPS.map(step => {
    const dx = Math.round(SUN_U / horizontalSun * step * tileScale);
    const dy = Math.round(SUN_V / horizontalSun * step * tileScale);
    return [dx, dy, Math.hypot(dx, dy)];
  }).filter(([, , distance]) => distance > 0);

  for (let v = 1; v < TERRAIN_HEIGHT - 1; v++) {
    for (let u = 1; u < TERRAIN_WIDTH - 1; u++) {
      const i = v * TERRAIN_WIDTH + u;
      if (!land[i]) continue;
      const height = local[i];
      const mid = hillside[i];
      const du = mix(heightAt(land, local, i + 1, height) - heightAt(land, local, i - 1, height),
        heightAt(land, hillside, i + 1, mid) - heightAt(land, hillside, i - 1, mid), .63);
      const dv = mix(heightAt(land, local, i + TERRAIN_WIDTH, height) - heightAt(land, local, i - TERRAIN_WIDTH, height),
        heightAt(land, hillside, i + TERRAIN_WIDTH, mid) - heightAt(land, hillside, i - TERRAIN_WIDTH, mid), .63);
      // Convert survey height differences to the expanded relief before
      // calculating surface normals and the cast-shadow angle.
      const rise = (11 + height * .015) / (tileScale * TERRAIN_RELIEF_SCALE);
      const nx = -du / (2 * rise);
      const ny = -dv / (2 * rise);
      const light = (nx * SUN_U + ny * SUN_V + SUN_Z) / Math.hypot(nx, ny, 1) - SUN_Z;

      let horizon = 0;
      for (const [dx, dy, distance] of ray) {
        const x = u + dx;
        const y = v + dy;
        if (x < 0 || y < 0 || x >= TERRAIN_WIDTH || y >= TERRAIN_HEIGHT) continue;
        const next = y * TERRAIN_WIDTH + x;
        if (land[next]) horizon = Math.max(horizon, (hillside[next] - mid) / (distance * rise));
      }
      const shadow = fade(clamp((horizon - .45) / .80, 0, 1)) * .18;
      const prominence = (mid - regional[i]) * TERRAIN_RELIEF_SCALE;
      const landform = .33 * prominence / (31 + height * .065 + Math.abs(prominence));
      const shoreFade = .42 + .58 * fade(clamp(coast[i] / (22 * TERRAIN_SCALE), 0, 1));
      const tone = (light * 1.24 + landform - shadow) * shoreFade;
      // Roll off extreme tones smoothly to keep detail in lit and shaded slopes.
      shade[i] = tone < 0 ? .74 * Math.tanh(tone / .74) : .68 * Math.tanh(tone / .68);
    }
  }
  return shade;
}
