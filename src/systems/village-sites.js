import { hash } from "../math.js";
import { places } from "../world/geography.js";
import { PLACEMENT_CELLS_PER_TILE as GRID, unproject } from "../world/grid.js";
import { Road } from "../world/roads.js";
import { buildingFootprint, entranceEdge } from "./BuildingManager.js";
import { shapeFromPoly } from "./field-shape.js";

const directions = [[0,-1],[1,0],[0,1],[-1,0]];
const step = ([x,y],dir,n) => [x+directions[dir][0]*n,y+directions[dir][1]*n];
const cell = point => point.map(x=>Math.floor(x*GRID));
const centre = point => point.map(x=>(x+.5)/GRID);

// Start at the end of the regional road. Grow a high street and staggered
// side lanes, shortening each at the water's edge. Only built streets offer lots.
function streets(roads, origin, seed) {
  const lots = [];
  function extend(start,dir,length,surface) {
    let run = 0;
    while (run < length && !roads.startReason(centre(step(start,dir,run+1)))) run++;
    while (run >= 4) {
      const plan = roads.place([centre(start),centre(step(start,dir,run))],surface,false,true);
      if (!plan.reason) break;
      run -= 2;
    }
    if (run < 4) return 0;
    for (let n=1;n<run;n++) {
      const point = step(start,dir,n);
      const distance = Math.hypot(point[0]-origin[0],point[1]-origin[1]);
      for (const side of [1,3]) {
        const facing = (dir+side)%4;
        lots.push({point,facing,distance,variation:hash(point[0],point[1],seed+side)});
      }
    }
    return run;
  }
  const axis = seed%2;
  const highStreet = seed%3===0 ? Road.STONE : Road.GRAVEL;
  for (const dir of [axis,axis+2]) {
    const run = extend(origin,dir,14+Math.floor(hash(seed,dir)*7),highStreet);
    const turn = (dir+1)%4;
    const junction = step(origin,dir,Math.min(Math.floor(run/2),3+Math.floor(hash(seed,turn)*6)));
    const side = extend(junction,turn,12+Math.floor(hash(seed,turn)*6),Road.GRAVEL);
    if (side>=9 && (run<12 || hash(seed,dir,21)<.45)) {
      extend(step(junction,turn,side),dir,9+seed%5,Road.GRAVEL);
    }
  }
  return {lots,extend};
}

// Align the actual doorway with a street cell, accounting for buildings
// whose front is on a gable or on the long wall.
function frontage(type,{point,facing}) {
  for (let rotation=0;rotation<4;rotation++) {
    const size = buildingFootprint(type,0,0,rotation);
    if (entranceEdge({...size,type,rotation})!==facing) continue;
    const [x,y] = step(point,(facing+2)%4,1);
    const w = size.u1*GRID, h = size.v1*GRID;
    const u = x-(facing===1 ? w-1 : facing===3 ? 0 : Math.floor(w/2));
    const v = y-(facing===2 ? h-1 : facing===0 ? 0 : Math.floor(h/2));
    return {u:u/GRID,v:v/GRID,rotation,rect:buildingFootprint(type,u/GRID,v/GRID,rotation)};
  }
}

function buildTown(manager,roads,origin,seed,name) {
  const {lots,extend} = streets(roads,origin,seed);
  const sites = [];
  const homes = ["hovel-2x2","hovel-2x3","hovel-3x3","hovel-2x3-stone","hovel-2x2-stone"];
  const plan = [
    [seed%3 ? "timber-church" : "stone-church",4],["market-stall",2],["tavern",6],
    ["farmhouse",15],["barn",15],["granary",12],["builders-workshop",10],["bakery",7],
    ["small-storehouse",8],
  ];
  for (let i=0;i<9+seed%4;i++) {
    if (i===5) plan.push(["school",9],["market-stall",3]);
    plan.push([homes[Math.floor(hash(seed,i,51)*homes.length)],5+hash(seed,i,52)*13]);
  }

  function place(type,radius,gap) {
    const rank = lot => Math.abs(lot.distance-radius)+lot.variation*5;
    lots.sort((a,b)=>rank(a)-rank(b));
    for (const lot of lots) {
      const {u,v,rotation,rect} = frontage(type,lot);
      if (sites.some(b=>rect.u0 < b.u1+gap && rect.u1 > b.u0-gap && rect.v0 < b.v1+gap && rect.v1 > b.v0-gap)) continue;
      const site = manager.create(type,u,v,rotation);
      if (!site) continue;
      site.npcTown = name;
      sites.push(site);
      return true;
    }
    return false;
  }
  for (const [type,radius] of plan) {
    if (place(type,radius,1/GRID)) continue;
    // A shoreline may have cut off a whole arm. Try a new lane from a
    // connected frontage before accepting more closely spaced neighbours.
    if (sites.length<14) {
      const branch = lots.find(l=>l.distance>=10 && !l.tried);
      if (branch) {
        branch.tried = true;
        extend(branch.point,(branch.facing+2)%4,12,Road.GRAVEL);
      }
    }
    place(type,radius,0);
  }
  return sites;
}

function farmland(fields,origin,seed,name) {
  // Distribute strips and clipped paddocks around the outer streets.
  const crops = ["wheat","barley","rye","flax"];
  const livestock = ["sheep-pasture","cow-pasture","horse-pasture"];
  for (let i=0;i<7;i++) {
    const angle = seed*1.7+i*2.4;
    const pasture = i%2 ? livestock[(seed+(i-1)/2)%livestock.length] : null;
    for (let attempt=0;attempt<96;attempt++) {
      const bearing = angle+Math.sin(attempt*2.4)*Math.min(3,attempt*.22);
      const radius = 18+Math.floor(attempt/8)*2;
      const w = 8+Math.floor(hash(seed,i,attempt)*8), h = 7+Math.floor(hash(i,attempt,seed)*5);
      const x = origin[0]+Math.round(Math.cos(bearing)*radius-w/2);
      const y = origin[1]+Math.round(Math.sin(bearing)*radius-h/2);
      const cut = (seed+i)%4;
      const points = [[0,0],[w,0],[w,h-cut],[w-cut,h],[0,h]];
      if (!cut) points.splice(2,1);
      const shape = shapeFromPoly(points.map(([a,b])=>[(x+a)/GRID,(y+b)/GRID]));
      const plot = fields.create(shape,pasture,{
        npcTown:name, crop:pasture ? "fallow" : crops[(seed+i/2)%crops.length],
        name:name+(pasture ? " pasture " : " field ")+(1+Math.floor(i/2)),
      });
      if (plot) break;
    }
  }
}

export function foundTowns(manager,roads,network,locations=places) {
  const towns = [];
  for (const place of locations.filter(p=>!p.region && !p.viewpoint)) {
    const link = network.find(r=>r.from===place.id || r.to===place.id);
    const point = link ? link.points[link.from===place.id ? 0 : link.points.length-1] : [place.x,place.y];
    const origin = cell(unproject(...point));
    const seed = towns.length+1;
    const sites = buildTown(manager,roads,origin,seed,place.name);
    if (!sites.length) continue;
    farmland(manager.fieldManager,origin,seed,place.name);
    const [u,v] = centre(origin);
    towns.push({name:place.name,sites,u,v,seed,npc:true});
  }
  manager.fieldManager.select(null);
  manager.select(null);
  return towns;
}
