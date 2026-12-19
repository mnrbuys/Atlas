import { Biome, WOODLAND_BIOMES } from "../config.js";
import { PLACEMENT_CELL_SIZE, PLACEMENT_CELLS_PER_TILE } from "../world/grid.js";
import { hovelAppearance } from "../render/hovel-art.js";
import { STALL_CANOPIES, randomStallAppearance } from "../world/market-stall.js";
import { fieldCells, fieldContains, fieldOverlapsRect, fieldsOverlap } from "./field-shape.js";
import { DEPTH, QUAY, assessJetty, assessQuay, harbourLayout, isHarbourStructure } from "./harbour.js";
import { advanceProduction } from "./production.js";
import { supplyWorkshops, wanted } from "./Haulage.js";

export const BUILD_CATEGORIES = Object.freeze([
  {id:"housing",name:"Housing",icon:"\uD83C\uDFE0"},
  {id:"food",name:"Farming & Food",icon:"\uD83C\uDF3E"},
  {id:"livestock",name:"Livestock",icon:"\uD83D\uDC11"},
  {id:"wood",name:"Woodworks",icon:"\uD83C\uDF32"},
  {id:"gathering",name:"Gathering",icon:"\uD83C\uDFF9"},
  {id:"mining",name:"Mines & Smithing",icon:"⛏️"},
  {id:"storage",name:"Storage & Logistics",icon:"\uD83D\uDCE6"},
  {id:"civic",name:"Civic",icon:"⛪"},
  {id:"harbour",name:"Harbour & Maritime",icon:"⚓"},
]);
const catalog = [
  ["hovel-2x2","Hovel · 3 × 3","housing",3,3,"hovel","Housing"],
  ["hovel-2x3","Hovel · 3 × 4","housing",3,4,"hovel","Housing"],
  ["hovel-3x3","Hovel · 4 × 4","housing",4,4,"hovel","Housing"],
  ["hovel-2x2-stone","Stone Hovel · 3 × 3","housing",3,3,"hovel","Housing"],
  ["hovel-2x3-stone","Stone Hovel · 3 × 4","housing",3,4,"hovel","Housing"],
  ["hovel-3x3-stone","Stone Hovel · 4 × 4","housing",4,4,"hovel","Housing"],
  ["timber-church","Timber Church","civic",4,6,"church","Worship"],
  ["stone-church","Stone Church","civic",4,6,"church","Worship"],
  ["builders-workshop","Builders’ Workshop","civic",4,4,"workshop","Construction"],
  ["school","School","civic",4,5,"workshop","Education"],
  ["tavern","Tavern","civic",5,5,"workshop","Hospitality"],
  ["small-farmhouse","Small Farmhouse","food",3,5,"cottage","Agriculture"],
  ["farmhouse","Farmhouse","food",5,6,"cottage","Agriculture"],
  ["small-granary","Small Granary","food",2,2,"barn","Storage"],
  ["granary","Granary","food",4,4,"barn","Storage"],
  ["water-mill","Water Mill","food",4,4,"mill","Mid Production","water",{"Wheat Grain":2},{Flour:2}],
  ["windmill","Windmill","food",4,4,"mill","Mid Production",null,{"Wheat Grain":2},{Flour:2}],
  ["bakery","Bakery","food",4,4,"workshop","Food Production",null,{Flour:2,Firewood:1},{Bread:3}],
  ["malthouse","Malthouse","food",4,6,"workshop","Mid Production",null,{Barley:2},{Malt:2}],
  ["brew-house","Brew House","food",4,5,"workshop","Food Production",null,{Malt:2},{Ale:2}],
  // The barn stores carcasses and hides from slaughter. Its herdsman feeds
  // the pastures with grain fetched straight from the granary.
  ["barn","Barn","livestock",4,6,"barn","Storage"],
  ["cow-pasture","Cow Pasture","livestock",12,8,"pasture","Husbandry",null,{},{"Raw Milk":2}],
  ["sheep-pasture","Sheep Pasture","livestock",12,8,"pasture","Husbandry",null,{},{Wool:2}],
  ["dairy","Dairy","livestock",4,4,"cottage","Food Production",null,{"Raw Milk":2},{Cheese:1}],
  ["butcher","Butcher","livestock",4,4,"workshop","Food Production",null,{Carcasses:1},{Meat:4}],
  ["tannery","Tannery","livestock",5,6,"yard","Mid Production",null,{Hides:2},{Leather:1}],
  ["logging-camp","Logging Camp","wood",5,5,"yard","Extraction","wood",{},{Logs:2}],
  ["firewood-yard","Firewood Yard","wood",5,5,"yard","Mid Production",null,{Logs:2},{Firewood:8}],
  ["sawyer-yard","Sawyer Yard","wood",5,6,"yard","Mid Production",null,{Logs:2},{Planks:3}],
  ["charcoal-burner","Charcoal Burner","wood",4,4,"kiln","Mid Production",null,{Logs:2},{Charcoal:2}],
  ["woodworker","Woodworker","wood",5,4,"workshop","Crafting",null,{Planks:2},{"Wooden Goods":1}],
  ["carpenters-workshop","Carpenter’s Workshop","wood",4,4,"workshop","Crafting",null,{Logs:1},{"Wooden Shingles":4}],
  ["joiners-workshop","Joiner’s Workshop","wood",4,4,"workshop","Crafting",null,{Planks:2},{"Wooden Furniture":1}],
  ["hunters-lodge","Hunter's Lodge","gathering",4,4,"cottage","Gathering",null,{},{Game:1}],
  ["fishery","Fishery","gathering",4,5,"yard","Gathering","water",{},{Fish:2}],
  ["fish-pond","Fish Pond","gathering",8,8,"pond","Husbandry",null,{},{Fish:1}],
  // Coastal salt pans: seawater is let in at high tide and left to
  // concentrate into brine for the salt house.
  ["saltern","Saltern","gathering",5,5,"pond","Extraction","water",{},{Brine:2}],
  ["salt-house","Salt House","gathering",4,5,"workshop","Gathering",null,{Brine:2},{Salt:1}],
  ["smokehouse","Smokehouse","gathering",3,4,"kiln","Food Production",null,{Fish:2,Firewood:1},{"Smoked Fish":2}],
  ["surface-mine","Surface Mine","mining",4,4,"quarry","Extraction","rock",{},{Ore:1}],
  ["deep-mine","Deep Mine","mining",5,5,"quarry","Extraction","rock",{},{Ore:2}],
  ["quarry","Quarry","mining",5,5,"quarry","Extraction","rock",{},{Stone:2}],
  ["clay-pit","Clay Pit","mining",4,4,"quarry","Extraction","water",{},{Clay:2}],
  ["mason","Mason","mining",5,5,"yard","Crafting",null,{Stone:2},{"Cut Stone":2}],
  ["potters-workshop","Potter's Workshop","mining",4,5,"kiln","Crafting",null,{Clay:2,Firewood:1},{Pottery:2}],
  ["bloomery","Bloomery","mining",4,4,"kiln","Mid Production",null,{Ore:2,Charcoal:1},{"Iron Bloom":1}],
  ["blacksmith","Blacksmith","mining",4,5,"workshop","Crafting",null,{"Iron Bloom":1,Charcoal:1},{Tools:1}],
  ["small-storehouse","Small Storehouse","storage",3,3,"barn","Storage"],
  ["storehouse","Large Storehouse","storage",4,5,"barn","Storage"],
  ["trade-house","Market Hall","storage",4,5,"market","Logistics"],
  ["market-stall","Market Stall","storage",2,2,"market","Trade"],
  // Harbour & Maritime: modular 1 × 1 quays that join into one deck, and a
  // 2 × 4 jetty with a berth along each side. Both sit square to the grid.
  ["timber-quay","Timber Quay","harbour",1,1,"waterfront","Harbour","waterfront"],
  ["wooden-jetty","Wooden Jetty","harbour",2,4,"waterfront","Harbour","waterfront"],
];
const ARCHITECTURE={"water-mill":"mill",blacksmith:"forge",bloomery:"forge",farmhouse:"longhouse","small-farmhouse":"longhouse",granary:"longhouse",barn:"hip-barn",bakery:"bakery","sawyer-yard":"saw-shed","deep-mine":"mine-headgear"};
// Storage capacity where it differs from the role default.
const CAPACITY={"small-granary":15,"small-storehouse":30,storehouse:120};
// Goods a service building keeps on hand. The innkeeper fetches ale from
// the brew house or a store and keeps up to two barrels' worth of five.
const STOCKS={tavern:{Ale:5}};
const FARMHOUSE_WORKERS=new Map([["farmhouse",4],["small-farmhouse",2]]);
const HOVEL_BEDS={"hovel-2x2":2,"hovel-2x3":3,"hovel-3x3":4};
export const BUILDINGS=Object.freeze(Object.fromEntries(catalog.map(([id,name,category,width,height,appearance,role,constraint,inputs,outputs])=>[id,{
  id,name,category,width,height,appearance,role,constraint,architecture:ARCHITECTURE[id]??appearance,
  // Every recipe with ingredients draws on real stock; nothing is conjured.
  recipe:outputs?{inputs,outputs,days:constraint==="rock"?6:4,stockBacked:Object.keys(inputs).length>0}:null,
  stocks:STOCKS[id]??null,
  capacity:CAPACITY[id]??(role==="Storage"||role==="Logistics"?60:20),
  beds:HOVEL_BEDS[id.replace(/-stone$/, "")],
  seats:id==="school"?8:0,
  // Waterfront works are infrastructure: nobody is employed on a bare quay.
  // A barn keeps one herdsman.
  workerCapacity:role==="Housing"||role==="Harbour"?0:id==="builders-workshop"?3:id==="barn"?1:FARMHOUSE_WORKERS.get(id)??(outputs?2:1),
  // Quays and jetties tile the grid, so they only turn in 90° steps.
  squareOnly:constraint==="waterfront",
}])));
export const buildings=[];
export function nearestFarmhouse({u0,v0,u1,v1}, sites=buildings) {
  let nearest=null,best=Infinity;
  for(const building of sites) {
    if(building.construction || !FARMHOUSE_WORKERS.has(building.type))continue;
    const distance=(building.u0+building.u1-u0-u1)**2+(building.v0+building.v1-v0-v1)**2;
    if(distance<best||(distance===best&&building.id<nearest.id)){nearest=building;best=distance;}
  }
  return nearest;
}
// Same site seed the renderer uses for the placement preview.
const siteSeed=({u0,v0})=>Math.imul(Math.round(u0/PLACEMENT_CELL_SIZE),73856093)^Math.imul(Math.round(v0/PLACEMENT_CELL_SIZE),19349663);
const ROCK=new Set([Biome.MOUNTAIN,Biome.CRAG,Biome.LIMESTONE_PAVEMENT]);
const intersects=(a,b)=>a.u0<b.u1&&a.u1>b.u0&&a.v0<b.v1&&a.v1>b.v0;
const total=buffer=>Object.values(buffer).reduce((sum,value)=>sum+value,0);
const hasInputs=(buffer,items)=>Object.entries(items).every(([name,count])=>(buffer[name]??0)>=count);
// Placement-obstacle reasons that only mean "this cell is wet"; waterfront
// works are meant to stand there, so those are not obstacles for them.
const WATER_REASON=/water|river/i;
// Which kinds of water each waterside building refuses, and what it gains.
const WATER_REFUSES={"water-mill":["lake"],saltern:["river","lake"],"clay-pit":["sea"]};
const WATER_USE={"water-mill":" · 100% waterwheel efficiency",saltern:" · Tidal salt pans","clay-pit":" · Bankside clay beds"};

// A diagonal side of n grid steps is n·√2 cells long. Pick the step count
// whose length is closest to (and never much shorter than) the square side.
export const diagonalSteps=cells=>Math.max(1,Math.round(cells/Math.SQRT2+.25));

// Square placements fill a grid rectangle. Diagonal placements are a 45°
// rectangle whose corners sit on grid intersections; `poly` holds those
// corners and `origin` the corner where the model's (0, 0) lands. The model
// u axis runs toward +u/−v and its v axis toward +u/+v, so the model's
// front (+v) wall faces the viewer.
export function buildingFootprint(type,u,v,rotation,diagonal=false){
  const {width,height}=BUILDINGS[type],sideways=rotation%2!==0;
  const along=sideways?height:width,across=sideways?width:height;
  if(!diagonal)return {u0:u,v0:v,u1:u+along*PLACEMENT_CELL_SIZE,v1:v+across*PLACEMENT_CELL_SIZE};
  const a=diagonalSteps(along)*PLACEMENT_CELL_SIZE,b=diagonalSteps(across)*PLACEMENT_CELL_SIZE;
  const origin=[u,v+a];
  const poly=[origin,[u+a,v],[u+a+b,v+b],[u+b,v+a+b]];
  return {u0:u,v0:v,u1:u+a+b,v1:v+a+b,poly,origin,diagonal:true,modelU:a*Math.SQRT2,modelV:b*Math.SQRT2};
}
// Model-space extents handed to the painters.
export function buildingModelSize(building){
  return building.poly?[building.modelU,building.modelV]:[building.u1-building.u0,building.v1-building.v0];
}
export function buildingOrigin(building){return building.origin??[building.u0,building.v0];}
// Grid cells covered by a footprint (cell centres inside, as for fields).
export function buildingCells(building){
  if(building.poly)return fieldCells(building);
  const cells=[];
  for(let v=building.v0;v<building.v1-1e-9;v+=PLACEMENT_CELL_SIZE)
    for(let u=building.u0;u<building.u1-1e-9;u+=PLACEMENT_CELL_SIZE)cells.push([u,v]);
  return cells;
}
export function footprintsOverlap(a,b){
  if(!intersects(a,b))return false;
  return a.poly||b.poly?fieldsOverlap(a,b):true;
}
export function footprintOverlapsRect(building,rect){
  if(!intersects(building,rect))return false;
  return building.poly?fieldOverlapsRect(building,rect):true;
}

// Entrances. Painters draw in a local frame whose sides are numbered
// 0: t = 0, 1: s = 1, 2: t = 1 (the usual street front), 3: s = 0, and that
// frame turns clockwise with `rotation`. These are the sides each painter
// puts its main door on; everything else uses side 2.
const ENTRANCE_SIDE={farmhouse:1,"small-farmhouse":1,barn:1,windmill:0,"timber-church":0,"stone-church":0};
// Footprint edge (0: v = 0, 1: u = max, 2: v = max, 3: u = 0 in model space)
// that carries the building's main door.
export function entranceEdge(building){
  const def=BUILDINGS[building.type];
  if(!def)return null;
  const turn=(building.rotation??0)&3,edge=building.waterEdge;
  const water=Number.isInteger(edge)&&edge>=0&&edge<4;
  // The water mill keeps its door off the wheel wall; the fishery's jetty runs
  // out over the water, so its door is on the opposite, landward wall.
  if(building.type==="water-mill"){const front=(2+turn)&3;return water&&front===edge?(front+2)&3:front;}
  // A jetty is reached from its landward end. A quay is an open deck with
  // no door; edge 2 is only a reference point for paths and work spots.
  if(building.type===QUAY)return 2;
  if((building.type==="fishery"||isHarbourStructure(building.type))&&water)return (edge+2)&3;
  let side=ENTRANCE_SIDE[building.type]??2;
  if(def.architecture==="hovel"&&!building.type.startsWith("hovel-2x2")){
    // Larger hovels put the door in the long wall, as the painter does.
    const [u,v]=buildingModelSize(building),along=turn&1?v:u,across=turn&1?u:v;
    side=across>=along?1:2;
  }
  return (side+turn)&3;
}
// The entrance wall in map coordinates, with its outward direction.
export function entranceSegment(building){
  const edge=entranceEdge(building);
  if(edge===null)return null;
  const {u0,v0,u1,v1}=building,corners=building.poly??[[u0,v0],[u1,v0],[u1,v1],[u0,v1]];
  const a=corners[edge],b=corners[(edge+1)&3];
  const centre=[corners.reduce((n,p)=>n+p[0],0)/4,corners.reduce((n,p)=>n+p[1],0)/4];
  const mid=[(a[0]+b[0])/2,(a[1]+b[1])/2],dx=mid[0]-centre[0],dy=mid[1]-centre[1],length=Math.hypot(dx,dy)||1;
  return {edge,a,b,mid,out:[dx/length,dy/length]};
}

// The wheel is centered on its wall. Probe wall centers first so a shared
// corner cannot make an adjoining wall win a tie. Fall back to the interior
// quarter points for angled banks, then to the original footprint check.
function millWaterAccess(rect,probe){
  if(rect.poly)return diagonalWaterAccess(rect,probe);
  const contact=probe(rect);
  if(!contact||!Number.isFinite(contact.distance))return contact;
  const {u0,v0,u1,v1}=rect;
  const point=(edge,t)=>[
    [u0+(u1-u0)*t,v0],[u1,v0+(v1-v0)*t],
    [u1-(u1-u0)*t,v1],[u0,v1-(v1-v0)*t],
  ][edge];
  const sample=(edge,t)=>{
    const [u,v]=point(edge,t),hit=probe({u0:u,v0:v,u1:u,v1:v});
    return hit&&Number.isFinite(hit.distance)&&(hit.kind==='river')===(contact.kind==='river')?{...hit,edge}:null;
  };
  const rank=(a,b)=>a.distance-b.distance||Number(b.edge===contact.edge)-Number(a.edge===contact.edge)||a.edge-b.edge;
  const edges=[0,1,2,3];
  const centers=edges.map(edge=>sample(edge,.5)).filter(Boolean).sort(rank);
  if(centers.length)return centers[0];
  const sides=edges.flatMap(edge=>[sample(edge,.25),sample(edge,.75)]).filter(Boolean).sort(rank);
  return sides[0]??contact;
}
// Diagonal footprints: sample each model wall along the 45° sides. Edge
// numbers match the model (0: v = 0, 1: u = max, 2: v = max, 3: u = 0) so the
// painters put the wheel on the wall that faces the water.
function diagonalWaterAccess(rect,probe){
  const [p0,p1,p2,p3]=rect.poly,corners=[[p0,p1],[p1,p2],[p3,p2],[p0,p3]];
  const point=(edge,t)=>{const [a,b]=corners[edge];return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];};
  const hits=[];
  for(const t of [.5,.25,.75,.1,.9])for(const edge of [0,1,2,3]){
    const [u,v]=point(edge,t),hit=probe({u0:u,v0:v,u1:u,v1:v});
    if(hit&&Number.isFinite(hit.distance))hits.push({...hit,edge,centre:t===.5});
  }
  if(!hits.length)return null;
  // Rivers win over coast and lakes, as for square sites; then wall centres.
  const kind=hits.some(hit=>hit.kind==="river")?"river":null;
  const pool=kind?hits.filter(hit=>hit.kind===kind):hits;
  pool.sort((a,b)=>Number(b.centre)-Number(a.centre)||a.distance-b.distance||a.edge-b.edge);
  const {centre,...best}=pool[0];
  return best;
}

export function constructionPhase(site) {
  return site.construction ? Math.min(3,1+Math.floor(site.completion*3/100)) : 0;
}

export function productionStatus(building, sources=[]){
  if(building.construction)return "Under construction";
  if(isHarbourStructure(building.type)){
    const berths=building.berths?.length??0;
    if(berths)return `Open · ${berths} berth${berths===1?"":"s"} ready for shipping`;
    return building.type===QUAY?"Open · Line up three quays beside open water to form a berth":"Open · No clear water alongside for a berth";
  }
  const {recipe,capacity}=BUILDINGS[building.type];
  if(!recipe)return "No production recipe";
  if(building.productionPaused)return "Paused · "+Math.floor(building.progress/recipe.days*100)+"%";
  if(!building.workRate)return "Waiting for workers";
  if(total(building.inventory.output)+total(recipe.outputs)>capacity)return "Output buffer full";
  const {input}=building.inventory;
  if(!hasInputs(input,recipe.inputs)){
    const lacking=Object.entries(recipe.inputs).filter(([item,amount])=>(input[item]??0)<amount).map(([item])=>item);
    const none=lacking.filter(item=>(input[item]??0)+sources.reduce((sum,site)=>sum+(site.inventory.output[item]??0),0)<recipe.inputs[item]);
    if(none.length)return building.type==="butcher"?"Waiting for carcasses from a barn":"Waiting for "+none.join(" and ")+" in a store or producer";
    return "Workers collecting "+lacking.join(" and ");
  }
  return "Working · "+Math.floor(building.progress/recipe.days*100)+"%";
}
const HINTS={water:"Needs a footprint edge at the waterline.",rock:"Needs mountain, crag, or limestone across its footprint.",wood:"Needs ancient woodland on or beside the footprint.",
  [QUAY]:"Dry ground or water. Neighbouring quays join into one deck; three in a line beside open water make a berth.",
  "wooden-jetty":"Runs from the bank or a quay out over the water, with a berth along each side.",
  saltern:"Needs a footprint edge on the coast or an estuary.",
  "clay-pit":"Needs a footprint edge on a river or lake bank."};
export function placementHint(type){return HINTS[type]??HINTS[BUILDINGS[type].constraint]??"Needs clear, dry land.";}
export class BuildingManager extends EventTarget {
  buildings=buildings;projects=new Set();selected=null;berths=[];#nextId=1;#occupiedCell=null;#waterAccess=null;#waterProbe=null;
  constructor(terrain,fieldManager,tick=0){super();this.terrain=terrain;this.fieldManager=fieldManager;this.tick=tick;}
  setObstacles(query,waterAccess){this.#occupiedCell=query;this.#waterAccess=waterAccess;}
  // (u, v) -> DEPTH class; supplied by the map renderer once the shoreline and
  // waterways exist. Waterfront works cannot be placed without it.
  setWaterProbe(probe){this.#waterProbe=probe;this.#refreshHarbour();}
  get waterProbe(){return this.#waterProbe;}
  // Accepts a grid rectangle or another footprint (square or diagonal).
  overlaps(rect){return this.buildings.some(b=>rect.poly?footprintsOverlap(rect,b):footprintOverlapsRect(b,rect));}
  buildingAt(u,v){return this.buildings.find(b=>fieldContains(b,u,v))??null;}
  #overlapReason(rect){
    if(this.overlaps(rect))return "That site overlaps a building.";
    // Shaped plots only block the cells they cover, not their bounding box.
    const fields=this.fieldManager.fields??[];
    const fieldOverlap=rect.poly?fields.some(field=>fieldsOverlap(field,rect))
      :this.fieldManager.overlapsRect?this.fieldManager.overlapsRect(rect):fields.some(field=>intersects(field,rect));
    return fieldOverlap?"That site overlaps a designated field.":"";
  }
  #terrainReason(type,index,x,y){
    const {terrain}=this;
    if(index<0)return "Build inside the map bounds.";
    // Waterfront works, and the fishery once the waterline survey exists,
    // judge wet ground cell by cell with the survey instead.
    if(isHarbourStructure(type)||(type==="fishery"&&this.#waterProbe))return "";
    if(!terrain.land[index]||terrain.estuary[index]||terrain.lake?.[index]||(!this.#occupiedCell&&terrain.channel[index]))return "The footprint must be on dry land.";
    if(BUILDINGS[type].constraint==="rock"&&!ROCK.has(terrain.biomeAt(x,y)))return placementHint(type);
    return "";
  }
  // Water frontage and nearby woodland depend on the whole footprint.
  // Only mark obstacles that rule out this individual cell.
  cellReason(type,u,v){
    const x=Math.floor(u),y=Math.floor(v),index=this.terrain.index(x,y);
    const blocked=this.#terrainReason(type,index,x,y)
      || this.#overlapReason({u0:u,v0:v,u1:u+PLACEMENT_CELL_SIZE,v1:v+PLACEMENT_CELL_SIZE});
    if(blocked)return blocked;
    const reason=this.#occupiedCell?.(u,v,index,PLACEMENT_CELL_SIZE) || "";
    const wetOk=isHarbourStructure(type)||(type==="fishery"&&this.#waterProbe);
    return wetOk&&WATER_REASON.test(reason)?"":reason;
  }
  validate(type,u,v,rotation=0,diagonal=false){
    if(!Object.hasOwn(BUILDINGS,type)||!Number.isInteger(rotation)||rotation<0||rotation>3)return {reason:"Choose a building and orientation."};
    const rect=buildingFootprint(type,u,v,rotation,Boolean(diagonal)),{u0,v0,u1,v1}=rect,{terrain}=this,{constraint}=BUILDINGS[type];
    const blocked=reason=>({reason,rect});
    if(![u,v].every(value=>Number.isInteger(value*PLACEMENT_CELLS_PER_TILE)))return blocked("Snap the footprint to the construction grid.");
    if(diagonal&&BUILDINGS[type].squareOnly)return blocked("Quays and jetties sit square to the grid.");
    const firstU=Math.floor(u0),firstV=Math.floor(v0),lastU=Math.ceil(u1)-1,lastV=Math.ceil(v1)-1;
    if(terrain.index(firstU,firstV)<0||terrain.index(lastU,lastV)<0)return blocked("Build inside the map bounds.");
    const overlap=this.#overlapReason(rect);
    if(overlap)return blocked(overlap);
    if(constraint==="waterfront")return this.#validateWaterfront(type,rect,blocked);
    if(type==="fishery"&&this.#waterProbe)return this.#validateFishery(type,rect,blocked);
    const cells=buildingCells(rect);
    // Map tiles under the footprint; a diagonal site only claims the tiles its cells touch.
    const tileKey=(x,y)=>x+","+y,tiles=new Map();
    if(rect.poly)for(const [cu,cv] of cells)tiles.set(tileKey(Math.floor(cu),Math.floor(cv)),[Math.floor(cu),Math.floor(cv)]);
    else for(let y=firstV;y<=lastV;y++)for(let x=firstU;x<=lastU;x++)tiles.set(tileKey(x,y),[x,y]);
    let woodland=false;
    for(const [x,y] of tiles.values()){
      const index=terrain.index(x,y);
      const reason=this.#terrainReason(type,index,x,y);
      if(reason)return blocked(reason);
      if(constraint==="wood")woodland ||= WOODLAND_BIOMES.has(terrain.biomeAt(x,y));
    }
    const neighbors=[];
    if((constraint==="wood"&&!woodland)||(constraint==="water"&&!this.#waterAccess)){
      if(rect.poly){
        for(const [x,y] of tiles.values())for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]])
          if(!tiles.has(tileKey(x+dx,y+dy)))neighbors.push([x+dx,y+dy]);
      }else{
        for(let x=firstU;x<=lastU;x++){if(v0===firstV)neighbors.push([x,firstV-1]);if(v1===lastV+1)neighbors.push([x,lastV+1]);}
        for(let y=firstV;y<=lastV;y++){if(u0===firstU)neighbors.push([firstU-1,y]);if(u1===lastU+1)neighbors.push([lastU+1,y]);}
      }
    }
    const touches=condition=>neighbors.some(([x,y])=>{
      const index=terrain.index(x,y);
      return index>=0&&condition(index,x,y);
    });
    let status="Clear, dry land",waterEdge;
    if(constraint==="water"){
      // Both waterside buildings need the bank-facing wall, not just any contact.
      const water=this.#waterAccess
        ? millWaterAccess(rect,this.#waterAccess)
        : touches(index=>terrain.channel[index])?"river":touches(index=>terrain.estuary[index])?"estuary":touches(index=>!terrain.land[index])?"sea":touches(index=>terrain.lake?.[index])?"lake":null;
      if(!water || (WATER_REFUSES[type]??[]).includes(water.kind ?? water)) return blocked(placementHint(type));
      waterEdge=water.edge;status="Adjacent to "+(water.kind??water)+(WATER_USE[type]??" · Fishing access");
    }
    if(this.#occupiedCell)for(const [x,y] of cells){
      const index=terrain.index(Math.floor(x),Math.floor(y));
      const reason=this.#occupiedCell(x,y,index,PLACEMENT_CELL_SIZE);if(reason)return blocked(reason);
    }
    if(constraint==="rock")status="Mountain, crag, or limestone · Mineral ground";
    if(constraint==="wood"){
      if(!woodland&&!touches((_index,x,y)=>WOODLAND_BIOMES.has(terrain.biomeAt(x,y))))return blocked(placementHint(type));
      status=woodland?"Within ancient woodland":"Adjacent to ancient woodland";
    }
    return {reason:"",rect,status,waterEdge};
  }
  // Quays and jetties may stand over water, so the dry-land tile test above
  // does not apply. The depth survey decides where they may go and which
  // berths they would make; any part on the bank must still keep clear of
  // roads and plots.
  #validateWaterfront(type,rect,blocked){
    const probe=this.#waterProbe;
    if(!probe)return blocked("The waterline survey is still loading.");
    const others=this.buildings.filter(b=>isHarbourStructure(b.type));
    const result=type===QUAY?assessQuay(rect,probe,others):assessJetty(rect,probe,others);
    if(result.reason)return blocked(result.reason);
    if(this.#occupiedCell)for(const [x,y] of buildingCells(rect)){
      const index=this.terrain.index(Math.floor(x),Math.floor(y));
      const reason=this.#occupiedCell(x,y,index,PLACEMENT_CELL_SIZE);
      if(reason&&!WATER_REASON.test(reason))return blocked(reason);
    }
    const {status,waterEdge,landEdge,waterDepth,wet,joins,berths}=result;
    return {reason:"",rect,status,waterEdge,landEdge,waterDepth,wet,joins,berths};
  }
  // The fishery's jetty row may stand out in the water. Using the cell-level
  // waterline survey, the row of cells along the jetty side may be wet;
  // every other cell must be dry ground. Roads, plots and other works
  // still block every cell.
  #validateFishery(type,rect,blocked){
    const probe=this.#waterProbe,cells=buildingCells(rect),h=PLACEMENT_CELL_SIZE/2;
    const corners=rect.poly??[[rect.u0,rect.v0],[rect.u1,rect.v0],[rect.u1,rect.v1],[rect.u0,rect.v1]];
    const cu=corners.reduce((n,p)=>n+p[0],0)/4,cv=corners.reduce((n,p)=>n+p[1],0)/4;
    // Distance of a point inside the footprint from each edge, and a few
    // points just outside each edge.
    const inset=(edge,u,v)=>{
      const [a,b]=[corners[edge],corners[(edge+1)&3]],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)||1;
      return Math.abs((u-a[0])*dy-(v-a[1])*dx)/len;
    };
    const outside=edge=>{
      const [a,b]=[corners[edge],corners[(edge+1)&3]],mid=[(a[0]+b[0])/2,(a[1]+b[1])/2];
      let nx=mid[0]-cu,ny=mid[1]-cv;const n=Math.hypot(nx,ny)||1;nx/=n;ny/=n;
      return [.15,.38,.62,.85].map(t=>[a[0]+(b[0]-a[0])*t+nx*h,a[1]+(b[1]-a[1])*t+ny*h]);
    };
    const wet=d=>d>=DEPTH.SHALLOW;
    const centres=cells.map(([u,v])=>[u+h,v+h]);
    const strip=edge=>centres.filter(([u,v])=>inset(edge,u,v)<PLACEMENT_CELL_SIZE);
    const score=edge=>outside(edge).filter(p=>wet(probe(...p))).length+strip(edge).filter(p=>wet(probe(...p))).length;
    const edge=[0,1,2,3].reduce((best,e)=>score(e)>score(best)?e:best,0);
    if(!outside(edge).some(p=>wet(probe(...p)))&&!strip(edge).some(p=>wet(probe(...p))))return blocked(placementHint(type));
    for(const [u,v] of centres){
      const depth=probe(u,v);
      if(depth===DEPTH.UNUSABLE)return blocked("Marsh or broken ground — choose firmer bank.");
      if(depth!==DEPTH.LAND&&inset(edge,u,v)>=PLACEMENT_CELL_SIZE)return blocked("Only the jetty row can stand in the water — move the fishery back onto the bank.");
    }
    if(this.#occupiedCell)for(const [x,y] of cells){
      const index=this.terrain.index(Math.floor(x),Math.floor(y));
      const reason=this.#occupiedCell(x,y,index,PLACEMENT_CELL_SIZE);
      if(reason&&!WATER_REASON.test(reason))return blocked(reason);
    }
    const kind=this.#waterAccess?.(rect)?.kind;
    return {reason:"",rect,status:"Adjacent to "+(kind??"water")+" · Fishing access · Jetty row may stand in the water",waterEdge:edge};
  }
  // Decks join and berths form across neighbouring harbour works, so every
  // change to one of them updates the others.
  #refreshHarbour(){
    const structures=this.buildings.filter(b=>isHarbourStructure(b.type));
    if(!structures.length&&!this.berths.length)return;
    const {joins,berths,byStructure}=harbourLayout(structures,this.#waterProbe,this.berths);
    let changed=false;
    for(const site of structures){
      const mask=joins.get(site);
      if(mask!==undefined&&site.joins!==mask){site.joins=mask;changed=true;}
      const own=byStructure.get(site)??[];
      if((site.berths?.map(b=>b.key).join()??"")!==own.map(b=>b.key).join())changed=true;
      site.berths=own;
    }
    this.berths=berths;
    if(changed)this.dispatchEvent(new Event("appearancechange"));
  }
  // World generation supplies finished buildings. Player placement reserves
  // the same footprint immediately, but opens the building only after handover.
  create(type,u,v,rotation=0,appearance,diagonal=false){
    return this.#add(type,u,v,rotation,appearance,diagonal,false);
  }
  place(type,u,v,rotation=0,appearance,diagonal=false){
    return this.#add(type,u,v,rotation,appearance,diagonal,true);
  }
  #add(type,u,v,rotation,appearance,diagonal,pending){
    const {reason,rect,status,waterEdge,landEdge,waterDepth,wet}=this.validate(type,u,v,rotation,diagonal);if(reason)return null;
    while(this.buildings.some(b=>b.id===this.#nextId))this.#nextId++;
    const id=this.#nextId++;
    const stall = type === "market-stall" ? (
      Object.hasOwn(STALL_CANOPIES,appearance?.stallCanopy) && Number.isSafeInteger(appearance.stallSeed)
        ? {stallCanopy:appearance.stallCanopy,stallSeed:appearance.stallSeed} : randomStallAppearance()
    ) : null;
    const building={...rect,id,type,rotation,waterEdge,terrainStatus:status,
      ...(BUILDINGS[type].architecture==="hovel"?{appearanceSeed:hovelAppearance(siteSeed(rect))}:{}),
      ...stall,
      // Plain data so ships (and the save format) can read it directly.
      ...(isHarbourStructure(type)?{landEdge,waterDepth,wet,joins:0,berths:[]}:{}),
      inventory:{input:{},output:{}},progress:0,workerCount:0,workRate:0,activeDays:0};
    building.completion = pending ? 0 : 100;
    if (pending) {
      const {width,height} = BUILDINGS[type];
      const days = 2 + width*height*.45;
      building.construction = {required:type.includes("stone") ? days*1.5 : days, crew:new Set()};
      this.projects.add(building);
    }
    this.buildings.push(building);
    if(isHarbourStructure(type))this.#refreshHarbour();
    this.dispatchEvent(new CustomEvent("footprintchange",{detail:building}));this.select(building);return building;
  }
  applyWork(site,days) {
    if (!this.projects.has(site) || !(days>0)) return;
    const phase = constructionPhase(site);
    site.completion += 100*days/site.construction.required;
    if (site.completion >= 100-1e-8) {
      site.completion = 100;
      this.#release(site);
      site.construction = null;
      this.dispatchEvent(new CustomEvent("completed",{detail:site}));
    }
    if (phase !== constructionPhase(site)) this.dispatchEvent(new Event("appearancechange"));
  }
  #release(site) {
    if (!this.projects.delete(site)) return;
    for (const task of site.construction.crew) task.cancel();
  }
  setStallCanopy(building, canopy) {
    if (building?.construction || building?.type !== "market-stall" || !this.buildings.includes(building) || !Object.hasOwn(STALL_CANOPIES, canopy)) return false;
    if (building.stallCanopy !== canopy) {
      building.stallCanopy = canopy;
      this.dispatchEvent(new Event("appearancechange"));
    }
    return true;
  }
  select(building){if(building===this.selected||(building&&!this.buildings.includes(building)))return;this.selected=building;this.dispatchEvent(new Event("selection"));}
  demolish(building){const index=this.buildings.indexOf(building);if(index<0)return;this.#release(building);this.buildings.splice(index,1);
    if(isHarbourStructure(building.type))this.#refreshHarbour();
    if(this.selected===building)this.select(null);this.dispatchEvent(new CustomEvent("footprintchange",{detail:building}));}
  // Inputs can no longer be added by hand; workers must fetch real stock.
  stockBatch(){return false;}
  setProductionPaused(building, paused){
    if(!building || building.construction || building.npcTown || !BUILDINGS[building.type]?.recipe || !this.buildings.includes(building))return false;
    building.productionPaused=Boolean(paused);
    return true;
  }
  // Stores, granaries and barns hold anything; other buildings only give up
  // what they make themselves.
  productionSources(building){
    const village=this.fieldManager.population?.forSite(building);
    const inputs=Object.keys(wanted(BUILDINGS[building.type])??{});
    return (village?.sites??[]).filter(site=>{
      if(site===building||site.construction||site.npcTown||!site.inventory?.output)return false;
      const def=BUILDINGS[site.type];
      return def&&(def.role==="Storage"||def.role==="Logistics"||inputs.some(item=>Object.hasOwn(def.recipe?.outputs??{},item)));
    });
  }
  // Without a path network, a staffed service building tops up its stock
  // directly from the settlement, up to two barrels' worth.
  #restock(building,{stocks,capacity}){
    const input=building.inventory.input;
    let room=capacity-total(input);
    for(const [item,amount] of Object.entries(stocks)){
      let need=Math.min(amount*2-(input[item]??0),room);
      for(const source of this.productionSources(building)){
        if(need<=0)break;
        const output=source.inventory.output,take=Math.min(need,Math.floor(output[item]??0));
        if(take<=0)continue;
        output[item]-=take;
        input[item]=(input[item]??0)+take;
        need-=take;room-=take;
      }
    }
  }
  advance(tick){
    if(tick<=this.tick)return;const start=this.tick,days=tick-this.tick;this.tick=tick;
    // Workers carry ingredients along the footpaths. Without a path network
    // (tests, or before the map is ready) draw directly on settlement stock.
    const carried=supplyWorkshops(this.fieldManager.population,this.fieldManager.path,start,tick,BUILDINGS);
    for(const building of this.buildings){
      if(building.construction || !building.workRate || building.type==="builders-workshop")continue;
      const def=BUILDINGS[building.type],{recipe,capacity}=def;
      if(!recipe){
        if(def.stocks&&!carried&&!building.npcTown)this.#restock(building,def);
        if(!FARMHOUSE_WORKERS.has(building.type))building.activeDays+=days;
        continue;
      }
      advanceProduction(building,recipe,capacity,days,carried?[]:this.productionSources(building));
    }
  }
}
