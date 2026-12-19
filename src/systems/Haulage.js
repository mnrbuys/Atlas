import { unproject } from "../world/grid.js";
import { travel } from "./Footpaths.js";

// Workers fetch their own ingredients. A trip runs from the workplace to
// the nearest store, granary, barn or producing building that holds the
// item, then back. Stock stays in the source until the load is handed over,
// so an interrupted or saved trip never loses or duplicates goods.
// Recipe buildings fetch their recipe inputs; service buildings such as the
// tavern fetch the goods they keep on hand (`stocks`).
export const LOAD = 6;
const BUFFER_BATCHES = 2;
const STOREHOUSES = new Set(["small-storehouse", "storehouse"]);
const total = buffer => Object.values(buffer).reduce((sum, value) => sum + value, 0);

// Stores hold anything; any other building only gives up what it makes.
export function canSupply(site, item, defs) {
  const def = defs[site.type];
  if (!def || site.construction || site.npcTown || !site.inventory?.output) return false;
  return def.role === "Storage" || def.role === "Logistics" || Object.hasOwn(def.recipe?.outputs ?? {}, item);
}

export const wanted = def => def?.recipe?.inputs ?? def?.stocks ?? null;

const trips = (village, site) => village.workers(site).map(p => p.farmTask).filter(t => t?.haul && t.site === site);

// Ingredients this workplace is short of, scarcest first. Aim to keep two
// batches on hand without overfilling the input buffer.
export function shortfalls(site, recipe, capacity, inFlight = []) {
  const input = site.inventory.input;
  const room = capacity - total(input) - inFlight.reduce((n, t) => n + t.want, 0);
  const needs = [];
  for (const [item, amount] of Object.entries(recipe.inputs)) {
    const coming = inFlight.filter(t => t.item === item).reduce((n, t) => n + t.want, 0);
    const need = amount * BUFFER_BATCHES - (input[item] ?? 0) - coming;
    const want = Math.min(LOAD, need, room);
    if (want > 0) needs.push({item, want, ratio:((input[item] ?? 0) + coming) / amount});
  }
  return needs.sort((a, b) => a.ratio - b.ratio);
}

function claim(worker, site, item, want, sources, path, storageCapacity = null) {
  const from = worker.walkPosition ?? site;
  let best = null, steps = Infinity;
  for (const source of sources) {
    const approach = path(from, source);
    if (!approach.length) continue;
    const delivery = path(source, site);
    if (!delivery.length || approach.length + delivery.length >= steps) continue;
    steps = approach.length + delivery.length;
    best = {source, approach};
  }
  if (!best) return false;
  const {source, approach} = best;
  worker.farmTask = {
    haul:true, worker, site, source, item, want, load:0, from, target:source, storageCapacity,
    path:approach, position:approach[0], travel:0, revision:path.revision, action:"Fetching " + item,
    cancel() {
      worker.walkPosition = unproject(...this.position);
      this.load = 0;
      if (worker.farmTask === this) worker.farmTask = null;
    },
  };
  return true;
}

function haul(task, path, days) {
  if (task.revision !== path.revision) {
    const detour = path.repair(task.path, task.travel, task.from, task.target);
    if (!detour) return task.cancel();
    task.path = detour;
    task.revision = path.revision;
  }
  days -= travel(task, days, path.speedAt);
  if (task.travel < task.path.length-1) return;
  if (!task.load) {
    const stock = Math.floor(task.source.inventory.output[task.item] ?? 0);
    const delivery = path(task.source, task.site);
    if (!stock || !delivery.length) return task.cancel();
    task.load = Math.min(task.want, stock);
    Object.assign(task, {from:task.source, target:task.site, path:delivery, travel:0, action:"Carrying " + task.item});
    travel(task, days, path.speedAt);
    if (task.travel < delivery.length-1) return;
  }
  // Hand over only what the source still holds; another worker may have
  // collected some of it while this load was on the road.
  const output = task.source.inventory.output;
  // Storehouse stock goes into the output buffer, where consumers look for it.
  const storage = task.storageCapacity != null;
  const destination = storage ? task.site.inventory.output : task.site.inventory.input;
  const room = storage ? Math.max(0, task.storageCapacity - total(destination)) : Infinity;
  const count = Math.min(task.load, Math.floor(output[task.item] ?? 0), room);
  if (count > 0) {
    output[task.item] -= count;
    destination[task.item] = (destination[task.item] ?? 0) + count;
  }
  task.cancel();
}

// Only collect goods made by producers. Never shuffle stock between stores
// or pull from granaries and barns, which have their own supply chains.
function collectForStore(worker, site, sites, defs, capacity, inFlight, path) {
  const room = capacity - total(site.inventory.output) - inFlight.reduce((n, task) => n + task.want, 0);
  if (room < 1) return false;
  const candidates = new Map();
  for (const source of sites) {
    if (source === site || STOREHOUSES.has(source.type)) continue;
    for (const item of Object.keys(defs[source.type]?.recipe?.outputs ?? {})) {
      const stock = Math.floor(source.inventory.output[item] ?? 0);
      if (stock < 1) continue;
      const group = candidates.get(item) ?? {sources:[], stock:0};
      group.sources.push(source);
      group.stock = Math.max(group.stock, stock);
      candidates.set(item, group);
    }
  }
  for (const [item, {sources}] of [...candidates].sort((a, b) => b[1].stock - a[1].stock)) {
    if (claim(worker, site, item, Math.min(LOAD, room), sources, path, capacity)) return true;
  }
  return false;
}

// Returns false when there is no settlement or path network to walk on.
export function supplyWorkshops(population, path, start, end, defs) {
  if (!population?.villages || !path) return false;
  const days = end - start;
  for (const village of population.villages) {
    const sites = village.sites.filter(b => !b.construction && !b.npcTown && b.inventory);
    // Let consumers fetch ingredients before storehouse workers collect stock.
    const stores = sites.filter(site => STOREHOUSES.has(site.type));
    for (const site of sites) {
      const def = defs[site.type], inputs = wanted(def);
      if (!inputs || !Object.keys(inputs).length) continue;
      const workers = village.workers(site);
      for (const worker of workers) {
        const task = worker.farmTask;
        if (task?.haul && (task.site !== site || !sites.includes(task.source) || site.productionPaused)) task.cancel();
      }
      if (!site.productionPaused) {
        for (const worker of workers) {
          if (worker.farmTask || worker.buildTask) continue;
          let claimed = false;
          for (const need of shortfalls(site, {inputs}, def.capacity, trips(village, site))) {
            const sources = sites.filter(b => b !== site && (b.inventory.output[need.item] ?? 0) >= 1 && canSupply(b, need.item, defs));
            if (sources.length && claim(worker, site, need.item, need.want, sources, path)) { claimed = true; break; }
          }
          if (!claimed) break;
        }
      }
      for (const worker of workers) if (worker.farmTask?.haul) haul(worker.farmTask, path, days);
    }
    for (const site of stores) {
      const capacity = defs[site.type]?.capacity;
      if (!(capacity > 0)) continue;
      for (const worker of village.workers(site)) {
        const task = worker.farmTask;
        if (task?.haul && (task.site !== site || !sites.includes(task.source))) task.cancel();
        if (!worker.farmTask && !worker.buildTask) collectForStore(worker, site, sites, defs, capacity, trips(village, site), path);
        if (worker.farmTask?.haul) haul(worker.farmTask, path, days);
      }
    }
  }
  return true;
}
