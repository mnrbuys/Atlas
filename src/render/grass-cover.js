import { Biome } from "../config.js";
import { clamp, hash, perlin } from "../math.js";
import { unproject } from "../world/grid.js";

const BASE_COLORS = {
  dry: [[72, 75, 41], [125, 120, 58], [170, 155, 86]],
  lush: [[39, 65, 41], [76, 108, 63], [119, 135, 83]],
  meadow: [[47, 65, 39], [86, 105, 54], [141, 152, 82]],
  grass: [[39, 62, 37], [75, 101, 58], [126, 144, 76]],
  woodland: [[37, 52, 31], [72, 92, 49], [114, 125, 72]],
  sedge: [[48, 69, 45], [83, 111, 59], [139, 153, 88]],
  heath: [[61, 62, 43], [106, 105, 65], [153, 144, 95]],
};

const MATERIALS = {
  [Biome.HAY_MEADOW]: "meadow",
  [Biome.CHALK_DOWNS]: "meadow",
  [Biome.GRASSLAND]: "grass",
  [Biome.OAK_WOODLAND]: "woodland",
  [Biome.BEECH_WOODLAND]: "woodland",
  [Biome.ROYAL_FOREST]: "woodland",
  [Biome.FEN]: "sedge",
  [Biome.MARSH]: "sedge",
  [Biome.GORSE_HEATH]: "heath",
  [Biome.HEATHER_MOOR]: "heath",
  [Biome.BLANKET_BOG]: "heath",
};

function grassBrush(type, grade, variety) {
  const canvas = document.createElement("canvas");
  canvas.width = 70;
  canvas.height = 52;
  const context = canvas.getContext("2d");
  const tone = (grade - 3) * 7;
  const [dark, mid, light] = BASE_COLORS[type].map(color =>
    "rgb(" + color.map(value => clamp(value + tone, 0, 255)).join(" ") + ")");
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
      const len = .9 + h ** 1.45 * (type === "sedge" ? 6.4 : 4.3);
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

export function makeGrassPainter(terrain, shoreline, waterways, roads, landUse, settlements) {
  const brushes = new Map();
  const coast = {};
  const step = 4.45;

  return (context, [left, top, right, bottom], season, inField) => {
    const moving = [];
    for (let j = Math.floor((top - 6) / step); j <= Math.ceil((bottom + 11) / step); j++) {
      for (let i = Math.floor((left - 9) / step); i <= Math.ceil((right + 9) / step); i++) {
        const seed = hash(i, j, 201);
        if (seed < .12) continue;
        const x = (i + hash(i, j, 202)) * step;
        const y = (j + hash(i, j, 203) * .82) * step;
        if (inField?.(x, y)) continue;
        const [u, v] = unproject(x, y);
        const index = terrain.index(Math.floor(u), Math.floor(v));
        if (!terrain.land[index] || terrain.estuary[index]) continue;
        const biome = terrain.biome[index];
        let type = MATERIALS[biome];
        if (season === "summer" && biome === Biome.CHALK_DOWNS) type = "dry";
        else if (season === "summer" && (type === "meadow" || type === "grass")) type = "lush";
        if (!type) continue;
        if (terrain.coast[index] < 22) {
          shoreline.sampleWorld(x, y, coast);
          if (coast.distance < coast.width + .06) continue;
        }
        const patch = perlin(x / 37, y / 31, 286);
        if (seed < .26 - patch * .35) continue;
        const shade = terrain.hillshade[index];
        const grade = Math.round(clamp(3 + shade * 4.15 + patch * 1.5, 0, 6));
        const variety = Math.floor(hash(i, j, 206) * 3);
        const key = type + grade + variety;
        if (!brushes.has(key)) brushes.set(key, grassBrush(type, grade, variety));
        const width = 10.5 + hash(i, j, 207) * 5.9;
        const height = width * (.51 + hash(i, j, 208) * .13);
        context.drawImage(brushes.get(key), x - width * .5, y - height * .64, width, height);
        if (seed > .84 && waterways.distance(x,y) > 5
          && roads.distance(x,y,8) > 7 && !landUse.trackNear(x,y,7)
          && !landUse.fieldContains(x,y) && !settlements.contains(x,y,7)) {
          moving.push({x, y, seed, size: width * .49, kind: "grass"});
        }
      }
    }
    return moving;
  };
}
