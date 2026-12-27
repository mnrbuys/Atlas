import test from "node:test";
import assert from "node:assert/strict";
import { Biome } from "../src/config.js";
import { BuildingManager,buildings as allBuildings } from "../src/systems/BuildingManager.js";
import { FieldManager,fields as allFields } from "../src/systems/FieldManager.js";
import { RoadManager } from "../src/systems/RoadManager.js";
import { Calendar } from "../src/systems/Calendar.js";
import { Villagers } from "../src/systems/Villagers.js";
import { makeFootpaths } from "../src/systems/Footpaths.js";
import { WORKSHOP } from "../src/systems/Construction.js";
import { GARDEN } from "../src/systems/Gardens.js";
import { captureBaseline,listSaves,writeSave,applyGame } from "../src/systems/SaveGame.js";
import { makeRoadPainter,roadPlacementCell } from "../src/render/roads.js";
import { PLACEMENT_CELL_SIZE as CELL } from "../src/world/grid.js";
import { createGameSession,babylonStorage,validateSave } from "../src/babylon/game-session.js";
import { buildingCandidate,plotCandidate,commitPlacement } from "../src/babylon/placement.js";

function setup(biome=Biome.GRASSLAND){
  allBuildings.length=allFields.length=0;
  const terrain={index:()=>0,land:[true],estuary:[],lake:[],channel:[],biomeAt:()=>biome};
  const calendar=new Calendar({month:3,speed:10});
  const fields=new FieldManager(terrain,calendar.tick),buildings=new BuildingManager(terrain,fields,calendar.tick),roadManager=new RoadManager();
  fields.setBuildingOverlap(rect=>buildings.overlaps(rect));
  const waterways={distance:()=>50}, layer=makeRoadPainter([],waterways,()=>true);
  roadManager.configure({existing:layer.existing,prepare:layer.prepare,pick:layer.pick,waterways,landAt:()=>true,obstacle(u,v,size){
    const cell={u0:u,v0:v,u1:u+size,v1:v+size};return buildings.overlaps(cell)?"Route around buildings.":fields.overlapsRect(cell)?"Route around fields.":"";
  }});
  const occupied=(u,v)=>layer.occupies(roadPlacementCell(u,v,CELL))?"Existing road.":"";
  fields.path=makeFootpaths(buildings,roadManager,layer,waterways,()=>true);
  roadManager.addEventListener("roadplaced",({detail})=>{layer.add(detail.prepared);fields.setObstacles(occupied);});
  roadManager.addEventListener("roaddemolished",({detail})=>{layer.remove(detail);fields.setObstacles(occupied);});
  buildings.setObstacles(occupied);fields.setObstacles(occupied);
  const population=new Villagers(buildings,[]),baseline=captureBaseline({buildings,fields,roadManager});
  const world={calendar,fields,buildings,roadManager,population,baseline};
  const session=createGameSession(world);
  const district={name:"Test historic district",point:[0,0]};
  session.districts({labels:[district],find:()=>district});
  return {world,session};
}
function found(w){
  const {world,session}=w;
  assert.equal(session.selectDistrict("Test historic district"),true);
  assert.equal(session.found(session.candidate([10,10])).reason,"");
  assert.equal(session.village.residents.length,8);
  assert.equal(session.village.portions,720);
  const workshop=buildingCandidate(world.buildings,WORKSHOP,[11,10]);
  assert.equal(session.grant(workshop).reason,"");
  assert.equal(session.stage,"done");
  return world.buildings.buildings[0];
}
test("founding is gated by original district and placement rules, with one completed grant",()=>{
  const w=setup(),{world,session}=w;
  session.advance(10);assert.equal(world.calendar.tick,60);
  assert.equal(session.selectDistrict("Unknown"),false);
  session.selectDistrict("Test historic district");const draft=session.candidate([10,10]);
  assert.equal(draft.reason,"");assert.equal(world.roadManager.placedRoads.length,0);
  assert.equal(session.found(draft).reason,"");assert.equal(world.roadManager.placedRoads.length,1);
  assert.equal(session.stage,"workshop");assert.equal(session.village.residents.length,8);
  assert.match(session.grantCheck(buildingCandidate(world.buildings,WORKSHOP,[20,20])),/within/);
  const grant=session.grant(buildingCandidate(world.buildings,WORKSHOP,[11,10]));
  assert.equal(grant.reason,"");assert.equal(grant.site.completion,100);
  assert.ok(grant.site.workerCount>0);
  assert.equal(world.buildings.projects.size,0);assert.ok(session.grant(buildingCandidate(world.buildings,WORKSHOP,[12,10])).reason);
});
test("live clock runs original construction and housing, pauses and resumes without hidden-tab advancement",()=>{
  const w=setup(),{world,session}=w;found(w);
  const house=commitPlacement(world,buildingCandidate(world.buildings,"hovel-2x2",[11,11])).site;
  assert.equal(house.completion,0);assert.equal(world.population.forSite(house),undefined);
  session.advance(3,false);assert.equal(world.calendar.tick,60);
  world.calendar.setSpeed(0);session.advance(3);assert.equal(world.calendar.tick,60);
  world.calendar.setSpeed(10);
  for(let i=0;i<100&&house.construction;i++)session.advance(.3);
  assert.equal(house.completion,100);assert.equal(world.population.forSite(house),session.village);
  assert.ok(session.village.occupants(house).length>0);
  assert.ok(world.calendar.tick>60);
});
test("farm and pasture prerequisites, gardening and field amendment remain original manager rules",()=>{
  const w=setup(),{world}=w;found(w);
  assert.match(plotCandidate(world.fields,[[12,12],[12.5,12.5]],"rectangle").reason,/Farmhouse/);
  assert.match(plotCandidate(world.fields,[[12,12],[12.5,12.5]],"rectangle","sheep-pasture").reason,/Barn/);
  const farm=world.buildings.create("small-farmhouse",12,10);
  assert.ok(farm);
  const f=commitPlacement(world,plotCandidate(world.fields,[[12,11],[12.5,11.5]],"rectangle")).site;
  assert.ok(f);world.fields.changeCrop(f,"barley");assert.equal(f.crop,"barley");
  const amend=plotCandidate(world.fields,[[12,11],[12.625,11.5]],"rectangle",null,{editing:f});
  assert.equal(commitPlacement(world,amend).site,f);assert.equal(f.u1,12.625);
  const house=world.buildings.create("hovel-2x2",13,10);
  const garden=plotCandidate(world.fields,[[13.375,10],[13.625,10.375]],"rectangle",GARDEN,{house});
  assert.equal(garden.reason,"");assert.equal(commitPlacement(world,garden).site,house.garden);
  world.buildings.create("barn",14,10);
  const pasture=commitPlacement(world,plotCandidate(world.fields,[[14,11],[15,12]],"rectangle","sheep-pasture")).site;
  assert.ok(pasture?.herd.length>0);
});
test("version-one save round-trips original residents, roads, calendar, pending work and camera",()=>{
  const w=setup(),{world,session}=w;found(w);
  const h=commitPlacement(world,buildingCandidate(world.buildings,"hovel-2x2",[11,11])).site;
  session.advance(.6);assert.ok(h.construction);
  const data=session.save({x:1,y:2,zoom:3},{u:11,v:10,halfHeight:4.5,flat:false,bearing:0});
  assert.equal(data.version,1);assert.equal(data.villages[0].residents.length,8);
  const next=setup();assert.deepEqual(next.session.restore(data),[]);
  assert.equal(next.session.stage,"done");assert.equal(next.world.calendar.tick,data.calendar.tick);
  assert.equal(next.session.village.residents.length,8);
  assert.equal(next.world.roadManager.placedRoads.length,1);assert.equal(next.world.buildings.projects.size,1);
  assert.deepEqual(next.session.save(data.camera,data.babylonCamera).babylonCamera,data.babylonCamera);
  // The existing 2D loader accepts exactly the same payload and ignores its optional 3D camera.
  const legacy=setup();assert.deepEqual(applyGame(data,legacy.world),[]);
  assert.equal(legacy.world.population.villages[0].residents.length,8);
});
test("isolated save storage never overwrites PixiJS slots",()=>{
  const slots=new Map(),storage={getItem:k=>slots.get(k),setItem:(k,v)=>slots.set(k,v)};
  const item={id:"same",name:"2D",savedAt:"1066"};writeSave(item,storage);
  writeSave({...item,name:"3D"},babylonStorage(storage));
  assert.equal(listSaves(storage)[0].name,"2D");assert.equal(listSaves(babylonStorage(storage))[0].name,"3D");
  assert.throws(()=>validateSave({version:1}),/not a supported/);
});

test("every building model creates finite, valid geometry including specialist assets",async()=>{
  const {BUILDINGS}=await import("../src/systems/BuildingManager.js");
  const {Batch}=await import("../src/babylon/geometry.js");
  const {buildArchitecture}=await import("../src/babylon/architecture.js");
  for(const [type,def] of Object.entries(BUILDINGS)){
    const model={type,id:3,u0:10,v0:10,u1:10+def.width*CELL,v1:10+def.height*CELL,rotation:0,completion:100};
    const batch=new Batch();buildArchitecture(batch,model,()=>.1,.25);
    assert.ok(batch.positions.length>0,type);
    assert.ok(batch.positions.every(Number.isFinite),type);
    assert.ok(batch.indices.every(i=>i>=0&&i<batch.positions.length/3),type);
    assert.equal(batch.colors.length,batch.positions.length/3*4,type);
  }
});

test("contours follow the actual mesh triangles and use survey metres",async()=>{
  const {contourInterval,contourSegments}=await import("../src/babylon/map-overlays.js");
  const {RELIEF_PER_METRE}=await import("../src/babylon/terrain-data.js");
  const a=10*RELIEF_PER_METRE;
  const lines=contourSegments([0,0,0,1,a,0,0,0,1,1,a,1],[0,1,2,1,3,2],5,0);
  assert.ok(lines.length>=2);assert.ok(lines.flat().flat().every(Number.isFinite));
  assert.ok(lines.flat().every(p=>Math.abs(p[1]/a-Math.round(p[1]/a*2)/2)<1e-9));
  assert.ok(contourInterval(200)>contourInterval(4));
});

test("original production responds to actual workers and pause/resume in the live session",()=>{
  const w=setup(),{world,session}=w,workshop=found(w);
  const lodge=commitPlacement(world,buildingCandidate(world.buildings,"hunters-lodge",[11,11])).site;
  assert.ok(lodge?.construction);
  for(let i=0;i<90&&lodge.construction;i++)session.advance(.3);
  assert.equal(lodge.completion,100);
  const village=session.village;
  const worker=village.residents.find(p=>p.work===workshop);
  assert.ok(worker);
  if(!lodge.workerCount)assert.ok(village.assign(worker,lodge));
  const initial=lodge.inventory.output.Game??0;
  session.advance(3);
  assert.ok((lodge.inventory.output.Game??0)>initial);
  assert.ok(world.buildings.setProductionPaused(lodge,true));
  const stopped=lodge.inventory.output.Game??0;
  session.advance(3);assert.ok((lodge.inventory.output.Game??0)<=stopped);
  assert.ok(world.buildings.setProductionPaused(lodge,false));
  session.advance(3);assert.ok((lodge.inventory.output.Game??0)>stopped);
});

test("the connected calendar drives a real farm worker through seasonal field preparation",()=>{
  const w=setup(),{world,session}=w,workshop=found(w);
  const farm=world.buildings.create("small-farmhouse",12,10);
  const granary=world.buildings.create("small-granary",13,10);
  assert.ok(farm&&granary);
  const field=commitPlacement(world,plotCandidate(world.fields,[[12,11],[12.5,11.5]],"rectangle")).site;
  assert.ok(field);world.fields.changeCrop(field,"barley");
  if(!farm.workerCount)assert.ok(session.village.assign(session.village.workers(workshop)[0],farm));
  assert.ok(farm.workerCount>0);
  for(let i=0;i<40;i++)session.advance(.3);
  assert.ok(["Sown","Growing","Ripe"].includes(field.stage),field.stage);
  assert.ok(field.sowAt<Infinity);
  // A known test-fixture provision prevents a food crisis masking the
  // farm calendar. This does not change any live gameplay rules.
  session.village.portions=2500;
  for(let i=0;i<160;i++)session.advance(.3);
  assert.ok(field.stage==="Stubble"||field.delivered>0||field.produce>0,field.stage);
  assert.ok((granary.inventory.output.Barley??0)>0||field.produce>0||field.delivered>0);
});

// A working settlement with normal starting supplies. Keep the same map
// during reload so woodland placement checks still apply to the logging camp.
function runYear({reload=false,fuel=true}={}){
  let w=setup(Biome.OAK_WOODLAND);
  const workshop=found(w);
  const start=w.world.calendar.tick;
  function build(type,u,v){
    const draft=buildingCandidate(w.world.buildings,type,[u,v]);
    assert.equal(draft.reason,"",type);
    const site=commitPlacement(w.world,draft).site;
    assert.ok(site?.construction,type);
    for(let day=0;day<50&&site.construction;day++)w.session.advance(.3);
    assert.equal(site.completion,100,type);
    return site;
  }
  const lodge=build("hunters-lodge",11,11);
  assert.ok(lodge.workerCount);
  // Families share one roof. Two four-bed homes and a smaller one fit the founding households.
  for(let i=0;i<2;i++)build("hovel-3x3",12+i,11);
  build("hovel-2x2",14,11);
  if(fuel){
    for(const [type,u] of [["logging-camp",12],["firewood-yard",13]]){
      const site=build(type,u,12),v=w.session.village;
      if(!site.workerCount)assert.ok(v.assign(v.workers(workshop)[0],site));
    }
  }
  const snapshot=()=>JSON.parse(JSON.stringify(w.session.save({x:0,y:0,zoom:1})));
  const seasons=new Set();
  for(let day=w.world.calendar.tick;day<start+360;day++){
    const {calendar}=w.world;
    assert.equal(calendar.tick,day);
    seasons.add(calendar.period.season);
    if(reload&&calendar.month===12&&calendar.day===1){
      const data=snapshot();
      w=setup(Biome.OAK_WOODLAND);
      assert.deepEqual(w.session.restore(data),[]);
      assert.equal(w.world.calendar.tick,day);
      assert.equal(w.world.calendar.speed,10);
    }
    w.session.advance(.3);
  }
  assert.equal(seasons.size,4);
  const {calendar}=w.world;
  assert.deepEqual([calendar.year,calendar.month,calendar.day],[1067,3,1]);
  return snapshot();
}

test("a year of hunting, housing and fuel production survives a December JSON reload",()=>{
  const uninterrupted=runYear();
  const restored=runYear({reload:true});
  assert.equal(restored.villages[0].residents.length,8);
  assert.ok(!restored.villages[0].history.some(line=>line.includes("cold exposure")));
  // The v1 loader fills missing counters on historical family records.
  for(const game of [restored,uninterrupted]){
    for(const record of game.villages[0].records){
      record.coldDays??=0;
      record.lastPractice??=0;
    }
  }
  assert.deepEqual(restored,uninterrupted);
});

test("without fuel, winter exposure still affects a housed and fed hamlet after reload",()=>{
  const game=runYear({reload:true,fuel:false});
  const v=game.villages[0];
  assert.ok(v.residents.length<8);
  assert.ok(v.history.some(line=>line.includes("cold exposure")));
});

test("400 residents in one settlement keep family, housing and work links across a monthly save",()=>{
  const w=setup();
  found(w);
  const village=w.session.village;
  // Seed completed housing and supplies to isolate scale from game balance.
  for(let i=0;i<101;i++){
    const home=w.world.buildings.create("hovel-3x3",6+(i%11)*.75,11+Math.floor(i/11)*.75);
    assert.ok(home);
    assert.equal(w.world.population.forSite(home),village);
  }
  for(let i=0;i<98;i++)village.arrive(4);
  assert.equal(village.residents.length,400);
  village.portions=400*60;
  village.heatReserve=20000;
  for(let day=0;day<30;day++)w.session.advance(.3);
  const data=JSON.stringify(w.session.save({x:0,y:0,zoom:1}));
  const next=setup();
  assert.deepEqual(next.session.restore(JSON.parse(data)),[]);
  const loaded=next.session.village;
  assert.equal(loaded.residents.length,400);
  assert.equal(loaded.portions,400*30);
  assert.equal(loaded.homes.length,101);
  assert.equal(loaded.records.length,village.records.length);
  const links=v=>v.residents.map(p=>[p.id,p.spouse?.id,p.home?.u0,p.home?.v0,p.work?.type]);
  assert.deepEqual(links(loaded),links(village));
  assert.ok(loaded.residents.every(p=>p.home&&loaded.sites.includes(p.home)));
  next.session.advance(.3);
  assert.equal(loaded.portions,400*29);
});

test("bartered grain survives JSON reload and is hauled to a working mill",async()=>{
  const {order,productionRows}=await import("../src/babylon/economy.js");
  const w=setup(),workshop=found(w),v=w.session.village;
  const hall=w.world.buildings.create("trade-house",12,10);
  const store=w.world.buildings.create("small-storehouse",13,10);
  const mill=w.world.buildings.create("windmill",12,11);
  for(const b of [hall,store,mill])if(!b.workerCount)assert.ok(v.assign(v.workers(workshop)[0],b));
  store.inventory.output.Logs=4;
  assert.match(productionRows(v).find(row=>row.b===mill).missing.join(),/Wheat Grain/);
  assert.equal(order(v,{source:store,destination:hall,item:"Logs",offer:0},true),"");
  assert.equal(store.inventory.output.Logs,0);
  assert.equal(hall.inventory.output["Wheat Grain"],2);
  assert.deepEqual(productionRows(v).find(row=>row.b===mill).missing,[]);
  const data=JSON.parse(JSON.stringify(w.session.save({x:0,y:0,zoom:1})));
  const next=setup();assert.deepEqual(next.session.restore(data),[]);
  const restored=next.session.village;
  assert.match(restored.history[0],/Traded/);
  for(let i=0;i<20;i++)next.session.advance(.3);
  const sum=item=>restored.sites.reduce((n,b)=>n+(b.inventory.output[item]??0),0);
  assert.equal(sum("Flour"),2);
  assert.equal(sum("Logs"),0);
  assert.equal(sum("Wheat Grain"),0);
});
