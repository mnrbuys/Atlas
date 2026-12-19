import { createFieldRenderer } from "./systems/FieldRenderer.js";
import { CHUNK_SIZE, TERRAIN_FADE_END } from "./config.js";
import { makeCellRoadPainter as makeRoadPainter } from "./render/road-cell-painter.js";
import { ChunkLayer } from "./render/chunk-layer.js";
import { makeChunkSurface } from "./render/chunk-surface.js";
import { makePlacementObstacles } from "./render/cropland.js";
import { makeGrassPainter } from "./render/grass-cover.js";
import { makeGroundPainter } from "./render/ground.js";
import { makeFootpaths } from "./systems/Footpaths.js";
import { createVillagerRenderer } from "./render/villagers.js";
import { paintShoreDetails } from "./render/shore-detail.js";
import { makeVegetationPainter } from "./render/vegetation.js";
import { makeDepthFoliage } from "./render/depth-foliage.js";
import { buildingBounds } from "./render/building-art.js";
import { paintSpringFlowers } from "./render/seasonal.js";
import { fieldCorners } from "./systems/FieldManager.js";
import { edgeDistance, fieldContains, fieldPoly } from "./systems/field-shape.js";
import { createBuildingRenderer } from "./systems/BuildingRenderer.js";
import { SHORE_UNITS } from "./world/water-material.js";
import { PLACEMENT_CELL_SIZE, project, terrainDetailTier, unproject, visibleChunks } from "./world/grid.js";
const STYLES = [
  { size: CHUNK_SIZE, resolution: .55, step: 7, cache: 16 },
  { size: CHUNK_SIZE, resolution: .91, step: 4, cache: 12 },
  { size: CHUNK_SIZE / 2, resolution: 2.55, step: 1.76, cache: 9 },
];
const atlasChunkKey = key => key + "/atlas";

function chunksFor(bounds, size, showRoads) {
  const chunks = visibleChunks(bounds, size);
  if (showRoads) return chunks;
  return new Map([...chunks].map(([key, [u, v]]) => [atlasChunkKey(key), [u, v, false]]));
}

function centerFirst(chunks, camera, chunkSize) {
  const [u, v] = unproject(camera.x, camera.y);
  const distance = ([, [x, y]]) => ((x + .5) * chunkSize - u) ** 2 + ((y + .5) * chunkSize - v) ** 2;
  return new Map([...chunks].sort((a, b) => distance(a) - distance(b)));
}
function fieldGroundBounds({u0,v0,u1,v1}) {
  return [project(u0,v1)[0]-2,project(u0,v0)[1]-2,project(u1,v0)[0]+2,project(u1,v1)[1]+2];
}
export class ChunkManager {
  #tier = 0;
  constructor(pixi, world, terrain, shoreline, roads, fieldManager, buildingManager, roadManager, waterways, rapids) {
    const paintGround = makeGroundPainter(terrain, shoreline, waterways);
    this.waterways = waterways;
    this.rapids = rapids;
    const coast = {};
    // Roads can span a flowing channel, but not a lake or open coast.
    const landAt = (x,y) => {
      const index = terrain.index(...unproject(x,y).map(Math.floor));
      return Boolean(terrain.land[index] && !terrain.estuary[index] && !terrain.lake[index]
        && (terrain.coast[index] > 24 || shoreline.sampleWorld(x, y, coast).distance >= 0)
        && ((!terrain.pond[index] && terrain.lakeDistance[index] > 25) || shoreline.freshwaterWorld(x, y) >= 0));
    };
    const roadLayer = makeRoadPainter(roads, waterways, landAt);
    this.bridgeAt = roadLayer.bridgeAt;
    this.fieldManager = fieldManager;
    this.buildingManager = buildingManager;
    const landObstacles = makePlacementObstacles(terrain, waterways, roadLayer);
    roadManager.configure({prepare:roadLayer.prepare, pick:roadLayer.pick, existing:roadLayer.existing, waterways, landAt, obstacle(u,v,size) {
      const cell = {u0:u,v0:v,u1:u+size,v1:v+size};
      // Diagonal buildings block only the cells they cover, like shaped plots.
      if (buildingManager.overlaps(cell))
        return "Route around existing buildings.";
      // Shaped plots block only the cells they cover, so roads can pass a cut corner.
      if (fieldManager.overlapsRect(cell))
        return "Route around designated fields and pastures.";
      return "";
    }});
    buildingManager.setObstacles(landObstacles, ({u0, v0, u1, v1}) => {
      const edgePoints = [];
      for (let u = u0; u <= u1; u += PLACEMENT_CELL_SIZE) edgePoints.push([u, v0, 0], [u, v1, 2]);
      for (let v = v0; v <= v1; v += PLACEMENT_CELL_SIZE) edgePoints.push([u1, v, 1], [u0, v, 3]);
      const sample = {};
      let closest = null;
      for (const [u, v, edge] of edgePoints) {
        const [x, y] = project(u, v);
        waterways.sampleSurface(x, y, sample);
        const range = sample.channel ? 7 : sample.fresh ? 6 : .24 * SHORE_UNITS;
        if (sample.edge > range || (closest && sample.edge >= closest.distance)) continue;
        const kind = sample.channel ? "river" : sample.fresh ? "lake" : sample.tide > .65 ? "estuary" : "sea";
        closest = {kind, edge, distance: sample.edge};
      }
      return closest;
    });
    fieldManager.setObstacles(landObstacles);
    const cleared = (x, y) => {
      if (!fieldManager.fields.length && !buildingManager.buildings.length) return false;
      const [u, v] = unproject(x, y);
      const plot = fieldManager.fieldAt(u, v);
      return Boolean((plot && !plot.pastureType) || buildingManager.buildingAt(u, v));
    };
    this.grassCleared = (x, y, margin = 0) => cleared(x, y)
      || roadLayer.distance(x, y, margin + 6) <= margin + 3;
    const paintGrass = makeGrassPainter(terrain, shoreline, waterways);
    // Footprints whose surroundings are trampled to bare earth. Open sites
    // (pastures, ponds) and works standing in water are left out.
    const UNWORN = new Set(["cow-pasture", "sheep-pasture", "horse-pasture", "fish-pond", "timber-quay", "wooden-jetty"]);
    const wornSites = ([l, t, r, b]) => buildingManager.buildings.flatMap(site => {
      if (UNWORN.has(site.type)) return [];
      const [bl, bt, br, bb] = buildingBounds(site);
      if (bl > r + 48 || br < l - 48 || bt > b + 48 || bb < t - 48) return [];
      return [{u0: site.u0, v0: site.v0, u1: site.u1, v1: site.v1}];
    });
    const paintVegetation = makeVegetationPainter(terrain, waterways, shoreline, roadLayer);
    const build = (parent, season) => STYLES.map(({size, resolution, step, cache}, tier) =>
      new ChunkLayer(pixi, parent, (u, v, showRoads = true) => {
        const surface = makeChunkSurface(u, v, resolution, size);
        const {context, bounds} = surface;
        const worn = wornSites(bounds);
        paintGround(context, bounds, step, season, tier === 2, worn);
        const grass = tier === 2 && season !== "winter" ? paintGrass(context, bounds, season, this.grassCleared, worn) : [];
        if (season === "spring") paintSpringFlowers(context, bounds, terrain, waterways, tier, cleared);
        if (showRoads) roadLayer.paint(context, bounds, false, tier);
        rapids.paint(context, bounds, tier);
        waterways.paint(context, bounds, tier, grass, this.grassCleared);
        paintShoreDetails(context, bounds, shoreline, waterways, tier, grass, this.grassCleared);
        if (showRoads) roadLayer.paint(context, bounds, true, tier);
        const nearChunk = ([l,t,r,b]) => l <= bounds[2]+65 && r >= bounds[0]-65 && t <= bounds[3]+65 && b >= bounds[1]-65;
        const fields = fieldManager.fields.flatMap(field => {
          const box = fieldGroundBounds(field);
          return nearChunk(box) ? [{field,box,poly:fieldPoly(field)}] : [];
        });
        const nearby = [...buildingManager.buildings.map(buildingBounds).filter(nearChunk), ...fields.map(({box}) => box)];
        const clearWoody = fields.length ? (u,v,x,crown,clearance,shrub,size) => {
          const large = !shrub || size > 5;
          const [cu,cv] = unproject(x,crown);
          const reach = Math.hypot(...unproject(clearance,0));
          const verge = PLACEMENT_CELL_SIZE * 1.5;
          return fields.some(({field,poly}) => {
            if (field.pastureType && fieldContains(field,u,v)) return true;
            if (!large) return false;
            const near = (a,b,radius) => a >= field.u0-radius && a <= field.u1+radius
              && b >= field.v0-radius && b <= field.v1+radius;
            return (near(u,v,verge) && edgeDistance(poly,u,v) <= verge)
              || (near(cu,cv,reach) && (fieldContains(field,cu,cv) || edgeDistance(poly,cu,cv) <= reach));
          });
        } : null;
        const defer = ({x,y,size}) => nearby.some(([l,t,r,b]) =>
          x+size*.5>=l && x-size*.5<=r && y+size*.12>=t && y-size<=b);
        const plants = paintVegetation(context, bounds, tier, grass, season, cleared, defer, clearWoody, showRoads);
        const owns = ({x, y}) => {
          const [tx, ty] = unproject(x, y);
          return Math.floor(tx / size) === u && Math.floor(ty / size) === v;
        };
        // Keep overlap candidates from neighbouring chunks; the depth layer deduplicates them.
        surface.plants = plants.filter(plant => plant.depthSorted || (tier === 2 && owns(plant)));
        if (tier === 2) surface.grass = grass.filter(owns);
        return surface;
      }, season ? Math.min(cache, 4) : cache));
    this.layers = build(world);
    this.seasonParent = new pixi.Container();
    world.addChild(this.seasonParent);
    this.fieldRenderer = createFieldRenderer(pixi, world, fieldManager, terrain, waterways);
    const structureWorld = world.addChild(new pixi.Container());
    this.structures = createBuildingRenderer(pixi, structureWorld, buildingManager);
    // BuildingRenderer creates selection, depth-sorted objects, then placement preview.
    this.drawDepthFoliage = makeDepthFoliage(pixi, structureWorld.children[1]);
    const paths = makeFootpaths(buildingManager, roadManager, roadLayer, waterways, landAt);
    fieldManager.path = paths;
    this.villagers = createVillagerRenderer(pixi, structureWorld.children[1], paths, this.fieldRenderer.walkerDepth);
    this.seasons = new Map();
    this.seasonOrder = "";
    this.seasonLayerFor = style => {
      if (!this.seasons.has(style)) {
        const parent = new pixi.Container();
        this.seasonParent.addChild(parent);
        this.seasons.set(style, {parent, layers: build(parent, style)});
      }
      return this.seasons.get(style);
    };
    this.motionStyle = "";
    this.fieldTerrainDirty = false;
    const invalidate = corners => {
      const xs = corners.map(([x]) => x);
      const ys = corners.map(([, y]) => y);
      const margin = 96;
      const bounds = [Math.min(...xs) - margin, Math.min(...ys) - margin,
        Math.max(...xs) + margin, Math.max(...ys) + margin];
      const variants = [this.layers, ...[...this.seasons.values()].map(entry => entry.layers)];
      for (const [tier, {size}] of STYLES.entries()) {
        const keys = [...visibleChunks(bounds, size).keys()];
        const variantsToClear = [...keys, ...keys.map(atlasChunkKey)];
        for (const layers of variants) layers[tier].invalidate(variantsToClear);
      }
      this.fieldTerrainDirty = true;
    };
    const invalidateFootprint = ({detail}) => invalidate(fieldCorners(detail));
    fieldManager.addEventListener("footprintchange", invalidateFootprint);
    buildingManager.addEventListener("footprintchange", invalidateFootprint);
    roadManager.addEventListener("roadplaced", ({detail:{prepared}}) => {
      roadLayer.add(prepared);
      rapids.invalidateBridges();
      fieldManager.setObstacles(landObstacles);
      invalidate(prepared.points);
    });
    roadManager.addEventListener("roaddemolished", ({detail:section}) => {
      roadLayer.remove(section);
      rapids.invalidateBridges();
      const index=roads.indexOf(section.road);
      if (index>=0) roads.splice(index,1);
      fieldManager.setObstacles(landObstacles);
      invalidate(section.points);
    });
  }
  updateFields(camera, recipe, opacity) {
    const terrainChanged = this.fieldTerrainDirty;
    this.fieldTerrainDirty = false;
    return this.fieldRenderer.update(camera, recipe, 2 - terrainDetailTier(camera.zoom, this.#tier), opacity) || terrainChanged;
  }
  motionData(key) {
    const base = this.layers[2].active;
    const season = this.seasons.get(this.motionStyle)?.layers[2].active;
    return [...base].flatMap(([id, sprite]) => (season?.get(id) ?? sprite)[key] ?? []);
  }
  motionPlants() {return this.motionData("plants").filter(plant => !plant.depthSorted);}
  motionGrass() {return this.motionData("grass");}
  drawSeasons(wanted, tier, opacity, recipe, fallbackKey) {
    const active = opacity > 0 ? recipe : [];
    for (const {style} of active) this.seasonLayerFor(style);
    const order = active.map(({style}) => style).join("/");
    if (order !== this.seasonOrder) {
      for (const {style} of active) {
        const {parent} = this.seasons.get(style);
        this.seasonParent.setChildIndex(parent, this.seasonParent.children.length - 1);
      }
      this.seasonOrder = order;
    }
    let pending = false;
    this.motionStyle = "";
    for (const [style, {parent, layers}] of this.seasons) {
      const alpha = active.find(entry => entry.style === style)?.alpha ?? 0;
      parent.visible = alpha > 0;
      parent.alpha = alpha * opacity;
      for (let i = 0; i < layers.length; i++) {
        const show = alpha > 0 && i === tier;
        const count = layers[i].sync(show ? wanted : null, opacity < .45 ? 1 : 3, fallbackKey);
        if (show && count < wanted.size) pending = true;
      }
    }
    const dominant = [...active].reverse().find(entry => entry.alpha > .55);
    this.motionStyle = dominant?.style ?? "";
    return pending;
  }
  draw(camera, opacity, recipe = []) {
    if (opacity <= 0) {
      for (const layer of this.layers) layer.sync(null);
      this.drawSeasons(null, 0, 0, []);
      this.drawDepthFoliage(this.layers,-1,0,camera.bounds(),this.seasons,[],[]);
      return { count: 0, pending: false, tier: -1 };
    }
    const bounds = camera.bounds();
    const tier = terrainDetailTier(camera.zoom, this.#tier);
    this.#tier = tier;
    const size = STYLES[tier].size;
    const showRoads = camera.zoom >= TERRAIN_FADE_END;
    const fallbackKey = showRoads ? atlasChunkKey : undefined;
    const wanted = centerFirst(chunksFor(bounds, size, showRoads), camera, size);
    const layer = this.layers[tier];
    const count = layer.sync(wanted, tier === 2 ? 2 : 3, fallbackKey);
    const pending = count < wanted.size;
    layer.container.alpha = opacity;
    for (let index = 0; index < this.layers.length; index++) {
      if (index === tier) continue;
      const fallback = this.layers[index];
      fallback.sync(pending && index < tier ? chunksFor(bounds, STYLES[index].size, showRoads) : null, 0, fallbackKey);
      fallback.container.alpha = opacity;
    }
    const ready = pending ? new Map([...wanted].filter(([key]) => layer.active.has(key)
      || (fallbackKey && layer.active.has(fallbackKey(key))))) : wanted;
    const seasonalPending = this.drawSeasons(ready, tier, opacity, recipe, fallbackKey);
    this.drawDepthFoliage(this.layers,tier,opacity,bounds,this.seasons,recipe,this.buildingManager.buildings);
    return {count, pending: pending || seasonalPending, basePending: pending, tier};
  }
}
