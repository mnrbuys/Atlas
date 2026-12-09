import {MAP_WIDTH as W, MAP_HEIGHT as H, MAP_SCALE, Biome} from "../config.js";
import {places} from "./geography.js";
import {PLACEMENT_CELL_SIZE, project, unproject} from "./grid.js";

export const Road = Object.freeze({ STONE: 1, GRAVEL: 2, MUD: 3 });
export const ROAD_SURFACES = {
  [Road.STONE]: { label: "Stone", speed: 5, bridge: "stone", widthCells: 2, deckCells: 2.5 },
  [Road.GRAVEL]: { label: "Gravel", speed: 4, bridge: "wood", widthCells: 1.75, deckCells: 2.125 },
  [Road.MUD]: { label: "Muddy track", speed: 3, bridge: "wood", widthCells: 1.25, deckCells: 1.625 },
};

// The rotated geographic grid spans about 84 original tiles per degree of latitude.
const KM_PER_TILE = 111.2 / (83.9569 * MAP_SCALE);

export function roadTravelHours(points, surface) {
  let tiles = 0;
  let [u, v] = unproject(...points[0]);
  for (let i = 1; i < points.length; i++) {
    const [nextU, nextV] = unproject(...points[i]);
    tiles += Math.hypot(nextU - u, nextV - v);
    [u, v] = [nextU, nextV];
  }
  return tiles * KM_PER_TILE / ROAD_SURFACES[surface].speed;
}

function route(terrain, from, to, cost, previous) {
  const goalU = to % W, goalV = Math.floor(to / W);
  cost.fill(Infinity);
  previous[from] = -1;
  const heap = [];
  function push(id, score) {
    let i = heap.length;
    heap.push(null);
    while (i && heap[(i - 1) >> 1][1] > score) {
      heap[i] = heap[(i - 1) >> 1];
      i = (i - 1) >> 1;
    }
    heap[i] = [id, score];
  }
  function pop() {
    const first = heap[0], last = heap.pop();
    if (!heap.length) return first;
    let i = 0;
    while (i * 2 + 1 < heap.length) {
      let child = i * 2 + 1;
      if (child + 1 < heap.length && heap[child + 1][1] < heap[child][1]) child++;
      if (heap[child][1] >= last[1]) break;
      heap[i] = heap[child];
      i = child;
    }
    heap[i] = last;
    return first;
  }
  const heuristic = (u, v) => Math.hypot(u - goalU, v - goalV);
  cost[from] = 0;
  push(from, 0);
  while (heap.length) {
    const [i, score] = pop();
    if (i === to) {
      const points = [];
      for (let j = i; j !== -1; j = previous[j]) points.push(project(j % W + .5, Math.floor(j / W) + .5));
      return points.reverse();
    }
    const u = i % W, v = Math.floor(i / W);
    if (score > cost[i] + heuristic(u, v) + .001) continue;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dy) || u + dx < 0 || u + dx >= W || v + dy < 0 || v + dy >= H) continue;
      const j = i + dx + dy * W;
      if (!terrain.land[j] || (dx && dy && (!terrain.land[i + dx] || !terrain.land[i + dy * W]))) continue;
      const slope = Math.abs(terrain.elevation[i] - terrain.elevation[j]) * MAP_SCALE;
      const biome = terrain.biome[j];
      const marsh = biome === Biome.MARSH || biome === Biome.FEN || biome === Biome.SALT_MARSH;
      const step = Math.hypot(dx, dy) * (1 + .035 * slope + .003 * slope ** 2
        + (marsh ? 2.3 : 0) + (terrain.channel[j] ? 7 + Math.log2(terrain.flow[j] / 112) * 2 : 0)
        + (terrain.estuary[j] ? 8 : 0));
      const next = cost[i] + step;
      if (next >= cost[j] - .0001) continue;
      cost[j] = next;
      previous[j] = i;
      push(j, cost[j] + heuristic(u + dx, v + dy));
    }
  }
  return null;
}

export function makeRoadNetwork(terrain) {
  const towns = places.filter(place => !place.region && !place.viewpoint);
  const cells = towns.map(({x,y}) => {
    const [u,v] = unproject(x,y);
    let nearest = -1, best = Infinity;
    for(let dy=-4;dy<=4;dy++) for(let dx=-4;dx<=4;dx++) {
      const a=Math.floor(u)+dx,b=Math.floor(v)+dy,j=terrain.index(a,b);
      const distance=Math.hypot(a+.5-u,b+.5-v)+(terrain.channel[j] ? 8 : 0);
      if(terrain.land[j] && distance<best) {nearest=j;best=distance;}
    }
    return nearest;
  });
  const cost = new Float32Array(W * H);
  const previous = new Int32Array(W * H);
  const edges = towns.flatMap((a,i)=>towns.slice(i+1).map((b,k)=>[i,i+k+1,Math.hypot(a.x-b.x,(a.y-b.y)*1.45)]))
    .sort((a,b)=>a[2]-b[2]);
  const components=towns.map((_,i)=>i), roads=[];
  for(const [a,b,distance] of edges) {
    const join=components[a]!==components[b];
    if ((!join && distance>5100 * MAP_SCALE) || cells[a]<0 || cells[b]<0) continue;
    const points=route(terrain,cells[a],cells[b],cost,previous);
    if (!points) continue;
    // Ease the grid corners while keeping each bend within adjacent land tiles.
    const cornerCut = PLACEMENT_CELL_SIZE * 2;
    const smooth=[points[0]];
    for(let i=1;i<points.length-1;i++) {
      const p=points[i], q=points[i-1], r=points[i+1];
      smooth.push(p.map((value, axis) => value + (q[axis] - value) * cornerCut),
        p.map((value, axis) => value + (r[axis] - value) * cornerCut));
    }
    smooth.push(points.at(-1));
    const from = towns[a].id, to = towns[b].id;
    const northernExtension = from === "inverness" || to === "inverness";
    const fenShortcut = !join && (from === "ely" || to === "ely");
    const surface = fenShortcut ? Road.MUD : join && !northernExtension ? Road.STONE : Road.GRAVEL;
    const pivots = points.slice(1,-1).filter((p,i) => {
      const a = points[i], b = points[i+2];
      return (p[0]-a[0])*(b[1]-p[1]) !== (p[1]-a[1])*(b[0]-p[0]);
    });
    roads.push({from, to, points: smooth, pivots, surface, hours: roadTravelHours(smooth, surface)});
    if(join) {const old=components[b];for(let i=0;i<components.length;i++) if(components[i]===old) components[i]=components[a];}
  }
  return roads;
}
