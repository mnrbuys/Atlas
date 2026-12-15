import test from "node:test";
import assert from "node:assert/strict";
import { Biome } from "../src/config.js";
import { makeRoadPainter, roadPlacementCell } from "../src/render/roads.js";
import { BUILDINGS, BuildingManager, entranceSegment } from "../src/systems/BuildingManager.js";
import { FieldManager } from "../src/systems/FieldManager.js";
import { RoadManager } from "../src/systems/RoadManager.js";
import { Villagers } from "../src/systems/Villagers.js";
import { foundTowns } from "../src/systems/village-sites.js";
import { project, unproject } from "../src/world/grid.js";
import { Road } from "../src/world/roads.js";

function generate() {
  const terrain = {index:()=>0,land:[true],estuary:[],channel:[],biomeAt:()=>Biome.OAK_WOODLAND};
  const fields = new FieldManager(terrain,60);
  const manager = new BuildingManager(terrain,fields,60);
  manager.buildings.length = fields.fields.length = 0;
  fields.setBuildingOverlap(rect=>manager.overlaps(rect));
  const roads = new RoadManager();
  const waterways = {distance:()=>50};
  const network = [{from:"test",to:"away",pivots:[],points:[project(20.0625,20.0625),project(30.0625,20.0625)],surface:Road.GRAVEL}];
  const layer = makeRoadPainter(network,waterways);
  roads.configure({existing:layer.existing,prepare:layer.prepare,waterways,landAt:()=>true,
    obstacle:(u,v,size)=>manager.overlaps({u0:u,v0:v,u1:u+size,v1:v+size}) ? "Occupied" : ""});
  roads.addEventListener("roadplaced",({detail})=>layer.add(detail.prepared));
  const occupied = (u,v)=>layer.occupies(roadPlacementCell(u,v,.125)) ? "Road" : "";
  manager.setObstacles(occupied);
  fields.setObstacles(occupied);
  const towns = foundTowns(manager,roads,network,[{name:"Market town",id:"test",x:0,y:0}]);
  const population = new Villagers(manager,towns);
  return {manager,fields,roads,layer,town:towns[0],population};
}

test("town streets join the regional road and reach every current building's entrance",()=>{
  const {town,roads,layer,manager}=generate();
  assert.equal(town.u,20.0625);
  assert.ok(town.sites.length>=12);
  const roadCell = point=>unproject(...point).map(x=>Math.floor(x*8)).join();
  const connected = new Set([roadCell(project(town.u,town.v))]);
  for (const road of roads.placedRoads) {
    assert.ok(connected.has(roadCell(road.points[0])));
    for (const point of road.points) connected.add(roadCell(point));
  }
  for (const site of town.sites) {
    assert.ok(BUILDINGS[site.type]);
    assert.equal(site.completion,100);
    assert.equal(manager.projects.size,0);
    const {mid,out} = entranceSegment(site);
    const door = project(...mid.map((x,i)=>(Math.floor(x*8+out[i]*.75)+.5)/8));
    assert.ok(connected.has(roadCell(door)),site.type);
    assert.ok(layer.walkingSpeed(...door)>1);
  }
});

test("NPC fields use seasonal clearings and the town has no player households or labour",()=>{
  const {town,fields,manager,population}=generate();
  assert.equal(fields.fields.filter(f=>f.pastureType).length,3);
  const crops = fields.fields.filter(f=>!f.pastureType);
  assert.equal(crops.length,4);
  assert.ok(crops.every(f=>f.npcTown===town.name && !f.farmhouse));
  const crop = crops[0].crop;
  fields.changeCrop(crops[0],"fallow");
  assert.equal(crops[0].crop,crop);
  assert.equal(fields.amend(crops[0],crops[0]),false);
  fields.advance(210);
  assert.ok(crops.every(f=>f.stage==="Ripe"));
  fields.advance(230);
  assert.ok(crops.every(f=>f.stage==="Stubble"));
  assert.match(fields.cellReason(6,6),/woodland/);
  const plot={u0:6,v0:6,u1:7,v1:7};
  assert.match(fields.validate(plot,"pasture"),/Barn/);
  assert.match(fields.validate(plot),/Farmhouse/);
  assert.equal(population.villages.length,0);
  assert.equal(population.near(town.u,town.v),null);
  assert.ok(town.sites.every(b=>!b.workerCount));
  const house=town.sites.find(b=>b.type.startsWith("hovel"));
  manager.demolish(house);
  assert.ok(!town.sites.includes(house));
  assert.equal(population.villages.length,0);
  manager.place("builders-workshop",26,26);
  assert.equal(population.villages.length,1);
  assert.equal(population.villages[0].residents.length,1);
  assert.ok(town.sites.every(b=>!population.forSite(b)));
});
