import { DETAIL_THRESHOLD } from "../config.js";
import { hash, mix } from "../math.js";
import { BUILDINGS } from "../systems/BuildingManager.js";
import { isChild } from "../systems/Villagers.js";
import { unproject } from "../world/grid.js";
import { foliageDepth } from "./depth-foliage.js";
import { PEASANT_HEIGHT, paintWalker, peasantLOD } from "./peasant-art.js";

function itinerary(p, village) {
  const visit = roles => village.sites.filter(b => roles.includes(BUILDINGS[b.type].role));
  const pick = choices => choices[p.id % choices.length];
  const market = pick(visit(["Trade","Logistics"]));
  const stores = pick(visit(["Storage"]));
  const church = pick(visit(["Worship"]));
  const work = p.work ?? p.school;
  const stops = [p.home,work,stores,market,p.home,work,church].filter(Boolean);
  return stops.length ? stops : village.sites;
}

export function createVillagerRenderer(pixi, layer, findPath) {
  const figures = new Map(), textures = new Map();
  let lastTick = null;
  function texture(p, frame, lod, action) {
    const female = p.gender === "Female", colour = p.key % 6;
    const key = [female,colour,frame,lod,action].join("/");
    if (!textures.has(key)) textures.set(key,pixi.Texture.from(paintWalker(female,colour,frame,lod,action),true));
    return textures.get(key);
  }

  function nextLeg(state,p,village) {
    const stops = itinerary(p,village);
    if (!village.sites.includes(state.at)) state.at = stops[0];
    state.path = [];
    if (!state.at) return;
    for (let i = 0; i < stops.length; i++) {
      const to = stops[++state.index % stops.length];
      if (to === state.at) continue;
      const path = findPath(state.at,to);
      if (path.length < 2) continue;
      state.path = path;
      state.to = to;
      return;
    }
    state.to = state.at;
    state.path = findPath(state.at,state.at);
  }

  function move(p,village,days,zoom,reduced,tick) {
    let state = figures.get(p);
    if (!state) {
      const sprite = layer.addChild(new pixi.Sprite());
      sprite.anchor.set(.5, .92);
      state = {sprite,stride:0};
      figures.set(p,state);
    }
    const {sprite} = state, task = p.farmTask;
    if (task) {
      sprite.visible = true;
      sprite.position.set(...task.position);
      state.left = task.left;
      state.onFarm = true;
      state.path = null;
      state.stride = tick*5+p.id;
    } else walk(state,p,village,days);
    if (!sprite.visible) return;
    sprite.zIndex = foliageDepth(sprite.x,sprite.y,village.sites);
    const height = PEASANT_HEIGHT * (isChild(p) ? .74 : 1);
    const lod = peasantLOD(height * zoom);
    const frame = reduced || (!task && state.resting) || lod < 2 ? 0 : Math.floor(state.stride*4) % 8;
    sprite.texture = texture(p,frame,lod,lod >= 2 ? task?.action : null);
    sprite.alpha = Math.min(1, (zoom - DETAIL_THRESHOLD) * 2);
    const scale = height / sprite.texture.height;
    sprite.scale.set(state.left ? -scale : scale,scale);
  }

  function walk(state,p,village,days) {
    // When a row or delivery was the last job, walk back from the field
    // before resuming ordinary errands.
    if (state.onFarm && p.work) {
      state.path = findPath(unproject(state.sprite.x,state.sprite.y),p.work);
      state.to = p.work;
      state.distance = state.index = 0;
    }
    state.onFarm = false;
    if (!state.path) {
      const stops = itinerary(p,village);
      const index = Math.floor(hash(p.key,5)*stops.length);
      state.index = index;
      state.at = stops[index];
      nextLeg(state,p,village);
      state.distance = hash(p.key,6)*Math.max(0,state.path.length-1);
    }
    const {sprite} = state;
    const travel = days*(4+hash(p.key,7)*1.5);
    state.distance += travel;
    state.stride += travel;
    // A short pause at the entrance separates successive errands.
    if (!state.path.length || state.distance >= state.path.length) {
      state.distance = 0;
      state.at = state.to;
      nextLeg(state,p,village);
    }
    const path = state.path;
    sprite.visible = !!path.length;
    if (!sprite.visible) return;
    const i = Math.floor(state.distance);
    const [x,y] = path[i], [tx,ty] = path[i+1] ?? path[i];
    const t = state.distance-i;
    sprite.position.set(mix(x,tx,t),mix(y,ty,t));
    state.resting = !path[i+1];
    if (tx !== x) state.left = tx < x;
  }

  function clear() {
    for (const {sprite} of figures.values()) sprite.destroy();
    figures.clear();
    lastTick = null;
  }
  function update(population, camera, tick, moved) {
    if (camera.zoom <= DETAIL_THRESHOLD) {
      if (!figures.size) return false;
      clear();
      return true;
    }
    if (!moved && tick === lastTick) return false;
    const days = lastTick === null ? 0 : Math.min(1,tick-lastTick);
    lastTick = tick;
    const [u,v] = unproject(camera.x,camera.y);
    const visible = new Set();
    for (const village of population.villages) {
      if (Math.hypot(u-village.u,v-village.v) > 18 + (camera.width+camera.height)/camera.zoom/32) continue;
      for (const p of village.residents) {
        visible.add(p);
        move(p,village,days,camera.zoom,camera.reducedMotion,tick);
      }
    }
    let changed = !!visible.size;
    for (const [p,{sprite}] of figures) if (!visible.has(p)) {
      sprite.destroy();
      figures.delete(p);
      changed = true;
    }
    return changed;
  }
  function pick(camera,x,y) {
    let closest = null, best = 1;
    for (const [p,{sprite}] of figures) {
      if (!sprite.visible || sprite.alpha < .2) continue;
      const [sx,sy] = camera.screenAt(sprite.x,sprite.y);
      const h = sprite.height*camera.zoom;
      const score = ((sx-x)/Math.max(7,h*.26))**2 + ((sy-y-h*.45)/Math.max(9,h*.55))**2;
      if (score < best) { best = score; closest = p; }
    }
    return closest;
  }
  return {update,pick,clear};
}
