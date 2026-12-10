import { MAP_HEIGHT as H, MAP_WIDTH as W } from "../config.js";
import { hash } from "../math.js";
import { geoToTile } from "./britain.js";

// Approximate political map of Britain in 1066 (lon/lat rings). The Kingdom of
// England is divided into its great earldoms. Rings may spill into the sea; only
// land tiles are assigned. Later entries override earlier ones where they overlap.
export const REALMS = [
  {id: "wessex", name: "Wessex", kind: "Kingdom of England", rings: [[
    [-6.9,49.7],[-5.4,49.4],[0,50.1],[1.9,50.7],[2.0,51.4],[1.3,51.62],[0.0,51.47],[-1.0,51.62],[-1.6,51.67],
    [-2.0,51.6],[-2.6,51.52],[-3.3,51.38],[-4.5,51.25],[-6.9,51.25]]]},
  {id: "east-anglia", name: "East Anglia", kind: "Kingdom of England", rings: [[
    [0.0,51.47],[1.3,51.62],[2.3,51.9],[2.4,53.0],[0.5,53.15],[0.1,52.8],[-0.25,52.4],[-0.45,51.9],[-0.25,51.6]]]},
  {id: "mercia", name: "Mercia", kind: "Kingdom of England", rings: [[
    [-2.6,51.52],[-2.0,51.6],[-1.0,51.62],[0.0,51.47],[-0.25,51.6],[-0.45,51.9],[-0.25,52.4],[0.1,52.8],[0.5,53.15],
    [0.7,53.6],[-1.0,53.65],[-2.0,53.4],[-3.15,53.45],[-3.05,52.8],[-3.1,52.2],[-2.75,51.85]]]},
  {id: "northumbria", name: "Northumbria", kind: "Kingdom of England", rings: [[
    [0.7,53.6],[0.6,54.4],[-0.9,55.1],[-1.5,55.9],[-2.05,55.8],[-2.6,55.4],[-2.95,55.05],[-3.3,54.85],[-3.6,54.55],
    [-3.75,54.0],[-3.2,53.5],[-3.15,53.45],[-2.0,53.4],[-1.0,53.65]]]},
  {id: "gwynedd", name: "Gwynedd", kind: "Kingdom in Wales", rings: [[
    [-5.2,53.6],[-3.15,53.45],[-3.3,52.9],[-3.9,52.6],[-4.6,52.55],[-5.2,52.7]]]},
  {id: "powys", name: "Powys", kind: "Kingdom in Wales", rings: [[
    [-3.15,53.45],[-3.05,52.8],[-3.1,52.2],[-3.6,52.0],[-3.9,52.6],[-3.3,52.9]]]},
  {id: "deheubarth", name: "Deheubarth", kind: "Kingdom in Wales", rings: [[
    [-4.6,52.55],[-3.9,52.6],[-3.6,52.0],[-3.6,51.7],[-4.1,51.45],[-5.9,51.3],[-5.6,52.3]]]},
  {id: "morgannwg", name: "Morgannwg", kind: "Kingdom in Wales", rings: [[
    [-3.6,52.0],[-3.1,52.0],[-3.1,51.35],[-3.7,51.35],[-4.1,51.45],[-3.6,51.7]]]},
  {id: "gwent", name: "Gwent", kind: "Kingdom in Wales", rings: [[
    [-3.1,52.0],[-2.75,51.85],[-2.6,51.52],[-3.1,51.35]]]},
  {id: "alba", name: "Alba", kind: "Kingdom of the Scots", rings: [[
    [-3.3,54.85],[-2.95,55.05],[-2.6,55.4],[-2.05,55.8],[-1.5,55.9],[-1.4,56.6],[-1.3,57.75],[-3.6,57.75],
    [-4.3,57.55],[-5.7,57.35],[-5.8,56.9],[-6.1,56.3],[-5.9,55.3],[-5.3,54.6],[-3.6,54.55]]]},
  {id: "orkney", name: "Orkney", kind: "Norse earldom", rings: [[
    [-3.6,57.75],[-1.3,57.75],[-0.3,61.2],[-3.8,61.2],[-5.6,59.2],[-5.4,58.0],[-4.3,57.55]]]},
  {id: "isles", name: "The Isles", kind: "Norse kingdom", rings: [
    [[-8.8,55.6],[-6.35,55.55],[-6.2,56.3],[-5.95,56.8],[-5.85,57.2],[-5.95,57.7],[-5.4,58.45],[-8.8,58.7]],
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
const isLand = (terrain, i) => terrain.land[i] && !terrain.estuary[i];
const neighbours = (i, u) => [u > 0 ? i - 1 : -1, u < W - 1 ? i + 1 : -1, i - W, i + W];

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
export function buildRealmMap(terrain) {
  if (realmMap) return realmMap;
  const map = new Int8Array(W * H).fill(-1);
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext("2d", {willReadFrequently: true});
  REALMS.forEach((realm, index) => {
    c.clearRect(0, 0, W, H);
    c.fillStyle = "#fff";
    c.beginPath();
    for (const ring of realm.rings) {
      ring.forEach(([lon, lat], k) => { const [u, v] = geoToTile(lon, lat); if (k) c.lineTo(u, v); else c.moveTo(u, v); });
      c.closePath();
    }
    c.fill();
    const data = c.getImageData(0, 0, W, H).data;
    for (let i = 0; i < W * H; i++) if (data[i * 4 + 3] >= 128 && terrain.land[i]) map[i] = index;
  });
  // Land the rings missed takes the realm of the nearest assigned tile.
  const reach = Int8Array.from(map), seeds = [];
  for (let i = 0; i < W * H; i++) if (map[i] >= 0) seeds.push(i);
  spread(reach, seeds);
  for (let i = 0; i < W * H; i++) if (terrain.land[i] && map[i] < 0) map[i] = reach[i];
  // Distance inside each realm to its edge (coast or another realm), and to the coast alone.
  const edges = [], coast = [];
  for (let i = 0; i < W * H; i++) {
    if (!isLand(terrain, i)) continue;
    for (const j of neighbours(i, i % W)) {
      if (j < 0 || j >= W * H) continue;
      const sea = !isLand(terrain, j);
      if (sea || map[j] !== map[i]) { edges.push(i); if (sea) coast.push(i); break; }
    }
  }
  edgeDist = distanceFrom(edges, j => isLand(terrain, j));
  coastDist = distanceFrom(coast, () => true);
  realmMap = map;
  return map;
}

export function realmIndexAt(u, v) {
  if (!realmMap || u < 0 || v < 0 || u >= W || v >= H) return -1;
  return realmMap[Math.floor(v) * W + Math.floor(u)];
}

const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const blend = (a, b, t) => a.map((x, k) => x + (b[k] - x) * t);

// Old political-map treatment for the whole atlas: grey parchment land with
// relief, dark rivers and a slate sea; every realm carries a soft coloured wash
// along its edges, inked black where realms meet. The current realm is yellow.
export function makeRealmOverlay(terrain, current) {
  const map = buildRealmMap(terrain), N = W * H;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const context = canvas.getContext("2d");
  const image = context.createImageData(W, H), px = image.data;
  for (let i = 0; i < N; i++) {
    const u = i % W, v = (i / W) | 0, o = i * 4, r = map[i];
    let rgb;
    if (!isLand(terrain, i)) {
      // Slate sea, a touch lighter just off the coast.
      rgb = blend(SEA, [104, 106, 114], smooth(1 - coastDist[i] / 6) * .5);
    } else {
      const right = u < W - 1 ? i + 1 : i, down = i + W < N ? i + W : i, left = u > 0 ? i - 1 : i, upi = i - W >= 0 ? i - W : i;
      const frontier = [right, down, left, upi].some(j => isLand(terrain, j) && map[j] !== r);
      const mine = r === current || [right, down, left, upi].some(j => isLand(terrain, j) && map[j] === current);
      if (frontier) {
        rgb = INK;
      } else {
        const shade = (terrain.hillshade[i] ?? 0) * 70;
        const grain = (hash(u, v, 913) - .5) * 14 + (hash(u >> 2, v >> 2, 914) - .5) * 10;
        rgb = LAND.map(x => x + shade + grain);
        if (terrain.channel[i]) rgb = blend(rgb, RIVER, .85);
        const tint = r === current ? CURRENT : WASH[r % WASH.length];
        rgb = blend(rgb, tint, smooth(1 - edgeDist[i] / GLOW) * (r === current ? .7 : .55));
        // A thin dark rim along the coast keeps the shoreline legible.
        if (coastDist[i] < 1) rgb = blend(rgb, INK, mine ? .55 : .35);
      }
    }
    px[o] = rgb[0]; px[o + 1] = rgb[1]; px[o + 2] = rgb[2]; px[o + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  return canvas;
}
