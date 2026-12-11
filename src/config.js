// Geographic rasters are kept at their native resolution. Each sampled
// square supplies a 2 × 2 group of independently buildable world tiles.
export const MAP_SCALE = 8;
export const TERRAIN_SCALE = 4;
export const TERRAIN_TILE_SPAN = MAP_SCALE / TERRAIN_SCALE;
// Use the same expansion vertically for the rendered relief.
export const TERRAIN_RELIEF_SCALE = TERRAIN_TILE_SPAN;
export const TERRAIN_WIDTH = 500 * TERRAIN_SCALE;
export const TERRAIN_HEIGHT = 800 * TERRAIN_SCALE;
export const MAP_WIDTH = TERRAIN_WIDTH * TERRAIN_TILE_SPAN;
export const MAP_HEIGHT = TERRAIN_HEIGHT * TERRAIN_TILE_SPAN;
export const COASTAL_SHELF = 230 * TERRAIN_SCALE;
export const MAP_BOUNDS = Object.freeze({minU: 0, minV: 0, maxU: MAP_WIDTH, maxV: MAP_HEIGHT});
export const TILE_WIDTH = 64;
export const TILE_HEIGHT = 32;
export const TERRAIN_TILE_WIDTH = TILE_WIDTH * TERRAIN_TILE_SPAN;
export const TERRAIN_TILE_HEIGHT = TILE_HEIGHT * TERRAIN_TILE_SPAN;
export const CHUNK_SIZE = 16;
export const ATLAS_TILE_SIZE = 16;
export const MIN_ZOOM = .02 / MAP_SCALE;
export const MAX_ZOOM = 5;
export const DETAIL_THRESHOLD = .5;
export const TERRAIN_FADE_START = .20;
export const TERRAIN_FADE_END = .25;
export const COUNTRYSIDE_ZOOM = .44;
export const WORLD_SEED = 7829;

export const Biome = Object.freeze({
  DEEP_OCEAN: 0,
  SEA: 1,
  ESTUARY: 2,
  SALT_MARSH: 3,
  MARSH: 4,
  FEN: 5,
  GRASSLAND: 6,
  HAY_MEADOW: 7,
  OAK_WOODLAND: 8,
  BEECH_WOODLAND: 9,
  ROYAL_FOREST: 10,
  CHALK_DOWNS: 11,
  GORSE_HEATH: 12,
  HEATHER_MOOR: 13,
  BLANKET_BOG: 14,
  MOUNTAIN: 15,
  CRAG: 16,
  LIMESTONE_PAVEMENT: 17,
  FRESHWATER: 18,
  PINEWOOD: 19,
  UPLAND_BIRCH: 20,
  MONTANE_GRASS: 21,
  WET_WOODLAND: 22,
});

export const WOODLAND_BIOMES = new Set([
  Biome.OAK_WOODLAND, Biome.BEECH_WOODLAND, Biome.ROYAL_FOREST, Biome.PINEWOOD, Biome.UPLAND_BIRCH, Biome.WET_WOODLAND,
]);

const palette = (color, accent, sprite) => Object.freeze({
  color: Object.freeze(color), accent, sprite,
});

export const BIOME_PALETTES = Object.freeze({
  [Biome.DEEP_OCEAN]: palette([46, 91, 104], "#7197a3", "current"),
  [Biome.SEA]: palette([79, 130, 134], "#a5c4bb", "wave"),
  [Biome.ESTUARY]: palette([105, 151, 149], "#c1c09b", "tide"),
  [Biome.SALT_MARSH]: palette([123, 141, 102], "#c2b68d", "salt"),
  [Biome.MARSH]: palette([105, 127, 84], "#aeb47a", "reed"),
  [Biome.FEN]: palette([94, 116, 82], "#b5ba85", "sedge"),
  [Biome.GRASSLAND]: palette([143, 157, 101], "#bec294", "grass"),
  [Biome.HAY_MEADOW]: palette([169, 175, 112], "#efd3a1", "flower"),
  [Biome.OAK_WOODLAND]: palette([83, 120, 75], "#729463", "oak"),
  [Biome.BEECH_WOODLAND]: palette([101, 133, 84], "#a1aa70", "beech"),
  [Biome.ROYAL_FOREST]: palette([70, 104, 73], "#71906e", "wood"),
  [Biome.CHALK_DOWNS]: palette([176, 176, 128], "#e2d8b3", "chalk"),
  [Biome.GORSE_HEATH]: palette([143, 135, 82], "#dfba63", "gorse"),
  [Biome.HEATHER_MOOR]: palette([133, 111, 126], "#c294ae", "heather"),
  [Biome.BLANKET_BOG]: palette([104, 108, 108], "#b7a68a", "bog"),
  [Biome.MOUNTAIN]: palette([144, 142, 132], "#d1c5b1", "ridge"),
  [Biome.CRAG]: palette([119, 128, 125], "#c3c5b8", "crag"),
  [Biome.LIMESTONE_PAVEMENT]: palette([171, 170, 151], "#e3dcca", "limestone"),
  [Biome.FRESHWATER]: palette([59, 106, 117], "#8cbac0", "lake"),
  [Biome.PINEWOOD]: palette([64, 102, 83], "#799684", "pine"),
  [Biome.UPLAND_BIRCH]: palette([119, 143, 91], "#b1bc83", "birch"),
  [Biome.WET_WOODLAND]: palette([74, 116, 96], "#8da982", "alder"),
  [Biome.MONTANE_GRASS]: palette([132, 137, 104], "#aaaf91", "montane"),
});
