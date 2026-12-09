import { PLACEMENT_CELL_SIZE, project } from "../world/grid.js";
import { fieldCorners } from "./FieldManager.js";
import { buildingBounds, makeBuildingSurface, makeScenerySurface, sceneryBounds } from "../render/building-art.js";
function intersects([l,t,r,b], [left,top,right,bottom]) {
  return r >= left && l <= right && b >= top && t <= bottom;
}
export function buildingLOD(zoom) {
  return zoom > 1.1 ? 0 : zoom >= .45 ? 1 : 2;
}

function drawEffects({active, wheel, light, ink, effects, phase}, seconds) {
  if (wheel) {
    wheel.clear().circle(0,0,4.5).fill({color:0x5f4831}).stroke({color:0xb69a6a,width:.65});
    for (let i=0; i<8; i++) {
      const angle = i*Math.PI/4 + seconds*1.75;
      const x = Math.cos(angle), y = Math.sin(angle);
      wheel.moveTo(0,0).lineTo(x*4.25,y*4.25).stroke({color:0xc4a16b,width:.52});
      wheel.moveTo(x*3.25,y*3.25).lineTo(x*4.75,y*4.75).stroke({color:0x8e6d45,width:1.1});
    }
    wheel.circle(0,0,.72).fill({color:0xdbc192});
  }

  ink.clear();
  if (effects.smoke) {
    const [x,y] = effects.smoke;
    for (let i=2; i>=0; i--) {
      const p = (seconds*.39 + (phase+i)/3) % 1;
      ink.circle(x+p*p*10, y-p*15, .7+p*2.6).fill({color:0xd5d4c8,alpha:.24*(1-p)});
    }
  }
  if (light) {
    light.alpha = .82 + Math.sin(seconds*13 + phase*7)*.14;
    const [x,y] = effects.forge;
    const spark = (seconds*.8 + phase)%1;
    ink.circle(x+spark*1.7,y-spark*3.8,.3).fill({color:0xffc46e,alpha:(1-spark)*.8});
  }
  active.last = seconds;
}

export function createBuildingRenderer(pixi, world, manager, settlements) {
  const selection = new pixi.Graphics();
  const layer = new pixi.Container({sortableChildren: true});
  const preview = new pixi.Container();
  const outline = new pixi.Graphics();
  preview.addChild(outline);
  world.addChild(selection, layer, preview);
  const entries = new Map();
  const textures = new Map();
  const sites = settlements.sites.map((site, i) => ({site, key: i, bounds: sceneryBounds(site)}));
  let ghost = null;
  let ghostKey = "";
  let previousPlacement = null;
  let dirty = true;

  manager.addEventListener("selection", () => { dirty = true; });
  manager.addEventListener("footprintchange", () => { dirty = true; });

  function add(asset, parent) {
    const {surface, texture} = asset;
    const sprite = new pixi.Sprite(texture);
    sprite.position.set(surface.left, surface.top);
    sprite.width = surface.width;
    sprite.height = surface.height;
    parent.addChild(sprite);
    asset.users++;
    return sprite;
  }

  function cached(key, draw) {
    let asset = textures.get(key);
    if (!asset) {
      const surface = draw();
      asset = {surface, texture: pixi.Texture.from(surface.canvas,true), users:0};
    }
    textures.delete(key);
    textures.set(key,asset);
    return asset;
  }

  function discard(sprite, asset) {
    sprite.destroy();
    asset.users--;
  }

  function remove(entry) {
    entry.asset.users--;
    if (entry.snow) entry.snow.asset.users--;
    entry.group.destroy({children:true});
  }

  function buildingAsset(site, lod, frozen) {
    const {type, rotation, waterEdge, u0, v0, u1, v1} = site;
    const local = {type, rotation, waterEdge, u0:0, v0:0, u1:u1-u0, v1:v1-v0};
    return cached([type, rotation, waterEdge, local.u1, local.v1, lod, frozen].join("/"),
      () => makeBuildingSurface(local, frozen, lod));
  }

  function addEffects(group, effects, phase) {
    if (!effects.smoke && !effects.forge && !effects.wheel) return null;
    const ink = new pixi.Graphics();
    const wheel = effects.wheel ? new pixi.Graphics() : null;
    const light = effects.forge ? new pixi.Graphics() : null;
    if (wheel) {
      wheel.position.set(...effects.wheel);
      wheel.rotation = effects.wheelLean;
      wheel.scale.x = .74;
      if (effects.wheelBehind) group.addChildAt(wheel,0);
      else group.addChild(wheel);
    }
    if (light) {
      light.circle(...effects.forge,3.2).fill({color:0xf46926,alpha:.22});
      light.ellipse(...effects.forge,2.1,1.28).fill({color:0xff842c,alpha:.88});
      light.ellipse(...effects.forge,1.0,.64).fill({color:0xffdb8b});
      group.addChild(light);
    }
    group.addChild(ink);
    return {active:{last:-Infinity}, wheel, light, ink, effects, phase};
  }

  function sync(site, snow, lod, sceneryKey) {
    const scenery = sceneryKey !== undefined;
    const assetFor = frozen => scenery
      ? cached("town/"+[sceneryKey,lod,frozen].join("/"),() => makeScenerySurface(site,frozen,lod))
      : buildingAsset(site,lod,frozen);
    let entry = entries.get(site);
    if (entry?.lod !== lod) {
      if (entry) remove(entry);
      const asset = assetFor(false);
      const group = new pixi.Container();
      group.zIndex = scenery ? (site.y + site.size * .58) / 16 * 100 : (site.u1 + site.v1) * 100;
      if (!scenery) group.position.set(...project(site.u0,site.v0));
      layer.addChild(group);
      entry = {asset, group, sprite:add(asset,group), lod, scenery};
      entries.set(site,entry);
    }
    if (snow > 0) {
      if (!entry.snow) {
        const asset = assetFor(true);
        const sprite = add(asset,entry.group);
        if (entry.effect) entry.group.setChildIndex(sprite,entry.group.getChildIndex(entry.sprite)+1);
        entry.snow = {asset,sprite};
      }
      entry.snow.sprite.alpha = snow;
    } else if (entry.snow) {
      discard(entry.snow.sprite,entry.snow.asset);
      entry.snow = null;
    }
    if (!scenery && lod === 0 && entry.effect === undefined) {
      entry.effect = addEffects(entry.group,entry.asset.surface.effects,(site.id*.618)%1);
      if (entry.effect) drawEffects(entry.effect,0);
    }
  }

  function drawFootprint(graphic, rect, color, fillAlpha, width) {
    graphic.clear();
    if (!rect) return;
    graphic.poly(fieldCorners(rect).flat()).fill({color, alpha: fillAlpha})
      .stroke({color, width, alpha: .95});
  }

  function drawPreviewGrid(rect, color, zoom) {
    if (!rect || zoom < 1.5) return;
    for (let u = rect.u0 + PLACEMENT_CELL_SIZE; u < rect.u1; u += PLACEMENT_CELL_SIZE) {
      outline.moveTo(...project(u, rect.v0)).lineTo(...project(u, rect.v1));
    }
    for (let v = rect.v0 + PLACEMENT_CELL_SIZE; v < rect.v1; v += PLACEMENT_CELL_SIZE) {
      outline.moveTo(...project(rect.u0, v)).lineTo(...project(rect.u1, v));
    }
    outline.stroke({color, width: 1 / zoom, alpha: .35});
  }

  return {
    changed(placement) {
      const changed = dirty || previousPlacement !== placement;
      dirty = false;
      previousPlacement = placement;
      return changed;
    },

    draw(camera, snow, placement) {
      const lod = buildingLOD(camera.zoom);
      const bounds = camera.bounds();
      const visible = new Set();
      if (lod !== 2) {
        for (const {site, key, bounds: area} of sites) {
          if (!intersects(area, bounds)) continue;
          visible.add(site);
          sync(site, snow, lod, key);
        }
        for (const building of manager.buildings) {
          if (!intersects(buildingBounds(building), bounds)) continue;
          visible.add(building);
          sync(building, snow, lod);
        }
      }
      for (const [site, entry] of entries) {
        if (visible.has(site)) continue;
        remove(entry);
        entries.delete(site);
      }

      drawFootprint(selection, visible.has(manager.selected) ? manager.selected : null, 0xffd263, .15, 2 / camera.zoom);
      const frozen = snow > .60;
      const rect = lod !== 2 ? placement?.rect : null;
      const key = rect ? [placement.type, placement.rotation, placement.waterEdge, lod, frozen].join("/") : "";
      if (ghostKey !== key) {
        if (ghost) discard(ghost.sprite,ghost.asset);
        ghostKey = key;
        ghost = null;
        if (rect) {
          const asset = buildingAsset({...rect, ...placement},lod,frozen);
          ghost = {asset, sprite:add(asset,preview)};
        }
      }
      if (ghost) {
        const [x,y] = project(rect.u0,rect.v0);
        const {left,top} = ghost.asset.surface;
        ghost.sprite.position.set(x+left,y+top);
        ghost.sprite.alpha = .66;
        ghost.sprite.tint = placement.reason ? 0xff9e92 : 0xb3f0b3;
      }
      for (const [key, asset] of textures) {
        if (textures.size <= 192) break;
        if (asset.users > 0) continue;
        textures.delete(key);
        asset.texture.destroy(true);
      }
      const color = placement?.reason ? 0xff7669 : 0xace182;
      drawFootprint(outline, rect, color, .32, 2 / camera.zoom);
      drawPreviewGrid(rect, color, camera.zoom);
      return lod;
    },

    animate(now) {
      if (!entries.size) return false;
      const seconds = now/1000;
      let updated = 0;
      for (const {effect} of entries.values()) {
        if (!effect || seconds-effect.active.last < 1/30) continue;
        drawEffects(effect,seconds);
        if (++updated >= 72) break;
      }
      return updated > 0;
    },

    pick(x, y, u, v) {
      const frontFirst = [...entries].sort(([,a], [,b]) => b.group.zIndex - a.group.zIndex || layer.getChildIndex(b.group) - layer.getChildIndex(a.group));
      for (const [site, {scenery, asset:{surface}, group}] of frontFirst) {
        const px = Math.floor((x - group.x - surface.left) * surface.resolution);
        const py = Math.floor((y - group.y - surface.top) * surface.resolution);
        if (px < 0 || py < 0 || px >= surface.canvas.width || py >= surface.canvas.height) continue;
        if (surface.context.getImageData(px, py, 1, 1).data[3] >= 175) return scenery ? null : site;
      }
      const building = manager.buildingAt(u, v);
      return entries.has(building) ? building : null;
    },
  };
}
