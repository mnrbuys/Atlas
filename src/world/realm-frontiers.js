import { mix } from "../math.js";
import { geoToTerrain } from "./britain.js";
import { removeSmallFrontierLoops, roundFrontier, roundWaterFrontier, sampleFrontier } from "./frontier-path.js";
import { connectFrontierMeanders, connectRiverSections, riverAnchor, traceRiverSection } from "./frontier-river-links.js";
import { projectTerrain, unprojectTerrain } from "./grid.js";
import { alignRiverFrontier, densify } from "./river-frontier.js";
import { traceThamesFrontier } from "./thames-frontier.js";
import { centreTidalFrontier, tidalCentre } from "./tidal-frontier.js";

const SEVERN_JUNCTION = [-2.615,51.636];
const BRISTOL_CHANNEL_JUNCTION = [-3.08,51.38];
const WYE_JUNCTION = [-3.13928,52.08892];
const WYE_UPSTREAM = [-3.18742,52.05070];
const MERSEY_APPROACH = [[-3.08,53.447],[-3.030,53.441],[-3.016,53.431]];
const MERSEY_TIDE = [
  [-3.016,53.431],[-2.98,53.404],[-2.944,53.370],
  [-2.92,53.332],[-2.88,53.317],[-2.84,53.322],[-2.80,53.326],[-2.76656,53.32860],
];
const WELSH_FRONTIERS = new Set(["gwyneddPowys", "powysSouth", "powysGwent", "deheubarthSouth",
  "gwentWest", "welshMarchNorth", "welshMarchSouth", "dyfi"]);

// Cartographic control points for a reconstruction of Britain immediately
// before Hastings. River sections and dyke corridors are stylized at map scale.
export const FRONTIERS = {
  gwyneddPowys: {uncertain: true, points: [[-3.29,53.49],[-3.30,53.19],[-3.47,53.03],[-3.55,52.86],[-3.55,52.78]]},
  powysSouth: {uncertain: true, points: [[-3.29,52.14],[-3.43,52.21],[-3.54,52.31],[-3.56,52.48],[-3.54,52.56],[-3.55,52.78]]},
  powysGwent: {follow: "river", uncertain: true, points: [
    WYE_JUNCTION,[-3.154,52.074],[-3.169,52.061],WYE_UPSTREAM,
    [-3.211,52.062],[-3.231,52.103],[-3.255,52.134],[-3.274,52.144],[-3.29,52.14],
  ]},
  deheubarthSouth: {uncertain: true, points: [[-3.29,52.14],[-3.49,51.99],[-3.66,51.92],[-3.75,51.83],[-3.85,51.75],[-4.03,51.67],[-4.20,51.55]]},
  gwentWest: {uncertain: true, points: [[-3.29,52.14],[-3.24,51.99],[-3.20,51.89],[-3.14,51.81],[-3.16,51.71],[-3.11,51.65],BRISTOL_CHANNEL_JUNCTION]},
  severnGwent: {follow: "tidal", uncertain: true, points: [
    BRISTOL_CHANNEL_JUNCTION,[-2.96,51.455],[-2.86,51.487],[-2.76,51.54],[-2.66,51.603],SEVERN_JUNCTION,
  ]},
  orkneySouth: {uncertain: true, points: [[-2.64,58.12],[-3.39,58.09],[-3.65,58.15],[-3.96,58.24],[-4.31,58.37],[-4.59,58.6]]},
  thamesWest: {follow: "river", points: [
    SEVERN_JUNCTION,[-2.570,51.628],[-2.553,51.587],[-2.57,51.55],[-2.37,51.54],[-2.17,51.58],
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
    [-3.29,53.49],[-3.01,53.39],[-2.95,53.36],[-2.89,53.328],[-2.81,53.313],
    [-2.74,53.309],[-2.67,53.36],[-2.56,53.41],[-2.44,53.42],
    [-2.28,53.43],[-2.14,53.41],[-1.93,53.44],[-1.82,53.41],[-1.69,53.44],
    [-1.55,53.46],[-1.31,53.54],[-1.11,53.61],[-.89,53.66],[-.76,53.70],
    [-.72,53.699],[-.64,53.727],[-.52,53.695],[-.43,53.701],[-.31,53.720],[-.24,53.695],[-.16,53.645],
    [-.08,53.599],[.03,53.581],[.105,53.578],[.35,53.61],
  ]},
  welshMarchNorth: {follow: "none", uncertain: true, points: [
    [-3.29,53.49],[-3.16,53.34],[-3.06,53.27],[-3.04,53.17],[-3.01,53.08],
    [-3.03,53.02],[-3.05,52.94],[-3.11,52.89],[-3.11,52.79],[-3.09,52.74],
    [-3.09,52.68],[-3.14,52.63],[-3.12,52.57],[-3.06,52.52],[-3.06,52.45],
    [-3.03,52.39],[-3.00,52.32],[-3.04,52.25],[-3.09,52.20],[-3.12,52.12],
    WYE_JUNCTION,
  ]},
  welshMarchSouth: {follow: "none", uncertain: true, points: [
    WYE_JUNCTION,[-3.03,52.017],[-2.96,51.95],[-2.83,51.85],[-2.71,51.806],
    [-2.65,51.746],[-2.67,51.676],[-2.652,51.653],SEVERN_JUNCTION,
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
function waterCentres(shoreline, points, radius) {
  const centres = new Map();
  if (!shoreline) return centres;
  const coast = {};
  const depth = (u, v, tidal) => {
    const [x, y] = projectTerrain(u, v);
    const lake = shoreline.freshwaterWorld(x, y);
    // Tide can fade near a bank or the mouth. Once a cross-section is known
    // to be tidal, use the shoreline itself to find both banks.
    return tidal ? Math.max(-lake, -shoreline.sampleWorld(x, y, coast).distance) : -lake;
  };
  const candidates = points.map(([u, v], i) => {
    if (!i || i === points.length - 1) return null;
    const [a, b] = points[Math.max(0, i - 3)], [c, d] = points[Math.min(points.length - 1, i + 3)];
    const length = Math.hypot(c - a, d - b);
    if (!length) return null;
    const nx = (b - d) / length, ny = (c - a) / length;
    let best = null, score = Infinity, entry;
    const tidal = [0, -6, 6, -12, 12].some(offset => {
      shoreline.sampleWorld(...projectTerrain(u + nx * offset, v + ny * offset), coast);
      return coast.tide > .26 && coast.distance < 1;
    });
    const snapRadius = tidal ? Math.max(radius, 13) : radius;
    const limit = snapRadius + (tidal ? 12 : 5);
    let previous = depth(u - nx * limit, v - ny * limit, tidal);
    // A transverse pair of banks distinguishes an inland channel from the
    // open coast. Interpolating across both edges keeps the stroke off the banks.
    for (let offset = -limit + .5; offset <= limit; offset += .5) {
      const next = depth(u + nx * offset, v + ny * offset, tidal);
      if ((next > 0) !== (previous > 0)) {
        const edge = Number.isFinite(previous - next) ? offset - .5 + .5 * previous / (previous - next) : offset - .25;
        if (next > 0) entry = edge;
        else if (entry !== undefined) {
          const middle = (entry + edge) / 2, rank = Math.abs(middle);
          const width = edge - entry;
          if (rank < score && rank <= snapRadius && width >= (tidal ? 1.2 : .65)) {
            const point = [u + nx * middle, v + ny * middle];
            if (depth(...point, tidal) > 0) {
              score = rank;
              const inTide = tidal && shoreline.sampleWorld(...projectTerrain(...point), coast).distance < 0;
              best = {point, tidal: inTide};
            }
          }
          entry = undefined;
        }
      }
      previous = next;
    }
    return best;
  });
  function connects(i) {
    const a = candidates[i - 1], b = candidates[i];
    if (!a || !b) return false;
    const [x, y] = a.point, dx = b.point[0] - x, dy = b.point[1] - y;
    const [u, v] = points[i - 1], [p, q] = points[i];
    if (dx * (p - u) + dy * (q - v) < .12 || Math.hypot(dx, dy) > 3.2) return false;
    // A parallel creek on the opposite bank is a different route, even if
    // both cross-sections are individually plausible.
    return [.25, .5, .75].every(t => depth(x + dx * t, y + dy * t, a.tidal || b.tidal) > 0);
  }
  for (let i = 1; i < candidates.length - 1;) {
    const start = i++;
    while (i < candidates.length - 1 && connects(i)) i++;
    if (i - start < 3) continue;
    const run = candidates.slice(start, i);
    const tidal = run.some(centre => centre.tidal);
    const approach = [points[start - 1], ...run.map(({point}) => point), points[i]];
    const rounded = roundWaterFrontier(approach, point => depth(...point, tidal) > 0, .95).slice(1, -1);
    rounded.forEach((point, j) => centres.set(points[start + j], {point, tidal: run[j].tidal}));
  }
  return centres;
}

export function makeFrontierRefiner(terrain, waterways, shoreline, {connectMeanders = false} = {}) {
  const centerlines = new Map();
  const centerline = index => {
    if (!centerlines.has(index)) {
      centerlines.set(index, waterways?.centerline(index)?.map(({x, y}) => unprojectTerrain(x, y)));
    }
    return centerlines.get(index);
  };
  const isWet = connectMeanders && waterways?.channelDistance ? point => {
    const world = projectTerrain(...point);
    return waterways.channelDistance(...world) < 0 || shoreline?.freshwaterWorld(...world) < 0;
  } : undefined;
  return (control, riverRadius = 4, ridgeRadius = 6, mainChannelsOnly = false) => {
    const guide = roundFrontier(sampleFrontier(control), new Set(), 6);
    const water = waterCentres(shoreline, guide, riverRadius);
    const tidal = new Set([...water].filter(([, centre]) => centre.tidal).map(([point]) => point));
    const channel = mainChannelsOnly ? index => terrain.channel[index] === 2 ? centerline(index) : null : centerline;
    const aligned = waterways ? alignRiverFrontier(terrain, channel, guide, riverRadius, tidal, isWet)
      : {points: guide, riverSpans: []};
    const waterPoints = [];
    const path = aligned.points.map(point => {
      const centre = water.get(point);
      if (!centre) return point;
      waterPoints.push(centre.point);
      return centre.point;
    });
    const fixed = [...aligned.riverSpans, waterPoints];
    const refined = followRidges(terrain, path, fixed, ridgeRadius);
    const points = roundFrontier(refined.path, new Set(fixed.flat()), 23);
    const ridgeSet = new Set(refined.ridges);
    const ridges = points.filter((_, i) => ridgeSet.has(refined.path[i]));
    return {points, riverSpans: aligned.riverSpans, waterPoints, ridges};
  };
}

export function projectFrontiers(terrain, waterways, shoreline) {
  const refine = makeFrontierRefiner(terrain, waterways, shoreline);
  const thames = traceThamesFrontier(terrain, waterways, shoreline);
  const wye = riverAnchor(waterways, WYE_JUNCTION);
  const frontiers = {}, riverSpans = [], waterPoints = [], ridgePoints = [];
  for (const [id, {points, follow, uncertain = false}] of Object.entries(FRONTIERS)) {
    const path = points.map(point => point === WYE_JUNCTION && wye ? wye : geoToTerrain(...point));
    let aligned;
    if (thames && id === "thamesWest") {
      // Keep the overland approach west of the river. The mapped main stem
      // supplies the whole frontier from the upper Thames into London.
      const approach = path.slice(3, thames.upper ? 11 : -2);
      const upper = refine([...approach, thames.west[0]], 9);
      const shore = roundFrontier(sampleFrontier(path.slice(0, 4)), new Set(), 16).slice(0, -1);
      aligned = {...upper, points: [...shore, ...upper.points.slice(0, -1), ...thames.west],
        riverSpans: [...upper.riverSpans, thames.west], waterPoints: [...shore, ...upper.waterPoints]};
    } else if (thames && id === "thamesEast") {
      const mouth = thames.tide.length ? thames.tide : path.slice(3, -1);
      aligned = {points: [...thames.east, ...mouth, ...densify([mouth.at(-1), path.at(-1)]).slice(1)],
        ridges: [], riverSpans: [thames.east, mouth]};
    } else if (id === "welshMarchSouth") {
      const inland = refine(path.slice(0, -1));
      const shore = densify(path.slice(-2)).slice(1);
      aligned = {...inland, points: [...inland.points, ...shore], waterPoints: [...inland.waterPoints, ...shore]};
    } else if (follow === "tidal") {
      const guide = roundFrontier(sampleFrontier(path), new Set(), 16);
      aligned = {points: centreTidalFrontier(shoreline, guide), ridges: [], riverSpans: []};
    } else if (id === "merseyHumber" && shoreline) {
      const mouthStart = points.findIndex(([lon]) => lon === -.72);
      const mouth = tidalCentre(shoreline, points.slice(mouthStart, -1), .10, .002);
      const mersey = traceRiverSection(terrain, waterways, [-2.26209,53.41792], [-2.76656,53.32860])?.reverse();
      const ouse = traceRiverSection(terrain, waterways, [-.84895,53.67690], [-.72880,53.69318]);
      const western = mersey && tidalCentre(shoreline, MERSEY_TIDE, .038, .002);
      // The same channel paths define the realm polygons and the drawn border.
      // The sea approaches close the polygons offshore and are clipped at render time.
      const firstInland = mersey ? points.findIndex(([lon]) => lon === -2.14) : 0;
      const lastInland = ouse ? points.findIndex(([lon]) => lon === -.89) : mouthStart;
      const inland = refine([...(mersey ? [mersey.at(-1)] : []), ...path.slice(firstInland, lastInland),
        ouse?.[0] ?? mouth[0]], 3, 3, true);
      const approach = western ? densify([path[0], ...MERSEY_APPROACH.map(point => geoToTerrain(...point)), western[0]]) : [];
      const west = mersey ? [...approach.slice(0, -1), ...western,
        ...densify([western.at(-1), mersey[0]]).slice(1, -1), ...mersey.slice(0, -1)] : [];
      const east = ouse ? [...ouse, ...densify([ouse.at(-1), mouth[0]]).slice(1, -1)] : [];
      aligned = {...inland, points: [...west, ...inland.points.slice(0, -1), ...east, ...mouth,
        ...densify([mouth.at(-1), path.at(-1)]).slice(1)],
        riverSpans: [...inland.riverSpans, ...[mersey, ouse].filter(Boolean)],
        waterPoints: [...inland.waterPoints, ...(western ?? []), ...mouth]};
    } else {
      if (thames && id === "eastAnglia") path[0] = thames.east[0];
      aligned = id === "merseyHumber" ? refine(path, 3, 3, true) : refine(path, follow === "river" ? 7 : 4);
    }
    aligned = connectFrontierMeanders(id, aligned, terrain, waterways);
    if (id === "powysGwent") aligned = connectRiverSections(aligned, terrain, waterways, [[WYE_JUNCTION, WYE_UPSTREAM]]);
    frontiers[id] = WELSH_FRONTIERS.has(id) ? removeSmallFrontierLoops(aligned.points) : aligned.points;
    ridgePoints.push(...aligned.ridges);
    for (const span of aligned.riverSpans) riverSpans.push({points: span, uncertain});
    if (aligned.waterPoints) waterPoints.push(...aligned.waterPoints);
  }
  return {frontiers, riverSpans, waterPoints, ridgePoints};
}
