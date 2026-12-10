import { Biome, COASTAL_SHELF, MAP_HEIGHT, MAP_SCALE, MAP_WIDTH, WORLD_SEED } from "./config.js";
import { clamp, fade, mix } from "./math.js";
import { BRITAIN_COAST, geoToTile } from "./world/britain.js";
import { makeChannelCurves, routeWater } from "./world/drainage.js";
import { hasElevation } from "./world/elevation.js";
import { addFineRelief } from "./world/fine-relief.js";
import { makeHillshade } from "./world/hillshade.js";
import { makeSimplex } from "./world/simplex.js";

const CELL_COUNT = MAP_WIDTH * MAP_HEIGHT;
const FAR = 16000 * MAP_SCALE;

function outlineMask() {
  const land = new Uint8Array(CELL_COUNT);
  for (const ring of BRITAIN_COAST) {
    const ys = ring.map(([, y]) => y);
    const top = Math.max(0, Math.floor(Math.min(...ys)));
    const bottom = Math.min(MAP_HEIGHT, Math.ceil(Math.max(...ys)));
    for (let v = top; v < bottom; v++) {
      const y = v + .5;
      const intersections = [];
      for (let i = 1; i < ring.length; i++) {
        const [x0, y0] = ring[i - 1];
        const [x1, y1] = ring[i];
        if ((y0 > y) === (y1 > y)) continue;
        intersections.push(x0 + (x1 - x0) * (y - y0) / (y1 - y0));
      }
      intersections.sort((a, b) => a - b);
      for (let i = 0; i + 1 < intersections.length; i += 2) {
        const start = Math.max(0, Math.ceil(intersections[i] - .5));
        const end = Math.min(MAP_WIDTH, Math.ceil(intersections[i + 1] - .5));
        land.fill(1, v * MAP_WIDTH + start, v * MAP_WIDTH + end);
      }
    }
  }
  return land;
}

// Distances in tenths of a tile. The two passes approximate Euclidean distance with 8 neighbours.
function distanceTo(mask, value) {
  const distance = Uint16Array.from(mask, cell => cell === value ? 0 : FAR);
  const w = MAP_WIDTH;
  for (let v = 0; v < MAP_HEIGHT; v++) {
    for (let u = 0; u < w; u++) {
      const i = v * w + u;
      if (!distance[i]) continue;
      if (u > 0) distance[i] = Math.min(distance[i], distance[i - 1] + 10);
      if (v > 0) {
        distance[i] = Math.min(distance[i], distance[i - w] + 10);
        if (u > 0) distance[i] = Math.min(distance[i], distance[i - w - 1] + 14);
        if (u < w - 1) distance[i] = Math.min(distance[i], distance[i - w + 1] + 14);
      }
    }
  }
  for (let v = MAP_HEIGHT - 1; v >= 0; v--) {
    for (let u = w - 1; u >= 0; u--) {
      const i = v * w + u;
      if (!distance[i]) continue;
      if (u < w - 1) distance[i] = Math.min(distance[i], distance[i + 1] + 10);
      if (v < MAP_HEIGHT - 1) {
        distance[i] = Math.min(distance[i], distance[i + w] + 10);
        if (u > 0) distance[i] = Math.min(distance[i], distance[i + w - 1] + 14);
        if (u < w - 1) distance[i] = Math.min(distance[i], distance[i + w + 1] + 14);
      }
    }
  }
  return distance;
}

function coastWithFalloff(noise) {
  const outline = outlineMask();
  const inland = distanceTo(outline, 0);
  const offshore = distanceTo(outline, 1);
  const land = new Uint8Array(CELL_COUNT);
  for (let v = 0; v < MAP_HEIGHT; v++) {
    for (let u = 0; u < MAP_WIDTH; u++) {
      const i = v * MAP_WIDTH + u;
      const edgeDistance = Math.min(u, v, MAP_WIDTH - 1 - u, MAP_HEIGHT - 1 - v);
      const mask = (inland[i] - offshore[i]) / (10 * MAP_SCALE)
        + 1.52 * noise(u / (9 * MAP_SCALE), v / (9 * MAP_SCALE));
      const edgeFalloff = Math.max(0, 14 - edgeDistance / MAP_SCALE) * 1.25;
      land[i] = edgeDistance > 3 * MAP_SCALE && mask > edgeFalloff ? 1 : 0;
    }
  }
  return land;
}

function districts(records) {
  return records.map(([lon, lat, width, height, strength = 1]) =>
    [...geoToTile(lon, lat), width * MAP_SCALE, height * MAP_SCALE, strength]);
}

function influence(u, v, zones) {
  let result = 0;
  for (const [x, y, width, height, strength] of zones) {
    const radius = ((u - x) / width) ** 2 + ((v - y) / height) ** 2;
    if (radius < 9) result = Math.max(result, strength * Math.exp(-radius));
  }
  return result;
}

const uplands = districts([
  [-5.05, 57.43, 64, 96, 850],  // Northwest Highlands
  [-3.76, 57.16, 57, 47, 1010], // Cairngorms
  [-4.98, 56.76, 68, 57, 1090], // Lochaber
  [-4.36, 55.31, 65, 45, 510],  // Southern Uplands
  [-2.39, 55.42, 35, 37, 390],  // Cheviots
  [-3.10, 54.51, 38, 43, 795],  // Lake District
  [-2.28, 54.30, 35, 89, 535],  // Pennines
  [-3.97, 53.06, 46, 51, 861],  // Eryri
  [-3.89, 52.37, 36, 71, 500],  // Cambrian Mountains
  [-3.44, 51.87, 40, 36, 493],  // Bannau Brycheiniog
  [-4.02, 50.57, 30, 25, 390],  // Dartmoor
  [-3.68, 51.12, 38, 24, 272],  // Exmoor
]);

const chalk = districts([
  [-1.83, 51.15, 44, 28], [-0.51, 50.94, 64, 15], [0.45, 51.28, 44, 15],
  [-0.69, 51.77, 28, 32], [-0.37, 53.86, 24, 48],
]);

const limestone = districts([
  [-2.31, 54.21, 30, 36], [-1.77, 53.24, 25, 34], [-2.70, 51.30, 29, 15],
  [-2.00, 51.85, 24, 32], [-4.98, 58.12, 14, 25],
]);

const fens = districts([
  [0.22, 52.56, 42, 39], [-0.67, 53.61, 31, 23], [-2.92, 51.13, 29, 22],
  [-3.53, 54.88, 23, 18],
]);

const easternPlains = districts([
  [0.56, 52.58, 85, 110], [-0.54, 53.55, 66, 70], [-0.20, 51.34, 60, 41],
]);

const royalWoodland = districts([
  [-1.60, 50.87, 16, 22], [-2.56, 51.79, 15, 20], [-1.07, 53.22, 17, 20],
  [-1.25, 51.78, 16, 15], [-0.04, 51.66, 12, 12],
]);

function initialTerrain(land, coast, noise, heights) {
  const elevation = new Float32Array(CELL_COUNT);
  const moisture = new Float32Array(CELL_COUNT);
  for (let v = 0; v < MAP_HEIGHT; v++) {
    const north = 1 - v / MAP_HEIGHT;
    for (let u = 0; u < MAP_WIDTH; u++) {
      const index = v * MAP_WIDTH + u;
      if (!land[index]) continue;
      const x = u / MAP_SCALE;
      const y = v / MAP_SCALE;
      const east = influence(u, v, easternPlains);
      const hill = influence(u, v, uplands);
      const west = clamp(1 - (u - .19 * (MAP_HEIGHT / 2 - v)) / MAP_WIDTH, 0, 1);
      const fen = influence(u, v, fens);
      if (hasElevation(heights, index)) {
        elevation[index] = Math.max(1, heights[index]);
      } else {
        const shore = coast[index] / (10 * MAP_SCALE);
        const broad = noise(x / 112 + 9, y / 112 - 5);
        const folds = noise(x / 47 - 3, y / 53 + 12);
        const detail = noise(x / 15, y / 16);
        const rolling = Math.max(5, 37 + 67 * north * west + broad * 54 + folds * 31 + detail * 9);
        const ridge = hill * (.77 + .31 * broad + .20 * folds + .11 * detail);
        const coastalRise = 1 - Math.exp(-shore / (ridge > 150 ? 11 : 18));
        elevation[index] = Math.max(1, coastalRise * (rolling * (1 - .72 * east)
          * (1 - .73 * fen) + ridge + influence(u, v, chalk) * 51));
      }
      const rain = noise(x / 83 + 2.8, y / 91 + 7.3) * .20 + noise(x / 23 - 8, y / 26) * .12;
      moisture[index] = clamp(.41 + west * .21 + north * .10 + rain + fen * .49
        - east * .14 + Math.min(.12, hill / 9000), 0, 1);
    }
  }
  return { elevation, moisture };
}

// Long profiles anchor prominent lowland valleys. Their tributaries are generated by the flood router.
const valleyProfiles = [
  [[-2.04, 51.69, 92], [-1.48, 51.70, 70], [-1.26, 51.74, 59], [-1.09, 51.59, 43],
    [-0.97, 51.46, 31], [-0.60, 51.52, 22], [-0.32, 51.47, 13], [-0.08, 51.51, 6],
    [0.18, 51.49, 4], [0.47, 51.47, 1], [0.70, 51.52, 0]], // Thames
  [[-3.73, 52.49, 408], [-3.24, 52.71, 91], [-2.77, 52.72, 58], [-2.28, 52.59, 40],
    [-2.23, 52.20, 16], [-2.25, 51.88, 9], [-2.40, 51.77, 4], [-2.68, 51.60, 0]], // Severn
  [[-2.18, 53.07, 142], [-1.91, 52.80, 43], [-1.52, 52.86, 31], [-1.12, 52.95, 20],
    [-0.81, 53.08, 14], [-0.77, 53.45, 6], [-0.69, 53.70, 1], [-0.46, 53.73, 0]], // Trent
  [[-4.01, 56.47, 167], [-3.94, 56.57, 98], [-3.72, 56.60, 58], [-3.50, 56.55, 29],
    [-3.43, 56.40, 8], [-3.20, 56.38, 2], [-2.98, 56.44, 0]], // Tay
  [[-4.27, 57.00, 290], [-4.06, 57.08, 222], [-3.97, 57.18, 113], [-3.67, 57.25, 68],
    [-3.50, 57.43, 31], [-3.20, 57.56, 9], [-3.09, 57.67, 0]], // Spey
].map(profile => profile.map(([lon, lat, height]) => [...geoToTile(lon, lat), height]));

function carveValleys(elevation, land, heights) {
  const radius = 5 * MAP_SCALE;
  for (const points of valleyProfiles) {
    for (let i = 1; i < points.length; i++) {
      const [ax, ay, startHeight] = points[i - 1];
      const [bx, by, endHeight] = points[i];
      const dx = bx - ax;
      const dy = by - ay;
      const length = dx * dx + dy * dy;
      const minU = Math.max(1, Math.floor(Math.min(ax, bx) - radius));
      const maxU = Math.min(MAP_WIDTH - 2, Math.ceil(Math.max(ax, bx) + radius));
      const minV = Math.max(1, Math.floor(Math.min(ay, by) - radius));
      const maxV = Math.min(MAP_HEIGHT - 2, Math.ceil(Math.max(ay, by) + radius));
      for (let v = minV; v <= maxV; v++) {
        for (let u = minU; u <= maxU; u++) {
          const index = v * MAP_WIDTH + u;
          if (!land[index] || hasElevation(heights, index)) continue;
          const t = clamp(((u + .5 - ax) * dx + (v + .5 - ay) * dy) / length, 0, 1);
          const distance = Math.hypot(u + .5 - ax - dx * t, v + .5 - ay - dy * t);
          if (distance > radius) continue;
          const bed = Math.max(1, mix(startHeight, endHeight, t)) + (distance / MAP_SCALE) ** 2 * 1.15;
          const blend = (1 - distance / radius) ** 2;
          elevation[index] = mix(elevation[index], Math.min(elevation[index], bed), blend);
        }
      }
    }
  }
}

function addLandRelief(terrain, stream, tide, noise, heights) {
  const { land, coast, elevation } = terrain;
  for (let index = 0; index < CELL_COUNT; index++) {
    if (!land[index] || terrain.estuary[index] || hasElevation(heights, index)) continue;
    const inland = Math.min(coast[index] / (120 * MAP_SCALE), tide[index] / (90 * MAP_SCALE));
    const awayFromWater = fade(clamp((stream[index] / (10 * MAP_SCALE) - 1) / 7, 0, 1))
      * fade(clamp(inland, 0, 1));
    if (!awayFromWater) continue;
    const u = index % MAP_WIDTH, v = Math.floor(index / MAP_WIDTH);
    const x = u / MAP_SCALE, y = v / MAP_SCALE;
    const fen = influence(u, v, fens);
    const plain = Math.max(fen, influence(u, v, easternPlains));
    const height = elevation[index];
    const upland = fade(clamp((height - 110) / 460, 0, 1));
    const folds = noise(x / 24 + 3, y / 29 - 11);
    const spurs = noise(x / 9 + 13, y / 11 - 7);
    const gullies = noise(x / 5 - 8, y / 7 + 17);
    const hills = (folds * 14 + spurs * 9 + gullies * 3) * (1 - .90 * plain);
    const crags = (folds * 44 + spurs * 58 + gullies * 18) * upland;
    const lift = Math.max(0, height - 105) * .10;
    elevation[index] = Math.max(1, height + awayFromWater * (lift + hills + crags));
  }
}

function classify(u, v, height, wet, slope, shore, stream, tidal, noise) {
  const x = u / MAP_SCALE;
  const y = v / MAP_SCALE;
  const patch = noise(x / 23 + 11, y / 30 - 9);
  if (height < 32 && slope < 4.5 && wet > .51 && (tidal || (shore <= 2.3 && influence(u, v, fens) > .18))) return Biome.SALT_MARSH;
  if (height < 54 && slope < 6 && wet > .59 && (stream < 8 || influence(u, v, fens) > .39)) {
    return influence(u, v, fens) > .4 || stream < 2.5 ? Biome.FEN : Biome.MARSH;
  }
  if (height > 240 && height < 690 && influence(u, v, limestone) > .43 && slope > 4
    && wet < .79 && patch > -.12) return Biome.LIMESTONE_PAVEMENT;
  if (height > 575 && slope > 10.5 + patch * 4) return Biome.CRAG;
  if (height > 680 + patch * 65) return Biome.MOUNTAIN;
  if (height > 295 + patch * 55 && wet > .62) {
    return wet > .70 && slope < 8 ? Biome.BLANKET_BOG : Biome.HEATHER_MOOR;
  }
  if (height > 48 && height < 275 && influence(u, v, chalk) > .32 && wet < .58) return Biome.CHALK_DOWNS;
  if (height > 100 && height < 365 && wet < .56 && patch > .12) return Biome.GORSE_HEATH;
  const sheltered = Math.max(0, 1 - stream / 31) * .12;
  const canopy = noise(x / 18, y / 22 + 5) * .64 + patch * .16 + wet * .38 + sheltered;
  const royal = influence(u, v, royalWoodland);
  if (royal > .37 && canopy + royal * .45 > .40 && height < 280) return Biome.ROYAL_FOREST;
  if (height < 410 && shore > 2 && canopy > .40) {
    return v > MAP_HEIGHT * .59 && (wet < .59 || influence(u, v, chalk) > .16)
      ? Biome.BEECH_WOODLAND : Biome.OAK_WOODLAND;
  }
  if (height < 260 && wet > .42 && wet < .73 && (stream < 16 || slope < 3.4) && patch > -.045) {
    return Biome.HAY_MEADOW;
  }
  return Biome.GRASSLAND;
}

export class TerrainGen {
  constructor(seed = WORLD_SEED, heights = null) {
    const noise = makeSimplex(seed);
    this.land = coastWithFalloff(noise);
    this.coast = distanceTo(this.land, 0);
    this.seaDepth = distanceTo(this.land, 1);
    const { elevation, moisture } = initialTerrain(this.land, this.coast, noise, heights);
    carveValleys(elevation, this.land, heights);
    const drainage = routeWater(this.land, elevation, moisture, this.coast);
    this.elevation = elevation;
    this.moisture = moisture;
    this.downstream = drainage.downstream;
    this.flow = drainage.flow;
    this.channel = drainage.channel;
    this.estuary = drainage.estuary;
    this.channelCurve = makeChannelCurves(this.channel, this.downstream, this.flow, this.land);
    this.biome = new Uint8Array(CELL_COUNT);

    const stream = this.streamDistance = distanceTo(this.channel, 1);
    const tide = distanceTo(this.estuary, 1);
    addLandRelief(this, stream, tide, noise, heights);
    addFineRelief(this, MAP_WIDTH, MAP_HEIGHT, stream, tide, seed, heights);
    for (let index = 0; index < CELL_COUNT; index++) {
      if (this.channel[index] && !hasElevation(heights, index)) this.elevation[index] = Math.max(1,
        this.elevation[index] - Math.min(16, 2 + Math.log2(this.flow[index]) * .9));
    }
    for (let index = 0; index < CELL_COUNT; index++) {
      if (!this.land[index]) {
        this.biome[index] = this.estuary[index] ? Biome.ESTUARY
          : this.seaDepth[index] <= COASTAL_SHELF ? Biome.SEA : Biome.DEEP_OCEAN;
        continue;
      }
      const u = index % MAP_WIDTH;
      const v = Math.floor(index / MAP_WIDTH);
      const gx = (elevation[index + 1] - elevation[index - 1]) * .5;
      const gy = (elevation[index + MAP_WIDTH] - elevation[index - MAP_WIDTH]) * .5;
      this.biome[index] = this.estuary[index] ? Biome.ESTUARY
        : classify(u, v, elevation[index], moisture[index], Math.hypot(gx, gy) * MAP_SCALE,
          this.coast[index] / (10 * MAP_SCALE), stream[index] / (10 * MAP_SCALE),
          tide[index] < 75 * MAP_SCALE, noise);
    }
    this.hillshade = makeHillshade(this);
  }

  index(u, v) {
    return Number.isInteger(u) && Number.isInteger(v)
      && u >= 0 && v >= 0 && u < MAP_WIDTH && v < MAP_HEIGHT ? v * MAP_WIDTH + u : -1;
  }

  tile(u, v) {
    const index = this.index(u, v);
    if (index === -1) return null;
    return {
      biome: this.biome[index],
      land: Boolean(this.land[index]),
      elevation: this.elevation[index],
      moisture: this.moisture[index],
      coastalProximity: this.coast[index] * .1,
      river: Boolean(this.channel[index]),
      tidal: Boolean(this.estuary[index]),
      downstream: this.downstream[index],
      flow: this.flow[index],
    };
  }
}
