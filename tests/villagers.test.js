import test from "node:test";
import { provisionHeat } from "./settlement-fixtures.js";
import assert from "node:assert/strict";
import { BuildingManager, BUILDINGS, buildingCells, buildingFootprint, entranceSegment, productionStatus } from "../src/systems/BuildingManager.js";
import { ENTERTAINMENT, HIGH_MORALE, Villagers, entertainment, generations, isChild, occupation, skill } from "../src/systems/Villagers.js";
import { project, unproject } from "../src/world/grid.js";
import { hasInterior, makeFootpaths, route } from "../src/systems/Footpaths.js";

function settlement() {
  const land = new BuildingManager({index:()=>0,land:[true],estuary:[],channel:[],biomeAt:()=>0},{fields:[]});
  land.buildings = [];
  const sites = ["hovel-3x3","hovel-2x3-stone","hovel-2x2","hunters-lodge",
    "market-stall","small-storehouse","timber-church"].map((type,i) => land.create(type,i,0));
  const [house,,lodging,hunt,,store,church] = sites;
  store.inventory.output.Bread = 6;
  const sim = new Villagers(land,[{name:"Winchester",sites}]);
  const [v] = sim.villages;
  // Isolate work, schooling and family tests from winter exposure.
  provisionHeat(v,land.tick,360,4);
  const [father,mother,child] = v.residents;
  return {land,sim,v,house,lodging,hunt,store,church,father,mother,child};
}

test("two families and two lodgers, four generations on both sides", () => {
  const {v,land,father,mother,child,house,lodging} = settlement();
  assert.equal(v.residents.length,9);
  // Housed, fed and churched adults reach 85 without a tavern; children 100.
  assert.ok(v.morale >= HIGH_MORALE && v.morale < 100);
  assert.equal(father.morale,100-ENTERTAINMENT);
  assert.equal(child.morale,100);
  assert.equal(father.spouse,mother);
  assert.deepEqual(child.parents,[father,mother]);
  assert.deepEqual(generations(child).map(row=>row.length),[1,2,4,8]);
  assert.ok(v.occupants(house).every(p=>p.family === child.family));
  assert.equal(v.occupants(lodging).length,2);
  assert.ok(v.occupants(lodging).every(p=>!p.spouse));
  land.demolish(house);
  assert.equal(father.home,null);
  assert.equal(child.home,null);
  assert.ok(child.morale < 100);
  const replacement = land.create("hovel-3x3-stone",0,0);
  assert.equal(v.occupants(replacement).length,4);
});

test("a staffed tavern takes ale from the brew house and adults drink it for morale", () => {
  const {v,land,sim,father,mother,child} = settlement();
  const tavern = land.create("tavern",8,0);
  const brew = land.create("brew-house",10,0);
  brew.inventory.output.Ale = 4;
  if (!v.workers(tavern).length) {
    v.assign(mother,null);
    assert.ok(v.assign(mother,tavern));
  }
  sim.advance(1);
  assert.equal(brew.inventory.output.Ale,0);
  const adults = v.residents.filter(p=>!isChild(p)).length;
  assert.equal(tavern.inventory.input.Ale,4-Math.ceil(adults/8));
  assert.equal(father.entertainment,ENTERTAINMENT);
  assert.equal(father.morale,100);
  assert.equal(entertainment(child),ENTERTAINMENT);
  // Adults call in every other day, so the next day pours nothing.
  const ale = tavern.inventory.input.Ale, servings = v.aleServings;
  sim.advance(2);
  assert.equal(tavern.inventory.input.Ale,ale);
  assert.equal(v.aleServings,servings);
  assert.ok(father.morale < 100);
  // Without a tavern the cheer fades away.
  land.demolish(tavern);
  sim.advance(8);
  assert.equal(father.entertainment,0);
});

test("a tavern without an innkeeper serves nothing", () => {
  const {v,land,sim,father} = settlement();
  const tavern = land.create("tavern",8,0);
  for (const p of v.workers(tavern)) v.assign(p,null);
  tavern.inventory.input.Ale = 3;
  sim.advance(2);
  assert.equal(tavern.inventory.input.Ale,3);
  assert.equal(father.entertainment,0);
});

test("only assigned adults run recipes and practice stays with a trade", () => {
  const {v,sim,land,hunt,father,mother,child} = settlement();
  assert.equal(v.assign(child,hunt),false);
  assert.equal(v.assign(v.residents.at(-1),hunt),false);
  assert.equal(skill(father),"Unskilled");
  sim.advance(2);
  assert.equal(hunt.inventory.output.Game,1);
  sim.advance(60);
  assert.equal(skill(father),"Skilled");
  assert.equal(hunt.workRate,2.5);
  sim.advance(300);
  assert.equal(skill(father),"Highly skilled");
  assert.equal(hunt.workRate,3);
  const mill = land.create("windmill",8,0);
  assert.ok(v.assign(father,mill));
  assert.equal(occupation(father),"Miller");
  assert.equal(skill(father),"Unskilled");
  assert.ok(v.assign(father,hunt));
  assert.equal(skill(father),"Highly skilled");
  assert.ok(v.assign(father,null));
  assert.ok(v.assign(mother,null));
  assert.equal(productionStatus(hunt),"Waiting for workers");
  const progress = hunt.progress;
  sim.advance(301);
  assert.equal(hunt.progress,progress);
});

test("school, adulthood, transferable skills and demolition", () => {
  const {v,land,sim,child,father} = settlement();
  const school = land.create("school",8,0);
  assert.equal(BUILDINGS.school.category,"civic");
  assert.ok(v.assign(child,school));
  assert.equal(occupation(child),"Pupil");
  sim.advance(60);
  assert.equal(skill(child),"Skilled");
  child.age = 15; child.birthday = 61;
  sim.advance(61);
  assert.equal(isChild(child),false);
  assert.equal(child.school,null);
  v.assign(father,null);
  assert.ok(v.assign(child,v.sites.find(b=>b.type==="hunters-lodge")));
  assert.equal(skill(child),"Skilled");
  assert.ok(v.assign(v.residents[3],school));
  land.demolish(school);
  assert.ok(v.residents.every(p=>!p.school && p.work !== school));
});

test("daily portions, hunger, starvation, and retention of deceased family", () => {
  const {sim,v,land,hunt,store,child,father,church} = settlement();
  land.demolish(hunt);
  land.demolish(church);
  assert.equal(child.service,false);
  assert.equal(father.work,null);
  store.inventory.output.Bread = 1;
  sim.advance(2);
  assert.equal(v.food,6);
  sim.advance(10);
  assert.ok(child.hunger > 0 && child.morale < 50);
  sim.advance(25);
  assert.equal(v.residents.length,0);
  assert.equal(father.status,"Died of starvation");
  assert.equal(child.parents[0],father);
});

test("aging and monthly migration respond to housing and morale", () => {
  const {v,land,sim,father,church} = settlement();
  father.age = father.lifespan-1;
  father.birthday = 1;
  sim.advance(1);
  assert.equal(father.status,"Died of old age");
  land.create("hovel-2x3",8,0);
  sim.advance(30);
  assert.equal(v.residents.length,11);
  land.demolish(church);
  for (const b of v.homes) land.demolish(b);
  assert.ok(v.morale < 55);
  sim.advance(60);
  assert.ok(v.residents.length < 11);
  assert.ok(v.records.some(p=>p.status==="Moved away"));
});

test("isolated hamlets have separate food, schools and jobs", () => {
  const {v,land,sim,child} = settlement();
  const home = land.create("hovel-3x3",80,0);
  const school = land.create("school",81,0);
  assert.notEqual(sim.forSite(home),v);
  assert.equal(v.assign(child,school),false);
  assert.equal(sim.forSite(home).residents.length,3);
  sim.advance(30);
  assert.equal(sim.forSite(home).food,30);
  sim.advance(75);
  assert.equal(sim.forSite(home).residents.length,0);
  assert.equal(v.residents.length,9);
});

test("walking detours around footprints, rejects diagonal gaps and uses crossings", () => {
  const detour = route([0,0],[2,0],(x,y)=>x===1 && y===0 ? 0 : 1);
  assert.equal(detour.length,5);
  assert.deepEqual(route([0,0],[1,1],(x,y)=>x===y ? 1 : 0),[]);
  const bridge = route([0,0],[2,0],(x,y)=>x!==1 || y===2 ? 1 : 0);
  assert.equal(bridge.length,7);
});

test("waiting for inputs earns no practice and a miller retains training between mills", () => {
  const {v,land,sim,father,store} = settlement();
  const mill = land.create("windmill",8,0);
  const other = land.create("windmill",9,0);
  assert.ok(v.assign(father,mill));
  sim.advance(5);
  assert.equal(father.practice.Miller,0);
  // Inputs are no longer conjured: the mill draws real grain from the store.
  store.inventory.output["Wheat Grain"] = 2;
  sim.advance(10);
  assert.equal(mill.inventory.output.Flour,2);
  assert.equal(store.inventory.output["Wheat Grain"],0);
  assert.equal(father.practice.Miller,2);
  assert.ok(v.assign(father,other));
  assert.equal(father.practice.Miller,2);
});

test("a new household can form and have a child without exceeding hovel capacity", () => {
  const {v,sim,land,lodging} = settlement();
  const [a,b] = v.occupants(lodging);
  assert.notEqual(a.gender,b.gender);
  sim.advance(359);
  const home = land.create("hovel-3x3",8,0);
  sim.advance(360);
  assert.equal(a.spouse,b);
  assert.equal(b.spouse,a);
  assert.equal(a.home,home);
  const [baby] = a.children;
  assert.equal(baby.age,0);
  assert.ok(baby.parents.includes(b));
  assert.equal(baby.home,home);
  assert.equal(v.occupants(home).length,3);
  assert.equal(generations(baby).length,4);
});

test("a paused calendar, a fast-forward and split days yield consistent totals", () => {
  const first = settlement(), second = settlement();
  first.sim.advance(12.5);
  const progress = first.hunt.progress;
  first.sim.advance(12.5);
  assert.equal(first.hunt.progress,progress);
  for (let t = .25; t <= 12.5; t += .25) second.sim.advance(t);
  assert.equal(first.v.food,second.v.food);
  assert.equal(first.father.practice.Hunter,second.father.practice.Hunter);
  assert.equal(first.hunt.progress,second.hunt.progress);
});

test("visits use the entrance in both directions, including field deliveries",()=>{
  const {land,house,store,church,v} = settlement();
  const stall = v.sites.find(b=>b.type==="market-stall");
  const paths = makeFootpaths(land,new EventTarget(),{distance:()=>9},{distance:()=>10},
    ()=>true);
  const door = site=>project(...entranceSegment(site).mid);
  const walk = paths(house,church);
  assert.deepEqual(walk[0],door(house));
  assert.deepEqual(walk.at(-1),door(church));
  assert.deepEqual(paths(church,house),[...walk].reverse());
  assert.ok(hasInterior(house) && hasInterior(church));
  assert.equal(hasInterior(stall),false);
  assert.notDeepEqual(paths(house,stall).at(-1),door(stall));
  const field = [4.0625,1.0625];
  assert.deepEqual(paths(field,store).at(-1),door(store));
  assert.deepEqual(paths(store,field)[0],door(store));
  assert.deepEqual(paths(store,field).at(-1),project(...field));
});

test("brew house uses 4 by 5 cells and rotates with its entrance",()=>{
  for (let rotation=0;rotation<4;rotation++) {
    const rect = buildingFootprint("brew-house",0,0,rotation);
    assert.equal(buildingCells(rect).length,20);
    assert.deepEqual([rect.u1*8,rect.v1*8],rotation%2 ? [5,4] : [4,5]);
    assert.equal(entranceSegment({...rect,type:"brew-house",rotation}).edge,(rotation+2)%4);
  }
});

test("construction preserves progress and only replaces the blocked part of a walk",()=>{
  const {land} = settlement();
  const house = land.create("hovel-2x3",1,2);
  const church = land.create("timber-church",6,2);
  const roads = new EventTarget();
  const paths = makeFootpaths(land,roads,{distance:()=>9},{distance:()=>10},
    ()=>true);
  const original = paths(house,church);
  const distance = 3.6;
  const revision = paths.revision;
  assert.ok(land.create("bakery",8,2));
  assert.ok(paths.revision>revision);
  assert.equal(paths.repair(original,distance,house,church),original);
  const [u,v] = unproject(...original[Math.floor(original.length/2)]);
  const block = land.create("small-granary",Math.floor(u*8)/8,Math.floor(v*8)/8);
  assert.ok(block);
  const detour = paths.repair(original,distance,house,church);
  assert.notDeepEqual(detour,original);
  assert.deepEqual(detour.slice(0,5),original.slice(0,5));
  assert.deepEqual(detour.at(-1),original.at(-1));
  for (const point of detour.slice(1,-1)) assert.notEqual(land.buildingAt(...unproject(...point)),block);
  assert.equal(paths.repair(original,original.length-.5,house,church),original);
  land.demolish(block);
  assert.equal(paths.repair(detour,distance,house,church),detour);
  roads.dispatchEvent(new Event("roadplaced"));
  assert.equal(paths.repair(detour,distance,house,church),detour);
});
