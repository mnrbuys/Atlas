import { clamp, fade, hash, mix, perlin } from "../math.js";

// Two world-space samples per unit. The last strip blends into the start so
// no seam passes through the water when the current wraps around the tile.
const SIDE = 512, MASK = SIDE - 1;
let tile;
function makeTile() {
  const data = new Float32Array(SIDE * SIDE);
  function noise(x, y) {
    return perlin(x / 17, y / 4, 736) + .68 * perlin(x / 6, y / 2.1, 737)
      + .44 * (hash(x, y, 735) - .5);
  }
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    const a = fade(Math.max(0, 1 - x / 32)), b = fade(Math.max(0, 1 - y / 16));
    let value = noise(x,y);
    if (a) value = mix(value, noise(x+SIDE,y), a);
    if (b) value = mix(value, mix(noise(x,y+SIDE), noise(x+SIDE,y+SIDE), a), b);
    data[y * SIDE + x] = value;
  }
  return data;
}

function sample(row, x) {
  const i = Math.floor(x);
  return mix(tile[row + (i & MASK)], tile[row + ((i+1) & MASK)], x-i);
}

// The riverbed determines where waves can break. Move both the bright
// crests and the gaps between them through that envelope. Sample only wet
// pixels and derive positions from the clock so panning never resets flow.
export function makeFoamFlow(pixels, intensity) {
  tile ??= makeTile();
  // Packed records hold RGBA offset, along and cross coordinates, foam density and opacity.
  const cells = new Float32Array(pixels);
  const speed = 2 * (12 + intensity * 13);
  return (rgba, seconds) => {
    const drift = speed * seconds;
    for (let i = 0; i < cells.length; i += 5) {
      const k = cells[i], x = cells[i+1], y = cells[i+2];
      const row = (y & MASK) * SIDE;
      const surge = sample(row, x - drift);
      const churn = sample(((y+129) & MASK) * SIDE, x * 1.61 - drift * 2.13);
      const foam = clamp(cells[i+3] + surge * 1.17 + churn * .7, 0, 1);
      rgba[k] = 43 + 201 * foam;
      rgba[k+1] = 120 + 131 * foam;
      rgba[k+2] = 142 + 103 * foam;
      rgba[k+3] = cells[i+4] * (.15 + .85 * foam);
    }
  };
}
