import { fieldCorners, fieldGrowthPercent } from "./FieldManager.js";
import { buildings } from "./BuildingManager.js";
import { makeFieldSurface } from "../render/field-detail.js";
import { foliageDepth } from "../render/depth-foliage.js";
import { paintFoliage } from "../render/foliage-sprites.js";
import { isPasture, makePastureSurface, pastureGates, pastureRoadRevision } from "../render/pasture-art.js";
import { project, terrainDetailTier } from "../world/grid.js";

const SOIL_COLORS = {Plowed:0x644638,Sown:0x8b9d54,Growing:0x466941,Ripe:0xbc964a,Stubble:0xb4a078};
const CLOSE_SOIL = {Plowed:0x5c4033,Sown:0x64583a,Growing:0x505638,Ripe:0x887044,Stubble:0x9c835d};

function blend(from, to, alpha) {
  let color = 0;
  for (const shift of [16,8,0]) {
    const start = (from >> shift) & 255, end = (to >> shift) & 255;
    color |= Math.round(start + (end-start)*alpha) << shift;
  }
  return color;
}

// Hedged boundary with gates, the same one the pastures use, positioned at
// the plot's corner. `field` is in map coordinates.
function hedgeSurface(field, frost, lod, gates) {
  const {u0,v0,u1,v1,pastureType:type,poly}=field;
  const local={u0:0,v0:0,u1:u1-u0,v1:v1-v0,type,...(poly ? {poly:poly.map(([u,v])=>[u-u0,v-v0])} : {})};
  const surface=makePastureSurface(local,frost,lod,gates);
  const [x,y]=project(u0,v0);
  return {surface,x,y};
}
function spriteOf(pixi, surface, x=0, y=0) {
  const sprite = new pixi.Sprite(pixi.Texture.from(surface.canvas,true));
  sprite.position.set(surface.left+x,surface.top+y);
  sprite.width = surface.width;
  sprite.height = surface.height;
  return sprite;
}

function buildView(pixi, field, lod, frost, autumn, season, terrain, waterways, growth, wind, makeHedge, gates, pasture) {
  let sprite;
  if (pasture) {
    const {surface,x,y}=hedgeSurface(field,frost,lod,gates);
    sprite = spriteOf(pixi,surface,x,y);
    sprite.hedgerow = [];
  } else {
    let base = (lod === 0 ? CLOSE_SOIL : SOIL_COLORS)[field.stage] ?? SOIL_COLORS.Plowed;
    if (autumn && field.stage !== "Growing" && field.stage !== "Sown") base = blend(base,0xb19b72,.24);
    if (frost && lod === 0) base = blend(base,0xe5edf1,.18);
    const highlight = field.stage === "Ripe" && field.crop === "flax" ? 0x969ec1 : blend(base,0xd7ba7a,.64);
    const soil = [base,highlight,blend(base,0x2e271b,.50)].map(color => "#"+color.toString(16).padStart(6,"0"));
    const surface = makeFieldSurface(field,frost,soil,terrain,waterways,season,lod,growth,wind);
    sprite = spriteOf(pixi,surface);
    sprite.hedgerow = (surface.plants??[]).map(plant => ({plant,sprite:makeHedge(plant)}));
    sprite.crops = surface.crops;
    // Crop fields get the pastures' hedge and gates around their edge.
    const hedge=hedgeSurface(field,frost,lod,gates);
    sprite.border = spriteOf(pixi,hedge.surface,hedge.x,hedge.y);
  }
  sprite.cropBounds = fieldCorners(field);
  return sprite;
}

function detach(view) {
  view.parent?.removeChild(view);
  view.border?.parent?.removeChild(view.border);
  for (const {sprite} of view.hedgerow) sprite.parent?.removeChild(sprite);
}
function release(view) {
  detach(view);
  for (const {sprite} of view.hedgerow) sprite.destroy();
  view.border?.destroy({texture:true,textureSource:true});
  view.destroy({texture:true,textureSource:true});
}

export function createFieldRenderer(pixi, world, manager, terrain, waterways) {
  const layer = world.addChild(new pixi.Container({sortableChildren:true}));
  const plots = new Map(), textures = new Map(), gatePlans = new WeakMap();
  let lod = 2;
  function gatePlan(field) {
    let plan=gatePlans.get(field);
    if (plan?.revision!==pastureRoadRevision) {
      const gates=pastureGates(field);
      plan={revision:pastureRoadRevision,gates,key:gates.map(({edge,t})=>`${edge}:${t}`).join(',')};
      gatePlans.set(field,plan);
    }
    return plan;
  }
  function makeHedge({x,y,size,species,variant,season}) {
    const key = [species,variant,season].join("/");
    let texture = textures.get(key);
    if (!texture) {
      const canvas = document.createElement("canvas");
      canvas.width = 192; canvas.height = 208;
      const context = canvas.getContext("2d");
      context.scale(2,2);
      paintFoliage(context,{x:48,y:93,size:96,species,variant,season},true);
      texture = pixi.Texture.from(canvas,true);
      textures.set(key,texture);
    }
    const sprite = new pixi.Sprite(texture);
    sprite.position.set(x-size*.5,y-size*93/96);
    sprite.width = size; sprite.height = size*104/96;
    return sprite;
  }

  manager.addEventListener("footprintchange",({detail: field}) => {
    if (manager.fields.includes(field)) return;
    const entry = plots.get(field.id);
    if (!entry) return;
    for (const {view} of entry.views.values()) release(view);
    plots.delete(field.id);
  });

  return {
    get lod() { return lod; },
    motionPlants() { return []; },
    motionCropFields() { return layer.children.filter(view => view.crops?.length); },
    update(camera, recipe, _chunkLod, opacity) {
      lod = 2 - terrainDetailTier(camera.zoom, 2 - lod);
      layer.alpha = opacity;
      const depthLayer = world.children[world.getChildIndex(layer)+1]?.children[1] ?? layer;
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
        const pasture=isPasture(field.pastureType), plan=gatePlan(field);
        const growth = !pasture && lod === 0 ? Math.floor(fieldGrowthPercent(field,manager.tick)/10)/10 : 0;
        const wind = !pasture && lod === 0 && camera.zoom >= 3 && !camera.reducedMotion;
        const key = (pasture ? [field.pastureType,frost,plan.key] : [field.crop,field.stage,frost,autumn,lod === 0 ? season : null,growth,wind,plan.key]).join("/");
        const entry = plots.get(field.id) ?? {views:new Map(), shown:null};
        plots.delete(field.id);
        plots.set(field.id,entry);
        let cached = entry.views.get(lod);
        if (cached?.key !== key) {
          if (cached) {
            if (entry.shown === cached.view) entry.shown = null;
            release(cached.view);
          }
          cached = {key,view:buildView(pixi,field,lod,frost,autumn,season,terrain,waterways,growth,wind,makeHedge,plan.gates,pasture)};
          entry.views.set(lod,cached);
        }
        if (entry.shown !== cached.view) {
          if (entry.shown) detach(entry.shown);
          layer.addChild(cached.view);
          if (cached.view.border) layer.addChild(cached.view.border);
          entry.shown = cached.view;
          changed = true;
        }
        for (const {plant,sprite} of cached.view.hedgerow) {
          if (sprite.parent !== depthLayer) {depthLayer.addChild(sprite);changed = true;}
          const depth = foliageDepth(plant.x,plant.y,buildings);
          const alpha = depthLayer === layer ? 1 : opacity;
          if (sprite.zIndex !== depth || sprite.alpha !== alpha) changed = true;
          sprite.zIndex = depth;
          sprite.alpha = alpha;
        }
      }
      for (const [id,entry] of plots) {
        if (wanted.has(id)) continue;
        if (entry.shown) {
          detach(entry.shown);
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
