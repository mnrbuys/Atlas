import { TERRAIN_HEIGHT as H, TERRAIN_WIDTH as W, TERRAIN_TILE_SPAN } from "../config.js";
import { hash } from "../math.js";
import { projectTerrain, unproject } from "./grid.js";
import { geoToTerrain } from "./britain.js";
import { projectFrontiers } from "./realm-frontiers.js";

// Offshore vertices shared by neighbouring realms. Where two rings close
// across the sea they must use the same points: separate guesses either
// overlap on the coast (giving one realm the other's shore) or leave coastal
// land outside every realm, where no district can be drawn.
const SOLWAY = [-3.84,54.62];          // Alba–Northumbria, off Workington and Southerness
const GLAMORGAN_SEA = [-3.60,51.34];   // Morgannwg–Wessex, south of the Vale of Glamorgan
const GOWER_SEA = [-4.24,51.45];       // Morgannwg–Deheubarth–Wessex, south of Gower
const DYFED_SEA = [-6.0,51.30];        // Deheubarth–Wessex, south-west of Pembroke
const CARDIGAN_SEA = [-4.8,52.51];     // Gwynedd–Deheubarth, off the Dyfi mouth
// A frontier drawn over water is only inked where land lies within this many
// tiles on both sides (a river or estuary), not across open sea.
const BANK_REACH = 12;

// Rings share the same frontier segments. A tilde reverses a shared section.
// Later realms take precedence where rings overlap (the Isles over Alba).
export const REALMS = [
  {id:"wessex", name:"Wessex", kind:"Kingdom of England", rings:[[
    [-6.9,49.7],[-4.7,49.5],[0,50.0],[1.95,50.7],[2.0,51.55],"~thamesEast","~thamesWest","~severnGwent",
    GLAMORGAN_SEA,GOWER_SEA,DYFED_SEA,[-6.9,51.25],
  ]]},
  {id:"east-anglia", name:"East Anglia", kind:"Kingdom of England", rings:[[
    "thamesEast",[2.3,51.94],[2.35,53.12],[.40,53.12],"~eastAnglia",
  ]]},
  {id:"mercia", name:"Mercia", kind:"Kingdom of England", rings:[[
    "thamesWest","eastAnglia",[.35,53.61],"~merseyHumber","welshMarchNorth","welshMarchSouth",
  ]]},
  {id:"northumbria", name:"Northumbria", kind:"Kingdom of England", rings:[[
    "merseyHumber",[.54,54.53],[-.73,55.08],[-1.8,55.77],"~tweed","~scotsMarch",SOLWAY,[-3.84,53.86],
  ]]},
  {id:"gwynedd", name:"Gwynedd", kind:"Kingdom in Wales", rings:[[
    [-5.36,53.62],"gwyneddPowys",
    "~dyfi",CARDIGAN_SEA,[-5.45,52.73],
  ]]},
  {id:"powys", name:"Powys", kind:"Kingdom in Wales", rings:[[
    "welshMarchNorth","powysGwent","powysSouth","~gwyneddPowys",
  ]]},
  {id:"deheubarth", name:"Deheubarth", kind:"Kingdom in Wales", rings:[[
    "dyfi","~powysSouth","deheubarthSouth",GOWER_SEA,DYFED_SEA,[-5.9,52.39],CARDIGAN_SEA,
  ]]},
  {id:"morgannwg", name:"Morgannwg", kind:"Kingdom in Wales", rings:[[
    "~deheubarthSouth","gwentWest",GLAMORGAN_SEA,GOWER_SEA,
  ]]},
  {id:"gwent", name:"Gwent", kind:"Kingdom in Wales", rings:[[
    "welshMarchSouth","~severnGwent","~gwentWest","~powysGwent",
  ]]},
  {id:"alba", name:"Alba", kind:"Kingdom of the Scots", rings:[[
    "scotsMarch","tweed",[-1.49,57.85],"orkneySouth",[-5.07,58.72],[-5.80,58.65],[-6.03,57.31],[-6.36,56.1],[-6.12,55.34],[-5.33,54.55],SOLWAY,
  ]]},
  {id:"orkney", name:"Orkney", kind:"Norse earldom", rings:[[
    "orkneySouth",[-4.55,59.5],[-2.15,60.98],[-.48,61.4],[-.19,60.1],[-1.5,59.09],
  ]]},
  {id:"isles", name:"The Isles", kind:"Norse kingdom", rings:[
    // Hebrides with the Garmoran seaboard; takes all of Mull east to Duart and
    // the northern tip of Lewis.
    [[-8.9,55.5],[-6.30,55.5],[-6.14,56.1],[-5.62,56.36],[-5.66,56.48],[-5.58,56.64],[-5.94,56.87],
      [-5.72,57.12],[-5.59,57.30],[-5.71,57.55],[-6.13,57.85],[-5.85,58.45],[-5.85,58.78],[-8.9,58.78]],
    // Southern Kintyre, Gigha, Islay and Jura, through the Sound of Jura to Corryvreckan.
    [[-6.2,55.2],[-5.47,55.13],[-5.37,55.48],[-5.55,55.75],[-5.68,55.76],[-5.72,55.92],[-5.76,56.05],
      [-5.66,56.15],[-5.75,56.155],[-6.20,56.16],[-6.40,55.71]],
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
const LAND = [176, 175, 172], SEA = [84, 86, 94], RIVER = [72, 74, 80], INK = [24, 22, 24];

let realmMap = null, edgeDist = null, coastDist = null;
export const realmRings = [];
export const realmBorders = [];
const realmBoxes = [];
const isLand = (terrain, i) => terrain.land[i] && !terrain.estuary[i] && !terrain.lake[i];
const neighbours = (i, u) => [u > 0 ? i - 1 : -1, u < W - 1 ? i + 1 : -1, i - W, i + W];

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

// True when land lies within BANK_REACH tiles on both sides of the frontier
// at points[k], measured across the local direction of the line.
function betweenBanks(terrain, points, k) {
  const [a, b] = points[Math.max(0, k - 2)], [c, d] = points[Math.min(points.length - 1, k + 2)];
  const length = Math.hypot(c - a, d - b);
  if (!length) return true;
  const nx = (b - d) / length, ny = (c - a) / length;
  const [u, v] = points[k];
  const reaches = side => {
    for (let r = 1; r <= BANK_REACH; r++) {
      if (terrain.land[terrain.sampleIndex(Math.floor(u + nx * r * side), Math.floor(v + ny * r * side))]) return true;
    }
    return false;
  };
  return reaches(1) && reaches(-1);
}

// Per-tile realm index (-1 for open sea), built once from the rings.
export function buildRealmMap(terrain, waterways, shoreline) {
  if (realmMap) return realmMap;
  const map = new Int8Array(W * H).fill(-1);
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext("2d", {willReadFrequently: true});
  const {frontiers, riverSpans, waterPoints} = projectFrontiers(terrain, waterways, shoreline);
  const inWater = new Set(waterPoints);
  for (const {points} of riverSpans) for (const point of points) inWater.add(point);
  const coast = {};
  for (const points of Object.values(frontiers)) {
    let run = [];
    points.forEach((point, k) => {
      const i = terrain.sampleIndex(...point.map(Math.floor));
      const world = projectTerrain(...point);
      if (shoreline) shoreline.sampleWorld(...world, coast);
      const water = terrain.seaDepth[i] < 24 || coast.tide > .32 || inWater.has(point);
      if (terrain.land[i] || (water && betweenBanks(terrain, points, k))) {
        run.push(world);
      } else {
        if (run.length > 1) realmBorders.push(run);
        run = [];
      }
    });
    if (run.length > 1) realmBorders.push(run);
  }
  REALMS.forEach((realm, index) => {
    const vertices = realm.rings.map(ring => ring.flatMap(part => {
      if (Array.isArray(part)) return [geoToTerrain(...part)];
      return part.startsWith("~") ? frontiers[part.slice(1)].slice().reverse() : frontiers[part];
    }));
    realmRings[index] = vertices.map(ring => ring.map(point => projectTerrain(...point)));
    realmBoxes[index] = realmRings[index].map(boundsFor);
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
  let missed = 0;
  for (let i = 0; i < W * H; i++) {
    if (!terrain.land[i] || map[i] >= 0 || reach[i] < 0) continue;
    const index = reach[i];
    let end = i + 1;
    while (end % W && terrain.land[end] && map[end] < 0 && reach[end] === index) end++;
    missed += end - i;
    map.fill(index, i, end);
    i = end - 1;
  }
  if (missed) console.info(`Realm rings missed ${missed} land cells; they take the nearest realm.`);
  realmMap = map;
  return map;
}

// Edge pigment is only needed once the political map is shown.
function buildRealmDistances(terrain, map) {
  if (edgeDist) return;
  const edges = [], coast = [];
  for (let i = 0; i < W * H; i++) {
    if (!isLand(terrain, i)) continue;
    for (const j of neighbours(i, i % W)) {
      if (j < 0 || j >= W * H) continue;
      const sea = !isLand(terrain, j);
      if (sea && !terrain.lake[j]) { edges.push(i); coast.push(i); break; }
      if (map[j] !== map[i] && !sea) { edges.push(i); break; }
    }
  }
  edgeDist = distanceFrom(edges, j => isLand(terrain, j));
  coastDist = distanceFrom(coast, () => true);
}

export function realmIndexAt(worldU, worldV) {
  const u = worldU / TERRAIN_TILE_SPAN, v = worldV / TERRAIN_TILE_SPAN;
  if (!realmMap || u < 0 || v < 0 || u >= W || v >= H) return -1;
  return realmMap[Math.floor(v) * W + Math.floor(u)];
}

function inside(ring, x, y) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[j], [bx, by] = ring[i];
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) hit = !hit;
  }
  return hit;
}

export function realmAtPosition(x, y) {
  const coordinates = unproject(x, y);
  const index = realmIndexAt(...coordinates);
  if (index < 0) return index;
  // Prefer the vector frontier. Raster fallback cells can straddle it.
  for (let i = realmRings.length - 1; i >= 0; i--) {
    if (realmRings[i].some((ring, k) => {
      const [l, t, r, b] = realmBoxes[i][k];
      return x >= l && x <= r && y >= t && y <= b && inside(ring, x, y);
    })) return i;
  }
  return index;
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
      if (coastDist[i] < 1) rgb = blend(rgb, INK, r === current ? .55 : .35);
    }
    px[o] = rgb[0]; px[o + 1] = rgb[1]; px[o + 2] = rgb[2]; px[o + 3] = opacity;
  }
  context.putImageData(image, 0, 0);
  return canvas;
}
