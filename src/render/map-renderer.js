import { buildingLOD } from "../systems/BuildingRenderer.js";
import { Road, makeRoadNetwork } from "../world/roads.js";
import { ChunkManager } from "../ChunkManager.js";
import { ATLAS_TILE_SIZE, MAP_WIDTH, MAP_HEIGHT, TILE_HEIGHT, TILE_WIDTH } from "../config.js";
import { unproject } from "../world/grid.js";
import { makeShoreline } from "../world/shoreline.js";
import { makeAmbientMotion } from "./ambient-motion.js";
import { makeSeasonalAtlas } from "./seasonal.js";
import { makeAtlasCanvas } from "./atlas.js";

export async function createMapRenderer(map, terrain, fieldManager, buildingManager, roadManager) {
  const pixi = globalThis.PIXI ?? await import("../../vendor/pixi.min.mjs");
  const app = new pixi.Application();
  await app.init({
    preference: ["webgl", "canvas"],
    autoStart: false,
    antialias: false,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    failIfMajorPerformanceCaveat: true,
    background: 0x345f6d,
  });

  const world = new pixi.Container();
  app.stage.addChild(world);
  map.appendChild(app.canvas);
  app.canvas.setAttribute("aria-hidden", "true");

  const shoreline = makeShoreline(terrain);
  const roads = makeRoadNetwork(terrain);
  const atlas = new pixi.Container();
  const atlasSprite = new pixi.Sprite(pixi.Texture.from(makeAtlasCanvas(terrain, shoreline, []), true));
  atlasSprite.width = MAP_WIDTH * ATLAS_TILE_SIZE;
  atlasSprite.height = MAP_HEIGHT * ATLAS_TILE_SIZE;
  atlas.addChild(atlasSprite);
  const xScale = TILE_WIDTH / (2 * ATLAS_TILE_SIZE);
  const yScale = TILE_HEIGHT / (2 * ATLAS_TILE_SIZE);
  atlas.setFromMatrix(new pixi.Matrix(xScale, yScale, -xScale, yScale));
  world.addChild(atlas);
  const chunks = new ChunkManager(pixi, world, terrain, shoreline, roads, fieldManager, buildingManager, roadManager);
  const atlasRoads = world.addChildAt(new pixi.Graphics(),1);
  function drawAtlasRoads() {
    atlasRoads.clear();
    for (const [surface,color,width] of [
      [Road.MUD,0x806247,12],[Road.GRAVEL,0xaf9368,16],[Road.STONE,0xd0bd96,22],
    ]) {
      for (const section of roadManager.sections) {
        if (section.road.surface!==surface) continue;
        atlasRoads.moveTo(...section.points[0]);
        for (const point of section.points.slice(1)) atlasRoads.lineTo(...point);
      }
      atlasRoads.stroke({color,width,alpha:.8});
    }
  }
  drawAtlasRoads();
  roadManager.addEventListener("roadplaced",drawAtlasRoads);
  roadManager.addEventListener("roaddemolished",drawAtlasRoads);
  const matrix = new pixi.Matrix();
  const motion = makeAmbientMotion(map, chunks, shoreline);
  const atlasSeasons = new Map();
  let atlasOrder = "";

  function drawAtlasSeasons(recipe) {
    for (const {style} of recipe) {
      if (atlasSeasons.has(style)) continue;
      const sprite = new pixi.Sprite(pixi.Texture.from(makeSeasonalAtlas(terrain, style), true));
      sprite.width = atlasSprite.width;
      sprite.height = atlasSprite.height;
      atlas.addChild(sprite);
      atlasSeasons.set(style, sprite);
    }
    const order = recipe.map(({style}) => style).join("/");
    if (order !== atlasOrder) {
      for (const {style} of recipe) atlas.setChildIndex(atlasSeasons.get(style), atlas.children.length - 1);
      atlasOrder = order;
    }
    for (const [style, sprite] of atlasSeasons) {
      sprite.alpha = recipe.find(entry => entry.style === style)?.alpha ?? 0;
      sprite.visible = sprite.alpha > 0;
    }
  }

  function animateBuildings(camera, now) {
    return buildingLOD(camera.zoom) === 0 && !camera.reducedMotion && !document.hidden
      && chunks.structures.animate(now);
  }

  return {
    roads,
    get fieldLod() { return chunks.fieldRenderer.lod; },
    buildingOverlayChanged: placement => chunks.structures.changed(placement),
    buildingAt(x, y) {
      return chunks.structures.pick(x, y, ...unproject(x, y));
    },
    updateFields(camera, recipe, opacity) {
      return chunks.updateFields(camera, recipe, opacity);
    },
    resize(width, height) {
      app.renderer.resize(width, height);
      motion.resize(width, height);
    },
    animate(camera, now, active) {
      motion.draw(camera, now, active);
      if (animateBuildings(camera, now)) app.render();
    },
    draw(camera, detailOpacity, animate, recipe, placement, now) {
      const [a, b, c, d] = camera.projection;
      const [x, y] = camera.screenAt(0, 0);
      matrix.set(a * camera.zoom, b * camera.zoom, c * camera.zoom, d * camera.zoom, x, y);
      world.setFromMatrix(matrix);
      const result = chunks.draw(camera, detailOpacity, recipe);
      atlasRoads.alpha = 1 - detailOpacity;
      atlasRoads.visible = detailOpacity < 1;
      atlas.visible = detailOpacity < 1 || result.basePending;
      if (atlas.visible) drawAtlasSeasons(recipe);
      const snow = recipe.find(({style}) => style === "winter")?.alpha ?? 0;
      map.dataset.fieldLod = String(chunks.fieldRenderer.lod);
      map.dataset.buildingLod = String(chunks.structures.draw(camera, snow, placement));
      animateBuildings(camera, now);
      app.render();
      if (animate) motion.refresh(camera);
      return result;
    },
  };
}
