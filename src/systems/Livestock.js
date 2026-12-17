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
  field.autoRotate ??= false;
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
  const incoming = from.pregnancies.splice(0,carriers);
  // Keep carriers at the head of the merged herd in due-date array
  // order. Younger stock must not displace a carrier as they mature.
  const resident = to.herd.splice(0,to.pregnancies.length);
  const arriving = moved.splice(0,incoming.length);
  const others = to.herd.concat(moved).sort((a,b)=>a.born-b.born);
  to.herd = resident.concat(arriving,others);
  to.pregnancies = to.pregnancies.concat(incoming);
  if (!from.herd.length) {
    from.feedTask?.cancel();
    from.hungry = false;
  }
  return true;
}

export const ROTATE_DAYS = 3;
export const STARVATION_DAYS = 7;

function settlement(field,population) {
  return population?.near((field.u0+field.u1)/2,(field.v0+field.v1)/2);
}

// Walk in placement order, wrapping around without reordering rested plots.
// Count the receiving herd too so moving cannot worsen the shortage.
export function rotationPlan(from,fields,population,tick) {
  if (!from.autoRotate || from.npcTown || !from.herd?.length) return null;
  const home=settlement(from,population), index=fields.indexOf(from);
  const {available,demand}=feedState(from,tick);
  const days=available/demand;
  let enrolled=false, reserve=null;
  for (let i=1;i<fields.length;i++) {
    const to=fields[(index+i)%fields.length];
    if (!to.autoRotate || !canTransfer(from,to) || settlement(to,population)!==home) continue;
    enrolled=true;
    const feed=feedState(to,tick);
    const coverage=feed.available/(feed.demand+demand);
    if (coverage>ROTATE_DAYS) return {next:to,due:days<=ROTATE_DAYS};
    // In an emergency even a small reserve can save a starving herd.
    if (days<1 && coverage>=1 && !reserve) reserve=to;
  }
  return {next:reserve,due:!!reserve,enrolled};
}

export function tendPastures(plots,population,start,tick) {
  const cycle=plots.filter(f=>f.autoRotate && !f.npcTown);
  function rotate(now) {
    for (const field of cycle) {
      const plan=rotationPlan(field,cycle,population,now);
      if (plan?.due) moveHerd(field,plan.next,field.herd.length,now);
    }
  }
  rotate(start);
  while (start<tick) {
    const end=Math.min(tick,Math.floor(start)+1);
    for (const field of plots) tendHerd(field,end,start);
    start=end;
    rotate(end);
  }
}

// Share scarce feed equally. A day's half ration costs half a day of
// reserves. A full day on adequate rations restores one day of reserves.
function hunger(field,kind,tick,fed,missed) {
  let carrier=0, survivors=0;
  for (const animal of field.herd) {
    const adult=tick-animal.born>=kind.mature;
    if (missed || animal.hunger)
      animal.hunger=Math.max(0,(animal.hunger??0)-fed)+missed;
    if (animal.hunger>=STARVATION_DAYS-1e-9) {
      field.starved=(field.starved??0)+1;
      if (adult && carrier<field.pregnancies.length) field.pregnancies.splice(carrier,1);
      continue;
    }
    if (adult) carrier++;
    field.herd[survivors++]=animal;
  }
  field.herd.length=survivors;
  if (!survivors) {
    field.hungry=false;
    field.feedTask?.cancel();
  }
}

function breed(field, tick, kind) {
  const pending = field.pregnancies;
  for (let i = pending.length-1; i >= 0; i--) {
    if (pending[i] > tick) continue;
    const [parent]=field.herd.splice(i,1);
    const [born]=pending.splice(i,1);
    field.herd.splice(pending.length,0,parent);
    field.herd.push({born});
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
    const {grass,limit,growth,demand,available} = feedState(field,start);
    const need = demand * (end-start);
    const grown = grass + growth * (end-start);
    // A mixed ration stretches the grass. If it runs out, use hay alone.
    const eaten = Math.min(field.hay,Math.max(need/2,need-grown));
    field.hay = Math.max(0,field.hay-eaten);
    field.grass = Math.min(limit,Math.max(0,grown+eaten-need));
    field.hungry = grown + eaten + 1e-9 < need;
    if (kind && demand) {
      const missed=field.hungry ? (need-grown-eaten)/demand : 0;
      const fed=field.hungry ? available/(demand-growth) : end-start;
      hunger(field,kind,start,fed,missed);
    }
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
  const worst=field.herd.reduce((n,a)=>Math.max(n,a.hunger??0),0);
  if (worst>0) info.push((field.hungry ? "Starvation risk" : "Recovering")+" · "+worst.toFixed(1)+" of "+STARVATION_DAYS+" days of missed feed.");
  if (field.starved) info.push(field.starved+" lost to starvation here.");
  return info.join(" ");
}
