import { unproject } from "../world/grid.js";
import { BUILDINGS } from "./BuildingManager.js";
import { DAYS_PER_MONTH } from "./Calendar.js";
import { travel } from "./Footpaths.js";
import { feedingSpot, livestockOf } from "./Livestock.js";

export const BREEDING_STOCK = 4;
const BUFFER = 2;
// Each slaughter brings home a carcass and a hide, so leave room for both.
const space = barn => Object.values(barn.inventory.output).reduce((a,b)=>a+b,0)+2<=BUILDINGS.barn.capacity;

// Livestock keeps pregnant mothers first, in the order of their due dates.
// Leave four healthy adults even when some of the others are recovering.
export function surplusAnimal(field,tick) {
  const kind=livestockOf(field);
  if (!kind || field.npcTown || field.allowSlaughter===false || field.hungry) return null;
  let healthy=0, oldest=null;
  for (const [i,animal] of field.herd.entries()) {
    if (tick-animal.born<kind.mature || animal.hunger>0) continue;
    healthy++;
    if (i>=field.pregnancies.length && (!oldest || animal.born<oldest.born)) oldest=animal;
  }
  return healthy>BREEDING_STOCK ? oldest : null;
}

function claim(worker,field,path,village) {
  const barn=worker.work, from=worker.walkPosition ?? barn, target=feedingSpot(field);
  const approach=path(from,target);
  if (!approach.length || !path(target,barn).length) return false;
  const task={
    slaughter:true,worker,barn,field,village,from,target,type:field.pastureType,
    path:approach,position:approach[0],travel:0,revision:path.revision,remaining:.5,
    cancel(){
      // Once slaughtered, settle the load exactly once, even if this
      // worker is reassigned or the pasture is demolished on the way back.
      // The hide goes to the barn with the carcass for the tannery.
      if (this.carrying) {
        const output=barn.inventory.output;
        output.Carcasses=(output.Carcasses??0)+1;
        output.Hides=(output.Hides??0)+1;
        this.carrying=false;
      }
      worker.walkPosition=unproject(...this.position);
      delete field.slaughterStatus;
      worker.farmTask=field.slaughterTask=null;
    },
  };
  field.slaughterTask=worker.farmTask=task;
  return true;
}

export function workSlaughter(task,path,days,tick) {
  const {field,barn,village,type}=task;
  if (task.revision!==path.revision) {
    const detour=path.repair(task.path,task.travel,task.from,task.target);
    if (!detour) return task.cancel();
    task.path=detour;
    task.revision=path.revision;
  }
  days-=travel(task,days,path.speedAt);
  if (task.travel<task.path.length-1) return;
  if (task.carrying) return task.cancel();
  task.action="Slaughtering";
  // One barn has one herdsman. Its work rate includes their trade skill.
  const rate=barn.workRate || 1;
  const spent=Math.min(days,task.remaining/rate);
  task.remaining-=spent*rate;
  if (task.remaining>1e-9) return;
  // Never remove an animal until we have a route home and have checked
  // the herd again. A transfer, birth or shortage may have intervened.
  const delivery=path(task.target,barn), animal=surplusAnimal(field,tick);
  if (!animal || !delivery.length || !space(barn)) return task.cancel();
  field.herd.splice(field.herd.indexOf(animal),1);
  (village.lastSlaughter??={})[type]=tick;
  Object.assign(task,{carrying:true,action:"Carrying",from:task.target,target:barn,path:delivery,travel:0});
  travel(task,days-spent,path.speedAt);
  if (task.travel>=delivery.length-1) task.cancel();
}

// Feed deliveries get first choice of workers. Reserve both the species
// and a buffer slot during the trip, including across multiple barns.
export function planSlaughter(plots,village,sites,workers,path,tick) {
  const barns=sites.filter(b=>b.type==="barn");
  let stock=barns.reduce((n,b)=>n+(b.inventory?.output.Carcasses??0),0);
  const busy=new Set();
  for (const field of plots) {
    const task=field.slaughterTask;
    if (!task) continue;
    if (!workers.includes(task.worker) || !barns.includes(task.barn) || task.village!==village ||
        (!task.carrying && (field.pastureType!==task.type || !surplusAnimal(field,tick)))) {
      task.cancel();
      continue;
    }
    busy.add(task.type);
    stock++;
  }
  for (const field of plots) {
    if (field.slaughterTask || field.allowSlaughter===false) continue;
    const type=field.pastureType;
    const wait=(village.lastSlaughter?.[type]??-Infinity)+DAYS_PER_MONTH-tick;
    if (!surplusAnimal(field,tick)) field.slaughterStatus="";
    else if (wait>0) field.slaughterStatus="Next eligible in "+Math.ceil(wait)+(wait<=1?" day.":" days.");
    else if (busy.has(type)) field.slaughterStatus="Another herd is being tended.";
    else if (stock>=BUFFER) field.slaughterStatus="Waiting for a butcher to use stored carcasses.";
    else if (!workers.length) field.slaughterStatus="Assign a herdsman to a barn.";
    else {
      field.slaughterStatus="Waiting for a free herdsman.";
      for (const worker of workers) {
        if (worker.farmTask || worker.buildTask) continue;
        if (!space(worker.work)) { field.slaughterStatus="Barn storage full."; continue; }
        if (!claim(worker,field,path,village)) { field.slaughterStatus="No route to the pasture and back."; continue; }
        busy.add(type);
        stock++;
        break;
      }
    }
  }
}
