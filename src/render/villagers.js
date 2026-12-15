import { DETAIL_THRESHOLD } from "../config.js";
import { hash, mix } from "../math.js";
import { BUILDINGS, entranceSegment } from "../systems/BuildingManager.js";
import { hasInterior, walkPath } from "../systems/Footpaths.js";
import { gardenPhase } from "../systems/Gardens.js";
import { isChild } from "../systems/Villagers.js";
import { fieldCells } from "../systems/field-shape.js";
import { PLACEMENT_CELL_SIZE as CELL, project, unproject } from "../world/grid.js";
import { foliageDepth } from "./depth-foliage.js";
import { PEASANT_HEIGHT, paintWalker, peasantLOD } from "./peasant-art.js";

// Placement cells per day for villagers running errands, before road
// speed-ups. Halved from 4 to 5.5 so figures stroll rather than hurry.
const ERRAND_SPEED = 2, ERRAND_SPREAD = .75;

// Game days spent indoors after arriving somewhere with an interior, as a
// [shortest, longest] range. People without a field or building task now
// spend most of their time inside, so streets carry a few passers-by
// instead of the whole village. Outdoor stops (stalls, pastures, the
// settlers' camp) still have no stay.
const STAY = {
  home: [20, 40],
  church: [10, 20],
  work: [6, 12],
  other: [3, 6],
};
// Share of villagers who begin the session indoors rather than on the street.
const START_INDOORS = .7;
// When a house has a garden and it is not winter, this share of home stays
// is spent out in the garden instead, for this fraction of the stay.
const GARDEN_VISITS = .5, GARDEN_TIME = .5;

function stayDays(p, site, seed) {
  if (!hasInterior(site)) return 0;
  const def = BUILDINGS[site.type];
  // Ambient town walkers have no home of their own; any dwelling will do.
  const home = site === p.home || (p.home === undefined && def?.beds);
  const [lo, hi] = home ? STAY.home
    : def?.role === "Worship" ? STAY.church
      : site === (p.work ?? p.school) ? STAY.work : STAY.other;
  return mix(lo, hi, hash(p.key, seed, 91));
}

// A spot among the beds to work at, as a grid position footpaths accept.
function gardenSpot(garden, p, seed) {
  const cells = fieldCells(garden);
  if (!cells.length) return null;
  const [u, v] = cells[Math.floor(hash(p.key, seed, 97) * cells.length)];
  return [u + CELL / 2, v + CELL / 2];
}

function itinerary(p, village) {
  if (village.npc) return village.sites;
  const visit = roles => village.sites.filter(b => roles.includes(BUILDINGS[b.type].role));
  const pick = choices => choices[p.id % choices.length];
  const market = pick(visit(["Trade","Logistics"]));
  const stores = pick(visit(["Storage"]));
  const church = pick(visit(["Worship"]));
  const work = p.work ?? p.school;
  // Settlers without a home camp on the founding square and wander across it.
  const [camp, wander] = !p.home && village.yard ? village.yard(p) ?? [] : [];
  const stops = [p.home ?? camp,work,stores,market,p.home ?? wander,work,church].filter(Boolean);
  return stops.length ? stops : village.sites;
}

// The last path point is the entrance edge. Cross the gravel apron to the
// recessed wall while retaining the pedestrian's depth in front of it.
function crossApron(sprite,site,fraction) {
  if (!hasInterior(site) || fraction <= 0) return;
  const {a,b,mid} = entranceSegment(site);
  const centre = [(site.u0+site.u1)/2,(site.v0+site.v1)/2];
  // Fraction along the facing wall and setback from the edge of the lot.
  let along = .5, inset = .15;
  if (site.type === "brew-house") { along = .61; inset = .08; }
  if (site.type === "farmhouse") { along = .37; inset = .30; }
  if (site.type.startsWith("hovel-2x2")) {
    along = site.appearanceSeed?.variant%2 ? .56 : .44;
    inset = .10;
  }
  const [dx,dy] = project(...mid.map((x,i)=>
    (centre[i]-x)*2*inset + (b[i]-a[i])*(along-.5)));
  sprite.x += dx*fraction;
  sprite.y += dy*fraction;
}

export function createVillagerRenderer(pixi, layer, findPath) {
  const figures = new Map(), textures = new Map();
  let lastTick = null, revision = findPath.revision;
  function texture(p, frame, lod, action) {
    const female = p.female ?? (p.gender === "Female"), colour = p.key % 6;
    const key = [female,colour,frame,lod,action].join("/");
    if (!textures.has(key)) textures.set(key,pixi.Texture.from(paintWalker(female,colour,frame,lod,action),true));
    return textures.get(key);
  }

  function nextLeg(state,p,village) {
    const stops = itinerary(p,village);
    // A demolished destination leaves the pedestrian at its former entrance.
    if (state.at && !Array.isArray(state.at) && !village.sites.includes(state.at))
      state.at = unproject(...entranceSegment(state.at).mid);
    state.path = [];
    if (!state.at) return;
    if (village.npc) state.index = Math.floor(hash(p.key,++state.visits,83)*stops.length);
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
    const key = village.npc ? p.key : p;
    let state = figures.get(key);
    if (!state) {
      const sprite = layer.addChild(new pixi.Sprite());
      sprite.anchor.set(.5, .92);
      state = {sprite,stride:0,visits:0,stays:0,stay:0,gardening:0,outdoors:false,spot:null};
      if (village.npc) state.walker = p;
      figures.set(key,state);
    }
    const {sprite} = state, task = p.buildTask ?? p.farmTask;
    if (task) {
      state.inside = task.unloading ? task.bin : null;
      sprite.visible = !state.inside;
      sprite.position.set(...task.position);
      state.left = task.left;
      state.onJob = true;
      state.stay = state.gardening = 0;
      state.outdoors = false;
      state.path = null;
      state.blocked = false;
      // On the way to (or from) the job the legs follow the distance
      // walked, as they do on errands, so the slower pace does not leave
      // them pedalling. Work actions keep their steady rhythm.
      const walking = !task.action || task.action === "Carrying";
      state.stride = walking ? (task.travel ?? 0)+(task.approach ?? 0)+p.id : tick*5+p.id;
    } else {
      walk(state,p,village,days,tick);
      // Dispatch from the current step, including visits indoors.
      if (!village.npc) p.walkPosition = sprite.visible ? unproject(sprite.x,sprite.y) : state.to;
    }
    if (!sprite.visible) return;
    sprite.zIndex = foliageDepth(sprite.x,sprite.y,village.sites);
    if (task?.spot?.front && task.action)
      sprite.zIndex = Math.max(sprite.zIndex,(task.site.u1+task.site.v1)*100+.001);
    if (!state.outdoors && (!task || !task.action || task.action === "Carrying")) {
      const distance = task ? task.travel : state.distance;
      const remaining = (task ? task.path : state.path).length-1-distance;
      if (distance < 1) crossApron(sprite,task ? task.from : state.at,1-distance);
      if (remaining < 1 && (!task || task.action === "Carrying"))
        crossApron(sprite,task ? task.bin : state.to,1-remaining);
    }
    const height = PEASANT_HEIGHT * ((p.small ?? isChild(p)) ? .74 : 1);
    const lod = peasantLOD(height * zoom);
    const frame = reduced || (!task && state.resting) || lod < 2 ? 0 : Math.floor(state.stride*4) % 8;
    sprite.texture = texture(p,frame,lod,lod >= 2 ? task?.action : null);
    sprite.alpha = Math.min(1, (zoom - DETAIL_THRESHOLD) * 2);
    const scale = height / sprite.texture.height;
    sprite.scale.set(state.left ? -scale : scale,scale);
  }

  function walk(state,p,village,days,tick) {
    const {sprite} = state;
    // Walk back from the last field or construction site to resume errands.
    if (state.onJob) {
      state.at = state.inside ?? unproject(state.sprite.x,state.sprite.y);
      state.to = p.work ?? p.home ?? village.sites[0];
      state.path = state.to ? findPath(state.at,state.to) : [];
      state.distance = state.index = 0;
    }
    state.onJob = false;
    state.inside = null;
    if (!state.path) {
      const stops = itinerary(p,village);
      const index = Math.floor(hash(p.key,5)*stops.length);
      state.index = index;
      state.at = stops[index];
      nextLeg(state,p,village);
      // Most people start indoors part-way through a stay; the rest are
      // already somewhere along their route.
      const stay = hash(p.key,8) < START_INDOORS ? stayDays(p,state.at,0)*hash(p.key,9) : 0;
      state.stay = stay;
      state.outdoors = false;
      state.distance = stay > 0 ? 0 : hash(p.key,6)*Math.max(0,state.path.length-1);
    }
    // Staying put: indoors out of sight, or standing in the garden. Then set
    // off on a freshly checked route in case roads or buildings changed.
    if (state.stay > 0) {
      state.stay -= days;
      if (state.stay > 0) {
        state.resting = true;
        sprite.visible = state.outdoors && !!state.spot;
        if (sprite.visible) sprite.position.set(...state.spot);
        return;
      }
      state.stay = 0;
      state.outdoors = false;
      state.distance = 0;
      const path = state.to && state.to !== state.at ? findPath(state.at,state.to) : [];
      if (path.length >= 2) state.path = path;
      else nextLeg(state,p,village);
    } else if (revision !== findPath.revision && state.path.length) {
      const path = findPath.repair(state.path,state.distance,state.at,state.to);
      state.blocked = !path;
      if (path) state.path = path;
    }
    const travel = state.blocked ? 0 : days*(ERRAND_SPEED+hash(p.key,7)*ERRAND_SPREAD);
    const step = walkPath(state.path,state.distance,travel,findPath.speedAt);
    state.stride += step.distance-state.distance;
    state.distance = step.distance+step.remaining;
    // On arrival, go inside for a stay before planning the next errand.
    if (!state.path.length || state.distance >= state.path.length) {
      const arrived = state.to, end = state.path.at(-1);
      state.distance = 0;
      state.at = state.to;
      // Out at the garden beds: stand and work there for the stay.
      if (state.gardening > 0) {
        state.stay = state.gardening;
        state.gardening = 0;
        state.outdoors = true;
        state.spot = end ?? null;
        nextLeg(state,p,village);
        state.resting = true;
        sprite.visible = !!state.spot;
        if (sprite.visible) sprite.position.set(...state.spot);
        return;
      }
      const stay = arrived ? stayDays(p,arrived,++state.stays) : 0;
      // Some spells at home are spent tending the garden instead.
      const garden = arrived && arrived === p.home ? arrived.garden : null;
      if (garden && tick !== undefined && gardenPhase(tick) !== "Dormant" && hash(p.key,state.stays,95) < GARDEN_VISITS) {
        const spot = gardenSpot(garden,p,state.stays);
        const path = spot ? findPath(arrived,spot) : [];
        if (path.length >= 2) {
          state.path = path;
          state.to = spot;
          state.gardening = stay*GARDEN_TIME;
          state.stay = 0;
        } else {
          nextLeg(state,p,village);
          state.stay = stay;
        }
      } else {
        nextLeg(state,p,village);
        state.stay = stay;
      }
      if (state.stay > 0) {
        state.outdoors = false;
        sprite.visible = false;
        state.resting = true;
        return;
      }
    }
    const path = state.path;
    state.resting = state.distance >= path.length-1;
    sprite.visible = !!path.length && !(state.resting && hasInterior(state.to));
    if (!sprite.visible) return;
    const i = Math.floor(state.distance);
    const [x,y] = path[i], [tx,ty] = path[i+1] ?? path[i];
    const t = state.distance-i;
    sprite.position.set(mix(x,tx,t),mix(y,ty,t));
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
    if (!moved && tick === lastTick && revision === findPath.revision) return false;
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
    // Ambient walkers exist only for visible towns. A stable key keeps
    // each sprite and its current journey intact when the map changes.
    for (const town of population.npcTowns) {
      if (town.sites.length<2 || Math.hypot(u-town.u,v-town.v)>8+(camera.width+camera.height)/camera.zoom/32) continue;
      for (let i=0;i<town.sites.length;i++) {
        const key = town.seed*1000+i;
        const walker = figures.get(key)?.walker ?? {key,female:hash(key,1)<.5,small:hash(key,2)<.22};
        visible.add(key);
        move(walker,town,days,camera.zoom,camera.reducedMotion,tick);
      }
    }
    revision = findPath.revision;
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
    for (const [p,{sprite,walker}] of figures) {
      if (walker || !sprite.visible || sprite.alpha < .2) continue;
      const [sx,sy] = camera.screenAt(sprite.x,sprite.y);
      const h = sprite.height*camera.zoom;
      const score = ((sx-x)/Math.max(7,h*.26))**2 + ((sy-y-h*.45)/Math.max(9,h*.55))**2;
      if (score < best) { best = score; closest = p; }
    }
    return closest;
  }
  return {update,pick,clear};
}
