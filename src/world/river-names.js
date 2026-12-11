import { TERRAIN_TILE_SPAN, TERRAIN_TILE_WIDTH } from "../config.js";
import { geoToTile } from "./britain.js";
import { RIVER_FLOW } from "./drainage.js";
import { project } from "./grid.js";
import { clamp, mix } from "../math.js";

export const RIVER_LABEL_ZOOM = .02;
export const RIVER_LABEL_FULL_ZOOM = .024;

// Reference points are placed along each named course. Long rivers have
// more than one reference point so their names can follow the camera.
const MAIN_RIVERS = [
  ["River Thames", [[.70, 51.498, true], [.53, 51.491, true], [.352, 51.463, true], [-.125, 51.505], [-.971, 51.493], [-1.583, 51.694]]],
  ["River Severn", [[-2.67, 51.607, true], [-2.62, 51.643, true], [-2.55, 51.684, true], [-2.49, 51.721, true],
    [-2.287, 51.871], [-2.234, 52.188], [-2.684, 52.625]]],
  ["River Trent", [[-.716, 53.583], [-.816, 53.062], [-1.268, 52.875]]],
  ["River Tay", [[-3.110, 56.408, true], [-3.874, 56.619]]],
  ["River Spey", [[-3.776, 57.202], [-3.396, 57.485]]],
  ["River Clyde", [[-4.395, 55.896, true], [-3.816, 55.671]]],
  ["River Tweed", [[-2.489, 55.593], [-2.088, 55.738]]],
  ["River Wye", [[-3.123, 52.062], [-3.190, 52.086]]],
  ["Great Ouse", [[.357, 52.552], [-.251, 52.137]]],
  ["River Ouse", [[-.977, 53.670], [-1.091, 53.929]]],
  ["River Tyne", [[-1.778, 54.975], [-2.042, 54.973]]],
  ["River Tees", [[-1.188, 54.604]]],
  ["River Mersey", [[-2.861, 53.343, true], [-2.554, 53.388]]],
  ["River Dee", [[-3.015, 53.198], [-3.139, 52.980]]],
  ["River Forth", [[-3.846, 56.112], [-4.024, 56.145]]],
  ["River Dee (Aberdeenshire)", [[-2.492, 57.055], [-3.017, 57.052]]],
  ["River Don", [[-2.603, 57.230], [-2.348, 57.238]]],
  ["River Ness", [[-4.285, 57.442]]],
  ["River Eden", [[-2.740, 54.716], [-2.948, 54.918]]],
  ["River Ribble", [[-2.520, 53.828], [-2.730, 53.734]]],
  ["River Avon (Bristol)", [[-2.641, 51.477], [-2.456, 51.410]]],
  ["River Usk", [[-3.002, 51.663], [-3.121, 51.850]]],
  ["River Teifi", [[-4.566, 52.048], [-4.288, 52.083]]],
  ["River Tamar", [[-4.223, 50.504], [-4.286, 50.674]]],
  ["River Exe", [[-3.484, 50.650, true], [-3.513, 50.806]]],
];

function tidalAnchor(x, y, shoreline) {
  const sample = {};
  for (let radius = 0; radius <= TERRAIN_TILE_WIDTH; radius += 8) {
    const count = radius ? 12 : 1;
    for (let i = 0; i < count; i++) {
      const angle = i / count * Math.PI * 2;
      const px = x + Math.cos(angle) * radius;
      const py = y + Math.sin(angle) * radius;
      shoreline.sampleWorld(px, py, sample);
      if (sample.distance < -.24 && sample.tide > .28) {
        return {x: px, y: py, width: -sample.distance * 23 * TERRAIN_TILE_SPAN};
      }
    }
  }
  return null;
}

function channelAnchor(x, y, waterways) {
  const range = TERRAIN_TILE_WIDTH * 2.8;
  let nearest = null;
  let score = range;
  for (const reach of waterways.reachesIn([x - range, y - range, x + range, y + range])) {
    if (reach.stream) continue;
    for (const point of reach.points) {
      const distance = Math.hypot(point.x - x, point.y - y);
      // At a confluence prefer the wider main channel when the reaches are close.
      const candidate = distance - point.width * .4;
      if (distance <= range && candidate < score) {
        nearest = {x: point.x, y: point.y, index: reach.index};
        score = candidate;
      }
    }
  }
  return nearest;
}

function section(points) {
  const left = Math.min(...points.map(p => p.x - p.width));
  const top = Math.min(...points.map(p => p.y - p.width));
  const right = Math.max(...points.map(p => p.x + p.width));
  const bottom = Math.max(...points.map(p => p.y + p.width));
  return {points, bounds: [left, top, right, bottom]};
}

function tidalSections(tidal, outlets, shoreline) {
  const sections = tidal.map(point => section([point, point]));
  const surface = {};
  // Draw label positions over the intervening tidal water as well. Probe
  // intermediate positions so an inlet across a headland stays separate.
  for (const [index, anchor] of tidal.entries()) {
    const next = tidal[index + 1] ?? outlets.reduce((best, point) =>
      !best || Math.hypot(point.x - anchor.x, point.y - anchor.y) < Math.hypot(best.x - anchor.x, best.y - anchor.y)
        ? point : best, null);
    if (!next) continue;
    const length = Math.hypot(next.x - anchor.x, next.y - anchor.y);
    if (length > 54 * TERRAIN_TILE_WIDTH) continue;
    const count = Math.ceil(length / 24);
    let previous = anchor;
    for (let i = 1; i <= count; i++) {
      const x = mix(anchor.x, next.x, i / count), y = mix(anchor.y, next.y, i / count);
      shoreline.sampleWorld(x, y, surface);
      const wet = surface.distance < -.07 && surface.tide > .20;
      const point = wet ? {x, y, width: -surface.distance * 23 * TERRAIN_TILE_SPAN} : null;
      if (previous && point) sections.push(section([previous, point]));
      previous = point;
    }
  }
  return sections;
}

export function riverNameAnchors(terrain, waterways, shoreline) {
  const rivers = MAIN_RIVERS.map(([name, references]) => {
    const anchors = references.flatMap(([lon, lat, tidal]) => {
      const [x, y] = project(...geoToTile(lon, lat));
      const anchor = (tidal ? tidalAnchor(x, y, shoreline) : null) ?? channelAnchor(x, y, waterways);
      return anchor ? [anchor] : [];
    });
    return {name, anchors, cells: new Set()};
  }).filter(river => river.anchors.length);

  const owner = new Map();
  for (const river of rivers) {
    for (const {index} of river.anchors) {
      if (index === undefined || owner.has(index)) continue;
      owner.set(index, river);
      river.cells.add(index);
    }
  }
  const trace = (river, seed, step) => {
    for (let i = step(seed); i >= 0 && terrain.land[i] && terrain.flow[i] >= RIVER_FLOW; i = step(i)) {
      if (owner.has(i)) break;
      owner.set(i, river);
      river.cells.add(i);
    }
  };
  for (const river of rivers) {
    for (const seed of river.cells) trace(river, seed, waterways.mainUpstream);
  }
  const down = i => {
    const j = terrain.downstream[i];
    const main = waterways.mainUpstream(j);
    // Stop a tributary's name at its confluence with the larger stem.
    return main !== -1 && main !== i && terrain.flow[main] > terrain.flow[i] * 1.15 ? -1 : j;
  };
  for (const river of rivers) {
    for (const seed of river.cells) trace(river, seed, down);
  }
  return rivers.map(({name, anchors, cells}) => {
    const sections = [], outlets = [];
    for (const index of cells) {
      const points = waterways.centerline(index);
      if (!points) continue;
      sections.push(section(points));
      if (!terrain.land[terrain.downstream[index]]) outlets.push(points.at(-1));
    }
    sections.push(...tidalSections(anchors.filter(anchor => anchor.index === undefined), outlets, shoreline));
    return {name, anchors, sections};
  });
}

// Clip in screen space so the labels stay on the visible part of each river
// while the atlas projection rotates. Include the rendered half-width.
export function visibleRiverPoints(sections, camera, [left, top, right, bottom]) {
  const {originX: x, originY: y, width: screenWidth, height: screenHeight, zoom} = camera;
  const visits = [];
  for (const {points, bounds} of sections) {
    if (bounds[0] > right || bounds[1] > bottom || bounds[2] < left || bounds[3] < top) continue;
    let closest, best = Infinity;
    const projected = points.map(point => camera.screenAt(point.x, point.y));
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = projected[i - 1], [bx, by] = projected[i];
      const width = Math.max(points[i - 1].width, points[i].width) * zoom;
      const dx = bx - ax, dy = by - ay;
      if ((!dx && (ax < -width || ax > screenWidth + width))
        || (!dy && (ay < -width || ay > screenHeight + width))) continue;
      const tx1 = dx ? (-width - ax) / dx : -Infinity;
      const tx2 = dx ? (screenWidth + width - ax) / dx : Infinity;
      const ty1 = dy ? (-width - ay) / dy : -Infinity;
      const ty2 = dy ? (screenHeight + width - ay) / dy : Infinity;
      const low = Math.max(0, Math.min(tx1, tx2), Math.min(ty1, ty2));
      const high = Math.min(1, Math.max(tx1, tx2), Math.max(ty1, ty2));
      if (low > high) continue;
      const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), low, high);
      const px = clamp(ax + t * dx, 0, screenWidth), py = clamp(ay + t * dy, 0, screenHeight);
      const distance = (px - x) ** 2 + (py - y) ** 2;
      if (distance >= best) continue;
      best = distance;
      closest = [px, py];
    }
    if (closest) visits.push(closest);
  }
  return visits;
}
