import { BIOME_PALETTES, Biome, WOODLAND_BIOMES } from "../config.js";
import { clamp, hash, mix, perlin } from "../math.js";
import { unproject } from "../world/grid.js";
import { ROAD_SURFACES } from "../world/roads.js";
import { path, polygon } from "./chunk-surface.js";
import { paintFoliage } from "./foliage-sprites.js";
import { paintDetailedRock } from "./rocks.js";
import { roadWidth } from "./roads.js";
import { reedClump } from "./shore-detail.js";

const HEATH = new Set([Biome.HEATHER_MOOR, Biome.GORSE_HEATH, Biome.BLANKET_BOG]);
const ROCK = new Set([Biome.CRAG, Biome.LIMESTONE_PAVEMENT, Biome.MOUNTAIN]);
const WET = new Set([Biome.ESTUARY, Biome.SALT_MARSH, Biome.MARSH, Biome.FEN]);

// Half the widest road surface. Road distances are measured to the
// centreline, so this turns them into distances from the road's edge.
const ROAD_HALF = Math.max(...Object.keys(ROAD_SURFACES).map(surface => roadWidth(surface) / 2));

// Trees may stand right beside a road and their crowns may overhang the
// verge. Only a trunk on the road, or a crown that would hide the road
// surface, clears a tree or shrub.
function blocksRoad(roads, x, y, crown, size, shrub) {
  const reach = size * (shrub ? .32 : .4);
  const radius = reach + ROAD_HALF + 4;
  if (roads.distance(x, y, radius) - ROAD_HALF < 1 + size * (shrub ? .1 : .05)) return true;
  return roads.distance(x, crown, radius) - ROAD_HALF < reach - Math.min(2.5, reach * .25);
}

export function treeSpecies(biome, elevation, banks, woodland, variation) {
  const high = elevation > 235;
  if (biome === Biome.WET_WOODLAND || ((banks < 19 || WET.has(biome)) && !high)) {
    return variation < .43 ? "alder" : variation < .79 ? "willow" : "birch";
  }
  if (biome === Biome.PINEWOOD) return variation < .68 ? "pine" : variation < .94 ? "birch" : "rowan";
  if (biome === Biome.UPLAND_BIRCH || high || HEATH.has(biome)) {
    return variation < .67 ? "birch" : variation < .94 ? "rowan" : "oak";
  }
  if (biome === Biome.BEECH_WOODLAND) return variation < .66 ? "beech" : variation < .9 ? "oak" : "birch";
  if (variation < .16 || (woodland < .43 && variation < .27)) return "birch";
  if (variation > .93) return "rowan";
  return "oak";
}

export function shrubSpecies(biome, banks, variation) {
  if (biome === Biome.BLANKET_BOG) return variation < .40 ? "bogMyrtle" : variation < .74 ? "heather" : "bilberry";
  if (biome === Biome.HEATHER_MOOR || biome === Biome.MONTANE_GRASS) {
    return variation < .61 ? "heather" : variation < .87 ? "bilberry" : "juniper";
  }
  if (biome === Biome.CHALK_DOWNS) {
    return variation < .57 ? "hawthorn" : variation < .86 ? "juniper" : "bramble";
  }
  if (biome === Biome.GORSE_HEATH) {
    return variation < .55 ? "gorse" : variation < .83 ? "hawthorn" : "juniper";
  }
  if (biome === Biome.PINEWOOD || biome === Biome.UPLAND_BIRCH) {
    return variation < .37 ? "bilberry" : variation < .68 ? "juniper" : "heather";
  }
  if (biome === Biome.WET_WOODLAND) return variation < .45 ? "bogMyrtle" : variation < .76 ? "bramble" : "hazel";
  if (WET.has(biome) || banks < 14) return variation < .58 ? "bogMyrtle" : "bramble";
  if (WOODLAND_BIOMES.has(biome)) return variation < .53 ? "hazel" : variation < .83 ? "bramble" : "hawthorn";
  return variation < .53 ? "hawthorn" : variation < .86 ? "bramble" : "hazel";
}

function scatterRock(context, x, y, biome, seed, variation, detail) {
  const variety = hash(seed, 2, 177);
  const width = ROCK.has(biome) ? 1.6 + variety ** 1.8 * (variation > .83 ? 10.1 : 6.4)
    : 1.9 + variety * 3.4;
  if (detail) {
    const composite = biome === Biome.LIMESTONE_PAVEMENT ? "limestone" : ROCK.has(biome) ? "slate" : "river";
    paintDetailedRock(context, x, y, width, seed, composite);
    if (ROCK.has(biome) && variation > .73) {
      paintDetailedRock(context, x - width * .80, y + width * .48, width * .46, seed + 99, composite);
    }
    return;
  }
  const height = width * (biome === Biome.CRAG ? .62 : .27);
  polygon(context, [[x - width, y + 1], [x - width * .48, y - height], [x + width * .37, y - height * .84],
    [x + width, y + 1.6], [x, y + height * .48]], "#7e8172");
  polygon(context, [[x - width, y + 1], [x - width * .48, y - height], [x + width * .37, y - height * .84],
    [x + width * .32, y + .25]], BIOME_PALETTES[biome].accent + "95");
}

function addScatter(context, x, y, biome, i, j, variation, banks, detail, moving) {
  if (ROCK.has(biome) || (detail && variation > .96 && banks < 23)) {
    scatterRock(context, x, y, biome, i * 1777 + j, variation, detail);
  } else if (detail && (WET.has(biome) || banks < 7)) {
    reedClump(context, x, y, i * 1949 + j, .67 + variation * .40, true, moving);
  } else if (WET.has(biome) || banks < 7) {
    context.lineWidth = .58;
    context.strokeStyle = "#989975b5";
    path(context, [[x - 1.9, y - 3.3], [x, y + .5], [x + 1.5, y - 4.1]]);
    context.stroke();
  } else if (!detail) {
    context.fillStyle = HEATH.has(biome) ? "#9d768e85" : variation > .81 ? "#c6c19478" : "#465a35a8";
    context.fillRect(x, y, 1.35, .8);
  }
}

export function castShadow(context, plant, detail) {
  const {x, y, size, shrub, species} = plant;
  const span = shrub ? .31 : species === "birch" || species === "pine" ? .63 : .48;
  context.beginPath();
  context.ellipse(x + size * (shrub ? .13 : .38), y + size * .095, size * span, size * (shrub ? .15 : .19), .23, 0, Math.PI * 2);
  context.fillStyle = detail ? "#202e2357" : "#202c1b48";
  context.fill();
  if (!detail) return;
  context.beginPath();
  context.ellipse(x + size * .12, y + size * .025, size * .26, size * .10, .21, 0, Math.PI * 2);
  context.fillStyle = "#27332342";
  context.fill();
  if (!shrub) {
    context.lineWidth = size * .043;
    context.strokeStyle = "#24312356";
    path(context, [[x, y], [x + size * .32, y + size * .075]]);
    context.stroke();
  }
}

// Step 3: trees in age classes, natural clumps with ragged edges, the odd
// standalone field tree, and denser undergrowth along woodland margins.
const VETERAN = new Set(["oak", "beech", "willow"]);

export function treeSize(species, r, woodland) {
  // Sapling, young, mature and (for long-lived broadleaves) veteran.
  let size = r < .14 ? 9 + r / .14 * 4
    : r < .45 ? 15 + (r - .14) / .31 * 7
      : r < .92 || !VETERAN.has(species) ? 24 + (Math.min(r, .92) - .45) / .47 * 10
        : 36 + (r - .92) / .08 * 8;
  if (woodland < .36 && r < .92) size *= .86;
  if (species === "birch" || species === "pine") size *= 1.06;
  if (species === "rowan") size *= .85;
  return size;
}

export function makeVegetationPainter(terrain, waterways, shoreline, roads) {
  const stepX = 10, stepY = 7.5;
  const cover = (u, v) => WOODLAND_BIOMES.has(terrain.biomeAt(u, v)) ? 1 : 0;
  function density(u, v) {
    const col = Math.floor(u), row = Math.floor(v), a = u - col, b = v - row;
    return mix(mix(cover(col, row), cover(col + 1, row), a),
      mix(cover(col, row + 1), cover(col + 1, row + 1), a), b);
  }
  return (context, [left, top, right, bottom], tier, moving, season, inField, deferFoliage, clearWoody, showRoads = true) => {
    const plants = [], detail = tier === 2, coast = {};
    // Margins widened so the larger veteran crowns are not clipped at chunk edges.
    for (let j = Math.floor((top - 30) / stepY); j <= Math.ceil((bottom + 52) / stepY); j++) {
      for (let i = Math.floor((left - 34) / stepX); i <= Math.ceil((right + 30) / stepX); i++) {
        const x = (i + (hash(i, j, 38) - .5) * 1.18) * stepX;
        const y = (j + (hash(i, j, 39) - .5) * 1.25) * stepY;
        if (inField?.(x, y)) continue;
        const [u, v] = unproject(x, y);
        const index = terrain.index(Math.floor(u), Math.floor(v));
        if (!terrain.land[index] || terrain.estuary[index] || terrain.lake[index]) continue;
        if (terrain.coast[index] < 27) {
          shoreline.sampleWorld(x, y, coast);
          if (coast.distance < coast.width + .10) continue;
        }
        const biome = terrain.biomeAt(Math.floor(u), Math.floor(v));
        const marker = hash(i, j, 40), banks = waterways.distance(x, y);
        if (banks < 3) continue;
        const woodland = density(u - .5, v - .5);
        const cluster = perlin(x / 54, y / 41, 18) * .44 + perlin(x / 155, y / 118, 51) * .41;
        // Small-scale clumping: copses and gaps instead of an even scatter.
        const clump = perlin(x / 26, y / 19, 93) * .3;
        const openWetland = biome === Biome.SALT_MARSH || biome === Biome.FEN;
        const riparian = banks < 20 && !WET.has(biome) ? .12 : 0;
        const exposure = ROCK.has(biome) || biome === Biome.MONTANE_GRASS || biome === Biome.BLANKET_BOG ? -.39
          : HEATH.has(biome) || openWetland ? -.16 : .035;
        const chance = clamp(woodland * .83 + cluster + clump + riparian + exposure,
          openWetland ? 0 : .007, openWetland ? .025 : .9);
        const variation = hash(i, j, 55);
        // A rare standalone tree out in open grassland.
        const lone = !ROCK.has(biome) && !HEATH.has(biome) && !openWetland && biome !== Biome.MONTANE_GRASS
          && woodland < .2 && hash(i, j, 57) < .011;
        const shrub = marker >= chance && !lone;
        // Woodland margins carry thicker scrub than open ground or deep wood.
        const edge = clamp(1 - Math.abs(woodland + cluster * .5 - .42) / .32, 0, 1);
        const scrubChance = (HEATH.has(biome) ? .25 : openWetland ? .04 : biome === Biome.MONTANE_GRASS ? .09
          : banks < 17 ? .17 : .11) + (openWetland ? 0 : edge * .14);
        if (!shrub || (!ROCK.has(biome) && marker < chance + scrubChance + Math.max(0, cluster) * .17)) {
          const species = shrub ? shrubSpecies(biome, banks, variation)
            : treeSpecies(biome, terrain.elevation[index], banks, woodland, variation);
          let size;
          if (shrub) {
            size = (7.1 + hash(i, j, 51) * 12) * (1 + edge * .18);
            if (species === "heather" || species === "bilberry" || species === "bogMyrtle") size *= .70;
            if (species === "juniper") size *= .85;
          } else {
            size = treeSize(species, lone ? .7 + hash(i, j, 51) * .3 : hash(i, j, 51), woodland);
          }
          const crown = y - size * (shrub ? .31 : .54), clearance = size * (shrub ? .37 : .52);
          if (clearWoody?.(u, v, x, crown, clearance, shrub, size)) continue;
          if (banks < 5 + clearance || waterways.distance(x, crown) < clearance + 2) continue;
          if (showRoads && blocksRoad(roads, x, y, crown, size, shrub)) continue;
          if (terrain.coast[index] < 28) {
            const coastBuffer = shrub ? .87 : 1.18;
            const overShore = [[x,y], [x,crown], [x-clearance,crown], [x+clearance,crown]].some(([px, py]) => {
              shoreline.sampleWorld(px, py, coast);
              return coast.distance < coastBuffer;
            });
            if (overShore) continue;
          }
          // Deep woodland canopies sit a shade darker than open-ground trees.
          const light = clamp(.48 + terrain.hillshade[index] * .72
            + (hash(i, j, 53) - .5) * .32 + perlin(x / 106, y / 76, 72) * .27
            - (shrub ? 0 : clamp(woodland - .5, 0, .5) * .25), 0, .999);
          plants.push({x, y, size, species, variant: Math.floor(light * 17), shrub, season});
        } else if (marker > .55 && x > left - 9 && x < right + 9 && y > top - 9 && y < bottom + 9) {
          if (showRoads && roads.distance(x, y, 10) < 7) continue;
          const talus = perlin(x / 26, y / 18, 701) * .28 + perlin(x / 87, y / 58, 702) * .35;
          if (detail && ROCK.has(biome) && marker < .68 - talus) continue;
          context.globalAlpha = clamp(1 + terrain.hillshade[index] * .68, .46, 1);
          addScatter(context, x, y, biome, i, j, marker, banks, detail, moving);
          context.globalAlpha = 1;
        }
      }
    }
    for (const plant of plants) castShadow(context, plant, detail);
    plants.sort((a, b) => a.y - b.y || a.x - b.x);
    for (const plant of plants) {
      plant.depthSorted = Boolean(deferFoliage?.(plant));
      if (!plant.depthSorted) paintFoliage(context, plant, detail);
    }
    return plants;
  };
}
