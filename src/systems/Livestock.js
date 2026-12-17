import { DAYS_PER_MONTH, MONTHS_PER_YEAR, MONTHS } from "./Calendar.js";
import { fieldArea, fieldCells, fieldPoly, edgeDistance } from "./field-shape.js";
import { PLACEMENT_CELL_SIZE as CELL } from "../world/grid.js";

const YEAR = DAYS_PER_MONTH * MONTHS_PER_YEAR;
export const LIVESTOCK = Object.freeze({
  "cow-pasture": {name:"Cattle", one:"cow", many:"cattle", young:"calf", youngs:"calves",
    ration:1, mature:2*YEAR, gestation:9*DAYS_PER_MONTH},
  "sheep-pasture": {name:"Sheep", one:"sheep", many:"sheep", young:"lamb", youngs:"lambs",
    ration:.25, mature:YEAR, gestation:5*DAYS_PER_MONTH},
});
export const livestockOf = field => LIVESTOCK[field?.pastureType] ?? null;

// One unit feeds one cow or four sheep for a day. Area limits the grass
// reserve only. Grass and delivered feed stay with the land during rotation.
const growth = {winter:0, spring:.014, summer:.025, autumn:.007};
export const grassLimit = field => fieldArea(field) * 100;
export function feedState(field, tick) {
  const season = MONTHS[Math.floor(tick / DAYS_PER_MONTH) % MONTHS_PER_YEAR].season;
  const limit = grassLimit(field);
  const grass = field.grass ?? limit, hay = field.hay ?? 0;
  const demand = (field.herd?.length ?? 0) * (livestockOf(field)?.ration ?? 0);
  return {grass, hay, available:grass + hay, demand, limit, season, growth:limit * growth[season]};
}

// Pick an interior cell with room on all sides for the stack and its feeders.
// The herd and the delivery path use the same spot even on concave plots.
const stacks = new WeakMap();
export function feedingSpot(field) {
  if (!stacks.has(field)) {
    const poly = fieldPoly(field);
    let best = -Infinity, point;
    for (const [u,v] of fieldCells(field)) {
      const x = u + CELL/2, y = v + CELL/2;
      const score = edgeDistance(poly,x,y) - .01*Math.hypot(x-(field.u0+field.u1)/2,y-(field.v0+field.v1)/2);
      if (score > best) { best = score; point = [x,y]; }
    }
    stacks.set(field,point);
  }
  return stacks.get(field);
}

export function stockPasture(field, tick, starter = true) {
  field.feedTask?.cancel();
  field.grass ??= grassLimit(field);
  field.hay ??= 0;
  field.supplementFeed ??= false;
  field.lastGrazed = tick;
  field.hungry = false;
  delete field.feedStatus;
  field.herd = [];
  field.pregnancies = [];
  const kind = livestockOf(field);
  if (!kind || !starter) return;
  for (let i = 0; i < 2; i++) field.herd.push({born: tick - kind.mature - i * DAYS_PER_MONTH});
}

export function herdCounts(field, tick) {
  const kind = livestockOf(field), herd = field.herd ?? [];
  const adults = kind ? herd.filter(animal => tick - animal.born >= kind.mature).length : 0;
  return {adults, young: herd.length - adults, total: herd.length, expecting: field.pregnancies?.length ?? 0};
}

export function canTransfer(from,to) {
  return !!livestockOf(from) && !from.npcTown && to && from !== to && !to.npcTown
    && (to.pastureType === from.pastureType || to.pastureType === "pasture");
}

export function moveHerd(from,to,count,tick) {
  if (!canTransfer(from,to) || !Number.isSafeInteger(count) || count < 1 || count > (from.herd?.length ?? 0)) return false;
  to.pastureType = from.pastureType;
  to.herd ??= [];
  to.pregnancies ??= [];
  // Transfer actual animals in herd order. Due dates belong to the
  // first mature carriers, including when a breeding pair is separated.
  const moved = from.herd.splice(0,count);
  const mature = livestockOf(from).mature;
  const carriers = moved.filter(a => tick - a.born >= mature).length;
  to.herd = to.herd.concat(moved);
  to.pregnancies = to.pregnancies.concat(from.pregnancies.splice(0,carriers));
  if (!from.herd.length) {
    from.feedTask?.cancel();
    from.hungry = false;
  }
  return true;
}

function breed(field, tick, kind) {
  const pending = field.pregnancies;
  for (let i = pending.length-1; i >= 0; i--) {
    if (pending[i] <= tick) field.herd.push({born:pending.splice(i,1)[0]});
  }
  if (field.hungry) return;
  const pairs = Math.floor(herdCounts(field,tick).adults / 2);
  while (pending.length < pairs) pending.push(tick + kind.gestation);
}

export function tendHerd(field, tick, start = field.lastGrazed ?? tick) {
  const kind = livestockOf(field);
  field.herd ??= [];
  field.pregnancies ??= [];
  field.hay ??= 0;
  if (kind && !field.pregnancies.length && (field.grass>0 || field.hay>0)) breed(field,start,kind);
  // Split at midnight for the same seasonal rates and births at every speed.
  while (start < tick) {
    const end = Math.min(tick,Math.floor(start)+1);
    const {grass,limit,growth,demand} = feedState(field,start);
    const need = demand * (end-start);
    const grown = grass + growth * (end-start);
    // A mixed ration stretches the grass. If it runs out, use hay alone.
    const eaten = Math.min(field.hay,Math.max(need/2,need-grown));
    field.hay = Math.max(0,field.hay-eaten);
    field.grass = Math.min(limit,Math.max(0,grown+eaten-need));
    field.hungry = grown + eaten + 1e-9 < need;
    if (kind && Number.isInteger(end)) breed(field,end,kind);
    start = end;
  }
  field.lastGrazed = tick;
}

export function herdSummary(field, tick) {
  const kind = livestockOf(field);
  if (!kind) return "Choose livestock or transfer animals here from another pasture.";
  const {adults, young, total, expecting} = herdCounts(field, tick);
  const plural = (n, one, many) => n + " " + (n === 1 ? one : many);
  const info = [plural(total,kind.one,kind.many) + " · " + adults + " mature · " + plural(young,kind.young,kind.youngs) + " growing."];
  if (expecting) info.push(plural(expecting,kind.young,kind.youngs) + " expected.");
  if (total && field.hungry) info.push("Feed shortage. Breeding paused.");
  else if (!total) info.push("Transfer animals here from another pasture.");
  else if (adults < 2) info.push("Breeding needs two mature animals.");
  return info.join(" ");
}
