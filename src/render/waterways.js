import { clamp, fade, hash, mix, perlin } from "../math.js";
import { Biome, MAP_HEIGHT, MAP_WIDTH, TERRAIN_TILE_SPAN, TILE_WIDTH } from "../config.js";
import { NAVIGABLE_FLOW } from "../world/drainage.js";
import { riverHalfWidth } from "../world/channel-width.js";
import { joinWaterEdges, SHORE_UNITS } from "../world/water-material.js";

import { project } from "../world/grid.js";
import { reedClump } from "./shore-detail.js";
import { paintRiverPebble } from "./rocks.js";

const BUCKET_SIZE = 64;
const BUCKET_STRIDE = Math.ceil((MAP_WIDTH + MAP_HEIGHT) * TILE_WIDTH / (2 * BUCKET_SIZE)) + 16;
const BANK_MARGIN = 25;
const SAMPLES = 9;
const Bank = Object.freeze({SAND: 0, ROCK: 1, MUD: 2, GRASS: 3});
const BANKS = [
  { ground: [165, 147, 110], width: 4.9, fleck: "#d9bc8e85" },
  { ground: [122, 126, 109], width: 4.3, fleck: "#acb2a18a" },
  { ground: [115, 96, 71], width: 5.1, fleck: "#9e82648c" },
  { ground: [107, 122, 81], width: 2.9, fleck: "#9ca36b82" },
];

function standingTile(terrain, index) {
  return !terrain.land[index] || terrain.lake[index] || terrain.pond[index];
}

function cubic(a, b, c, d, t) {
  const rest = 1 - t;
  return rest ** 3 * a + 3 * rest ** 2 * t * b + 3 * rest * t ** 2 * c + t ** 3 * d;
}

function ribbonPoints(terrain, shoreline, index, hasUpstream) {
  const [a, b, c, d] = terrain.channelCurve(index).map(([u, v]) => project(u, v));
  const next = terrain.downstream[index];
  const startWidth = riverHalfWidth(terrain.flow[index]) * TERRAIN_TILE_SPAN;
  const endWidth = riverHalfWidth(terrain.channel[next] ? terrain.flow[next] : terrain.flow[index]) * TERRAIN_TILE_SPAN;
  const points = [];
  const startSway = standingTile(terrain, index) || terrain.riverGuides?.has(index) ? 0 : startWidth < 2.3 * TERRAIN_TILE_SPAN ? .53 : 1;
  const endSway = standingTile(terrain, next) || terrain.riverGuides?.has(next) ? 0 : endWidth < 2.3 * TERRAIN_TILE_SPAN ? .53 : 1;
  const coast = {};
  const samples = terrain.channel[index] === 1 ? 5 : SAMPLES;
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const x = cubic(a[0], b[0], c[0], d[0], t);
    const y = cubic(a[1], b[1], c[1], d[1], t);
    const later = t + .007;
    const dx = cubic(a[0], b[0], c[0], d[0], later) - x;
    const dy = cubic(a[1], b[1], c[1], d[1], later) - y;
    const length = Math.hypot(dx, dy) || 1;
    const nx = -dy / length;
    const ny = dx / length;
    const sway = mix(startSway, endSway, t);
    const sx = x / TERRAIN_TILE_SPAN, sy = y / TERRAIN_TILE_SPAN;
    const swayX = TERRAIN_TILE_SPAN * sway * (perlin(sx / 68, sy / 54, 90) * 12 + perlin(sx / 19, sy / 15, 91) * 3.8);
    const swayY = TERRAIN_TILE_SPAN * sway * (perlin(sx / 70, sy / 49, 93) * 11 + perlin(sx / 21, sy / 17, 94) * 3.7);
    const fray = perlin(sx / 18, sy / 14, 92);
    const width = mix(startWidth, endWidth, t) * (hasUpstream || terrain.flow[index] >= NAVIGABLE_FLOW
      || standingTile(terrain, index) ? 1 : mix(.45, 1, t));
    const pointX = x + swayX, pointY = y + swayY;
    shoreline.sampleWorld(pointX, pointY, coast);
    const lakeEdge = shoreline.freshwaterWorld(pointX, pointY);
    const inlet = 1 - fade(clamp(Math.abs(lakeEdge) / .68, 0, 1));
    points.push({
      x: pointX, y: pointY,
      nx, ny, bank: fade(clamp((Math.min(coast.distance, lakeEdge) + .08) / .55, 0, 1)),
      width: Math.max(.8 * TERRAIN_TILE_SPAN, width * (1 + fray * .23) + inlet * Math.min(10, width * .40)),
    });
  }
  return points;
}

function decorateBanks(context, reaches, tier, distance, moving, inField) {
  const tones = ["#b9b2a0bd", "#909180b5", "#6f7363c0", "#c0b9a28f", "#75796d83"];
  const detail = tier === 2;
  const stride = tier === 0 ? 3 : tier === 1 ? 2 : 1;
  for (const {points, index, kind, reeds, stream} of reaches) {
    if (stream && tier < 2) continue;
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
        if (edge < (detail ? -.88 : -.15) || inField?.(x, y)) continue;
        if (reeds && j < 4 && sample > .68 && edge > .65) {
          reedClump(context, x, y, index + seed, .47 + sample * .45, detail, moving);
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

function drawGlints(context, reaches) {
  context.lineCap = "round";
  for (const {points, index, stream} of reaches) {
    if (stream) continue;
    for (let i = 0; i < points.length - 1; i++) {
      const point = points[i];
      const h = hash(index, i, 217);
      if (h < .81 || point.bank < .72) continue;
      const drift = (hash(index, i, 219) - .5) * point.width * 1.48;
      const x = point.x + point.nx * drift;
      const y = point.y + point.ny * drift;
      const length = Math.min(2.1, .7 + h * point.width * .21);
      context.strokeStyle = h > .94 ? "#b5c8bf4a" : "#88aeb43c";
      context.lineWidth = .43;
      context.beginPath();
      context.moveTo(x - length * .55, y + .31);
      context.quadraticCurveTo(x + length * .17, y - h * .37, x + length, y - .20);
      context.stroke();
    }
  }
}

function distanceFromReach(x, y, reach, distance, sample) {
  const {points} = reach;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    const radius = mix(a.width, b.width, t);
    const ox = x - a.x - dx * t, oy = y - a.y - dy * t;
    const edge = Math.sqrt(ox * ox + oy * oy) - radius;
    if (edge >= distance) continue;
    distance = edge;
    if (sample) {
      // Derive flow from the final meandering ribbon, including its lateral sway.
      const length = Math.hypot(dx, dy) || 1;
      sample.dx = dx / length;
      sample.dy = dy / length;
      sample.radius = radius;
      // Bound the speed change at a constriction or tributary junction.
      sample.contraction = clamp((points[0].width + points.at(-1).width) / (2 * radius), .75, 1.35);
      sample.tidal = mix(reach.tideStart, reach.tideEnd, (i - 1 + t) / (points.length - 1));
      sample.gravel = reach.kind === Bank.ROCK;
      sample.reeds = reach.reeds;
    }
  }
  return distance;
}

function pointSegmentSquared(x, y, ax, ay, dx, dy) {
  const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return (x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2;
}

function bucket(x, y) {
  return Math.floor(x / BUCKET_SIZE) + Math.floor(y / BUCKET_SIZE) * BUCKET_STRIDE;
}

export function makeWaterways(terrain, shoreline) {
  let sampleGrid;
  const buckets = new Map();
  const upstream = new Int32Array(terrain.channel.length).fill(-1);
  const byIndex = new Map();
  for (let index = 0; index < terrain.channel.length; index++) {
    if (!terrain.channel[index] && !(terrain.lake[index] && terrain.flow[index] >= NAVIGABLE_FLOW)) continue;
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
    const {x, y} = points[Math.floor(points.length / 2)];
    const patch = perlin(x / (800 * TERRAIN_TILE_SPAN), y / (620 * TERRAIN_TILE_SPAN), 86);
    const biome = terrain.biome[index];
    const wet = biome === Biome.FEN || biome === Biome.MARSH || biome === Biome.BLANKET_BOG;
    const height = terrain.elevation[index];
    const damp = patch + (terrain.moisture[index] - .52) * .38 + tideStart * .24;
    const rock = Math.min(height, 420) / 450 - patch * .56;
    const sand = -.8 * patch + tideStart * .16;
    const stream = terrain.channel[index] === 1;
    const reach = {points, index, tideStart, tideEnd, damp, rock, sand, wet, stream};
    byIndex.set(index, reach);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const key = x + y * BUCKET_STRIDE;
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
    const stone = fade(clamp((rock / weight - .57) / .22, 0, 1));
    const mud = (1 - stone) * fade(clamp((damp / weight - .06) / .20, 0, 1));
    const sandy = (1 - stone - mud) * fade(clamp((sand / weight - .07) / .21, 0, 1));
    const materials = [sandy, stone, mud, 1 - stone - mud - sandy];
    reach.kind = materials.indexOf(Math.max(...materials));
    reach.pigment = BANKS[Bank.GRASS].ground.map((grass, k) => grass
      + (BANKS[Bank.ROCK].ground[k] - grass) * stone + (BANKS[Bank.MUD].ground[k] - grass) * mud
      + (BANKS[Bank.SAND].ground[k] - grass) * sandy);
    reach.reeds = reach.kind === Bank.MUD && (reach.wet || damp / weight > .32);
  }
  function channelDistance(x, y, sample) {
    let nearest = Infinity;
    const reaches = buckets.get(bucket(x, y));
    if (!reaches) return nearest;
    for (const reach of reaches) nearest = distanceFromReach(x, y, reach, nearest, sample);
    return nearest;
  }

  const freshwaterDistance = (x, y) => shoreline.freshwaterWorld(x, y) * SHORE_UNITS;
  const distance = (x, y) => joinWaterEdges(freshwaterDistance(x, y), channelDistance(x, y));

  // Signed distance to the visible union of all water. Keep distance() inland
  // only, so the bridge planner never interprets the ocean as a river.
  const coast = {};
  function waterDistance(x, y) {
    const sea = shoreline.sampleWorld(x, y, coast).distance * SHORE_UNITS;
    return joinWaterEdges(Math.min(sea, freshwaterDistance(x, y)), channelDistance(x, y));
  }

  function sampleSurface(x, y, out) {
    shoreline.sampleWorld(x, y, out);
    out.sea = out.distance * SHORE_UNITS;
    out.lake = freshwaterDistance(x, y);
    out.river = channelDistance(x, y, out);
    const basin = Math.min(out.lake, out.sea);
    out.edge = joinWaterEdges(basin, out.river);
    out.channel = out.river < basin;
    out.fresh = out.lake < out.sea;
    if (!out.channel) {
      out.dx = out.dy = out.radius = out.tidal = 0;
      out.gravel = out.reeds = false;
    }
    return out;
  }

  function reachesIn([left, top, right, bottom]) {
    const reaches = new Set();
    for (let y = Math.floor(top / BUCKET_SIZE); y <= Math.floor(bottom / BUCKET_SIZE); y++) {
      for (let x = Math.floor(left / BUCKET_SIZE); x <= Math.floor(right / BUCKET_SIZE); x++) {
        for (const reach of buckets.get(x + y * BUCKET_STRIDE) ?? []) reaches.add(reach);
      }
    }
    return reaches;
  }

  function crossesChannel(x, y, xx, yy) {
    const left = Math.min(x, xx), right = Math.max(x, xx);
    const top = Math.min(y, yy), bottom = Math.max(y, yy);
    const dx = xx - x, dy = yy - y;
    for (const {points} of reachesIn([left, top, right, bottom])) {
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        const width = Math.max(a.width, b.width) + 1;
        if (Math.min(a.x, b.x) - width > right || Math.max(a.x, b.x) + width < left
          || Math.min(a.y, b.y) - width > bottom || Math.max(a.y, b.y) + width < top) continue;
        const sx = b.x - a.x, sy = b.y - a.y;
        const det = dx * sy - dy * sx;
        const f = (a.x - x) * sy - (a.y - y) * sx;
        const g = (a.x - x) * dy - (a.y - y) * dx;
        if (det && f / det >= 0 && f / det <= 1 && g / det >= 0 && g / det <= 1) return true;
        if (Math.min(pointSegmentSquared(x, y, a.x, a.y, sx, sy),
          pointSegmentSquared(xx, yy, a.x, a.y, sx, sy),
          pointSegmentSquared(a.x, a.y, x, y, dx, dy),
          pointSegmentSquared(b.x, b.y, x, y, dx, dy)) < width ** 2) return true;
      }
    }
    return false;
  }

  function rasterChannels(left, top, width, height, step) {
    const reaches = reachesIn([left, top, left + width * step, top + height * step]);
    if (!reaches.size) return null;
    const count = width * height;
    if (!sampleGrid || sampleGrid.edge.length < count) {
      sampleGrid = {edge: new Float32Array(count), radius: new Float32Array(count),
        tide: new Float32Array(count), bankColor: new Uint8ClampedArray(count * 3)};
    }
    const {edge, radius, tide, bankColor} = sampleGrid;
    edge.fill(Infinity, 0, count);
    const margin = Math.max(8, step * .73);
    const originX = left + step * .5, originY = top + step * .5;
    for (const reach of reaches) {
      const points = reach.points;
      const last = points.length - 1;
      const downstreamPigment = byIndex.get(terrain.downstream[reach.index])?.pigment ?? reach.pigment;
      for (let j = 1; j <= last; j++) {
        const a = points[j-1], b = points[j];
        const pad = Math.max(a.width, b.width) + margin;
        const minX = Math.max(0, Math.floor((Math.min(a.x,b.x) - pad - originX) / step));
        const maxX = Math.min(width-1, Math.ceil((Math.max(a.x,b.x) + pad - originX) / step));
        const minY = Math.max(0, Math.floor((Math.min(a.y,b.y) - pad - originY) / step));
        const maxY = Math.min(height-1, Math.ceil((Math.max(a.y,b.y) + pad - originY) / step));
        const dx = b.x - a.x, dy = b.y - a.y;
        const inverse = 1 / (dx * dx + dy * dy || 1);
        for (let y = minY; y <= maxY; y++) {
          const py = originY + y * step - a.y;
          for (let x = minX; x <= maxX; x++) {
            const px = originX + x * step - a.x;
            const t = clamp((px * dx + py * dy) * inverse, 0, 1);
            const r = mix(a.width, b.width, t);
            const ox = px - t * dx, oy = py - t * dy;
            const near = ox * ox + oy * oy;
            if (near > (r + margin) ** 2) continue;
            const d = Math.sqrt(near) - r;
            const i = y * width + x;
            if (d >= edge[i]) continue;
            edge[i] = d;
            radius[i] = r;
            const along = (j - 1 + t) / last;
            tide[i] = mix(reach.tideStart, reach.tideEnd, along);
            if (d >= 0) for (let k = 0; k < 3; k++) {
              bankColor[i * 3 + k] = mix(reach.pigment[k], downstreamPigment[k], along);
            }
          }
        }
      }
    }
    return sampleGrid;
  }

  return {
    rasterChannels,
    waterDistance,
    sampleSurface,
    centerline: index => byIndex.get(index)?.points,
    // Expose the same smoothed bank palette used by the map painter.
    bankStyle: index => byIndex.get(index)?.pigment,
    mainUpstream: index => upstream[index],
    distance,
    channelDistance,
    crossesChannel,
    freshwaterDistance,
    reachesIn,
    paint(context, bounds, tier, moving, inField) {
      const reaches = reachesIn(bounds);
      if (!reaches.size) return;
      decorateBanks(context, reaches, tier, waterDistance, moving, inField);
      if (tier === 1) drawGlints(context, reaches);
    },
  };
}
