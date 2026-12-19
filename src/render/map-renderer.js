import { buildingLOD } from "../systems/BuildingRenderer.js";
import { makeRoadNetwork } from "../world/roads.js";
import { ChunkManager } from "../ChunkManager.js";
import { ATLAS_TILE_SIZE, MAP_WIDTH, MAP_HEIGHT, TILE_HEIGHT, TILE_WIDTH } from "../config.js";
import { unproject } from "../world/grid.js";
import { makeShoreline } from "../world/shoreline.js";
import { makeWaterProbe } from "../world/navigable-water.js";
import { surveyRivers } from "../world/river-navigation.js";
import { makeRapids } from "./rapids.js";
import { riverNameAnchors } from "../world/river-names.js";
import { OPEN_WATER } from "../world/water-material.js";
import { places } from "../world/geography.js";
import { REALMS, buildRealmMap, makeRealmOverlay, realmBorders, realmIndexAt, realmAtPosition } from "../world/realms.js";
import { fieldCorners } from "../systems/FieldManager.js";
import { makeAmbientMotion } from "./ambient-motion.js";
import { makeSeasonalAtlas } from "./seasonal.js";
import { buildSubregions } from "../world/subregions.js";
import { makeRealmBorders } from "./realm-borders.js";
import { makeWaterways } from "./waterways.js";
import { makeAtlasCanvas } from "./atlas.js";
import { applyPaletteGrade } from "./palette-grade.js";

export async function createMapRenderer(map, terrain, fieldManager, buildingManager, roadManager) {
  const pixi = await import("../../vendor/pixi.min.mjs");
  let app = new pixi.Application();
  const options = {
    preference: ["webgl", "canvas"],
    autoStart: false,
    antialias: false,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    failIfMajorPerformanceCaveat: true,
    background: OPEN_WATER.reduce((rgb, channel) => (rgb << 8) | channel, 0),
  };
  try {
    await app.init(options);
  } catch (error) {
    console.warn("Switching to Canvas rendering.", error);
    app.renderer?.destroy();
    app = new pixi.Application();
    await app.init({...options, preference: "canvas"});
  }

  // Grade the surrounding ocean with the atlas so its edges disappear.
  const ocean = app.stage.addChild(new pixi.Sprite(pixi.Texture.WHITE));
  ocean.tint = options.background;
  ocean.width = app.screen.width;
  ocean.height = app.screen.height;
  const world = new pixi.Container();
  app.stage.addChild(world);
  map.appendChild(app.canvas);
  app.canvas.setAttribute("aria-hidden", "true");
  // Step 6: one colour grade over the atlas, ground, fields and buildings.
  // The filter area is in screen pixels. On the scaled world Pixi can clip
  // the entire island out of that area at overview zoom.
  applyPaletteGrade(pixi, app, app.stage);

  const shoreline = makeShoreline(terrain);
  const waterways = makeWaterways(terrain, shoreline);
  const riverNames = riverNameAnchors(terrain, waterways, shoreline);
  const survey = surveyRivers(terrain, waterways, riverNames);
  const rapids = makeRapids(survey.rapids, waterways);
  const roads = makeRoadNetwork(terrain, waterways);
  const atlas = new pixi.Container();
  const atlasSprite = new pixi.Sprite(pixi.Texture.from(makeAtlasCanvas(terrain, shoreline, rapids), true));
  atlasSprite.width = MAP_WIDTH * ATLAS_TILE_SIZE;
  atlasSprite.height = MAP_HEIGHT * ATLAS_TILE_SIZE;
  atlas.addChild(atlasSprite);
  const xScale = TILE_WIDTH / (2 * ATLAS_TILE_SIZE);
  const yScale = TILE_HEIGHT / (2 * ATLAS_TILE_SIZE);
  atlas.setFromMatrix(new pixi.Matrix(xScale, yScale, -xScale, yScale));
  world.addChild(atlas);
  const detail = world.addChild(new pixi.Container());
  const chunks = new ChunkManager(pixi, detail, terrain, shoreline, roads, fieldManager, buildingManager, roadManager, waterways, rapids);
  // Harbour works need to know where the water is navigable and how deep.
  buildingManager.setWaterProbe(makeWaterProbe(terrain, waterways));
  // The building renderer's container is the last thing ChunkManager adds.
  const structureLayer = detail.children.at(-1);

  // Realms: only the current realm keeps its full atlas colours.
  buildRealmMap(terrain, waterways, shoreline);
  let subregions;
  let currentSubregion = null;
  const home = places.find(place => place.id === "winchester");
  let currentRealm = Math.max(0, realmIndexAt(...unproject(home.x, home.y)));
  const overlays = new Map();
  let displayedRealm = -1;
  const realmSprite = new pixi.Sprite();
  realmSprite.width = atlasSprite.width;
  realmSprite.height = atlasSprite.height;
  atlas.addChild(realmSprite);
  function showRealm(index) {
    let texture = overlays.get(index);
    if (!texture) {
      texture = pixi.Texture.from(makeRealmOverlay(terrain, index), true);
      overlays.set(index, texture);
      if (overlays.size > 4) {
        const [oldest, old] = overlays.entries().next().value;
        if (oldest !== index) { overlays.delete(oldest); old.destroy(true); }
      }
    }
    realmSprite.texture = texture;
    realmSprite.width = atlasSprite.width;
    realmSprite.height = atlasSprite.height;
  }


  // In the atlas view, settlements collapse to faint inked outlines.
  const townOutlines = world.addChild(new pixi.Graphics());
  let outlineKey = "";
  function drawTownOutlines(zoom) {
    const width = 1.15 / zoom;
    const key = width.toFixed(1) + "/" + buildingManager.buildings.length;
    if (key === outlineKey) return;
    outlineKey = key;
    townOutlines.clear();
    for (const building of buildingManager.buildings)
      townOutlines.poly(fieldCorners(building).flat()).stroke({color: 0x3b3226, width: width * .7, alpha: .4});
  }

  const matrix = new pixi.Matrix();
  const motion = makeAmbientMotion(map, chunks);
  const borders = makeRealmBorders(map, realmBorders);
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
    atlas.setChildIndex(realmSprite, atlas.children.length - 1);
  }

  function animateBuildings(camera, now) {
    return buildingLOD(camera.zoom) === 0 && !camera.reducedMotion && !document.hidden
      && chunks.structures.animate(now);
  }

  return {
    roads,
    waterways,
    riverNames,
    navigationRoutes: survey.routes,
    async loadSubregions(data) {
      subregions = await buildSubregions(data, terrain, waterways, shoreline);
      borders.setSubregions(subregions.borders);
      return subregions.labels;
    },
    get subregion() { return currentSubregion; },
    subregionAt(x, y) { return subregions?.find(x, y); },
    drawBorders: borders.draw,
    get realm() { return REALMS[currentRealm]; },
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
      ocean.width = width;
      ocean.height = height;
      motion.resize(width, height);
    },
    villagers: chunks.villagers,
    animate(camera, now, active, villagersChanged, weather) {
      motion.draw(camera, now, active, weather);
      if (animateBuildings(camera, now) || villagersChanged) app.render();
    },
    draw(camera, detailOpacity, animate, recipe, placement, now, showSubregions) {
      const [a, b, c, d] = camera.projection;
      const [x, y] = camera.screenAt(0, 0);
      matrix.set(a * camera.zoom, b * camera.zoom, c * camera.zoom, d * camera.zoom, x, y);
      world.setFromMatrix(matrix);
      const here = realmAtPosition(camera.x, camera.y);
      if (here >= 0) currentRealm = here;
      currentSubregion = showSubregions && here >= 0 ? subregions?.find(camera.x, camera.y) : null;
      if (detailOpacity < 1 && displayedRealm !== currentRealm) {
        showRealm(currentRealm);
        displayedRealm = currentRealm;
      }
      const result = chunks.draw(camera, detailOpacity, recipe);
      atlas.visible = detailOpacity < 1 || result.basePending;
      if (detailOpacity < 1) drawAtlasSeasons(recipe);
      realmSprite.alpha = 1 - detailOpacity;
      structureLayer.alpha = detailOpacity;
      structureLayer.visible = detailOpacity > .01;
      townOutlines.alpha = 1 - detailOpacity;
      townOutlines.visible = detailOpacity < .99;
      if (townOutlines.visible) drawTownOutlines(camera.zoom);
      const snow = recipe.find(({style}) => style === "winter")?.alpha ?? 0;
      map.dataset.fieldLod = String(chunks.fieldRenderer.lod);
      map.dataset.buildingLod = String(chunks.structures.draw(camera, snow, placement));
      animateBuildings(camera, now);
      app.render();
      motion.refresh(camera, animate, result.tier);
      return result;
    },
  };
}
