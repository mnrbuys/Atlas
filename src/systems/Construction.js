import { fieldPoly, polyEdges } from "./field-shape.js";
import { travel, WALK_SPEED } from "./Footpaths.js";
import { centre, isChild, workRate } from "./Villagers.js";
import { isHarbourStructure } from "./harbour.js";
import { PLACEMENT_CELL_SIZE as CELL, project, snapPlacementCenter, unproject } from "../world/grid.js";

export const WORKSHOP = "builders-workshop";
const masonry = new Set(["blacksmith","mason","salt-house","deep-mine"]);

export function constructionStages(type) {
  if (type==="fish-pond") return ["Setting out","Excavation","Banks and sluice"];
  if (type==="surface-mine") return ["Setting out","Excavation","Timber supports"];
  if (type==="bloomery") return ["Foundations","Clay furnace","Furnace shaft"];
  if (type==="market-stall") return ["Footings","Posts","Canopy frame"];
  if (isHarbourStructure(type)) return ["Driving piles","Bearers","Decking"];
  return ["Foundations",type.includes("stone") || masonry.has(type) ? "Masonry" : "Framing","Roof timbers"];
}

const workshop = b => b.type === WORKSHOP;

// Prefer separate places along the two near walls. Walk around to the
// other side if the street, water or another footprint blocks access.
function workSpots(site) {
  const edges = polyEdges(fieldPoly(site));
  const spots = [];
  const [cx] = project(...centre(site));
  for (const i of [2,1,3,0]) {
    const {a,b,out,cells} = edges[i];
    for (let n=0;n<cells;n++) {
      const t=(n+.5)/cells;
      const wall = a.map((v,j)=>v+(b[j]-v)*t);
      const target = wall.map((v,j)=>snapPlacementCenter(v+out[j]*CELL*.8));
      if (spots.some(s=>s.target[0]===target[0] && s.target[1]===target[1])) continue;
      const [x,y]=project(...wall);
      const front = out[0]+out[1]>0;
      const left = x > cx;
      // Leave enough room for the hammer head to meet the timber.
      spots.push({target, position:[x+(left ? 1 : -1),y], left, front, rank:(front ? 0 : 3)+Math.abs(.5-t)});
    }
  }
  return spots.sort((a,b)=>a.rank-b.rank);
}

function dispatch(worker,site,path) {
  const job = site.construction;
  job.spots ??= workSpots(site);
  for (const spot of job.spots) {
    if (spot.busy) continue;
    const {target} = spot;
    const from = worker.walkPosition ?? worker.work ?? worker.home ?? target;
    const route = path(from,target);
    if (!route.length) continue;
    // The path cache starts at a cell centre. Preserve a builder's actual
    // fractional step when diverting them from an errand.
    const start = Array.isArray(from) ? project(...from) : route[0];
    const task = {
      worker,site,spot,from,target,revision:path.revision,
      path:[start,...route.slice(1)],position:start,travel:0,approach:0,
      cancel() {
        spot.busy = false;
        job.crew.delete(task);
        worker.walkPosition = task.action ? target : unproject(...task.position);
        worker.buildTask = null;
      },
    };
    spot.busy = true;
    job.blocked = false;
    job.crew.add(task);
    worker.buildTask = task;
    return task;
  }
}

// A single unassigned adult can raise the first workshop. Once it opens
// every project (including additional workshops) needs employed builders.
function crewFor(village) {
  if (!village?.sites.some(workshop)) {
    const workers = village?.residents.filter(p=>!p.work && !isChild(p)) ?? [];
    const founder = workers.find(p=>p.buildTask) ?? workers[0];
    return {founding:true, workers:founder ? [founder] : []};
  }
  return {founding:false, workers:village.residents.filter(p=>p.work && workshop(p.work))};
}

export function waitingReason(population,site) {
  const village = population.near(...centre(site));
  const {workers,founding} = crewFor(village);
  if (founding && !workshop(site)) {
    const planned = village && [...population.manager.projects].some(b=>workshop(b) && population.near(...centre(b))===village);
    return planned ? "Queued · Waiting for the first workshop to open." : "Place a Builders’ Workshop nearby under Construct → Civic.";
  }
  if (!workers.length) return founding ? "Free an adult to build the first workshop." : "Assign a worker at the Builders’ Workshop.";
  if (site.construction.blocked) return isHarbourStructure(site.type)
    ? "No clear path. Build out from the bank or from a finished quay so builders can reach it."
    : "No clear path. Leave space alongside the site and workshop.";
  if (workers.every(p=>p.buildTask)) return "Queued · Builders are working elsewhere.";
  return "Waiting for a builder to set out.";
}

export function advanceConstruction(population,days) {
  const {manager} = population, {path} = manager.fieldManager;
  if (!manager.projects.size || !path) return;
  const queues = new Map();
  for (const site of manager.projects) {
    const village = population.near(...centre(site));
    const job = site.construction;
    for (const task of job.crew) {
      if (!village?.residents.includes(task.worker)) task.cancel();
    }
    if (!village) continue;
    if (!queues.has(village)) queues.set(village,[]);
    queues.get(village).push(site);
  }
  for (const [village,sites] of queues) {
    const {workers,founding} = crewFor(village);
    const queue = founding ? sites.filter(workshop) : sites;
    for (const worker of workers) {
      let task = worker.buildTask;
      if (task && task.revision !== path.revision) {
        // A newly placed neighbour may cover the work spot itself.
        const detour = path(task.target,task.target).length &&
          path.repair(task.path,task.travel,task.from,task.target);
        if (!detour) { task.cancel(); task = null; }
        else { task.path = detour; task.revision = path.revision; }
      }
      if (!task) {
        for (const site of queue) {
          if (site.construction.crew.size >= 3) continue;
          task = dispatch(worker,site,path);
          if (task) break;
          site.construction.blocked = true;
        }
      }
      if (!task) continue;
      let time = days;
      if (!task.action) {
        time -= travel(task,days,path.speedAt);
        if (task.travel < task.path.length-1) continue;
        // Take one last step from the street to the work face.
        const used = Math.min(time,(1-task.approach)/WALK_SPEED);
        task.approach += used*WALK_SPEED;
        time -= used;
        task.left = task.spot.left;
        task.position = task.position.map((x,i)=>x+(task.spot.position[i]-x)*task.approach);
        if (task.approach < 1) continue;
        task.action = "Hammering";
      }
      task.days = time;
    }

    // Credit the crew together so one worker cannot finish a building and
    // give the next worker a second turn in the same simulation interval.
    for (const site of queue) {
      const job = site.construction;
      const active = [...job.crew].filter(t=>t.days>0);
      const work = active.reduce((n,t)=>n+t.days*workRate(t.worker),0);
      if (!work) continue;
      const share = Math.min(1,job.required*(1-site.completion/100)/work);
      for (const task of active) {
        const {practice} = task.worker;
        practice.Builder = Math.min(180,(practice.Builder ?? 0)+task.days*share);
        task.days = 0;
      }
      manager.applyWork(site,work);
    }
  }
}
