import { paintCurrent } from "./river-surface.js";
import { hash, perlin } from "../math.js";

// Trace the bilinear waterline between neighbouring ground samples. Work in
// world coordinates so adjacent chunk textures share the same intersections.
function contour(path, x, y, step, a, b, c, d) {
  const top = (a < 0) !== (b < 0), right = (b < 0) !== (c < 0);
  const bottom = (d < 0) !== (c < 0), left = (a < 0) !== (d < 0);
  if (!top && !right && !bottom) return;
  const tx = x + step * a / (a - b), bx = x + step * d / (d - c);
  const ly = y + step * a / (a - d), ry = y + step * b / (b - c);
  if (top) {
    path.moveTo(tx, y);
    if (bottom && !left) path.lineTo(bx, y + step);
    else if (right && (!left || (a + b + c + d < 0) === (a < 0))) {
      path.lineTo(x + step, ry);
      if (bottom) { path.moveTo(x, ly); path.lineTo(bx, y + step); }
    } else {
      path.lineTo(x, ly);
      if (bottom) { path.moveTo(x + step, ry); path.lineTo(bx, y + step); }
    }
  } else if (bottom) {
    path.moveTo(bx, y + step);
    if (left) path.lineTo(x, ly);
    else path.lineTo(x + step, ry);
  } else {
    path.moveTo(x, ly);
    path.lineTo(x + step, ry);
  }
}

function stroke(context, path, color, width) {
  context.strokeStyle = color;
  context.lineWidth = width;
  context.stroke(path);
}

// Group tapered highlights and their darker lee sides into wind patches.
// In channels the local tangent takes over from the wind.
function facets(context, waterways, left, top, right, bottom) {
  const dark = new Path2D(), light = new Path2D(), glints = new Path2D();
  const surface = {};
  for (let j = Math.floor(top / 3) - 1; j <= Math.ceil(bottom / 3) + 1; j++) {
    for (let i = Math.floor(left / 6) - 2; i <= Math.ceil(right / 6) + 2; i++) {
      const seed = hash(i, j, 241);
      if (seed < .32) continue;
      const x = (i + hash(i, j, 242)) * 6, y = (j + hash(i, j, 243)) * 3;
      waterways.sampleSurface(x, y, surface);
      const {edge, channel, fresh, dx, dy, tide} = surface;
      if (edge > -.95) continue;
      const patch = perlin(x / 23, y / 8, 244);
      if (channel) {
        // Keep a broken reflection even with motion disabled.
        const length = Math.min(-edge * .93, 4 + seed * 6);
        context.globalAlpha = .075 + .07 * seed + patch * .1;
        paintCurrent(context, x, y, dx, dy, length, length * .39, seed);
        continue;
      }
      const swell = fresh ? .48 : 1 - .36 * tide;
      if (seed + patch * .46 < .68 - swell * .23) continue;
      const length = Math.min(-edge * .8, (.85 + hash(i, j, 245) ** 2 * 4.8) * swell);
      const u = 1, v = .08 + patch * .31;
      const a = u * length, b = v * length;
      const curve = (.16 + seed * .52) * swell;
      const path = seed + patch * .34 > .92 ? glints : light;
      path.moveTo(x - a, y - b);
      path.quadraticCurveTo(x + v * curve, y - u * curve, x + a, y + b);
      dark.moveTo(x - a - v * .6, y - b + u * .6);
      dark.quadraticCurveTo(x, y, x + a * .76 - v * .6, y + b * .76 + u * .6);
      if (seed > .84 && edge < -3) {
        light.moveTo(x - v * 1.1, y + u * 1.1);
        light.lineTo(x + a * .48 - v * 1.2, y + b * .48 + u * 1.2);
      }
    }
  }
  context.globalAlpha = 1;
  stroke(context, dark, "#102e3a2e", .60);
  stroke(context, light, "#9bced12b", .38);
  stroke(context, glints, "#d4ece067", .43);
}

const wave = (x, y) => 3.8 + perlin(x / 19, y / 16, 267) * 3.6;

export function paintWaterDetail(context, {edges, exposure}, waterways, left, top, width, height, step) {
  const contact = new Path2D(), rim = new Path2D(), wash = new Path2D(), foam = new Path2D();
  let wet = false;
  for (let row = 0; row < height - 1; row++) {
    for (let col = 0; col < width - 1; col++) {
      const i = row * width + col;
      const a = edges[i], b = edges[i + 1], c = edges[i + width + 1], d = edges[i + width];
      if (Math.min(a, b, c, d) > 1) continue;
      wet = true;
      const high = Math.max(a, b, c, d);
      if (high < -13 || !Number.isFinite(high)) continue;
      const x = left + (col + .5) * step, y = top + (row + .5) * step;
      const patch = perlin(x / 13, y / 8, 264);
      contour(contact, x, y, step, a - .34, b - .34, c - .34, d - .34);
      if (patch > .06) contour(rim, x, y, step, a + .59, b + .59, c + .59, d + .59);
      if (exposure[i] < 85) continue;
      // Vary breaker spacing along the shore and let individual crests peter out.
      const aa = a + wave(x,y), bb = b + wave(x+step,y);
      const cc = c + wave(x+step,y+step), dd = d + wave(x,y+step);
      if (patch + exposure[i] / 255 > .56) contour(wash, x, y, step, aa, bb, cc, dd);
      if (patch + exposure[i] / 255 > .93) contour(foam, x, y, step, aa, bb, cc, dd);
      if (patch < -.18) contour(wash, x, y, step, aa+5, bb+5, cc+5, dd+5);
    }
  }
  if (!wet) return;
  context.save();
  context.lineCap = "round";
  facets(context, waterways, left, top, left + width * step, top + height * step);
  stroke(context, contact, "#24291d54", .86);
  stroke(context, rim, "#d1e6be4a", .37);
  stroke(context, wash, "#aeede12e", 2.6);
  stroke(context, wash, "#dff6e14d", .85);
  stroke(context, foam, "#f4ffec9c", .55);
  context.restore();
}
