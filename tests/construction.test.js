import test from "node:test";
import { provisionHeat } from "./settlement-fixtures.js";
import assert from "node:assert/strict";
import { BuildingManager, constructionPhase, nearestFarmhouse, productionStatus } from "../src/systems/BuildingManager.js";
import { waitingReason, WORKSHOP } from "../src/systems/Construction.js";
import { FieldManager } from "../src/systems/FieldManager.js";
import { unproject, snapPlacementCell } from "../src/world/grid.js";
import { makeFootpaths, WALK_SPEED } from "../src/systems/Footpaths.js";
import { Villagers, occupation } from "../src/systems/Villagers.js";

function town() {
  const terrain = {index:()=>0,land:[true],estuary:[],channel:[],biomeAt:()=>0};
  const fields = new FieldManager(terrain);
  fields.fields = [];
  const land = new BuildingManager(terrain,fields);
  land.buildings = [];
  const roads = new EventTarget();
  fields.path = makeFootpaths(land,roads,{distance:()=>Infinity},{distance:()=>Infinity},
    ()=>true);
  const sites = ["hovel-3x3","hovel-2x3","hovel-2x2","hunters-lodge","market-stall",
    "small-storehouse","timber-church",WORKSHOP].map((type,i)=>land.create(type,i,2));
  sites[5].inventory.output.Bread=6;
  const workshop = sites.at(-1);
  const sim = new Villagers(land,[{name:"Winchester",sites}]);
  const [v] = sim.villages;
  provisionHeat(v,land.tick,60,4);
  const [builder] = v.workers(workshop);
  return {land,sim,v,workshop,builder,fields};
}

test("placement reserves land, then a builder walks, hammers and hands over at 100%",()=>{
  const {land,sim,v,builder,workshop} = town();
  assert.equal(occupation(builder),"Builder");
  assert.equal(workshop.workerCount,1);
  const changes = [];
  const site = land.place("bakery",6,4);
  land.addEventListener("appearancechange",()=>changes.push(constructionPhase(site)));
  let completed=0;
  land.addEventListener("completed",()=>completed++);
  assert.equal(site.completion,0);
  assert.equal(constructionPhase(site),1);
  assert.equal(land.buildingAt(6.2,4.2),site);
  assert.equal(land.place("school",6,4),null);
  assert.equal(sim.forSite(site),undefined);
  assert.equal(v.assign(builder,site),false);
  assert.equal(land.stockBatch(site),false);
  assert.equal(productionStatus(site),"Under construction");
  sim.advance(.3);
  assert.equal(builder.buildTask.site,site);
  assert.ok(!builder.buildTask.action);
  assert.equal(site.completion,0);
  // The final approach to the work face costs one extra walking step.
  const arrival = builder.buildTask.path.length/WALK_SPEED;
  sim.advance(arrival);
  assert.equal(site.completion,0);
  sim.advance(arrival+1);
  assert.equal(builder.buildTask.action,"Hammering");
  assert.ok(site.completion>0 && site.completion<33);
  const days = site.construction.required;
  sim.advance(16);
  assert.deepEqual(changes,[2,3,0]);
  assert.equal(completed,1);
  assert.equal(site.completion,100);
  assert.equal(land.projects.size,0);
  assert.equal(sim.forSite(site),v);
  assert.equal(builder.buildTask,null);
  assert.ok(Math.abs(builder.practice.Builder-days)<1e-8);
  // Workers now fetch real ingredients. Hand stocking stays disabled.
  assert.equal(land.stockBatch(site),false);
  assert.equal(site.progress,0);
  assert.equal(v.assign(builder,site),true);
  sim.advance(20);
  assert.equal(site.progress,0);
  assert.equal(site.inventory.output.Bread,undefined);
  const supply = v.sites.find(b=>b.type==="small-storehouse").inventory.output;
  supply.Flour=2;
  supply.Firewood=1;
  sim.advance(55);
  assert.equal(supply.Flour,0);
  assert.equal(supply.Firewood,0);
  assert.equal(site.inventory.output.Bread,3);
});

test("a queued farmhouse waits for a workshop and a new hamlet's founder",()=>{
  const {sim,land,fields}=town();
  const farm = land.place("small-farmhouse",40,40);
  sim.advance(1);
  assert.equal(farm.completion,0);
  assert.match(waitingReason(sim,farm),/Place a Builders/);
  const workshop = land.place(WORKSHOP,41,40);
  const village=sim.near(40,40);
  const [p] = village.residents;
  sim.advance(2);
  assert.equal(occupation(p),"Builder");
  assert.equal(p.buildTask.site,workshop);
  assert.equal(farm.completion,0);
  assert.equal(nearestFarmhouse(farm,land.buildings),null);
  sim.advance(12);
  assert.equal(workshop.completion,100);
  assert.equal(p.work,workshop);
  assert.equal(fields.farmhouse(farm),null);
  sim.advance(24);
  assert.equal(farm.completion,100);
  assert.equal(fields.farmhouse(farm),farm);
});

test("no housing or services before completion, even when a replacement is on the same site",()=>{
  const {land,sim,v}=town();
  const [father]=v.residents;
  land.demolish(father.home);
  land.demolish(v.sites.find(b=>b.type==="timber-church"));
  const replacement = land.place("hovel-3x3",0,2);
  const church = land.place("stone-church",6,2);
  assert.equal(father.home,null);
  assert.equal(father.service,false);
  for(let day=1; day<=30 && replacement.construction; day++) sim.advance(day);
  assert.equal(replacement.completion,100);
  assert.equal(father.home,replacement);
  assert.equal(father.service,false);
  assert.equal(sim.forSite(church),undefined);
  for(let day=land.tick+1; day<=60 && church.construction; day++) sim.advance(day);
  assert.equal(church.completion,100);
  assert.equal(father.service,true);
  assert.equal(sim.forSite(church),v);
});

test("a paused or interrupted job retains work, and demolition frees the crew",()=>{
  const {land,sim,v,builder,workshop} = town();
  const site = land.place("stone-church",6,4,1,undefined,true);
  sim.advance(5);
  const progress = site.completion;
  assert.ok(progress>0);
  v.assign(builder,null);
  assert.equal(site.construction.crew.size,0);
  sim.advance(7);
  assert.match(waitingReason(sim,site),/Assign/);
  assert.equal(site.completion,progress);
  v.assign(builder,workshop);
  sim.advance(9);
  assert.ok(site.completion>progress);
  land.demolish(workshop);
  assert.equal(builder.buildTask,null);
  const frozen=site.completion;
  sim.advance(12);
  assert.equal(site.completion,frozen);
  const second=land.place(WORKSHOP,7,2);
  for(let day=land.tick+1; day<=30 && second.construction; day++) sim.advance(day);
  assert.equal(second.completion,100);
  // The builder can take a new assignment on the next update.
  sim.advance(land.tick+1);
  assert.equal(builder.buildTask.site,site);
  land.demolish(site);
  assert.equal(builder.buildTask,null);
  assert.equal(land.projects.size,0);
  sim.advance(40);
  assert.ok(!v.sites.includes(site));
});

test("skilled builders share one project at distinct work spots and earn only active practice",()=>{
  const {land,sim,v,workshop,builder} = town();
  const [other]=v.workers(v.sites.find(s=>s.type==="hunters-lodge"));
  v.assign(other,workshop);
  other.practice.Builder=60;
  const site = land.place("stone-church",7,3);
  // Measure a full day with both builders already at their work spots.
  for(let day=1; day<=5 && !(builder.buildTask?.action && other.buildTask?.action); day++) sim.advance(day);
  const job=site.construction;
  assert.equal(job.crew.size,2);
  assert.notEqual(builder.buildTask.spot,other.buildTask.spot);
  assert.equal(other.buildTask.action,"Hammering");
  assert.equal(builder.buildTask.action,"Hammering");
  const initial=site.completion;
  const start=land.tick;
  sim.advance(start);
  assert.equal(site.completion,initial);
  sim.advance(start+1);
  assert.ok(Math.abs(site.completion-initial-225/job.required)<1e-8);
  assert.equal(builder.buildTask.action,"Hammering");
  v.remove(other,"Moved away");
  assert.equal(job.crew.size,1);
  const partial=site.completion;
  sim.advance(start+2);
  assert.ok(Math.abs(site.completion-partial-100/job.required)<1e-8);
});

test("an unreachable site stays queued, then resumes when the route reopens",()=>{
  const {land,sim,fields,builder}=town();
  const path=fields.path;
  const blocked = land.place("hovel-2x2",7,4);
  fields.path=(from,to)=>to[1]>3 ? [] : path(from,to);
  const next = land.place("market-stall",5.5,2.5);
  sim.advance(3);
  assert.equal(blocked.completion,0);
  assert.match(waitingReason(sim,blocked),/clear path/);
  assert.equal(builder.buildTask.site,next);
  sim.advance(8);
  assert.equal(next.completion,100);
  fields.path=path;
  sim.advance(19);
  assert.equal(blocked.completion,100);
});

test("placing another building reroutes the same builder without restarting the trip",()=>{
  const {land,sim,builder}=town();
  const site=land.place("stone-church",7,7);
  sim.advance(.4);
  const task=builder.buildTask;
  const {position,path,travel}=task;
  const [x,y]=unproject(...path[Math.floor(path.length/2)]).map(snapPlacementCell);
  const neighbour=land.place("hovel-2x2",x,y);
  assert.ok(neighbour);
  sim.advance(.401);
  assert.equal(builder.buildTask,task);
  assert.equal(task.site,site);
  assert.notEqual(task.path,path);
  assert.ok(task.travel>travel && task.travel<travel+.01);
  assert.ok(Math.hypot(task.position[0]-position[0],task.position[1]-position[1])<.1);
  assert.ok(!task.path.some(point=>land.buildingAt(...unproject(...point))===neighbour));
  const onSite = task.path.length/WALK_SPEED+1;
  sim.advance(onSite);
  assert.ok(site.completion>0);
  assert.equal(neighbour.completion,0);
  const [u,v]=task.target.map(snapPlacementCell);
  assert.ok(land.place("market-stall",u,v));
  sim.advance(onSite+3);
  assert.equal(builder.buildTask.site,site);
  assert.notDeepEqual(builder.buildTask.target,task.target);
  assert.equal(builder.buildTask.action,"Hammering");
});
