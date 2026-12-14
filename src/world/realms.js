import { TERRAIN_HEIGHT as H, TERRAIN_WIDTH as W, TERRAIN_TILE_SPAN } from "../config.js";
import { hash } from "../math.js";
import { projectTerrain, unproject, unprojectTerrain } from "./grid.js";
import { geoToTerrain } from "./britain.js";
import { projectFrontiers } from "./realm-frontiers.js";
import { closeRealmAreas } from "./subregion-areas.js";

// Rings share the same frontier segments. A tilde reverses a shared section.
export const REALMS = [
  {id:"wessex", name:"Wessex", kind:"Kingdom of England", rings:[[
    [-6.9,49.7],[-4.7,49.5],[0,50.0],[1.95,50.7],[2.0,51.55],"~thamesEast","~thamesWest","~severnGwent",[-3.31,51.32],[-4.2,51.39],[-6.9,51.25],
  ]]},
  {id:"east-anglia", name:"East Anglia", kind:"Kingdom of England", rings:[[
    "thamesEast",[2.3,51.94],[2.35,53.12],[.40,53.12],"~eastAnglia",
  ]]},
  {id:"mercia", name:"Mercia", kind:"Kingdom of England", rings:[[
    "thamesWest","eastAnglia",[.35,53.61],"~merseyHumber","welshMarchNorth","welshMarchSouth",
  ]]},
  {id:"northumbria", name:"Northumbria", kind:"Kingdom of England", rings:[[
    "merseyHumber",[.54,54.53],[-.73,55.08],[-1.8,55.77],"~tweed","~scotsMarch",[-3.84,54.76],[-3.84,53.86],
  ]]},
  {id:"gwynedd", name:"Gwynedd", kind:"Kingdom in Wales", rings:[[
    [-5.36,53.62],"gwyneddPowys",
    "~dyfi",[-4.8,52.51],[-5.45,52.73],
  ]]},
  {id:"powys", name:"Powys", kind:"Kingdom in Wales", rings:[[
    "welshMarchNorth","powysGwent","powysSouth","~gwyneddPowys",
  ]]},
  {id:"deheubarth", name:"Deheubarth", kind:"Kingdom in Wales", rings:[[
    "dyfi","~powysSouth","deheubarthSouth",[-5.99,51.18],[-5.9,52.39],
  ]]},
  {id:"morgannwg", name:"Morgannwg", kind:"Kingdom in Wales", rings:[[
    "~deheubarthSouth","gwentWest",[-3.31,51.32],[-4.2,51.39],
  ]]},
  {id:"gwent", name:"Gwent", kind:"Kingdom in Wales", rings:[[
    "welshMarchSouth","~severnGwent","~gwentWest","~powysGwent",
  ]]},
  {id:"alba", name:"Alba", kind:"Kingdom of the Scots", rings:[[
    "scotsMarch","tweed",[-1.49,57.85],"orkneySouth",[-5.07,58.72],[-5.80,58.65],[-6.03,57.31],[-6.36,56.1],[-6.12,55.34],[-5.33,54.55],[-3.77,54.64],
  ]]},
  {id:"orkney", name:"Orkney", kind:"Norse earldom", rings:[[
    "orkneySouth",[-4.55,59.5],[-2.15,60.98],[-.48,61.4],[-.19,60.1],[-1.5,59.09],
  ]]},
  {id:"isles", name:"The Isles", kind:"Norse kingdom", rings:[
    [[-8.9,55.5],[-6.30,55.5],[-6.14,56.1],[-5.82,56.38],[-5.58,56.64],[-5.94,56.87],
      [-5.72,57.12],[-5.59,57.30],[-5.71,57.55],[-6.13,57.85],[-5.74,58.44],[-8.9,58.73]],
    [[-6.2,55.2],[-5.47,55.13],[-5.37,55.48],[-5.55,55.75],[-6.29,55.71]],
    [[-4.95,53.95],[-4.15,53.95],[-4.15,54.55],[-4.95,54.55]],
  ]},
];

// Border washes for the other realms; the current realm is always yellow.
const CURRENT = [232, 214, 120];
const WASH = [
  [224, 150, 128], [190, 170, 214], [226, 186, 128], [170, 196, 150],
  [214, 158, 176], [160, 190, 206], [206, 176, 140], [186, 204, 132],
];
const GLOW = 16;          // tiles over which the edge wash fades into the interior
const LAND = [176, 175, 172], SEA = [84, 86, 94], RIVER = [72, 74, 80];

let realmMap = null, edgeDist = null, coastDist = null;
export const realmRings = [];
export const realmAreas = [];
export const realmCoast = [];
export const realmBorders = [];
const realmTests = [];
const isLand = (terrain, i) => terrain.land[i] && !terrain.estuary[i] && !terrain.lake[i];
const neighbours = (i, u) => [u > 0 ? i - 1 : -1, u < W - 1 ? i + 1 : -1, i - W, i + W];
function visibleRuns(points, visible) {
  const runs = [];
  let run = [];
  const finish = () => { if (run.length > 1) runs.push(run); run = []; };
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i], [u, v] = points[(i + 1) % points.length];
    const dx = u - x, dy = v - y, length = Math.hypot(dx, dy);
    if (!length) continue;
    const nx = -dy / length, ny = dx / length;
    const point = t => [x + dx * t, y + dy * t];
    const steps = Math.ceil(length / 16);
    for (let j = 0; j < steps; j++) {
      const a = j / steps, b = (j + 1) / steps;
      if (![0, .25, .5, .75, 1].every(t => visible(point(a + (b - a) * t), nx, ny))) {
        finish();
        continue;
      }
      if (!run.length) run.push(point(a));
      run.push(point(b));
    }
  }
  finish();
  return runs;
}

function drawFrontiers(shoreline) {
  const coast = {};
  const land = (x, y) => shoreline
    ? shoreline.sampleWorld(x, y, coast).distance >= 0 : realmAtPosition(x, y) >= 0;
  realmAreas.forEach((polygons, realm) => {
    for (const rings of polygons) for (const ring of rings) realmBorders.push(...visibleRuns(ring, ([x, y], nx, ny) => {
      const a = vectorRealmAt(x + nx * 10, y + ny * 10);
      const b = vectorRealmAt(x - nx * 10, y - ny * 10);
      // A coastline or a ruler line outside the resolved realm polygons
      // isn't a frontier. Test both sides and draw each shared edge once.
      if (!((a === realm && b > realm) || (b === realm && a > realm))) return false;
      return land(x, y) && land(x + nx * 10, y + ny * 10) && land(x - nx * 10, y - ny * 10);
    }));
  });
}

function boundsFor(ring) {
  const xs = ring.map(point => point[0]), ys = ring.map(point => point[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function spread(labels, seeds) {
  const queue = new Int32Array(W * H);
  let head = 0, tail = 0;
  for (const i of seeds) queue[tail++] = i;
  while (head < tail) {
    const i = queue[head++];
    for (const j of neighbours(i, i % W)) {
      if (j < 0 || j >= W * H || labels[j] >= 0) continue;
      labels[j] = labels[i];
      queue[tail++] = j;
    }
  }
}
// Distance (in tiles) from every tile to the nearest seed, via 4-neighbour BFS.
function distanceFrom(seeds, passable) {
  const dist = new Float32Array(W * H).fill(1e9), queue = new Int32Array(W * H);
  let head = 0, tail = 0;
  for (const i of seeds) { dist[i] = 0; queue[tail++] = i; }
  while (head < tail) {
    const i = queue[head++], d = dist[i] + 1;
    for (const j of neighbours(i, i % W)) {
      if (j < 0 || j >= W * H || dist[j] <= d || !passable(j)) continue;
      dist[j] = d; queue[tail++] = j;
    }
  }
  return dist;
}

// Per-tile realm index (-1 for open sea), built once from the rings.
export function buildRealmMap(terrain, waterways, shoreline) {
  if (realmMap) return realmMap;
  const map = new Int8Array(W * H).fill(-1);
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext("2d", {willReadFrequently: true});
  const {frontiers} = projectFrontiers(terrain, waterways, shoreline);
  const raw = REALMS.map(realm => realm.rings.map(ring => ring.flatMap(part => {
      if (Array.isArray(part)) return [geoToTerrain(...part)];
      return part.startsWith("~") ? frontiers[part.slice(1)].slice().reverse() : frontiers[part];
    }).map(point => projectTerrain(...point))));
  realmRings.push(...raw);
  const {territories, coast} = closeRealmAreas(REALMS, raw, terrain.land);
  realmAreas.push(...territories);
  realmCoast.push(...coast);
  realmAreas.forEach((polygons, index) => {
    const vertices = polygons.flatMap(polygon => polygon.map(ring => ring.map(point => unprojectTerrain(...point))));
    realmTests[index] = polygons.map(rings => rings.map(ringTest));
    const points = vertices.flat();
    const xs = points.map(([u]) => u), ys = points.map(([,v]) => v);
    const x = Math.max(0, Math.floor(Math.min(...xs)));
    const y = Math.max(0, Math.floor(Math.min(...ys)));
    const width = Math.min(W, Math.ceil(Math.max(...xs))) - x;
    const height = Math.min(H, Math.ceil(Math.max(...ys))) - y;
    if (width <= 0 || height <= 0) return;
    c.clearRect(x, y, width, height);
    c.fillStyle = "#fff";
    c.beginPath();
    for (const ring of vertices) {
      ring.forEach(([u,v], k) => { if (k) c.lineTo(u,v); else c.moveTo(u,v); });
      c.closePath();
    }
    c.fill();
    const data = c.getImageData(x, y, width, height).data;
    for (let v = 0; v < height; v++) {
      for (let u = 0; u < width; u++) {
        const i = (y + v) * W + x + u;
        if (data[(v * width + u) * 4 + 3] >= 128 && terrain.land[i]) map[i] = index;
      }
    }
  });
  // Land the rings missed takes the realm of the nearest assigned tile.
  const reach = Int8Array.from(map), seeds = [];
  for (let i = 0; i < W * H; i++) if (map[i] >= 0) seeds.push(i);
  spread(reach, seeds);
  for (let i = 0; i < W * H; i++) {
    if (!terrain.land[i] || map[i] >= 0 || reach[i] < 0) continue;
    const index = reach[i];
    let end = i + 1;
    while (end % W && terrain.land[end] && map[end] < 0 && reach[end] === index) end++;
    map.fill(index, i, end);
    i = end - 1;
  }
  realmMap = map;
  drawFrontiers(shoreline);
  return map;
}

// Edge pigment is only needed once the political map is shown.
function buildRealmDistances(terrain, map) {
  if (edgeDist) return;
  const edges = [], coast = [];
  for (let i = 0; i < W * H; i++) {
    if (!isLand(terrain, i)) continue;
    let atCoast = false, atFrontier = false;
    for (const j of neighbours(i, i % W)) {
      if (j < 0 || j >= W * H) continue;
      const sea = !isLand(terrain, j);
      if (sea && !terrain.lake[j]) atCoast = true;
      if (!sea && map[j] !== map[i]) atFrontier = true;
    }
    if (atCoast) coast.push(i);
    if (atFrontier) edges.push(i);
  }
  edgeDist = distanceFrom(edges, j => isLand(terrain, j));
  coastDist = distanceFrom(coast, () => true);
}

export function realmIndexAt(worldU, worldV) {
  const u = worldU / TERRAIN_TILE_SPAN, v = worldV / TERRAIN_TILE_SPAN;
  if (!realmMap || u < 0 || v < 0 || u >= W || v >= H) return -1;
  return realmMap[Math.floor(v) * W + Math.floor(u)];
}

// Index vertical ranges once. The same polygons are probed during border
// drawing, district lookup and Atlas hover.
function ringTest(ring) {
  const [left, top, right, bottom] = boundsFor(ring);
  const rows = new Map(), size = 512;
  for (let i = 0; i < ring.length; i++) {
    const [a, b] = ring[i], [c, d] = ring[(i + 1) % ring.length];
    if (b === d) continue;
    const edge = [a, b, d, (c - a) / (d - b)];
    for (let row = Math.floor(Math.min(b, d) / size); row <= Math.floor(Math.max(b, d) / size); row++) {
      if (!rows.has(row)) rows.set(row, []);
      rows.get(row).push(edge);
    }
  }
  return (x, y) => {
    if (x < left || x > right || y < top || y > bottom) return false;
    let inside = false;
    for (const [a, b, d, slope] of rows.get(Math.floor(y / size)) ?? []) {
      if ((b > y) !== (d > y) && x < a + slope * (y - b)) inside = !inside;
    }
    return inside;
  };
}

function vectorRealmAt(x, y) {
  for (let i = realmTests.length - 1; i >= 0; i--) {
    if (realmTests[i].some(([outer, ...holes]) => outer(x, y) && !holes.some(test => test(x, y)))) return i;
  }
  return -1;
}

export function realmAtPosition(x, y) {
  const index = realmIndexAt(...unproject(x, y));
  if (index < 0) return index;
  // The coast raster can extend beyond the last surveyed polygon.
  const vector = vectorRealmAt(x, y);
  return vector < 0 ? index : vector;
}

const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const blend = (a, b, t) => a.map((x, k) => x + (b[k] - x) * t);

// Old political-map treatment for the whole atlas: grey parchment land with
// relief, dark rivers and a slate sea; every realm carries a soft coloured wash
// along its edges, inked black where realms meet. The current realm is yellow.
export function makeRealmOverlay(terrain, current) {
  const map = buildRealmMap(terrain), N = W * H;
  buildRealmDistances(terrain, map);
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const context = canvas.getContext("2d");
  const image = context.createImageData(W, H), px = image.data;
  for (let i = 0; i < N; i++) {
    const u = i % W, v = (i / W) | 0, o = i * 4, r = map[i];
    let rgb, opacity = 255;
    if (terrain.lake[i]) {
      rgb = [79, 119, 131];
    } else if (!isLand(terrain, i)) {
      // Let the base atlas carry open water continuously across the edge of the political raster.
      rgb = SEA;
      opacity = 122 * smooth(1 - coastDist[i] / 12);
    } else {
      const shade = (terrain.hillshade[i] ?? 0) * 70;
      const grain = (hash(u, v, 913) - .5) * 14 + (hash(u >> 2, v >> 2, 914) - .5) * 10;
      rgb = LAND.map(x => x + shade + grain);
      if (terrain.channel[i] === 2) rgb = blend(rgb, RIVER, .85);
      const tint = r === current ? CURRENT : WASH[r % WASH.length];
      rgb = blend(rgb, tint, .11 + smooth(1 - edgeDist[i] / GLOW) * (r === current ? .65 : .48));
    }
    px[o] = rgb[0]; px[o + 1] = rgb[1]; px[o + 2] = rgb[2]; px[o + 3] = opacity;
  }
  context.putImageData(image, 0, 0);
  return canvas;
}
