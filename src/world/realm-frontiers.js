import { mix } from "../math.js";
import { geoToTerrain } from "./britain.js";
import { projectTerrain, unprojectTerrain } from "./grid.js";
import { alignRiverFrontier, densify } from "./river-frontier.js";

// Cartographic control points for a reconstruction of Britain immediately
// before Hastings. River sections and dyke corridors are stylized at map scale.
export const FRONTIERS = {
  gwyneddPowys: {uncertain: true, points: [[-3.29,53.49],[-3.30,53.19],[-3.47,53.03],[-3.55,52.86],[-3.55,52.78]]},
  powysSouth: {uncertain: true, points: [[-3.29,52.14],[-3.43,52.21],[-3.54,52.31],[-3.56,52.48],[-3.54,52.56],[-3.55,52.78]]},
  powysGwent: {uncertain: true, points: [[-3.06,51.99],[-3.20,52.12],[-3.29,52.14]]},
  deheubarthSouth: {uncertain: true, points: [[-3.29,52.14],[-3.49,51.99],[-3.66,51.92],[-3.75,51.83],[-3.85,51.75],[-4.03,51.67],[-4.20,51.55]]},
  gwentWest: {uncertain: true, points: [[-3.29,52.14],[-3.24,51.99],[-3.20,51.89],[-3.14,51.81],[-3.16,51.71],[-3.11,51.65],[-3.08,51.38]]},
  orkneySouth: {uncertain: true, points: [[-2.64,58.12],[-3.39,58.09],[-3.65,58.15],[-3.96,58.24],[-4.31,58.37],[-4.59,58.6]]},
  thamesWest: {follow: "river", points: [
    [-3.07,51.60],[-2.78,51.58],[-2.57,51.55],[-2.37,51.54],[-2.17,51.58],
    [-2.01,51.65],[-1.88,51.65],[-1.76,51.62],[-1.63,51.67],[-1.54,51.71],
    [-1.38,51.71],[-1.25,51.75],[-1.22,51.67],[-1.17,51.63],[-1.14,51.54],
    [-1.08,51.52],[-.97,51.47],[-.85,51.48],[-.74,51.55],[-.63,51.52],
    [-.49,51.44],[-.39,51.41],[-.30,51.47],[-.19,51.49],
  ]},
  thamesEast: {follow: "river", points: [
    [-.19,51.49],[-.16,51.49],[-.06,51.50],
    [.10,51.50],[.25,51.46],[.47,51.48],[.68,51.51],[.92,51.51],[1.37,51.64],
  ]},
  eastAnglia: {follow: "river", points: [
    [-.19,51.49],[-.16,51.57],[-.10,51.66],[-.01,51.75],[-.01,51.90],[-.14,52.04],
    [-.17,52.15],[-.23,52.29],[-.19,52.38],[-.13,52.46],[.02,52.51],[.12,52.60],
    [.21,52.67],[.16,52.74],[.18,52.81],[.29,52.93],[.40,53.12],
  ]},
  merseyHumber: {follow: "ridge", points: [
    [-3.29,53.49],[-3.01,53.37],[-2.79,53.36],[-2.63,53.40],[-2.44,53.42],
    [-2.28,53.43],[-2.14,53.41],[-1.93,53.44],[-1.82,53.41],[-1.69,53.44],
    [-1.55,53.46],[-1.31,53.54],[-1.11,53.61],[-.89,53.66],[-.76,53.70],
    [-.52,53.70],[-.34,53.70],[-.12,53.66],[.03,53.60],[.35,53.61],
  ]},
  welshMarchNorth: {follow: "none", uncertain: true, points: [
    [-3.29,53.49],[-3.16,53.34],[-3.06,53.27],[-3.04,53.17],[-3.01,53.08],
    [-3.03,53.02],[-3.05,52.94],[-3.11,52.89],[-3.11,52.79],[-3.09,52.74],
    [-3.09,52.68],[-3.14,52.63],[-3.12,52.57],[-3.06,52.52],[-3.06,52.45],
    [-3.03,52.39],[-3.00,52.32],[-3.04,52.25],[-3.09,52.20],[-3.12,52.12],
    [-3.10,52.05],[-3.06,51.99],
  ]},
  welshMarchSouth: {follow: "none", uncertain: true, points: [
    [-3.06,51.99],[-2.96,51.95],[-2.83,51.83],[-2.69,51.82],
    [-2.63,51.75],[-2.67,51.66],[-2.70,51.59],[-2.71,51.54],
  ]},
  scotsMarch: {follow: "ridge", uncertain: true, points: [
    [-3.39,54.89],[-3.20,54.91],[-3.04,55.00],[-2.93,55.08],[-2.87,55.15],
    [-2.74,55.23],[-2.66,55.26],[-2.55,55.30],[-2.46,55.33],[-2.38,55.39],
    [-2.34,55.44],[-2.27,55.49],[-2.24,55.54],[-2.13,55.56],[-2.08,55.62],
  ]},
  tweed: {follow: "river", uncertain: true, points: [
    [-2.08,55.62],[-2.26,55.64],[-2.35,55.64],[-2.33,55.68],[-2.26,55.70],
    [-2.19,55.71],[-2.15,55.75],[-2.07,55.75],[-2.03,55.75],[-1.99,55.77],
    [-1.95,55.77],[-1.91,55.77],[-1.80,55.77],
  ]},
  dyfi: {follow: "river", uncertain: true, points: [
    [-4.40,52.53],[-4.11,52.54],[-3.99,52.56],[-3.89,52.59],[-3.80,52.62],[-3.66,52.68],[-3.55,52.78],
  ]},
};

// Test both flanks across the frontier. A high slope on only one side
// can be a valley wall, so it is not enough evidence for a crest.
function followRidges(terrain, points, fixedSpans, radius) {
  const fixed = new Set(fixedSpans.flat());
  const height = (x, y) => {
    // Elevation measurements represent the centres of source raster cells.
    const u = Math.floor(x - .5), v = Math.floor(y - .5);
    const a = x - .5 - u, b = y - .5 - v;
    const at = (dx, dy) => terrain.elevation[terrain.sampleIndex(u + dx, v + dy)];
    return mix(mix(at(0, 0), at(1, 0), a), mix(at(0, 1), at(1, 1), a), b);
  };
  const matches = points.map(([x, y], i) => {
    if (fixed.has(points[i]) || i === 0 || i === points.length - 1) return null;
    const [ax, ay] = points[i - 1], [bx, by] = points[i + 1];
    const length = Math.hypot(bx - ax, by - ay);
    if (!length) return null;
    const nx = (ay - by) / length, ny = (bx - ax) / length;
    let best = null, score = 0;
    for (let offset = -radius; offset <= radius; offset++) {
      const u = x + nx * offset, v = y + ny * offset;
      const tile = terrain.sampleIndex(Math.floor(u), Math.floor(v));
      if (!terrain.land[tile] || terrain.coast[tile] < 55 || terrain.lake[tile] || terrain.streamDistance[tile] < 16) continue;
      const crest = height(u, v);
      const flank = Math.max(height(u - 4 * nx, v - 4 * ny), height(u + 4 * nx, v + 4 * ny));
      const prominence = crest - flank;
      const rank = prominence - Math.abs(offset) * 3;
      if (prominence < 15 || rank <= score) continue;
      if (crest < Math.max(height(u - nx, v - ny), height(u + nx, v + ny))) continue;
      best = {offset, point: [u, v]};
      score = rank;
    }
    return best;
  });
  const ridges = [];
  const path = points.map((point, i) => {
    const match = matches[i];
    if (!match || ![matches[i - 1], matches[i + 1]].some(other =>
      other && Math.abs(other.offset - match.offset) <= 2)) return point;
    ridges.push(match.point);
    return match.point;
  });
  return {path, ridges};
}

// Keep long sections in the body of lakes and narrow tidal waters. The
// shoreline distance puts the line between the banks, including along lochs
// whose observed outline does not have a flowing centreline in the river graph.
function followWaterBodies(shoreline, points, riverSpans) {
  if (!shoreline) return {path: points, spans: []};
  const river = new Set(riverSpans.flat());
  const coast = {};
  const depth = (u, v) => {
    const [x, y] = projectTerrain(u, v);
    const lake = shoreline.freshwaterWorld(x, y);
    shoreline.sampleWorld(x, y, coast);
    return lake < 0 ? -lake : coast.distance < 0 && coast.distance >= -12 ? -coast.distance : 0;
  };
  const candidates = points.map(([u, v], i) => {
    if (!i || i === points.length - 1 || river.has(points[i]) || !depth(u, v)) return null;
    const [a, b] = points[i - 1], [c, d] = points[i + 1];
    const length = Math.hypot(c - a, d - b);
    if (!length) return null;
    const nx = (b - d) / length, ny = (c - a) / length;
    let best = {point: points[i], offset: 0}, score = depth(u, v);
    for (let offset = -5; offset <= 5; offset += .5) {
      const x = u + nx * offset, y = v + ny * offset;
      const rank = depth(x, y) - Math.abs(offset) * .065;
      if (rank <= score) continue;
      score = rank;
      best = {point: [x, y], offset};
    }
    return best;
  });
  const spans = [];
  const path = points.map((point, i) => {
    const candidate = candidates[i];
    if (!candidate || ![candidates[i - 1], candidates[i + 1]].some(other =>
      other && Math.abs(other.offset - candidate.offset) <= 1.75)) return point;
    spans.push(candidate.point);
    return candidate.point;
  });
  return {path, spans};
}

export function makeFrontierRefiner(terrain, waterways, shoreline) {
  const centerlines = new Map();
  const centerline = index => {
    if (!centerlines.has(index)) {
      centerlines.set(index, waterways?.centerline(index)?.map(({x, y}) => unprojectTerrain(x, y)));
    }
    return centerlines.get(index);
  };
  return (path, riverRadius = 4, ridgeRadius = 6) => {
    const aligned = waterways ? alignRiverFrontier(terrain, centerline, path, riverRadius)
      : {points: densify(path), riverSpans: []};
    const water = followWaterBodies(shoreline, aligned.points, aligned.riverSpans);
    const refined = followRidges(terrain, water.path, [...aligned.riverSpans, water.spans], ridgeRadius);
    return {points: refined.path, riverSpans: aligned.riverSpans, waterPoints: water.spans, ridges: refined.ridges};
  };
}

export function projectFrontiers(terrain, waterways) {
  const refine = makeFrontierRefiner(terrain, waterways);
  const frontiers = {}, riverSpans = [], ridgePoints = [];
  for (const [id, {points, follow, uncertain = false}] of Object.entries(FRONTIERS)) {
    const path = points.map(point => geoToTerrain(...point));
    const aligned = refine(path, follow === "river" ? 7 : 4);
    frontiers[id] = aligned.points;
    ridgePoints.push(...aligned.ridges);
    for (const span of aligned.riverSpans) riverSpans.push({points: span, uncertain});
  }
  return {frontiers, riverSpans, ridgePoints};
}
