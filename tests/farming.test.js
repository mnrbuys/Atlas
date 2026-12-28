import test from "node:test";
import { provisionHeat } from "./settlement-fixtures.js";
import assert from "node:assert/strict";
import { BuildingManager, BUILDINGS } from "../src/systems/BuildingManager.js";
import { FieldManager } from "../src/systems/FieldManager.js";
import { Villagers } from "../src/systems/Villagers.js";
import { farmRows } from "../src/systems/FarmWork.js";
import { fieldCells } from "../src/systems/field-shape.js";
import { project, unproject } from "../src/world/grid.js";
import { makeFootpaths, WALK_SPEED } from "../src/systems/Footpaths.js";
import { harvestCount } from "../src/render/harvest-art.js";

function setup() {
  const terrain = {index:()=>0,land:[true],estuary:[],channel:[],biomeAt:()=>0};
  const fields = new FieldManager(terrain,60);
  fields.fields = [];
  // One step per trip to keep the test independent of generated terrain.
  const point = a => project(...(Array.isArray(a) ? a : [a.u0,a.v0]));
  fields.path = (from,to)=>[point(from),point(to)];
  const land = new BuildingManager(terrain,fields,60);
  land.buildings = [];
  const sites = ["hovel-3x3","hovel-2x3-stone","hovel-2x2","hunters-lodge",
    "market-stall","small-storehouse","timber-church"].map((type,i) => land.create(type,i,0));
  sites[5].inventory.output.Bread = 6;
  const sim = new Villagers(land,[{name:"Winchester",sites}]);
  const [v] = sim.villages;
  // Keep all three households heated through the second winter.
  provisionHeat(v,land.tick,600,3);
  const farm = land.create("small-farmhouse",7,0);
  const [worker] = v.workers(farm);
  const field = fields.create({u0:7,v0:1,u1:8,v1:2});
  return {land,fields,sim,v,farm,worker,field};
}

test("unplowed fallow ground stays idle and missing staff halts plowing",()=>{
  const {sim,v,fields,field,farm,worker} = setup();
  sim.advance(64);
  assert.equal(field.stage,"Unplowed");
  assert.equal(worker.practice.Farmer,0);
  fields.changeCrop(field,"barley");
  sim.advance(65);
  assert.equal(worker.farmTask.action,"Plowing");
  const done = field.pass.done;
  assert.ok(done>0 && done<8);
  assert.equal(field.rows[1].done,0);
  v.assign(worker,null);
  sim.advance(70);
  assert.equal(field.pass.done,done);
  v.assign(worker,farm);
  sim.advance(71);
  assert.ok(field.pass.done>done);
  sim.advance(90.5);
  assert.equal(worker.farmTask.action,"Sowing");
  sim.advance(105);
  assert.equal(field.stage,"Sown");
  sim.advance(150);
  assert.equal(field.stage,"Growing");
  v.assign(worker,null);
  sim.advance(255);
  assert.equal(field.stage,"Ripe");
  assert.equal(field.produce,0);
  v.assign(worker,farm);
  sim.advance(257);
  assert.equal(worker.farmTask.action,"Harvesting");
  sim.advance(280);
  assert.equal(field.stage,"Stubble");
  assert.ok(field.produce>0);
});

test("workers own separate rows, share time across plots and respect trade skill",()=>{
  const {sim,v,fields,field,farm,worker} = setup();
  const other = fields.create({u0:8,v0:1,u1:9,v1:2});
  const second = v.residents.find(p=>p.work?.type==="market-stall");
  assert.ok(v.assign(second,farm));
  worker.practice.Farmer = 180;
  for (const plot of [field,other]) fields.changeCrop(plot,"wheat");
  sim.advance(61);
  assert.notEqual(second.farmTask.row,worker.farmTask.row);
  assert.equal(worker.farmTask.row.done,1.5*second.farmTask.row.done);
  assert.equal(other.pass.done,0);
  fields.demolish(field);
  assert.equal(worker.farmTask,null);
  sim.advance(80);
  assert.equal(other.stage,"Plowed");
  sim.advance(273);
  assert.equal(other.stage,"Sowing");
  sim.advance(560);
  assert.equal(other.stage,"Growing");
});

test("field inventory survives a missing or full granary and later delivery conserves units",()=>{
  const {sim,land,fields,field,worker} = setup();
  fields.changeCrop(field,"barley");
  sim.advance(245);
  const amount = field.produce;
  assert.ok(amount>1);
  assert.equal(field.product,"Barley");
  fields.changeCrop(field,"flax");
  fields.replow(field);
  sim.advance(300);
  assert.equal(field.produce,amount);
  assert.equal(field.crop,"barley");
  const bin = land.create("small-granary",9,1);
  bin.inventory.output.Flax = BUILDINGS[bin.type].capacity-1;
  sim.advance(300+1.5/WALK_SPEED);
  assert.equal(worker.farmTask.action,"Carrying");
  sim.advance(300+2.5/WALK_SPEED);
  assert.ok(worker.farmTask.unloading > 0);
  assert.equal(field.produce,amount);
  assert.equal(bin.inventory.output.Barley,undefined);
  sim.advance(306);
  assert.equal(bin.inventory.output.Barley,1);
  assert.equal(field.produce,amount-1);
  const large = land.create("granary",10,1);
  sim.advance(310);
  assert.equal(large.inventory.output.Barley,amount-1);
  assert.equal(field.delivered,amount);
  assert.equal(field.produce,0);
  sim.advance(330);
  assert.equal(large.inventory.output.Barley,amount-1);
});

test("farm demolition frees the worker, a replacement can finish the field",()=>{
  const {sim,land,fields,field,worker,farm} = setup();
  fields.changeCrop(field,"flax");
  sim.advance(62);
  const done = field.pass.done;
  land.demolish(farm);
  assert.equal(worker.farmTask,null);
  sim.advance(66);
  assert.equal(field.pass.done,done);
  const next = land.create("farmhouse",7,0);
  sim.advance(70);
  assert.equal(field.farmhouse,next);
  assert.ok(field.pass.done>done);
});

test("concave fields split interrupted rows, working each covered cell once",()=>{
  const plot = {u0:0,v0:0,u1:2,v1:1,poly:[[0,0],[2,0],[2,1],[1.5,1],[1.5,.5],[.5,.5],[.5,1],[0,1]]};
  const rows = farmRows(plot);
  assert.equal(rows.length,12);
  assert.deepEqual(rows.flatMap(r=>r.cells).sort(),[...fieldCells(plot)].sort());
  for (const {cells} of rows) for(let i=1;i<cells.length;i++)
    assert.equal(Math.abs(cells[i][0]-cells[i-1][0]),1/8);
});

test("farmers bypass unreachable storage and retry an interrupted delivery",()=>{
  const {sim,land,fields,field,worker} = setup();
  fields.changeCrop(field,"barley");
  sim.advance(245);
  const amount = field.produce;
  const blocked = land.create("small-granary",9,1);
  const open = land.create("granary",10,1);
  const route = fields.path;
  fields.path = (from,to)=>to===blocked ? [] : route(from,to);
  sim.advance(245+1.5/WALK_SPEED);
  assert.equal(worker.farmTask.bin,open);
  assert.equal(worker.farmTask.action,"Carrying");
  land.demolish(open);
  sim.advance(250);
  assert.equal(field.produce,amount);
  assert.deepEqual(blocked.inventory.output,{});
  fields.path = route;
  sim.advance(260);
  assert.equal(blocked.inventory.output.Barley,amount);
  assert.equal(field.produce,0);
});

test("a cleared spring plot is prepared and harvested again the next year",()=>{
  const {sim,land,fields,field} = setup();
  const bin = land.create("granary",9,1);
  fields.changeCrop(field,"barley");
  sim.advance(250);
  const firstHarvest = bin.inventory.output.Barley;
  assert.ok(firstHarvest>0);
  sim.advance(404);
  assert.equal(field.stage,"Stubble");
  sim.advance(410);
  assert.equal(field.stage,"Plowing");
  sim.advance(460);
  assert.equal(field.stage,"Growing");
  sim.advance(600);
  assert.ok(bin.inventory.output.Barley>firstHarvest);
  assert.equal(field.produce,0);
});

test("layout changes validate before touching a row, rebuild the plot and keep its settings",()=>{
  const {sim,fields,field,worker} = setup();
  fields.changeCrop(field,"barley");
  fields.rename(field,"Hill Acre");
  field.autoFallow = true;
  sim.advance(62);
  const task = worker.farmTask;
  const other = fields.create({u0:8,v0:1,u1:9,v1:2});
  const occupied = {u0:7,v0:1,u1:8.25,v1:2};
  assert.match(fields.validate(occupied,null,field),/overlap/);
  assert.equal(fields.amend(field,occupied),false);
  assert.equal(fields.amend(field,{u0:7,v0:1,u1:8,v1:2}),true);
  assert.equal(worker.farmTask,task);
  assert.equal(field.tasks.size,1);
  field.fertility = 73;
  const cut = {u0:7,v0:1,u1:8,v1:2,poly:[[7,1],[8,1],[8,1.5],[7.5,2],[7,2]]};
  assert.ok(fields.amend(field,cut));
  assert.equal(worker.farmTask,null);
  assert.equal(field.tasks.size,0);
  assert.equal(field.stage,"Unplowed");
  assert.equal(field.name,"Hill Acre");
  assert.equal(field.crop,"barley");
  assert.equal(field.autoFallow,true);
  assert.equal(field.fertility,73);
  assert.equal(fields.fieldAt(7.94,1.94),null);
  assert.equal(fields.fieldAt(8.1,1.94),other);
  assert.ok(fields.amend(field,{u0:7,v0:1,u1:7.75,v1:2}));
  assert.equal(field.poly,undefined);
  sim.advance(64);
  assert.equal(field.pass.total,48);
  assert.ok(field.rows.includes(worker.farmTask.row));
});

test("shrinking a planted plot keeps its crop and expansion cannot create ripe land",()=>{
  const {sim,fields,field} = setup();
  fields.changeCrop(field,"barley");
  sim.advance(150);
  const harvestDate = field.ripeAt;
  assert.equal(field.stage,"Growing");
  assert.ok(fields.amend(field,{u0:7,v0:1,u1:7.5,v1:2}));
  assert.equal(field.ripeAt,harvestDate);
  assert.equal(field.stage,"Growing");
  assert.ok(fields.amend(field,{u0:7,v0:1,u1:8,v1:2}));
  assert.equal(field.stage,"Unplowed");
  sim.advance(250);
  assert.equal(field.produce,0);
});

test("amending a harvested field retains waiting produce and reroutes pickup",()=>{
  const {sim,fields,field,land,worker} = setup();
  fields.changeCrop(field,"barley");
  sim.advance(245);
  const grain = field.produce;
  const bin = land.create("small-granary",9,1);
  sim.advance(245+1.5/WALK_SPEED);
  assert.equal(worker.farmTask.action,"Carrying");
  assert.ok(fields.amend(field,{u0:7,v0:1,u1:7.5,v1:1.5}));
  assert.equal(worker.farmTask,null);
  assert.equal(fields.fieldAt(...field.pile),field);
  assert.equal(field.produce,grain);
  sim.advance(250);
  assert.equal(bin.inventory.output.Barley,grain);
  assert.equal(field.produce,0);
});

test("automatic fallow pauses plowing and resumes the selected crop at 50%",()=>{
  const {sim,fields,field,worker} = setup();
  fields.changeCrop(field,"barley");
  field.fertility = 49;
  sim.advance(61);
  const worked = field.pass.done;
  assert.ok(worked>0);
  field.autoFallow = true;
  sim.advance(67);
  assert.equal(worker.farmTask,null);
  assert.equal(field.pass.done,worked);
  assert.ok(field.fertility>49.9 && field.fertility<50);
  sim.advance(69);
  assert.equal(field.fertility,50);
  assert.ok(field.pass.done>worked);
  assert.equal(field.crop,"barley");
  sim.advance(150);
  assert.equal(field.stage,"Growing");
  assert.ok(field.fertility<50);
  sim.advance(240);
  assert.ok(field.produce>0);
  const after = field.fertility;
  sim.advance(245);
  assert.ok(field.fertility>after);
});

test("recovery allows deliveries and switching it off releases the plot",()=>{
  const {sim,fields,field,land} = setup();
  fields.changeCrop(field,"barley");
  field.fertility = 20;
  sim.advance(245);
  const grain = field.produce;
  assert.ok(grain>0);
  field.autoFallow = true;
  const bin = land.create("granary",9,1);
  fields.replow(field);
  sim.advance(410);
  assert.equal(bin.inventory.output.Barley,grain);
  assert.equal(field.stage,"Stubble");
  assert.ok(field.fertility<50);
  fields.replow(field);
  assert.equal(field.plowRequested,false);
  field.autoFallow = false;
  sim.advance(412);
  assert.equal(field.stage,"Plowing");
});

test("harvest stacks simplify at each zoom level and disappear when collected",()=>{
  const counts = units=>[0,1,2].map(lod=>harvestCount(units,lod));
  assert.deepEqual(counts(12),[6,3,1]);
  assert.deepEqual(counts(6),[3,2,1]);
  assert.deepEqual(counts(1),[1,1,1]);
  assert.deepEqual(counts(0),[0,0,0]);
});

test("a farmer carrying grain detours around new construction without restarting the delivery",()=>{
  const {sim,land,fields,field,worker} = setup();
  fields.changeCrop(field,"barley");
  sim.advance(245);
  const harvest = field.produce;
  fields.path = makeFootpaths(land,new EventTarget(),{distance:()=>9},{distance:()=>10},
    ()=>true);
  const bin = land.create("granary",12,1);
  // Wait for pickup on the real gated path, then obstruct the delivery leg.
  for(let day=246;day<=255 && worker.farmTask?.action!=="Carrying";day++) sim.advance(day);
  const pickup=land.tick;
  const task = worker.farmTask;
  assert.equal(task.action,"Carrying");
  const {position,path,travel} = task;
  const [u,v] = unproject(...path[Math.floor(path.length/2)]);
  const obstruction = land.create("bakery",Math.floor(u*8)/8,Math.floor(v*8)/8);
  assert.ok(obstruction);
  sim.advance(pickup+.001);
  assert.equal(worker.farmTask,task);
  assert.ok(task.travel > travel && task.travel < travel+.01);
  assert.ok(Math.hypot(task.position[0]-position[0],task.position[1]-position[1]) < .1);
  assert.notDeepEqual(task.path,path);
  for (const point of task.path) assert.notEqual(land.buildingAt(...unproject(...point)),obstruction);
  sim.advance(300);
  assert.equal(bin.inventory.output.Barley,harvest);
  assert.equal(field.produce,0);
});
