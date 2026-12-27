import test from "node:test";
import assert from "node:assert/strict";
import { Biome } from "../src/config.js";
import { BuildingManager,BUILDINGS,buildings as allBuildings } from "../src/systems/BuildingManager.js";
import { FieldManager,fields as allFields } from "../src/systems/FieldManager.js";
import { RoadManager } from "../src/systems/RoadManager.js";
import { Road } from "../src/world/roads.js";
import { makeRoadPainter,roadPlacementCell } from "../src/render/roads.js";
import { PLACEMENT_CELL_SIZE as CELL,project } from "../src/world/grid.js";
import { fieldCells } from "../src/systems/field-shape.js";
import { Batch } from "../src/babylon/geometry.js";
import { buildArchitecture } from "../src/babylon/architecture.js";
import { placementGeometry } from "../src/babylon/placement-geometry.js";
import { orientation,buildingCandidate,roadPoint,roadCandidate,nextFieldPoint,plotCandidate,commitPlacement,undoPlacement,boundsForPoints,affectedChunk } from "../src/babylon/placement.js";

function setup(){
  allBuildings.length=allFields.length=0;
  const terrain={index:(u,v)=>u<0||v<0||u>=40||v>=40?-1:u,land:Array(40).fill(true),estuary:[],lake:[],channel:[],
    biomeAt:u=>u===18?Biome.OAK_WOODLAND:Biome.GRASSLAND};
  terrain.land[25]=false;
  const fields=new FieldManager(terrain),buildings=new BuildingManager(terrain,fields),roadManager=new RoadManager();
  fields.setBuildingOverlap(rect=>buildings.overlaps(rect));
  const waterways={distance:()=>50}, layer=makeRoadPainter([],waterways,(x,y)=>true);
  roadManager.configure({existing:layer.existing,prepare:layer.prepare,pick:layer.pick,waterways,landAt:()=>true,obstacle(u,v,size){
    const cell={u0:u,v0:v,u1:u+size,v1:v+size};
    return buildings.overlaps(cell)?"Route around buildings.":fields.overlapsRect(cell)?"Route around fields.":"";
  }});
  const occupied=(u,v)=>layer.occupies(roadPlacementCell(u,v,CELL))?"Existing road.":"";
  roadManager.addEventListener("roadplaced",({detail})=>{layer.add(detail.prepared);fields.setObstacles(occupied);});
  roadManager.addEventListener("roaddemolished",({detail})=>{layer.remove(detail);fields.setObstacles(occupied);});
  buildings.setObstacles(occupied);fields.setObstacles(occupied);
  return {terrain,buildings,fields,roadManager};
}

test("Babylon building blueprints use the 2D heading and exact original placement lattice",()=>{
  const w=setup();
  assert.deepEqual(orientation(1),{rotation:1,diagonal:true});
  assert.deepEqual(orientation(2),{rotation:1,diagonal:false});
  assert.deepEqual(orientation(7),{rotation:0,diagonal:true});
  const d=buildingCandidate(w.buildings,"school",[9.43,10.27],1);
  assert.equal(d.reason,"");
  assert.ok(d.shape.poly.length===4&&d.diagonal);
  assert.ok([d.u,d.v].every(n=>Number.isInteger(n/CELL)));
  assert.equal(w.buildings.buildings.length,0);
  assert.match(buildingCandidate(w.buildings,"timber-quay",[9,10],1).reason,/square to the grid/);
});

test("building commit creates a pending construction job, rejects overlaps and preserves original manager completion",()=>{
  const w=setup(),draft=buildingCandidate(w.buildings,"hovel-2x2",[6,6],0);
  const result=commitPlacement(w,draft);
  assert.equal(result.reason,"");
  assert.equal(result.site.completion,0);
  assert.ok(result.site.construction);
  assert.ok(w.buildings.projects.has(result.site));
  assert.equal(w.buildings.buildingAt(6,6),result.site);
  assert.match(commitPlacement(w,draft).reason,/overlaps/);
  assert.match(buildingCandidate(w.buildings,"school",[25.5,6],0).reason,/dry land/);
  assert.match(buildingCandidate(w.buildings,"surface-mine",[12,12],0).reason,/mountain/);
  const pending=new Batch(),finished=new Batch();
  buildArchitecture(pending,result.site,()=>0,.25);
  buildArchitecture(finished,{...result.site,construction:null},()=>0,.25);
  assert.ok(pending.indices.length>0);
  assert.ok(Math.max(...pending.positions.filter((_,i)=>i%3===1))<Math.max(...finished.positions.filter((_,i)=>i%3===1)));
  assert.ok(undoPlacement(w,result));
  assert.equal(w.buildings.projects.size,0);
  assert.equal(buildingCandidate(w.buildings,"hovel-2x2",[6,6],0).reason,"");
});

test("fields and pastures defer prerequisite, terrain and coverage rules to FieldManager",()=>{
  const w=setup(),points=[[10,10],[10.625,10.625]];
  assert.match(plotCandidate(w.fields,points,"rectangle").reason,/Farmhouse/);
  assert.match(plotCandidate(w.fields,points,"rectangle","pasture").reason,/Barn/);
  const farm=w.buildings.create("small-farmhouse",8,8);
  assert.ok(farm);
  const candidate=plotCandidate(w.fields,points,"rectangle");
  assert.equal(candidate.reason,"");assert.equal(candidate.cells.length,25);
  const result=commitPlacement(w,candidate);
  assert.equal(result.site.farmhouse,farm);
  assert.equal(result.site.stage,"Unplowed");
  assert.equal(result.site.crop,"fallow");
  assert.match(commitPlacement(w,candidate).reason,/overlaps/);
  assert.match(buildingCandidate(w.buildings,"hovel-2x2",[10.25,10.25],0).reason,/field/);
  assert.match(plotCandidate(w.fields,[[18,10],[18.5,10.5]],"rectangle").reason,/woodland/);
  assert.equal(undoPlacement(w,result),true);
  assert.ok(w.buildings.create("barn",8,10));
  const pasture=plotCandidate(w.fields,points,"rectangle","sheep-pasture");
  assert.equal(pasture.reason,"");
  assert.equal(commitPlacement(w,pasture).site.pastureType,"sheep-pasture");
});

test("polygon and grid-road drafting use the original 45 degree directions",()=>{
  const w=setup();w.buildings.create("small-farmhouse",8,8);
  const ring=[[12,10],[13,10],[13,10.5]];
  const p=nextFieldPoint([12.55,11.01],ring,"polygon");
  assert.deepEqual(p,[12.5,11]);
  const draft=plotCandidate(w.fields,[...ring,p],"polygon");
  assert.equal(draft.reason,"");
  assert.deepEqual(draft.cells,fieldCells(draft.shape));
  assert.ok(draft.shape.poly.length>=4);
  const start=roadPoint([10.03,8.1],[],true);
  assert.ok(start.every(n=>n/CELL%1===.5));
  const end=roadPoint([10.6,8.65],[start],true);
  assert.equal(Math.abs(end[0]-start[0]),Math.abs(end[1]-start[1]));
});

test("road commit uses original road sections and obstacles; undo frees road footprint",()=>{
  const w=setup(),points=[[10.0625,10.0625],[11.0625,10.0625],[11.0625,11.0625]];
  const draft=roadCandidate(w.roadManager,points,{surface:Road.GRAVEL,grid:true});
  assert.equal(draft.reason,"");
  assert.ok(draft.plan.cells.length>0&&draft.points.length>=2);
  const result=commitPlacement(w,draft);
  assert.equal(result.site.surface,Road.GRAVEL);
  assert.ok(result.site.sectionList.length>=2&&w.roadManager.sections.size>=2);
  assert.match(buildingCandidate(w.buildings,"hovel-2x2",[10.5,10.08]).reason,/road/i);
  assert.ok(undoPlacement(w,result));
  assert.equal(w.roadManager.sections.size,0);
  assert.equal(buildingCandidate(w.buildings,"hovel-2x2",[10.5,10.08]).reason,"");
  const house=commitPlacement(w,buildingCandidate(w.buildings,"hovel-2x2",[10.5,10.08])).site;
  assert.ok(house);
  assert.match(roadCandidate(w.roadManager,points,{grid:true}).reason,/buildings/);
});

test("preview geometry stays on the sampled terrain and chunk invalidation stays local",()=>{
  const w=setup(),candidate=buildingCandidate(w.buildings,"school",[9,10],1);
  candidate.focus=[9,10];
  const a=placementGeometry(candidate,()=>1,.25);
  for(const layer of Object.values(a)){
    assert.ok(layer.indices.length>0);
    assert.ok(layer.positions.every(Number.isFinite));
    assert.ok(layer.positions.filter((_,i)=>i%3===1).every(y=>y>=.994));
  }
  assert.equal(w.buildings.buildings.length,0);
  const box=boundsForPoints([[9,10],[12,11]]);
  assert.ok(affectedChunk({u0:8,v0:8,u1:16,v1:16},box));
  assert.ok(!affectedChunk({u0:30,v0:30,u1:38,v1:38},box));
});

test("measurements use the planned road path and occupied plot cells",async()=>{
  const {measureDraft}=await import("../src/babylon/placement-ui.js");
  const world=setup();
  const road={kind:"road",points:[[0,0],[3,4],[3,5]],source:[[0,0],[3,5]],plan:{prepared:{bridges:[{}]}}};
  assert.equal(measureDraft(road),"6.00 tiles · 2 points · 1 bridge");
  world.buildings.create("small-farmhouse",10,10);
  const plot=plotCandidate(world.fields,[[10,11],[11,11.5]],"rectangle");
  assert.equal(measureDraft(plot),"32 cells · 0.50 sq tiles");
  assert.equal(world.fields.fields.length,0);
});

test("selected sites show the entrance and footprint without a second building",()=>{
  const {buildings}=setup();
  for(let heading=0;heading<8;heading++){
    const draft=buildingCandidate(buildings,"hovel-2x3",[9,10],heading);
    const outline={kind:"selection",points:draft.points,closed:true};
    const base=placementGeometry(outline,()=>0,.25);
    const selected=placementGeometry({...outline,site:draft.site},()=>0,.25);
    assert.ok(selected.edges.indices.length>base.edges.indices.length);
    assert.ok(selected.edges.positions.every(Number.isFinite));
    assert.equal(selected.ghost.indices.length,0);
  }
});
