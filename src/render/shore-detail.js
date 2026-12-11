import { hash } from "../math.js";
import { Shore } from "../world/shoreline.js";
import { path, polygon } from "./chunk-surface.js";
import { paintTuft } from "./ground-plants.js";
import { paintDetailedRock } from "./rocks.js";

export function reedClump(context, x, y, seed, scale = 1, detail = false, moving) {
  const tuft = {x, y, seed, size: scale * (detail ? 11.9 : 10.8), kind: "reeds"};
  context.fillStyle = "#34482d7a";
  context.beginPath();
  context.ellipse(x + scale, y + scale * .6, 3.6 * scale, 1.15 * scale, -.12, 0, Math.PI * 2);
  context.fill();
  paintTuft(context, tuft);
  if (detail) moving?.push(tuft);
}

export function shorelineStone(context, x, y, size, seed, detail) {
  if (detail) {
    paintDetailedRock(context, x, y, size, seed);
    return;
  }
  const tilt = .7 + hash(seed, 7, 12) * .5;
  const height = size * (.42 + .38 * hash(seed, 8, 13));
  polygon(context, [[x - size * .7, y + 1], [x + size, y + size * .18],
    [x + size * 1.3, y + size * .51], [x + size * .02, y + size * .38]], "#37433d70");
  polygon(context, [[x - size, y], [x - size * .48, y - height], [x + size * .27, y - height * tilt],
    [x + size, y + size * .13], [x - size * .04, y + size * .37]], "#666f68");
  polygon(context, [[x - size, y], [x - size * .48, y - height], [x + size * .27, y - height * tilt],
    [x + size * .22, y - size * .11]], hash(seed, 6, 14) > .5 ? "#acafa0" : "#959e92");

}

export function paintShoreDetails(context, bounds, shoreline, tier, moving, inField) {
  const [left, top, right, bottom] = bounds;
  const detail = tier === 2;
  const spacing = detail ? 3.75 : tier === 1 ? 5.6 : 9.2;
  const coast = {};
  const across = {};
  for (let row = Math.floor((top - 6) / spacing); row <= Math.ceil((bottom + 7) / spacing); row++) {
    for (let col = Math.floor((left - 8) / spacing); col <= Math.ceil((right + 8) / spacing); col++) {
      const variation = hash(col, row, 61);
      if (variation < .29) continue;
      const x = (col + hash(col, row, 62)) * spacing;
      const y = (row + hash(col, row, 63)) * spacing;
      shoreline.sampleWorld(x, y, coast);
      const {distance, rock, marsh, width, tide} = coast;
      if (distance < -1.35 || distance > 1.22) continue;
      const material = hash(col, row, 67);
      const kind = material < marsh ? Shore.MARSH : material < marsh + rock ? Shore.ROCK : Shore.SAND;
      const seed = col * 149 + row * 313;
      if (kind === Shore.MARSH && distance > -.18 && distance < width + .08
        && variation + hash(col, row, 64) * .44 > .76) {
        if (!inField?.(x, y)) reedClump(context, x, y, seed, .74 + variation * .53, detail, moving);
      } else if (kind === Shore.ROCK && distance > -.14 && distance < width + .23) {
        const scale = (.75 + variation ** 2 * 3.7) * (variation > .92 ? 1.8 : 1);
        shorelineStone(context, x, y, scale, seed, detail);
      } else if (kind === Shore.SAND && distance > -.19 && distance < width && variation > .48) {
        context.fillStyle = distance < .06 ? "#c6b7908d" : "#85795680";
        context.fillRect(x, y, .45 + variation * .62, .37 + variation * .47);
      }
      if (distance < -.08 && distance > -.49 && variation > .60 && kind !== Shore.MARSH) {
        const length = (.9 + hash(col, row, 66) * 2.8) * (tier ? 1 : 1.35);
        context.strokeStyle = tide > .45 ? "#c3d3c38a" : "#dddfc990";
        context.lineWidth = detail ? .48 : .63;
        shoreline.sampleWorld(x + 1.5, y, across);
        const nx = across.distance - distance;
        shoreline.sampleWorld(x, y + 1.5, across);
        const ny = across.distance - distance;
        const normal = Math.hypot(nx, ny) || 1;
        const tx = -ny * length / normal;
        const ty = nx * length / normal;
        context.beginPath();
        context.moveTo(x - tx, y - ty);
        context.quadraticCurveTo(x + nx * 3.8, y + ny * 3.8, x + tx*.8, y + ty*.8);
        context.stroke();
      }
    }
  }
}
