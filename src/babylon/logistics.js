import { clamp } from "../math.js";
import { unproject } from "../world/grid.js";
import { BUILDINGS,entranceSegment } from "../systems/BuildingManager.js";
import { LOAD } from "../systems/Haulage.js";

// A view of an existing job, never a reservation or a second transfer.
// Harvest quantity stays on the field until the handover, so display an upper bound.
export function delivery(task){
  if(!task)return null;
  let source,destination,item,amount,loaded,cart;
  if(task.haul){
    ({source,item,site:destination}=task);
    loaded=task.load>0;
    amount=loaded?task.load:task.want;
    cart=item==="Logs"||task.want>=2||task.load>=2;
  }else if(task.feed){
    source=task.bin;destination=task.field;
    item=task.item??"Grain";amount=task.load;
    loaded=amount>0;cart=false;
  }else if(task.field&&task.bin&&!task.row&&!task.slaughter){
    source=task.field;destination=task.bin;
    item=source.product??source.crop;
    amount=Math.min(LOAD,source.produce??0);
    loaded=task.action==="Carrying";cart=amount>=2;
  }else return null;
  const phase=task.blocked?"Blocked":task.unloading?"Unloading":loaded?"Delivering":"Collecting";
  return {source,destination,item,amount,loaded,cart,phase,
    estimated:!loaded||Boolean(task.field&&!task.feed),task};
}

export function cargoKind(item){
  if(item==="Logs"||item==="Firewood")return "Timber";
  if(item==="Planks")return "Boards";
  if(["Stone","Ore","Iron Bloom","Clay"].includes(item))return "Stone";
  if(["Ale","Brine","Water"].includes(item))return "Casks";
  if(["Fish","Bread","Game","Wooden Goods"].includes(item))return "Crates";
  return "Sacks";
}
export function siteName(site){
  if(!site)return "Unknown site";
  const name=BUILDINGS[site.type]?.name??site.name??(site.pastureType?"Pasture":"Field");
  return name+(site.id!=null?" #"+site.id:"");
}
export function loadLabel(job){
  return (job.amount?(job.estimated?"up to ":"")+job.amount+" ":"")+job.item;
}
export function tripLabel(job){
  return job.phase+" "+loadLabel(job)+" · "+siteName(job.source)+" → "+siteName(job.destination);
}
export function deliveries(village){
  const jobs=[];
  for(const person of village?.residents??[]){
    const job=delivery(person.farmTask);
    if(job)jobs.push({...job,person});
  }
  return jobs;
}

// Footpaths store projected points. Draw only the untravelled part of
// the current leg, including a partial first segment after a detour.
export function remainingPath(task){
  if(!task.position?.every(Number.isFinite))return [];
  const path=task.path??[];
  const index=clamp(Math.floor(task.travel??0)+1,0,path.length);
  return [unproject(...task.position),...path.slice(index).map(p=>unproject(...p))];
}

export const market=site=>site&&!site.construction&&["market-stall","trade-house"].includes(site.type);

// Face one another across the counter even on diagonal plots.
export function counterPosition(site,seller,slot=0){
  const {mid,out:[x,y]}=entranceSegment(site);
  const offset=seller?-.105:.052,along=seller?0:((slot%3)-1)*.071;
  return {u:mid[0]+x*offset-y*along,v:mid[1]+y*offset+x*along,
    yaw:Math.atan2(x,-y)+(seller?0:Math.PI)};
}

// Historic towns have no inventories or simulated workers. These short
// circuits are strictly visual and use the same pathfinder as live jobs.
export function townResidents(town){
  const sites=town.sites.filter(s=>!s.construction);
  const stalls=sites.filter(market).slice(0,2);
  const homes=sites.filter(s=>BUILDINGS[s.type]?.role==="Housing");
  const supply=sites.filter(s=>["granary","bakery","small-storehouse","barn"].includes(s.type));
  const residents=[];
  function add(home,work,extra={}){
    const id=residents.length+1;
    residents.push({id,key:town.seed*10000+id,age:30,home,work,...extra});
  }
  for(const [i,stall] of stalls.entries()){
    add(stall,stall,{seller:true});
    const store=supply[i];
    if(store)add(store,stall,{freight:store.type==="bakery"?"Bread":"Wheat Grain"});
  }
  for(let i=0;i<Math.min(6,homes.length);i++){
    const home=homes[i],stop=stalls[i%stalls.length]??sites.find(s=>s!==home);
    if(stop)add(home,stop,{age:i===2?10:30,shopper:true});
  }
  if(!residents.length&&sites.length>1)add(sites[0],sites[1],{shopper:true});
  return residents;
}
