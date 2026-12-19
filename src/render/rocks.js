import { hash, mix } from "../math.js";
import { path, polygon } from "./chunk-surface.js";

const PALETTES = {
  slate: ["#424943", "#60655d", "#7e8172", "#a0a18d", "#c1bea5"],
  limestone: ["#585d53", "#777a6c", "#a0a08b", "#b5b49c", "#d1c9aa"],
  river: ["#4d544d", "#686d61", "#8c8c7b", "#aba793", "#c6bfa7"],
};

export function rockProfile(x, y, size, seed, material = "river") {
  const shape = hash(seed, 1, 174);
  const slab = material === "limestone" || shape < .25;
  const height = size * (slab ? .18 + hash(seed, 1, 175) * .27
    : .41 + hash(seed, 1, 175) * (shape > .78 ? .73 : .40));
  const lean = (hash(seed, 2, 176) - .5) * size * .92;
  const ridgeSide = (hash(seed, 3, 176) - .5) * size * .63;
  const left = [x - size * (.81 + hash(seed, 3, 177) * .26), y - size * .02];
  const leftPeak = [x - size * .51 + lean * .52, y - height * (slab ? .94 : .65 + shape * .26)];
  const peak = [x + lean - size * .08, y - height * (slab ? 1 : .94 + hash(seed, 4, 177) * .33)];
  const farPeak = [x + size * .59 + lean * .50, y - height * (slab ? .90 : .47 + shape * .39)];
  const right = [x + size * (1.03 + hash(seed, 5, 178) * .2), y - size * .03];
  const base = [x + size * .36, y + size * .31];
  const front = [x - size * .41, y + size * .26];
  const ridge = [x + size * .11 + ridgeSide, y - height * (.22 + shape * .30)];
  const foot = [x + size * .09, y + size * .30];
  return {silhouette:[left, leftPeak, peak, farPeak, right, base, front], shape, height, ridge, foot};
}

export function paintDetailedRock(context, x, y, size, seed, material = "river") {
  const colors = PALETTES[material];
  const {silhouette, shape, height, ridge, foot} = rockProfile(x, y, size, seed, material);
  const [left, leftPeak, peak, farPeak, right, base, front] = silhouette;
  polygon(context, [[left[0], y + .25], [right[0] + size * .42, y + size * .12],
    [right[0] + size * .8, y + size * .42], [front[0], y + size * .42]], "#27332f60");
  polygon(context, silhouette, colors[1]);
  polygon(context, [left, leftPeak, peak, ridge, front], colors[3]);
  polygon(context, [peak, farPeak, right, ridge], colors[2]);
  polygon(context, [ridge, right, base, foot], colors[0]);
  polygon(context, [left, front, foot, ridge], colors[2]);

  context.save();
  path(context, silhouette, true);
  context.clip();
  const strides = Math.ceil(size * 4.1);
  for (let i = 0; i < strides; i++) {
    const v = hash(seed, i, 185);
    const u = hash(seed, i, 186);
    const xx = mix(left[0], right[0], u);
    const yy = mix(peak[1], base[1], v);
    const fleck = hash(seed, i, 187);
    context.fillStyle = fleck > .81 ? "#79865592" : fleck > .50 ? colors[4] + "a8" : colors[0] + "7a";
    context.fillRect(xx, yy, .22 + fleck * .62, .18 + fleck * .32);
  }

  for (let i = 0; i < 3; i++) {
    const u = .13 + i * .27 + hash(seed, i, 188) * .15;
    const x0 = mix(leftPeak[0], farPeak[0], u);
    const y0 = mix(leftPeak[1], farPeak[1], u) + height * .21;
    context.lineWidth = .26 + size * .034;
    context.strokeStyle = i === 1 ? colors[4] + "a0" : colors[0] + "8b";
    path(context, [[x0, y0], [x0 + size * .19, y0 + height * .36],
      [x0 + size * (.25 + hash(seed, i, 189) * .27), y0 + height * .52]]);
    context.stroke();
  }
  if (shape < .41) {
    const px = mix(leftPeak[0], ridge[0], .40 + shape);
    const py = mix(leftPeak[1], ridge[1], .44);
    for (let j = 0; j < Math.ceil(size * 2.1); j++) {
      const a = hash(seed, j, 277) * Math.PI * 2;
      const radius = hash(seed, j, 278) * size * .36;
      const hue = hash(seed, j, 279);
      context.fillStyle = hue > .55 ? "#9b9e728c" : "#68764b7f";
      context.fillRect(px + Math.cos(a) * radius, py + Math.sin(a) * radius * .47,
        .22 + hue * .74, .18 + hue * .42);
    }
  }
  context.restore();

  if (size >= 4.5) {
    for (let i = 0; i < 2; i++) {
      const xx = x + (i === 0 ? -.88 : 1.0) * size;
      const yy = y + (.22 + hash(seed, i, 197) * .23) * size;
      const chip = size * (.12 + hash(seed, i, 198) * .11);
      polygon(context, [[xx - chip, yy], [xx - chip * .4, yy - chip * .76],
        [xx + chip * .4, yy - chip * .55], [xx + chip, yy], [xx, yy + chip * .45]], colors[2]);
    }
  }
}

const PEBBLE_TONES = [
  ["#52544c", "#83867b", "#c4c3aa"],
  ["#404b4d", "#79868a", "#becbcc"],
  ["#555045", "#8b826f", "#c7b89b"],
  ["#656050", "#a19984", "#d6d0bb"],
];
const pebbleSprites = new Map();

function pebbleSprite(shape, tone, wet) {
  const key = (shape * PEBBLE_TONES.length + tone) * 2 + Number(wet);
  if (pebbleSprites.has(key)) return pebbleSprites.get(key);
  const sprite = document.createElement("canvas");
  sprite.width = 36;
  sprite.height = 30;
  const ink = sprite.getContext("2d");
  ink.translate(16, 17);
  const [shadow, body, light] = PEBBLE_TONES[tone];
  const height = 3 + hash(shape, 1, 606) * 6;
  const top = -height - 2;
  const left = [-11 + hash(shape, 2, 606) * 3, -1];
  const back = [-6 + hash(shape, 3, 606) * 5, top + 1];
  const crown = [1 + hash(shape, 4, 606) * 5, top];
  const right = [8 + hash(shape, 5, 606) * 3, -2];
  const lip = [3, 4 + hash(shape, 6, 606) * 2];
  const foot = [-4, 4];
  const seam = [0, -2 - height * .28];

  ink.beginPath();
  ink.ellipse(3, 4, 11.5, 3.9, .14, 0, Math.PI * 2);
  ink.fillStyle = wet ? "#202c3077" : "#272c2488";
  ink.fill();
  polygon(ink, [left, back, crown, right, lip, foot], shadow);
  polygon(ink, [left, back, crown, seam, foot], body);
  polygon(ink, [left, back, crown, seam], light);
  polygon(ink, [seam, crown, right, lip], body);
  polygon(ink, [left, seam, foot], body);
  ink.strokeStyle = wet ? "#d6dfd9ba" : "#e1dcc58e";
  ink.lineWidth = 1.25;
  path(ink, [back, crown, [crown[0] + 1.5, crown[1] + 1.4]]);
  ink.stroke();
  for (let i = 0; i < 7; i++) {
    const px = -4 + hash(shape, i, 609) * 9;
    const py = -height * hash(shape, i, 610);
    ink.fillStyle = i % 2 ? shadow + "7a" : light + "9b";
    ink.fillRect(px, py, 1.4 + hash(tone, i, 611), .9);
  }
  pebbleSprites.set(key, sprite);
  return sprite;
}

export function paintRiverPebble(context, x, y, radius, seed, wet) {
  const shape = Math.floor(hash(seed, 0, 601) * 12);
  const tone = Math.floor(hash(seed, 0, 602) * PEBBLE_TONES.length);
  const sprite = pebbleSprite(shape, tone, wet);
  const width = radius * 3.05;
  const height = width * .83;
  context.drawImage(sprite, x - width * 16 / 36, y - height * 17 / 30, width, height);
}
