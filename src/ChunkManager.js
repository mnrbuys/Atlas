import { createFieldRenderer } from "./systems/FieldRenderer.js";
import { CHUNK_SIZE } from "./config.js";
import { makeRoadPainter } from "./render/roads.js";
import { ChunkLayer } from "./render/chunk-layer.js";
import { makeChunkSurface } from "./render/chunk-surface.js";
import { makePlacementObstacles, makeSiteObstacle } from "./render/cropland.js";
import { makeGrassPainter } from "./render/grass-cover.js";
import { makeGroundPainter } from "./render/ground.js";
import { makeLandUse } from "./render/land-use.js";
import { makeSettlements } from "./render/settlement.js";
import { paintShoreDetails } from "./render/shore-detail.js";
import { makeVegetationPainter } from "./render/vegetation.js";
import { paintSpringFlowers } from "./render/seasonal.js";

import { fieldCorners } from "./systems/FieldManager.js";
import { createBuildingRenderer } from "./systems/BuildingRenderer.js";
import { makeWaterways } from "./render/waterways.js";
import { PLACEMENT_CELL_SIZE, project, terrainDetailTier, unproject, visibleChunks } from "./world/grid.js";

const STYLES = [
  { size: CHUNK_SIZE, resolution: .55, step: 7, cache: 16 },
  { size: CHUNK_SIZE, resolution: .91, step: 4, cache: 12 },
  { size: CHUNK_SIZE / 2, resolution: 2.55, step: 1.76, cache: 9 },
];

function centerFirst(chunks, camera, chunkSize) {
  const [u, v] = unproject(camera.x, camera.y);
  const distance = ([, [x, y]]) => ((x + .5) * chunkSize - u) ** 2 + ((y + .5) * chunkSize - v) ** 2;
  return new Map([...chunks].sort((a, b) => distance(a) - distance(b)));
}

export class ChunkManager {
  #tier = 0;

  constructor(pixi, world, terrain, shoreline, roads, fieldManager, buildingManager, roadManager) {
    const waterways = makeWaterways(terrain, shoreline);
    const paintGround = makeGroundPainter(terrain, shoreline, waterways);
    this.waterways = waterways;
    const landAt = (x,y) => {
      const index = terrain.index(...unproject(x,y).map(Math.floor));
      return Boolean(terrain.land[index] && !terrain.estuary[index]);
    };
    const roadLayer = makeRoadPainter(roads, waterways, landAt);
    this.bridgeAt = roadLayer.bridgeAt;
    const settlements = makeSettlements(terrain, waterways, roadLayer);
    const landUse = makeLandUse(terrain, waterways, roadLayer, settlements);
    this.fieldManager = fieldManager;
    this.buildingManager = buildingManager;
    const sites = makeSiteObstacle(landUse, settlements);
    const landObstacles = makePlacementObstacles(terrain, shoreline, waterways, roadLayer, landUse, sites);
    roadManager.configure({prepare:roadLayer.prepare, pick:roadLayer.pick, existing:roadLayer.existing, waterways, landAt(x,y) {
      const index = terrain.index(...unproject(x,y).map(Math.floor));
      return landAt(x,y) && (terrain.coast[index] > 24 || shoreline.sampleWorld(x,y,{}).distance >= 0);
    }, obstacle(u,v,size) {
      const cell = {u0:u,v0:v,u1:u+size,v1:v+size};
      if (buildingManager.buildings.some(b=>b.u0<cell.u1 && b.u1>u && b.v0<cell.v1 && b.v1>v))
        return "Route around existing buildings.";
      if (fieldManager.fields.some(f=>f.u0<cell.u1 && f.u1>u && f.v0<cell.v1 && f.v1>v))
        return "Route around designated fields.";
      return sites(u,v,size);
    }});
    buildingManager.setObstacles(landObstacles, ({u0, v0, u1, v1}) => {
      const edgePoints = [];
      for (let u = u0; u <= u1; u += PLACEMENT_CELL_SIZE) edgePoints.push([u, v0, 0], [u, v1, 2]);
      for (let v = v0; v <= v1; v += PLACEMENT_CELL_SIZE) edgePoints.push([u1, v, 1], [u0, v, 3]);
      const coast = {};
      let river = null, coastal = null;
      for (const [u, v, edge] of edgePoints) {
        const [x, y] = project(u, v);
        const distance = waterways.distance(x, y);
        if (distance <= 7 && (!river || distance < river.distance)) river = {kind: "river", edge, distance};
        shoreline.sampleWorld(x, y, coast);
        if (coast.distance <= .24 && (!coastal || coast.distance < coastal.distance)) {
          coastal = {kind: coast.tide > .65 ? "estuary" : "sea", edge, distance: coast.distance};
        }
      }
      return river ?? coastal;
    });
    fieldManager.setObstacles(landObstacles);
    const cleared = (x, y) => {
      if (!fieldManager.fields.length && !buildingManager.buildings.length) return false;
      const [u, v] = unproject(x, y);
      return Boolean(fieldManager.fieldAt(u, v) || buildingManager.buildingAt(u, v));
    };
    const paintGrass = makeGrassPainter(terrain, shoreline, waterways, roadLayer, landUse, settlements);
    const paintVegetation = makeVegetationPainter(terrain, waterways, landUse, shoreline, roadLayer, settlements);

    const build = (parent, season) => STYLES.map(({size, resolution, step, cache}, tier) =>
      new ChunkLayer(pixi, parent, (u, v) => {
        const surface = makeChunkSurface(u, v, resolution, size);
        const {context, bounds} = surface;
        paintGround(context, bounds, step, season);
        const grass = tier === 2 && season !== "winter" ? paintGrass(context, bounds, season, cleared) : [];
        if (season === "spring") paintSpringFlowers(context, bounds, terrain, waterways, tier, cleared);
        landUse.paint(context, bounds, tier, season);
        roadLayer.paint(context, bounds, false, tier);
        waterways.paint(context, bounds, tier, grass, cleared);
        roadLayer.paint(context, bounds, true, tier);
        paintShoreDetails(context, bounds, shoreline, tier, grass, cleared);
        const plants = paintVegetation(context, bounds, tier, grass, season, cleared);
        if (tier === 2) {
          // Each plant has a single owning chunk, even where its crown overhangs the edge.
          const owns = ({x, y}) => {
            const [tx, ty] = unproject(x, y);
            return Math.floor(tx / size) === u && Math.floor(ty / size) === v;
          };
          surface.plants = plants.filter(owns);
          surface.grass = grass.filter(owns);
        }
        return surface;
      }, season ? Math.min(cache, 4) : cache));

    this.layers = build(world);
    this.seasonParent = new pixi.Container();
    world.addChild(this.seasonParent);
    this.fieldRenderer = createFieldRenderer(pixi, world, fieldManager, terrain, waterways);
    this.structures = createBuildingRenderer(pixi, world, buildingManager, settlements);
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
      // Nearby chunks can contain overhanging crowns or shadows from the altered footprint.
      const margin = 72;
      const bounds = [Math.min(...xs) - margin, Math.min(...ys) - margin,
        Math.max(...xs) + margin, Math.max(...ys) + margin];
      const variants = [this.layers, ...[...this.seasons.values()].map(entry => entry.layers)];
      for (const [tier, {size}] of STYLES.entries()) {
        const keys = visibleChunks(bounds, size);
        for (const layers of variants) layers[tier].invalidate(keys.keys());
      }
      this.fieldTerrainDirty = true;
    };
    const invalidateFootprint = ({detail}) => invalidate(fieldCorners(detail));
    fieldManager.addEventListener("footprintchange", invalidateFootprint);
    buildingManager.addEventListener("footprintchange", invalidateFootprint);
    roadManager.addEventListener("roadplaced", ({detail:{prepared}}) => {
      roadLayer.add(prepared);
      // Field terrain-obstacle results include the road surface.
      fieldManager.setObstacles(landObstacles);
      invalidate(prepared.points);
    });
    roadManager.addEventListener("roaddemolished", ({detail:section}) => {
      roadLayer.remove(section);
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

  motionPlants() {
    return this.motionData("plants");
  }

  motionGrass() {
    return this.motionData("grass");
  }

  drawSeasons(wanted, tier, opacity, recipe) {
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
        const count = layers[i].sync(show ? wanted : null, opacity < .45 ? 1 : 3);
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
      return { count: 0, pending: false, tier: -1 };
    }

    const bounds = camera.bounds();
    const tier = terrainDetailTier(camera.zoom, this.#tier);
    this.#tier = tier;
    const size = STYLES[tier].size;
    const wanted = centerFirst(visibleChunks(bounds, size), camera, size);
    const layer = this.layers[tier];
    const count = layer.sync(wanted, tier === 2 ? 2 : 3);
    const pending = count < wanted.size;
    layer.container.alpha = opacity;

    for (let index = 0; index < this.layers.length; index++) {
      if (index === tier) continue;
      const fallback = this.layers[index];
      // Reuse any lower-resolution coverage during a rebuild without baking extra tiles.
      fallback.sync(pending && index < tier ? visibleChunks(bounds, STYLES[index].size) : null, 0);
      fallback.container.alpha = opacity;
    }
    const ready = pending ? new Map([...wanted].filter(([key]) => layer.active.has(key))) : wanted;
    const seasonalPending = this.drawSeasons(ready, tier, opacity, recipe);
    return {count, pending: pending || seasonalPending, basePending: pending, tier};
  }
}
