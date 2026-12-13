import { Biome, WOODLAND_BIOMES } from "../config.js";
import { PLACEMENT_CELL_SIZE, PLACEMENT_CELLS_PER_TILE } from "../world/grid.js";
import { hovelAppearance } from "../render/hovel-art.js";
import { STALL_CANOPIES, randomStallAppearance } from "../world/market-stall.js";

export const BUILD_CATEGORIES = Object.freeze([
  {id:"housing",name:"Housing",icon:"🏠"},
  {id:"food",name:"Farming & Food",icon:"🌾"},
  {id:"livestock",name:"Livestock",icon:"🐑"},
  {id:"wood",name:"Woodworks",icon:"🌲"},
  {id:"gathering",name:"Gathering",icon:"🏹"},
  {id:"mining",name:"Mines & Smithing",icon:"⛏️"},
  {id:"storage",name:"Storage & Logistics",icon:"📦"},
  {id:"civic",name:"Civic",icon:"⛪"},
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
  ["tavern","Tavern","civic",5,5,"workshop","Hospitality"],
  ["small-farmhouse","Small Farmhouse","food",3,5,"cottage","Agriculture"],
  ["farmhouse","Farmhouse","food",5,6,"cottage","Agriculture"],
  ["small-granary","Small Granary","food",2,2,"barn","Storage"],
  ["granary","Granary","food",4,4,"barn","Storage"],
  ["water-mill","Water Mill","food",4,4,"mill","Mid Production","water",{"Wheat Grain":2},{Flour:2}],
  ["windmill","Windmill","food",4,4,"mill","Mid Production",null,{"Wheat Grain":2},{Flour:2}],
  ["bakery","Bakery","food",5,5,"workshop","Food Production",null,{Flour:2,Firewood:1},{Bread:3}],
  ["malthouse","Malthouse","food",4,6,"workshop","Mid Production",null,{Barley:2},{Malt:2}],
  ["brew-house","Brew House","food",5,6,"workshop","Food Production",null,{Malt:2},{Ale:2}],
  ["barn","Barn","livestock",4,6,"barn","Storage"],
  ["cow-pasture","Cow Pasture","livestock",12,8,"pasture","Husbandry",null,{Fodder:1},{"Raw Milk":2}],
  ["sheep-pasture","Sheep Pasture","livestock",12,8,"pasture","Husbandry",null,{Fodder:1},{Wool:2}],
  ["horse-pasture","Horse Pasture","livestock",12,8,"pasture","Husbandry"],
  ["dairy","Dairy","livestock",4,4,"cottage","Food Production",null,{"Raw Milk":2},{Cheese:1}],
  ["butcher","Butcher","livestock",4,4,"workshop","Food Production",null,{Livestock:1},{Meat:2,Hides:1}],
  ["tannery","Tannery","livestock",5,6,"yard","Mid Production",null,{Hides:2},{Leather:1}],
  ["logging-camp","Logging Camp","wood",5,5,"yard","Extraction","wood",{},{Logs:2}],
  ["sawyer-yard","Sawyer Yard","wood",5,6,"yard","Mid Production",null,{Logs:2},{Planks:3}],
  ["charcoal-burner","Charcoal Burner","wood",4,4,"kiln","Mid Production",null,{Logs:2},{Charcoal:2}],
  ["woodworker","Woodworker","wood",4,4,"workshop","Crafting",null,{Planks:2},{"Wooden Goods":1}],
  ["hunters-lodge","Hunter's Lodge","gathering",4,4,"cottage","Gathering",null,{},{Game:1}],
  ["fishery","Fishery","gathering",4,5,"yard","Gathering","water",{},{Fish:2}],
  ["fish-pond","Fish Pond","gathering",8,8,"pond","Husbandry",null,{},{Fish:1}],
  ["salt-house","Salt House","gathering",4,5,"workshop","Gathering",null,{Brine:2},{Salt:1}],
  ["smokehouse","Smokehouse","gathering",3,4,"kiln","Food Production",null,{Fish:2,Firewood:1},{"Smoked Fish":2}],
  ["surface-mine","Surface Mine","mining",4,4,"quarry","Extraction","rock",{},{Ore:1}],
  ["deep-mine","Deep Mine","mining",5,5,"quarry","Extraction","rock",{},{Ore:2}],
  ["mason","Mason","mining",5,5,"yard","Crafting",null,{Stone:2},{"Cut Stone":2}],
  ["potters-workshop","Potter's Workshop","mining",4,5,"kiln","Crafting",null,{Clay:2,Firewood:1},{Pottery:2}],
  ["bloomery","Bloomery","mining",4,4,"kiln","Mid Production",null,{Ore:2,Charcoal:1},{"Iron Bloom":1}],
  ["blacksmith","Blacksmith","mining",4,5,"workshop","Crafting",null,{"Iron Bloom":1,Charcoal:1},{Tools:1}],
  ["storehouse","Storehouse","storage",5,6,"barn","Storage"],
  ["trade-house","TradeHouse","storage",6,6,"market","Logistics"],
  ["market-stall","Market Stall","storage",2,2,"market","Trade"],
];
const ARCHITECTURE={"water-mill":"mill",blacksmith:"forge",bloomery:"forge",farmhouse:"longhouse","small-farmhouse":"longhouse",granary:"longhouse",barn:"hip-barn",bakery:"bakery","sawyer-yard":"saw-shed","deep-mine":"mine-headgear"};
const FARMHOUSE_WORKERS=new Map([["farmhouse",4],["small-farmhouse",2]]);
export const BUILDINGS=Object.freeze(Object.fromEntries(catalog.map(([id,name,category,width,height,appearance,role,constraint,inputs,outputs])=>[id,{
  id,name,category,width,height,appearance,role,constraint,architecture:ARCHITECTURE[id]??appearance,
  recipe:outputs?{inputs,outputs,days:constraint==="rock"?6:4}:null,
  capacity:id==="small-granary"?15:(role==="Storage"||role==="Logistics"?60:20),
  workerCapacity:FARMHOUSE_WORKERS.get(id),
}])));
export const buildings=[];
export function nearestFarmhouse({u0,v0,u1,v1}) {
  let nearest=null,best=Infinity;
  for(const building of buildings) {
    if(!FARMHOUSE_WORKERS.has(building.type))continue;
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
export function buildingFootprint(type,u,v,rotation){
  const {width,height}=BUILDINGS[type],sideways=rotation%2!==0;
  return {u0:u,v0:v,u1:u+(sideways?height:width)*PLACEMENT_CELL_SIZE,v1:v+(sideways?width:height)*PLACEMENT_CELL_SIZE};
}

// The wheel is centered on its wall. Probe wall centers first so a shared
// corner cannot make an adjoining wall win a tie. Fall back to the interior
// quarter points for angled banks, then to the original footprint check.
function millWaterAccess(rect,probe){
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

export function productionStatus(building){
  const {recipe,capacity}=BUILDINGS[building.type];
  if(!recipe)return "No production recipe";
  if(total(building.inventory.output)+total(recipe.outputs)>capacity)return "Output buffer full";
  if(!hasInputs(building.inventory.input,recipe.inputs))return "Waiting for inputs";
  return "Working · "+Math.floor(building.progress/recipe.days*100)+"%";
}
export function placementHint(type){return ({water:"Needs a footprint edge at the waterline.",rock:"Needs mountain, crag, or limestone across its footprint.",wood:"Needs ancient woodland on or beside the footprint."})[BUILDINGS[type].constraint]??"Needs clear, dry land.";}
export class BuildingManager extends EventTarget {
  buildings=buildings;selected=null;#nextId=1;#occupiedCell=null;#waterAccess=null;
  constructor(terrain,fieldManager,tick=0){super();this.terrain=terrain;this.fieldManager=fieldManager;this.tick=tick;}
  setObstacles(query,waterAccess){this.#occupiedCell=query;this.#waterAccess=waterAccess;}
  overlaps(rect){return this.buildings.some(b=>intersects(rect,b));}
  buildingAt(u,v){return this.buildings.find(b=>u>=b.u0&&u<b.u1&&v>=b.v0&&v<b.v1)??null;}
  validate(type,u,v,rotation=0){
    if(!Object.hasOwn(BUILDINGS,type)||!Number.isInteger(rotation)||rotation<0||rotation>3)return {reason:"Choose a building and orientation."};
    const rect=buildingFootprint(type,u,v,rotation),{u0,v0,u1,v1}=rect,{terrain}=this,{constraint}=BUILDINGS[type];
    const blocked=reason=>({reason,rect});
    if(![u,v].every(value=>Number.isInteger(value*PLACEMENT_CELLS_PER_TILE)))return blocked("Snap the footprint to the construction grid.");
    const firstU=Math.floor(u0),firstV=Math.floor(v0),lastU=Math.ceil(u1)-1,lastV=Math.ceil(v1)-1;
    if(terrain.index(firstU,firstV)<0||terrain.index(lastU,lastV)<0)return blocked("Build inside the map bounds.");
    if(this.overlaps(rect))return blocked("That site overlaps a building.");
    // Shaped plots only block the cells they cover, not their bounding box.
    const fieldOverlap=this.fieldManager.overlapsRect?this.fieldManager.overlapsRect(rect):this.fieldManager.fields.some(field=>intersects(field,rect));
    if(fieldOverlap)return blocked("That site overlaps a designated field.");
    let woodland=false;
    for(let y=firstV;y<=lastV;y++)for(let x=firstU;x<=lastU;x++){
      const index=terrain.index(x,y);
      if(!terrain.land[index]||terrain.estuary[index]||terrain.lake?.[index]||(!this.#occupiedCell&&terrain.channel[index]))return blocked("The footprint must be on dry land.");
      const biome=terrain.biomeAt(x,y);
      if(constraint==="rock"&&!ROCK.has(biome))return blocked(placementHint(type));
      woodland ||= WOODLAND_BIOMES.has(biome);
    }
    const neighbors=[];
    if((constraint==="wood"&&!woodland)||(constraint==="water"&&!this.#waterAccess)){
      for(let x=firstU;x<=lastU;x++){if(v0===firstV)neighbors.push([x,firstV-1]);if(v1===lastV+1)neighbors.push([x,lastV+1]);}
      for(let y=firstV;y<=lastV;y++){if(u0===firstU)neighbors.push([firstU-1,y]);if(u1===lastU+1)neighbors.push([lastU+1,y]);}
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
      if(!water || (type === "water-mill" && (water.kind ?? water) === "lake")) return blocked(placementHint(type));
      waterEdge=water.edge;status="Adjacent to "+(water.kind??water)+(type==="water-mill"?" · 100% waterwheel efficiency":" · Fishing access");
    }
    if(this.#occupiedCell)for(let y=v0;y<v1;y+=PLACEMENT_CELL_SIZE)for(let x=u0;x<u1;x+=PLACEMENT_CELL_SIZE){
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
  create(type,u,v,rotation=0,appearance){
    const {reason,rect,status,waterEdge}=this.validate(type,u,v,rotation);if(reason)return null;
    while(this.buildings.some(b=>b.id===this.#nextId))this.#nextId++;
    const id=this.#nextId++;
    const stall = type === "market-stall" ? (
      Object.hasOwn(STALL_CANOPIES,appearance?.stallCanopy) && Number.isSafeInteger(appearance.stallSeed)
        ? {stallCanopy:appearance.stallCanopy,stallSeed:appearance.stallSeed} : randomStallAppearance()
    ) : null;
    const building={...rect,id,type,rotation,waterEdge,terrainStatus:status,
      ...(BUILDINGS[type].architecture==="hovel"?{appearanceSeed:hovelAppearance(siteSeed(rect))}:{}),
      ...stall,
      inventory:{input:{},output:{}},progress:0};
    this.buildings.push(building);this.dispatchEvent(new CustomEvent("footprintchange",{detail:building}));this.select(building);return building;
  }
  setStallCanopy(building, canopy) {
    if (building?.type !== "market-stall" || !this.buildings.includes(building) || !Object.hasOwn(STALL_CANOPIES, canopy)) return false;
    if (building.stallCanopy !== canopy) {
      building.stallCanopy = canopy;
      this.dispatchEvent(new Event("appearancechange"));
    }
    return true;
  }
  select(building){if(building===this.selected||(building&&!this.buildings.includes(building)))return;this.selected=building;this.dispatchEvent(new Event("selection"));}
  demolish(building){const index=this.buildings.indexOf(building);if(index<0)return;this.buildings.splice(index,1);if(this.selected===building)this.select(null);this.dispatchEvent(new CustomEvent("footprintchange",{detail:building}));}
  stockBatch(building){const {recipe,capacity}=BUILDINGS[building.type];if(!recipe||total(building.inventory.input)+total(recipe.inputs)>capacity)return false;for(const [item,amount] of Object.entries(recipe.inputs))building.inventory.input[item]=(building.inventory.input[item]??0)+amount;return true;}
  advance(tick){
    if(tick<=this.tick)return;const days=tick-this.tick;this.tick=tick;
    for(const building of this.buildings){
      const {recipe,capacity}=BUILDINGS[building.type];if(!recipe)continue;
      const {input,output}=building.inventory,room=()=>total(output)+total(recipe.outputs)<=capacity;
      if(!room()||!hasInputs(input,recipe.inputs))continue;
      building.progress+=days;
      while(building.progress>=recipe.days&&room()&&hasInputs(input,recipe.inputs)){
        building.progress-=recipe.days;
        for(const [item,amount] of Object.entries(recipe.inputs))input[item]-=amount;
        for(const [item,amount] of Object.entries(recipe.outputs))output[item]=(output[item]??0)+amount;
      }
      if(!room()||!hasInputs(input,recipe.inputs))building.progress=0;
    }
  }
}
