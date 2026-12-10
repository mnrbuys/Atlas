import { buildingLOD } from "../systems/BuildingRenderer.js";
import { Road, makeRoadNetwork } from "../world/roads.js";
import { ChunkManager } from "../ChunkManager.js";
import { ATLAS_TILE_SIZE, MAP_WIDTH, MAP_HEIGHT, TILE_HEIGHT, TILE_WIDTH } from "../config.js";
import { unproject } from "../world/grid.js";
import { makeShoreline } from "../world/shoreline.js";
import { places } from "../world/geography.js";
import { REALMS, buildRealmMap, makeRealmOverlay, realmIndexAt } from "../world/realms.js";
import { fieldCorners } from "../systems/FieldManager.js";
import { hash } from "../math.js";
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
  // The building renderer's container is the last thing ChunkManager adds.
  const structureLayer = world.children[world.children.length - 1];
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

  // Realms: only the current realm keeps its full atlas colours.
  buildRealmMap(terrain);
  const home = places.find(place => place.id === "winchester");
  let currentRealm = Math.max(0, realmIndexAt(...unproject(home.x, home.y)));
  const overlays = new Map();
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
  showRealm(currentRealm);

  // In the atlas view, settlements collapse to faint inked outlines.
  const townOutlines = world.addChild(new pixi.Graphics());
  let outlineKey = "";
  function drawTownOutlines(zoom) {
    const width = 1.15 / zoom;
    const key = width.toFixed(1) + "/" + buildingManager.buildings.length;
    if (key === outlineKey) return;
    outlineKey = key;
    townOutlines.clear();
    places.filter(place => !place.region && !place.viewpoint).forEach((place, n) => {
      const ring = Array.from({length: 14}, (_, k) => {
        const a = k / 14 * Math.PI * 2, r = .78 + hash(n, k, 91) * .38;
        return [place.x + Math.cos(a) * 205 * r, place.y + Math.sin(a) * 100 * r];
      });
      townOutlines.poly(ring.flat()).stroke({color: 0x3b3226, width, alpha: .5});
      for (let k = 0; k < 6; k++) {
        const x = place.x + (hash(n, k, 92) - .5) * 230, y = place.y + (hash(n, k, 93) - .5) * 110;
        townOutlines.rect(x - 14, y - 7, 28, 14).stroke({color: 0x3b3226, width: width * .8, alpha: .35});
      }
    });
    for (const building of buildingManager.buildings)
      townOutlines.poly(fieldCorners(building).flat()).stroke({color: 0x3b3226, width: width * .7, alpha: .4});
  }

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
    atlas.setChildIndex(realmSprite, atlas.children.length - 1);
  }

  function animateBuildings(camera, now) {
    return buildingLOD(camera.zoom) === 0 && !camera.reducedMotion && !document.hidden
      && chunks.structures.animate(now);
  }

  return {
    roads,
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
      const here = realmIndexAt(...unproject(camera.x, camera.y));
      if (here >= 0 && here !== currentRealm) { currentRealm = here; showRealm(here); }
      const result = chunks.draw(camera, detailOpacity, recipe);
      atlasRoads.alpha = 1 - detailOpacity;
      atlasRoads.visible = detailOpacity < 1;
      atlas.visible = detailOpacity < 1 || result.basePending;
      if (atlas.visible) drawAtlasSeasons(recipe);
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
      if (animate) motion.refresh(camera);
      return result;
    },
  };
}
