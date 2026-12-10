import { clamp, fade } from "../math.js";
import { hasElevation } from "./elevation.js";
import { makeSimplex } from "./simplex.js";

// Tile-scale relief. The authored terrain uses source-grid noise, so features
// smaller than ~5 source cells (20 tiles at MAP_SCALE 4) were missing. These
// octaves are sampled in tile space so their size stays constant on screen.
// Amplitudes follow the hillshade's own slope response: subtle swells in the
// lowlands, spurs, gullies and sharp ridges in the uplands.
export function addFineRelief(terrain, width, height, stream, tide, seed, heights = null) {
  const { land, coast, elevation, estuary } = terrain;
  const n1 = makeSimplex(seed + 101), n2 = makeSimplex(seed + 202), n3 = makeSimplex(seed + 303);
  // The warp varies over ~140 tiles, so sample it every 4 tiles per row and interpolate.
  const STRIDE = 4, samples = Math.ceil(width / STRIDE) + 2;
  const warpU = new Float32Array(samples), warpV = new Float32Array(samples);
  for (let v = 0; v < height; v++) {
    const row = v * width;
    let needsRelief = false;
    for (let u = 0; u < width; u++) {
      const i = row + u;
      if (land[i] && !hasElevation(heights, i)) {
        needsRelief = true;
        break;
      }
    }
    if (!needsRelief) continue;
    for (let k = 0; k < samples; k++) {
      const x = k * STRIDE;
      warpU[k] = n3(x / 140, v / 140) * 7;
      warpV[k] = n3(x / 140 + 40, v / 140 - 40) * 7;
    }
    for (let u = 0; u < width; u++) {
      const i = row + u;
      if (!land[i] || (estuary && estuary[i]) || hasElevation(heights, i)) continue;
      // Fade out near water so banks and shores stay level (distances in tenths of a tile).
      const banks = fade(clamp(stream[i] / 60, 0, 1));
      const shore = fade(clamp(Math.min(coast[i], tide ? tide[i] : 1e9) / 80, 0, 1));
      const keep = banks * shore;
      if (!keep) continue;
      const h = elevation[i];
      const upland = fade(clamp((h - 160) / 420, 0, 1));
      // Domain warp bends the features so they read as landforms, not blobs.
      const k0 = (u / STRIDE) | 0, t = u / STRIDE - k0;
      const wu = u + warpU[k0] + (warpU[k0 + 1] - warpU[k0]) * t;
      const wv = v + warpV[k0] + (warpV[k0 + 1] - warpV[k0]) * t;
      // Rolling fBm, wavelengths 64 → 8 tiles (finer is lost in the hillshade's 3-tile kernel).
      let fbm = 0, amp = 1, norm = 0;
      for (let k = 0; k < 4; k++) {
        const f = 1 / (64 >> k);
        fbm += n1(wu * f + k * 17.3, wv * f - k * 9.1) * amp;
        norm += amp; amp *= .55;
      }
      fbm /= norm;
      // Ridged octaves for upland spurs and arêtes.
      let ridged = 0;
      if (upland > 0) {
        amp = 1; norm = 0;
        for (let k = 0; k < 2; k++) {
          const f = 1 / (40 >> k), r = 1 - Math.abs(n2(wu * f - k * 11.7, wv * f + k * 5.3));
          ridged += r * r * amp; norm += amp; amp *= .5;
        }
        ridged = ridged / norm - .45;
      }
      const lowAmp = 1.6 + h * .012;       // ~2 m on the plains, ~4 m on 200 m hills
      const highAmp = upland * (14 + h * .045);
      elevation[i] = Math.max(1, h + keep * (fbm * lowAmp + fbm * highAmp * .55 + ridged * highAmp));
    }
  }
}
