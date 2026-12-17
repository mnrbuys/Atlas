import { unproject } from "../world/grid.js";
import { planSlaughter, workSlaughter } from "./Slaughter.js";
import { travel } from "./Footpaths.js";
import { feedingSpot, feedState } from "./Livestock.js";

const GRAIN = ["Barley", "Rye Grain", "Wheat Grain"];
const FEED_PER_GRAIN = 12;
const grainAt = bin => GRAIN.find(item => bin.inventory.output[item] >= 1);

// Each herdsman makes a real trip from the barn to a stocked granary and
// then to the feeding spot. A pasture can have only one delivery in flight.
function claim(field, worker, bins, path) {
  const from = worker.walkPosition ?? worker.work;
  const spot = feedingSpot(field);
  let best, steps = Infinity;
  for (const bin of bins) {
    if (!grainAt(bin)) continue;
    const approach = path(from,bin);
    if (!approach.length) continue;
    const delivery = path(bin,spot);
    if (!delivery.length || approach.length + delivery.length >= steps) continue;
    steps = approach.length + delivery.length;
    best = {bin,approach};
  }
  if (!best) return false;
  const {bin,approach} = best;
  const task = {
    worker,field,bin,from,target:bin,path:approach,position:approach[0],travel:0,
    revision:path.revision,feed:true,load:0,
    cancel() {
      if (this.load) bin.inventory.output[this.item] += this.load;
      worker.walkPosition = unproject(...this.position);
      this.load = 0;
      field.feedTask = worker.farmTask = null;
    },
  };
  field.feedTask = worker.farmTask = task;
  return true;
}

function haul(task, path, days, tick) {
  const {field,bin} = task;
  if (task.revision !== path.revision) {
    const detour = path.repair(task.path,task.travel,task.from,task.target);
    if (!detour) return task.cancel();
    task.path = detour;
    task.revision = path.revision;
  }
  days -= travel(task,days,path.speedAt);
  if (task.travel < task.path.length-1) return;
  if (!task.load) {
    const item = grainAt(bin), target = feedingSpot(field);
    const delivery = path(bin,target);
    if (!item || !delivery.length) return task.cancel();
    const demand = feedState(field,tick).demand;
    task.load = Math.min(6, Math.ceil(demand * 14 / FEED_PER_GRAIN), Math.floor(bin.inventory.output[item]));
    bin.inventory.output[item] -= task.load;
    Object.assign(task,{item,from:bin,target,path:delivery,travel:0,action:"Carrying"});
    travel(task,days,path.speedAt);
    if (task.travel < delivery.length-1) return;
  }
  field.hay += task.load * FEED_PER_GRAIN;
  field.lastDelivery = tick;
  field.feedStatus = "Hay in reserve.";
  task.load = 0;
  task.cancel();
}

export function supplyPastures(fields, population, path, start, end) {
  const groups = new Map();
  for (const field of fields) {
    if (!field.supplementFeed || !field.herd?.length) field.feedTask?.cancel();
    if (field.npcTown || (!field.herd?.length && !field.slaughterTask)) {
      field.slaughterTask?.cancel();
      continue;
    }
    const village = population?.near((field.u0+field.u1)/2,(field.v0+field.v1)/2);
    if (!village || !path) {
      field.feedTask?.cancel();
      field.slaughterTask?.cancel();
      field.slaughterStatus = "Needs a nearby settlement with a staffed barn.";
      field.feedStatus = "Needs a nearby settlement with a staffed barn.";
      continue;
    }
    if (!groups.has(village)) groups.set(village,[]);
    groups.get(village).push(field);
  }
  for (const [village,plots] of groups) {
    const sites = village.sites.filter(b => !b.npcTown && !b.construction);
    const workers = sites.filter(b => b.type === "barn").flatMap(b => village.workers(b));
    const bins = sites.filter(b => b.type === "granary" || b.type === "small-granary");
    // Oldest delivery first, so one large herd cannot monopolise a barn.
    plots.sort((a,b) => (a.lastDelivery ?? -1) - (b.lastDelivery ?? -1));
    for (const field of plots) {
      if (!field.supplementFeed || !field.herd.length) continue;
      const task = field.feedTask;
      if (task && (!workers.includes(task.worker) || !bins.includes(task.bin))) task.cancel();
      if (field.feedTask) continue;
      if (field.hay > feedState(field,start).demand * 5) {
        field.feedStatus = "Hay in reserve.";
        continue;
      }
      if (!workers.length) field.feedStatus = "Assign a herdsman to a barn.";
      else if (!bins.some(grainAt)) field.feedStatus = "Needs barley, rye or wheat in a granary.";
      else {
        field.feedStatus = "Waiting for a herdsman.";
        for (const worker of workers) {
          if (worker.farmTask || worker.buildTask) continue;
          if (claim(field,worker,bins,path)) break;
          field.feedStatus = "No clear route to grain and pasture.";
        }
      }
    }
    planSlaughter(plots,village,sites,workers,path,end);
    for (const worker of workers) {
      if (worker.farmTask?.slaughter) workSlaughter(worker.farmTask,path,end-start,end);
      else if (worker.farmTask?.feed) haul(worker.farmTask,path,end-start,end);
    }
  }
}
