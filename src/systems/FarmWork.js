import { BUILDINGS } from "./BuildingManager.js";
import { DAYS_PER_MONTH, MONTHS_PER_YEAR } from "./Calendar.js";
import { fieldCells } from "./field-shape.js";
import { PLACEMENT_CELL_SIZE as CELL, project } from "../world/grid.js";
import { mix } from "../math.js";
import { workRate } from "./Villagers.js";

const YEAR = DAYS_PER_MONTH * MONTHS_PER_YEAR;
const PRODUCTS = {wheat:"Wheat Grain", rye:"Rye Grain", barley:"Barley", flax:"Flax"};
const PASSES = {
  Plowing: {to:"Plowed", speed:4},
  Sowing: {to:"Sown", speed:6},
  Harvesting: {to:"Stubble", speed:4},
};
const WALK_SPEED = 8; // placement cells per day
const EPS = 1e-8;

// Use the same long axis as the painted furrows. Split a concave plot at
// every gap so a farmer never works across the missing part of a row.
export function farmRows(field) {
  const axis = field.u1-field.u0 >= field.v1-field.v0 ? 0 : 1;
  const across = 1-axis;
  const cells = [...fieldCells(field)].sort((a,b) => a[across]-b[across] || a[axis]-b[axis]);
  const rows = [];
  for (const cell of cells) {
    const prev = rows.at(-1)?.cells.at(-1);
    if (!prev || prev[across] !== cell[across] || cell[axis]-prev[axis] > CELL)
      rows.push({cells:[],done:0});
    rows.at(-1).cells.push(cell);
  }
  rows.forEach((row,i) => { if (i%2) row.cells.reverse(); });
  return rows;
}

const centre = ([u,v]) => [u+CELL/2,v+CELL/2];
function rowPoint(row) {
  const a = centre(row.cells[0]), b = centre(row.cells.at(-1));
  return a.map((x,i) => mix(x,b[i],row.done/row.cells.length));
}

export const RECOVERY_TARGET = 50;

// Once sowing starts, finish that crop before resting the soil. Plowing
// can pause mid-row, and grain can still be collected during recovery.
export function isResting(field) {
  return field.autoFallow && field.fertility < RECOVERY_TARGET &&
    ["Unplowed","Plowing","Plowed","Stubble"].includes(field.stage);
}

export function initFarm(field) {
  field.autoFallow = false;
  field.sowAt = field.ripeAt = Infinity;
  field.produce = 0;
  field.delivered = 0;
  resetRows(field);
}

export function resetRows(field) {
  field.rows = farmRows(field);
  field.tasks = new Set();
  field.bin = null;
  // Keep the stacks inside the hedge and on real cells of irregular plots.
  const stackRow = field.rows[Math.floor(field.rows.length*.75)].cells;
  field.pile = centre(stackRow[Math.floor(stackRow.length/2)]);
}

export function cancelFieldWork(field) {
  for (const task of field.tasks) task.cancel();
  field.pass = null;
}

function startPass(field, action) {
  for (const row of field.rows) row.done = 0;
  field.pass = {from:field.stage, ...PASSES[action], done:0, total:fieldCells(field).length};
  field.stage = action;
}

function finishPass(field, crop, tick) {
  field.stage = field.pass.to;
  field.pass = null;
  if (field.stage === "Plowed") {
    field.plowRequested = false;
    field.sowAt = field.ripeAt = Infinity;
    field.delivered = 0;
  } else if (field.stage === "Sown") {
    field.sowAt = tick;
    const august = Math.floor(tick/YEAR)*YEAR + (crop.harvest-1)*DAYS_PER_MONTH;
    field.ripeAt = august < tick+14 ? august+YEAR : august;
  } else {
    field.product = PRODUCTS[field.crop];
    field.produce = Math.max(1,Math.round(fieldCells(field).length * (.5+field.fertility/200) / 8));
    // A late harvest may still leave enough time for this year's sowing.
    const yearStart = Math.floor(tick/YEAR)*YEAR;
    field.plowAt = yearStart + (crop.sow[0]-1)*DAYS_PER_MONTH - 15;
    if (tick >= yearStart + crop.sow.at(-1)*DAYS_PER_MONTH) field.plowAt += YEAR;
  }
}

function available(bin) {
  return BUILDINGS[bin.type].capacity - Object.values(bin.inventory.output).reduce((a,b)=>a+b,0);
}
function granary(sites, field, path) {
  let best = null, distance = Infinity;
  for (const b of sites) {
    if (!["granary","small-granary"].includes(b.type) || available(b) <= 0) continue;
    const d = Math.hypot((b.u0+b.u1)/2-field.pile[0],(b.v0+b.v1)/2-field.pile[1]);
    if (d < distance && path(field.pile,b).length) { distance = d; best = b; }
  }
  return best;
}

export function prepareField(field, crop, tick, village, path) {
  for (const task of field.tasks) {
    if (task.worker.work !== field.farmhouse || (task.bin && !village?.sites.includes(task.bin))) task.cancel();
  }
  if (field.stage === "Sown" && tick >= field.sowAt+14) field.stage = "Growing";
  if (field.stage === "Growing" && tick >= field.ripeAt) field.stage = "Ripe";
  field.bin = field.produce && village ? granary(village.sites,field,path) : null;
  if (isResting(field)) {
    for (const task of field.tasks) if (task.row) task.cancel();
    return;
  }
  if (field.pass || field.produce || !field.farmhouse?.workerCount) return;
  if (field.stage === "Ripe") startPass(field,"Harvesting");
  else if (field.stage === "Plowed" && crop.sow?.includes(Math.floor(tick/DAYS_PER_MONTH)%12+1))
    startPass(field,"Sowing");
  else if (field.plowRequested || (field.stage === "Unplowed" && crop.sow) ||
    (field.stage === "Stubble" && tick >= field.plowAt)) startPass(field,"Plowing");
}

// A task owns a single row or delivery. Grain stays accounted for on the
// plot until arrival, so interrupted trips and competing deliveries are safe.
function claim(worker, fields, from, path) {
  for (const field of fields) {
    const row = field.pass && !isResting(field) && field.rows.find(r => !r.busy && r.done < r.cells.length);
    const bin = field.bin;
    if (!row && (!bin || field.tasks.size || !field.produce || available(bin)<=0)) continue;
    const target = row ? rowPoint(row) : field.pile;
    const approach = path(from,target);
    const delivery = bin && path(target,bin);
    if (!approach.length || (bin && !delivery.length)) continue;
    if (row) row.busy = true;
    const task = {
      worker,field,row,bin,from,target,path:approach,travel:0,position:approach[0],revision:path.revision,
      cancel() {
        if (row) row.busy = false;
        field.tasks.delete(task);
        worker.farmTask = null;
      },
    };
    field.tasks.add(task);
    worker.farmTask = task;
    return task;
  }
}

function travel(task, days) {
  const distance = task.path.length-1;
  const used = Math.min(days,(distance-task.travel)/WALK_SPEED);
  task.travel = Math.min(distance,task.travel+used*WALK_SPEED);
  const i = Math.floor(task.travel);
  const a = task.path[i], b = task.path[i+1] ?? a;
  task.position = a.map((x,j)=>mix(x,b[j],task.travel-i));
  task.left = b[0]<a[0];
  return used;
}

export function workFields(worker, fields, crops, path, start, end) {
  let tick = start;
  while (tick < end-EPS) {
    const task = worker.farmTask ?? claim(worker,fields,worker.farmPosition ?? worker.work,path);
    if (!task) { worker.farmPosition = null; break; }
    const {field,row,bin} = task;
    if (task.revision !== path.revision && task.travel < task.path.length-1) {
      const detour = path.repair(task.path,task.travel,task.from,task.target);
      task.revision = path.revision;
      task.blocked = !detour;
      if (detour) task.path = detour;
    }
    if (task.blocked) break;
    tick += travel(task,end-tick);
    if (task.travel < task.path.length-1-EPS) break;
    if (bin) {
      if (!task.action) {
        // The way to the granary may have changed during the walk to the pile.
        const delivery = path(field.pile,bin);
        if (!delivery.length) {
          worker.farmPosition = field.pile;
          task.cancel();
          break;
        }
        task.action = "Carrying";
        task.from = field.pile;
        task.target = bin;
        task.path = delivery;
        task.travel = 0;
        continue;
      }
      // Spend one walking step inside the granary before starting back.
      task.unloading ??= 1/WALK_SPEED;
      const used = Math.min(task.unloading,end-tick);
      tick += used;
      task.unloading -= used;
      if (task.unloading > EPS) break;
      const count = Math.min(6,field.produce,available(bin));
      const store = bin.inventory.output;
      store[field.product] = (store[field.product] ?? 0) + count;
      field.produce -= count;
      field.delivered += count;
      worker.farmPosition = bin;
      task.cancel();
      continue;
    }
    task.action = field.stage;
    const speed = field.pass.speed * workRate(worker);
    const amount = Math.min(row.cells.length-row.done, (end-tick)*speed);
    tick += amount/speed;
    worker.practice.Farmer = Math.min(180,(worker.practice.Farmer ?? 0)+amount/speed);
    row.done += amount;
    field.pass.done += amount;
    task.position = project(...rowPoint(row));
    task.left = project(...row.cells.at(-1))[0] < project(...row.cells[0])[0];
    if (row.cells.length-row.done > EPS) break;
    row.done = row.cells.length;
    worker.farmPosition = centre(row.cells.at(-1));
    task.cancel();
    if (field.pass.total-field.pass.done < EPS) finishPass(field,crops[field.crop],tick);
  }
}
