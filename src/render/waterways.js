import { clamp, fade, hash, mix, perlin } from "../math.js";
import { Biome } from "../config.js";
import { riverHalfWidth } from "../world/channel-width.js";

import { project } from "../world/grid.js";
import { reedClump } from "./shore-detail.js";
import { paintRiverPebble } from "./rocks.js";
import { path } from "./chunk-surface.js";

const BUCKET_SIZE = 64;
const BANK_MARGIN = 25;
const SAMPLES = 9;
const Bank = Object.freeze({SAND: 0, ROCK: 1, MUD: 2, GRASS: 3});
const BANKS = [
  { color: "#bba47a", width: 4.9, fleck: "#d9bc8e85" },
  { color: "#7a7e6d", width: 4.3, fleck: "#acb2a18a" },
  { color: "#736047", width: 5.1, fleck: "#9e82648c" },
  { color: "#6e8057", width: 2.9, fleck: "#9ca36b82" },
];

function cubic(a, b, c, d, t) {
  const rest = 1 - t;
  return rest ** 3 * a + 3 * rest ** 2 * t * b + 3 * rest * t ** 2 * c + t ** 3 * d;
}

function ribbonPoints(terrain, shoreline, index, hasUpstream) {
  const [a, b, c, d] = terrain.channelCurve(index).map(([u, v]) => project(u, v));
  const next = terrain.downstream[index];
  const startWidth = riverHalfWidth(terrain.flow[index]);
  const endWidth = riverHalfWidth(terrain.channel[next] ? terrain.flow[next] : terrain.flow[index]);
  const points = [];
  const coast = {};
  for (let i = 0; i <= SAMPLES; i++) {
    const t = i / SAMPLES;
    const x = cubic(a[0], b[0], c[0], d[0], t);
    const y = cubic(a[1], b[1], c[1], d[1], t);
    const later = t + .007;
    const dx = cubic(a[0], b[0], c[0], d[0], later) - x;
    const dy = cubic(a[1], b[1], c[1], d[1], later) - y;
    const length = Math.hypot(dx, dy) || 1;
    const nx = -dy / length;
    const ny = dx / length;
    const swayX = perlin(x / 68, y / 54, 90) * 12 + perlin(x / 19, y / 15, 91) * 3.8;
    const swayY = perlin(x / 70, y / 49, 93) * 11 + perlin(x / 21, y / 17, 94) * 3.7;
    const fray = perlin(x / 18, y / 14, 92);
    const width = mix(startWidth, endWidth, t) * (hasUpstream ? 1 : mix(.34, 1, t));
    shoreline.sampleWorld(x + swayX, y + swayY, coast);
    points.push({
      x: x + swayX, y: y + swayY,
      nx, ny, bank: clamp((coast.distance + .66) / .9, 0, 1),
      width: Math.max(.8, width * (1 + fray * .23)),
    });
  }
  return points;
}

function bankPath(context, points, padding, scale = 1, begin = true) {
  const radius = point => point.width * scale + padding * point.bank;
  const side = (point, edge) => [
    point.x + point.nx * edge * radius(point),
    point.y + point.ny * edge * radius(point),
  ];
  const first = points[0];
  const last = points.at(-1);
  if (begin) context.beginPath();
  context.moveTo(...side(first, 1));
  for (let i = 1; i < points.length; i++) context.lineTo(...side(points[i], 1));
  const lastAngle = Math.atan2(last.ny, last.nx);
  context.arc(last.x, last.y, radius(last), lastAngle, lastAngle - Math.PI, true);
  for (let i = points.length - 2; i >= 0; i--) context.lineTo(...side(points[i], -1));
  const firstAngle = Math.atan2(first.ny, first.nx);
  context.arc(first.x, first.y, radius(first), firstAngle - Math.PI, firstAngle - 2 * Math.PI, true);
  context.closePath();
}

function coastGradient(context, points, colorAt) {
  const first = points[0];
  const last = points.at(-1);
  const gradient = context.createLinearGradient(first.x, first.y, last.x, last.y);
  for (let i = 0; i < points.length; i++) {
    const t = i / (points.length - 1);
    gradient.addColorStop(t, colorAt(t, points[i].bank));
  }
  return gradient;
}

function withAlpha(hex, opacity) {
  const alpha = hex.length === 9 ? Number.parseInt(hex.slice(7), 16) : 255;
  return hex.slice(0, 7) + Math.round(alpha * opacity).toString(16).padStart(2, "0");
}

function bankColor(context, points, color) {
  return points.every(point => point.bank > .99) ? color
    : coastGradient(context, points, (_, bank) => withAlpha(color, bank * bank));
}

function bankMaterialColor(context, reach, opacity) {
  const {kind, previousKind, nextKind, points} = reach;
  const color = type => [1, 3, 5].map(offset =>
    Number.parseInt(BANKS[type].color.slice(offset, offset + 2), 16));
  const own = BANKS[kind].color;
  if (previousKind === kind && nextKind === kind) {
    return bankColor(context, points, withAlpha(own, opacity));
  }
  const base = color(kind);
  const before = color(previousKind);
  const after = color(nextKind);
  return coastGradient(context, points, (t, bank) => {
    const neighbor = t < .5 ? before : after;
    const blend = .50 * fade(Math.abs(2 * t - 1));
    const rgb = base.map((value, i) => Math.round(mix(value, neighbor[i], blend)));
    return "rgba(" + [...rgb, opacity * bank * bank].join(",") + ")";
  });
}

function decorateBanks(context, reaches, tier, distance, moving, inField) {
  const tones = ["#b9b2a0bd", "#909180b5", "#6f7363c0", "#c0b9a28f", "#75796d83"];
  const detail = tier === 2;
  const stride = tier === 0 ? 3 : tier === 1 ? 2 : 1;
  for (const {points, index, kind, reeds} of reaches) {
    for (let i = 0; i < points.length - 1; i += stride) {
      const point = points[i];
      if (point.bank < .45) continue;
      const gravel = kind === Bank.ROCK ? .68 : kind === Bank.GRASS ? .11 : .19;
      const count = detail ? 8 + Math.round(gravel * 8) : 4;
      for (let j = 0; j < count; j++) {
        const seed = i * 17 + j;
        const sample = hash(index, seed, 121);
        if (sample < (detail ? .21 : .34)) continue;
        const offset = hash(index, seed, 123);
        const spread = point.width + offset ** 1.35 * (BANKS[kind].width + 2.5) - .32;
        const side = j % 2 ? -1 : 1;
        const along = (hash(index, seed, 132) - .5) * 7;
        const x = point.x + point.nx * spread * side - point.ny * along;
        const y = point.y + point.ny * spread * side + point.nx * along;
        const edge = distance(x, y);
        if (edge < -.15) continue;
        if (reeds && j < 5 && sample > .59 && spread > point.width + .7) {
          if (!inField?.(x, y)) reedClump(context, x, y, index + seed, .62 + sample * .47, detail, moving);
        } else if (sample < 1 - gravel * .92) {
          // Fine sediment reads as a continuous deposit, with little exposed gravel.
          context.fillStyle = BANKS[kind].fleck;
          const size = detail ? .38 + sample * .93 : .72;
          context.fillRect(x, y, size, size * (kind === Bank.GRASS ? .79 : .52));
        } else if (detail) {
          const radius = .25 + hash(index, seed, 135) ** 2 * (kind === Bank.ROCK ? .98 : .69);
          const pebbleSeed = index * 263 + seed;
          paintRiverPebble(context, x, y, radius, pebbleSeed, edge < 1.2);
          if (j % 3 === 0 && edge > 1.15 && sample < gravel + .18) {
            const shift = (hash(index, seed, 137) - .5) * 4;
            const outward = 1.0 + radius * .40;
            const chipX = x + point.nx * outward * side - point.ny * shift;
            const chipY = y + point.ny * outward * side + point.nx * shift;
            if (distance(chipX, chipY) > .30) {
              paintRiverPebble(context, chipX, chipY, .24 + hash(index, seed, 138) * .42, pebbleSeed + 28, false);
            }
          }
        } else {
          const radius = .31 + hash(index, seed, 135) * .52;
          context.fillStyle = tones[(i + j) % tones.length];
          context.beginPath();
          context.ellipse(x, y, radius, radius * .74, sample * 2, 0, Math.PI * 2);
          context.fill();
        }
      }
    }
  }
}

function waterColor(context, reach, opacity) {
  if (reach.tideStart < .05 && reach.tideEnd < .05 && reach.points.every(point => point.bank > .99)) {
    return withAlpha("#32586a", opacity);
  }
  // Blend suspended sediment into the sea raster as the estuary opens out.
  return coastGradient(context, reach.points, (t, bank) => {
    const salt = clamp(mix(reach.tideStart, reach.tideEnd, t), 0, 1);
    const color = [mix(50, 84, salt), mix(88, 120, salt), mix(106, 111, salt)].map(Math.round);
    return "rgba(" + color.join(",") + "," + bank * opacity + ")";
  });
}

function shadeChannel(context, reaches) {
  context.beginPath();
  for (const reach of reaches) {
    if (reach.tideStart > .08 || reach.tideEnd > .08 || !reach.points.every(point => point.bank > .99)) continue;
    bankPath(context, reach.points, 0, .74, false);
  }
  context.fillStyle = "#213f5534";
  context.fill();
}

function drawGlints(context, reaches, tier) {
  context.lineCap = "round";
  const detail = tier === 2;
  for (const {points, index} of reaches) {
    for (let i = 0; i < points.length - 1; i++) {
      const point = points[i];
      const h = hash(index, i, 217);
      if (h < .37 || point.bank < .38) continue;
      const drift = (hash(index, i, 219) - .5) * point.width * 1.48;
      const x = point.x + point.nx * drift;
      const y = point.y + point.ny * drift;
      const length = Math.min(detail ? 4.8 : 6, 1 + h * point.width * .53);
      context.strokeStyle = h > .79 ? "#9ebdc36f" : "#78a3ac47";
      context.lineWidth = detail ? .44 + h * .20 : .68;
      context.beginPath();
      context.moveTo(x - length * .55, y + .31);
      context.quadraticCurveTo(x + length * .17, y - h * .37, x + length, y - .20);
      context.stroke();
      if (detail && h > .54) {
        const offset = (hash(index, i, 220) - .5) * point.width * .52;
        context.strokeStyle = "#8eb0b443";
        context.lineWidth = .35;
        path(context, [[x + offset, y + 1.48], [x + offset + length * .46, y + 1.21]]);
        context.stroke();
      }
    }
  }
}

function distanceFromReach(x, y, points) {
  let distance = Infinity;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    distance = Math.min(distance, Math.hypot(x - a.x - dx * t, y - a.y - dy * t) - mix(a.width, b.width, t));
  }
  return distance;
}

function bucket(x, y) {
  return Math.floor(x / BUCKET_SIZE) + Math.floor(y / BUCKET_SIZE) * 2048;
}

export function makeWaterways(terrain, shoreline) {
  const buckets = new Map();
  const upstream = new Int32Array(terrain.channel.length).fill(-1);
  const byIndex = new Map();
  for (let index = 0; index < terrain.channel.length; index++) {
    if (!terrain.channel[index]) continue;
    const next = terrain.downstream[index];
    if (upstream[next] === -1 || terrain.flow[index] > terrain.flow[upstream[next]]) upstream[next] = index;
  }
  for (let index = 0; index < terrain.channel.length; index++) {
    if (!terrain.channel[index]) continue;
    const points = ribbonPoints(terrain, shoreline, index, upstream[index] !== -1);
    const xs = points.map(point => point.x);
    const ys = points.map(point => point.y);
    const padding = BANK_MARGIN + Math.max(...points.map(point => point.width));
    const minX = Math.floor((Math.min(...xs) - padding) / BUCKET_SIZE);
    const minY = Math.floor((Math.min(...ys) - padding) / BUCKET_SIZE);
    const maxX = Math.floor((Math.max(...xs) + padding) / BUCKET_SIZE);
    const maxY = Math.floor((Math.max(...ys) + padding) / BUCKET_SIZE);
    const next = terrain.downstream[index];
    const tideStart = Math.max(shoreline.influence[index], terrain.estuary[index] ? .69 : 0);
    const tideEnd = Math.max(shoreline.influence[next], terrain.estuary[next] ? .69 : 0);
    const {x, y} = points[4];
    const patch = perlin(x / 800, y / 620, 86);
    const biome = terrain.biome[index];
    const wet = biome === Biome.FEN || biome === Biome.MARSH || biome === Biome.BLANKET_BOG;
    const height = terrain.elevation[index];
    const damp = patch + (terrain.moisture[index] - .52) * .38 + tideStart * .24;
    const rock = Math.min(height, 420) / 450 - patch * .56;
    const sand = -.8 * patch + tideStart * .16;
    const reach = {points, index, tideStart, tideEnd, damp, rock, sand, wet};
    byIndex.set(index, reach);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const key = x + y * 2048;
        let list = buckets.get(key);
        if (!list) buckets.set(key, list = []);
        list.push(reach);
      }
    }
  }
  // Average nearby reaches along the main channel so a single damp tile cannot swap the bank material.
  for (const reach of byIndex.values()) {
    let rock = reach.rock * 7, damp = reach.damp * 7, sand = reach.sand * 7, weight = 7;
    for (const links of [upstream, terrain.downstream]) {
      let index = links[reach.index];
      for (let w = 6; w > 0; w--) {
        const other = byIndex.get(index);
        if (!other) break;
        rock += other.rock * w;
        damp += other.damp * w;
        sand += other.sand * w;
        weight += w;
        index = links[index];
      }
    }
    reach.kind = rock / weight > .68 ? Bank.ROCK : damp / weight > .16 ? Bank.MUD
      : sand / weight > .17 ? Bank.SAND : Bank.GRASS;
    reach.reeds = reach.kind === Bank.MUD && (reach.wet || damp / weight > .32);
  }
  for (const reach of byIndex.values()) {
    reach.previousKind = byIndex.get(upstream[reach.index])?.kind ?? reach.kind;
    reach.nextKind = byIndex.get(terrain.downstream[reach.index])?.kind ?? reach.kind;
  }

  function distance(x, y) {
    let nearest = Infinity;
    const reaches = buckets.get(bucket(x, y));
    if (!reaches) return nearest;
    for (const reach of reaches) nearest = Math.min(nearest, distanceFromReach(x, y, reach.points));
    return nearest;
  }

  function reachesIn([left, top, right, bottom]) {
    const reaches = new Set();
    for (let y = Math.floor(top / BUCKET_SIZE); y <= Math.floor(bottom / BUCKET_SIZE); y++) {
      for (let x = Math.floor(left / BUCKET_SIZE); x <= Math.floor(right / BUCKET_SIZE); x++) {
        for (const reach of buckets.get(x + y * 2048) ?? []) reaches.add(reach);
      }
    }
    return reaches;
  }

  return {
    distance,
    reachesIn,
    paint(context, bounds, tier, moving, inField) {
      const reaches = reachesIn(bounds);
      if (!reaches.size) return;
      // Feather each material into the ground, then tint the shallows on either side of the waterline.
      for (const [extra, opacity] of [[2.5,.11],[1.2,.20],[0,.38],[-1.2,.64]]) {
        for (const reach of reaches) {
          context.fillStyle = bankMaterialColor(context, reach, opacity);
          bankPath(context, reach.points, BANKS[reach.kind].width + extra);
          context.fill();
        }
      }
      for (const [extra, opacity] of [[1.0,.19],[.20,.42],[-.54,1]]) {
        for (const reach of reaches) {
          context.fillStyle = waterColor(context, reach, opacity);
          bankPath(context, reach.points, extra);
          context.fill();
        }
      }
      if (tier > 0) shadeChannel(context, reaches);
      decorateBanks(context, reaches, tier, distance, moving, inField);
      drawGlints(context, reaches, tier);
    },
  };
}
