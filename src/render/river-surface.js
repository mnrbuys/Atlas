import { clamp, hash, perlin } from "../math.js";

// Soft-edged patches of broken sky reflection or aerated water. Bake a small
// set once, then drift and stretch them without resampling noise every frame.
const stamps = new Map();
function surfaceStamp(seed, foam) {
  const key = Math.floor(seed * 12) + (foam ? 12 : 0);
  if (stamps.has(key)) return stamps.get(key);
  const canvas = document.createElement("canvas");
  const width = canvas.width = 72, height = canvas.height = 36;
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(width, height);
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const x = (i + .5) / width * 2 - 1, y = (j + .5) / height * 2 - 1;
    const rim = 1 - x*x - y*y;
    if (rim <= 0) continue;
    const warp = perlin(x * 2, y * 2, key + 740);
    const v = y + warp * (foam ? .52 : .17);
    const ripple = perlin(x * (foam ? 3 : 1.55), v * 5, key + 770)
      + .54 * perlin(x * (foam ? 7 : 3), v * 11, key + 800) + .23 * (hash(i, j, key) - .5);
    const light = foam || ripple > 0;
    const strength = foam ? .36 + ripple * 1.6 + warp * .42 : Math.abs(ripple) ** 1.5 * 2;
    const k = 4 * (j * width + i);
    image.data[k] = light ? (foam ? 241 : 189) : 8;
    image.data[k+1] = light ? 249 : 41;
    image.data[k+2] = light ? 234 : 53;
    image.data[k+3] = 255 * clamp(strength, 0, 1) * rim ** 1.45;
  }
  ctx.putImageData(image, 0, 0);
  stamps.set(key, canvas);
  return canvas;
}

export function paintCurrent(ctx, x, y, u, v, length, width, seed, foam = false) {
  ctx.save();
  ctx.transform(u, v, -v, u, x, y);
  ctx.drawImage(surfaceStamp(seed, foam), -length, -width, length * 2, width * 2);
  ctx.restore();
}

// Sample the swept footprint during collection, including the broadest
// part of the wake. A bridge or a sharp bend can cut across its middle.
export function clearCurrent(water, bridgeAt, x, y, u, v, reach, width) {
  const deep = water.waterDistance(x, y) < -reach - width;
  const steps = Math.ceil(reach);
  for (let i = 0; i <= steps; i++) {
    const along = reach * (2 * i / steps - 1);
    const a = x + along * u, b = y + along * v;
    if ((!deep && water.waterDistance(a,b) >= -width) || bridgeAt(a,b)
      || bridgeAt(a-v*width,b+u*width) || bridgeAt(a+v*width,b-u*width)) return false;
  }
  return true;
}
