import { fieldCorners, fieldGrowthPercent } from "./FieldManager.js";
import { makeFieldSurface } from "../render/field-detail.js";
import { project, terrainDetailTier } from "../world/grid.js";

const SOIL_COLORS = {
  Plowed: 0x644638,
  Sown: 0x8b9d54,
  Growing: 0x466941,
  Ripe: 0xbc964a,
  Stubble: 0xb4a078,
};
const CLOSE_SOIL = {Plowed: 0x5c4033, Sown: 0x64583a, Growing: 0x505638, Ripe: 0x887044, Stubble: 0x9c835d};

function blend(from, to, alpha) {
  let color = 0;
  for (const shift of [16,8,0]) {
    const start = (from >> shift) & 255, end = (to >> shift) & 255;
    color |= Math.round(start + (end-start)*alpha) << shift;
  }
  return color;
}

function buildView(pixi, field, lod, frost, autumn, season, terrain, waterways, growth, wind) {
  let base = (lod === 0 ? CLOSE_SOIL : SOIL_COLORS)[field.stage] ?? SOIL_COLORS.Plowed;
  if (autumn && field.stage !== "Growing" && field.stage !== "Sown") base = blend(base,0xb19b72,.24);
  if (frost && lod === 0) base = blend(base,0xe5edf1,.18);
  const highlight = field.stage === "Ripe" && field.crop === "flax" ? 0x969ec1 : blend(base,0xd7ba7a,.64);
  const soil = [base,highlight,blend(base,0x2e271b,.50)].map(color => "#"+color.toString(16).padStart(6,"0"));
  const surface = makeFieldSurface(field,frost,soil,terrain,waterways,season,lod,growth,wind);
  const sprite = new pixi.Sprite(pixi.Texture.from(surface.canvas,true));
  sprite.position.set(surface.left,surface.top);
  sprite.width = surface.width;
  sprite.height = surface.height;
  sprite.hedgerow = surface.plants;
  sprite.crops = surface.crops;
  sprite.cropBounds = fieldCorners(field);
  return sprite;
}

function release(view) {
  view.destroy({texture:true,textureSource:true});
}

export function createFieldRenderer(pixi, world, manager, terrain, waterways) {
  const layer = world.addChild(new pixi.Container());
  const plots = new Map();
  let lod = 2;

  manager.addEventListener("footprintchange",({detail: field}) => {
    if (manager.fields.includes(field)) return;
    const entry = plots.get(field.id);
    if (!entry) return;
    for (const {view} of entry.views.values()) release(view);
    plots.delete(field.id);
  });

  return {
    get lod() { return lod; },
    motionPlants() { return layer.children.flatMap(view => view.hedgerow ?? []); },
    motionCropFields() { return layer.children.filter(view => view.crops.length); },
    update(camera, recipe, _chunkLod, opacity) {
      // Match the house renderer's zoom hysteresis, independent of chunk fading.
      lod = 2 - terrainDetailTier(camera.zoom, 2 - lod);
      layer.alpha = opacity;
      const [left,top,right,bottom] = camera.bounds();
      const frost = recipe.some(({style,alpha})=>style==="winter" && alpha>=.30);
      const autumn = recipe.some(({style,alpha})=>style==="autumn" && alpha>=.30);
      const season = frost ? "winter" : [...recipe].reverse().find(({alpha})=>alpha>.55)?.style;
      const wanted = new Set();
      let changed = false;
      for (const field of opacity > 0 ? manager.fields : []) {
        const [west] = project(field.u0,field.v1);
        const [east] = project(field.u1,field.v0);
        const [,north] = project(field.u0,field.v0);
        const [,south] = project(field.u1,field.v1);
        if (east+19<left || west-14>right || south+7<top || north-25>bottom) continue;
        wanted.add(field.id);
        const growth = lod === 0 ? Math.floor(fieldGrowthPercent(field,manager.tick)/10)/10 : 0;
        const wind = lod === 0 && camera.zoom >= 3 && !camera.reducedMotion;
        const key = [field.crop,field.stage,frost,autumn,lod === 0 ? season : null,growth,wind].join("/");
        const entry = plots.get(field.id) ?? {views:new Map(), shown:null};
        plots.delete(field.id);
        plots.set(field.id,entry);
        let cached = entry.views.get(lod);
        if (cached?.key !== key) {
          if (cached) {
            if (entry.shown === cached.view) entry.shown = null;
            release(cached.view);
          }
          cached = {key,view:buildView(pixi,field,lod,frost,autumn,season,terrain,waterways,growth,wind)};
          entry.views.set(lod,cached);
        }
        if (entry.shown === cached.view) continue;
        if (entry.shown) layer.removeChild(entry.shown);
        layer.addChild(cached.view);
        entry.shown = cached.view;
        changed = true;
      }
      for (const [id,entry] of plots) {
        if (wanted.has(id)) continue;
        if (entry.shown) {
          layer.removeChild(entry.shown);
          entry.shown = null;
          changed = true;
        }
        if (plots.size <= wanted.size+12) continue;
        for (const {view} of entry.views.values()) release(view);
        plots.delete(id);
      }
      return changed;
    },
  };
}
