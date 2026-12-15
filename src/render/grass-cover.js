import { Biome } from "../config.js";
import { clamp, hash, perlin } from "../math.js";
import { unproject } from "../world/grid.js";
import { groundKind, soilAt, wearAt } from "./ground-variation.js";

const BASE_COLORS = {
  dry: [[72, 75, 41], [125, 120, 58], [170, 155, 86]],
  lush: [[39, 65, 41], [76, 108, 63], [119, 135, 83]],
  meadow: [[47, 65, 39], [86, 105, 54], [141, 152, 82]],
  grass: [[39, 62, 37], [75, 101, 58], [126, 144, 76]],
  woodland: [[37, 52, 31], [72, 92, 49], [114, 125, 72]],
  sedge: [[48, 69, 45], [83, 111, 59], [139, 153, 88]],
  heath: [[61, 62, 43], [106, 105, 65], [153, 144, 95]],
  moor: [[53, 49, 47], [93, 83, 64], [132, 119, 82]],
  bog: [[46, 58, 43], [82, 99, 59], [126, 130, 71]],
  pine: [[44, 51, 35], [82, 82, 51], [125, 114, 70]],
  montane: [[63, 62, 44], [107, 104, 72], [145, 138, 92]],
};

const MATERIALS = {
  [Biome.HAY_MEADOW]: "meadow",
  [Biome.CHALK_DOWNS]: "dry",
  [Biome.MONTANE_GRASS]: "montane",
  [Biome.GRASSLAND]: "grass",
  [Biome.OAK_WOODLAND]: "woodland",
  [Biome.BEECH_WOODLAND]: "woodland",
  [Biome.ROYAL_FOREST]: "woodland",
  [Biome.WET_WOODLAND]: "sedge",
  [Biome.UPLAND_BIRCH]: "heath",
  [Biome.PINEWOOD]: "pine",
  [Biome.SALT_MARSH]: "sedge",
  [Biome.FEN]: "sedge",
  [Biome.MARSH]: "sedge",
  [Biome.GORSE_HEATH]: "heath",
  [Biome.HEATHER_MOOR]: "moor",
  [Biome.BLANKET_BOG]: "bog",
};

function grassBrush(type, grade, variety) {
  const canvas = document.createElement("canvas");
  canvas.width = 70;
  canvas.height = 52;
  const context = canvas.getContext("2d");
  const tone = (grade - 3) * 7;
  const [dark, mid, light] = BASE_COLORS[type].map(color =>
    "rgb(" + color.map(value => clamp(value + tone, 0, 255)).join(" ") + ")");
  const lengths = {sedge: 6.4, heath: 3.8, moor: 3.3, bog: 2.15, pine: 2.6, montane: 2.9, dry: 3.4};
  const tuftCount = type === "meadow" || type === "lush" ? 32 : 25;
  const seed = grade * 59 + variety * 917;
  const xCenter = 35;
  const yCenter = 31;

  for (let tuft = 0; tuft < tuftCount; tuft++) {
    const ray = hash(tuft, seed, 41) * Math.PI * 2;
    const radius = hash(tuft, seed, 42) ** .64;
    const x = xCenter + Math.cos(ray) * radius * 26;
    const y = yCenter + Math.sin(ray) * radius * 15;
    context.globalAlpha = (.33 + hash(tuft, seed, 45) * .44) * (1 - radius * .49);
    context.fillStyle = dark;
    context.beginPath();
    context.ellipse(x + 2, y + 1.8, 3.3 + hash(tuft, seed, 43) * 2.8, 1.8, -.12, 0, Math.PI * 2);
    context.fill();
    for (let blade = 0; blade < 11; blade++) {
      const h = hash(tuft * 13 + blade, seed, 50);
      const spread = hash(tuft * 13 + blade, seed, 51) - .5;
      const len = .9 + h ** 1.45 * (lengths[type] ?? 4.3);
      const base = x + spread * 9.3;
      const ground = y + hash(tuft * 13 + blade, seed, 52) * 4.6;
      const lean = (.18 + spread * .85) * len;
      context.beginPath();
      context.moveTo(base - .65, ground);
      context.quadraticCurveTo(base + lean * .34 - .55, ground - len * .61, base + lean, ground - len);
      context.quadraticCurveTo(base + lean * .42 + .77, ground - len * .48, base + .68, ground);
      context.fillStyle = h > .77 ? light : h > .26 ? mid : dark;
      context.fill();
      if (h > .83) context.fillRect(base + lean * .34 - .2, ground - len * .60, 1.1, 1.05);
    }
  }
  return canvas;
}

export function makeGrassPainter(terrain, shoreline, waterways) {
  const brushes = new Map();
  const coast = {};
  const step = 4.45;

  // `worn` lists building footprints near the chunk (see ground.js); tufts
  // thin out over trampled ground and over patches of exposed earth.
  return (context, [left, top, right, bottom], season, isCleared, worn = []) => {
    const moving = [];
    for (let j = Math.floor((top - 6) / step); j <= Math.ceil((bottom + 11) / step); j++) {
      for (let i = Math.floor((left - 9) / step); i <= Math.ceil((right + 9) / step); i++) {
        const seed = hash(i, j, 201);
        if (seed < .12) continue;
        const x = (i + hash(i, j, 202)) * step;
        const y = (j + hash(i, j, 203) * .82) * step;
        const [u, v] = unproject(x, y);
        const index = terrain.index(Math.floor(u), Math.floor(v));
        if (!terrain.land[index] || terrain.estuary[index] || terrain.lake[index]) continue;
        const biome = terrain.biomeAt(Math.floor(u), Math.floor(v));
        let type = MATERIALS[biome];
        if (season === "summer" && biome === Biome.CHALK_DOWNS) type = "dry";
        else if (season === "summer" && (type === "meadow" || type === "grass")) type = "lush";
        if (!type) continue;
        if (terrain.coast[index] < 22) {
          shoreline.sampleWorld(x, y, coast);
          const fringe = clamp((coast.distance - coast.width + .11) / .44, 0, 1);
          if (hash(i, j, 210) >= fringe) continue;
        }
        const patch = perlin(x / 37, y / 31, 286);
        const sparse = type === "pine" || type === "montane" ? .22 : 0;
        if (seed < .26 + sparse - patch * .35) continue;
        // Bare earth and trampled ground carry fewer tufts.
        const bare = Math.max(soilAt(x, y, groundKind(biome)) * .85,
          worn.length ? wearAt(u, v, worn, x, y, true) * .95 : 0);
        if (bare > 0 && hash(i, j, 211) < bare) continue;
        const width = 10.5 + hash(i, j, 207) * 5.9;
        if (isCleared(x, y, width * .43)) continue;
        const distance = waterways.distance(x, y);
        const fringe = clamp((distance - width * .51) / 6, 0, 1);
        if (hash(i, j, 209) >= fringe) continue;
        const shade = terrain.hillshade[index];
        const grade = Math.round(clamp(3 + shade * 4.15 + patch * 1.5, 0, 6));
        const variety = Math.floor(hash(i, j, 206) * 3);
        const key = type + grade + variety;
        if (!brushes.has(key)) brushes.set(key, grassBrush(type, grade, variety));
        const height = width * (.51 + hash(i, j, 208) * .13);
        context.drawImage(brushes.get(key), x - width * .5, y - height * .64, width, height);
        if (seed > .84) {
          moving.push({x, y, seed, size: width * .49, kind: "grass"});
        }
      }
    }
    return moving;
  };
}
