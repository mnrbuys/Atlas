import test from "node:test";
import assert from "node:assert/strict";
import { Biome } from "../src/config.js";
import { placementGrid } from "../src/render/placement-grid.js";
import { BuildingManager } from "../src/systems/BuildingManager.js";
import { FieldManager } from "../src/systems/FieldManager.js";
import { RoadManager } from "../src/systems/RoadManager.js";
import { shapeFromPoly } from "../src/systems/field-shape.js";
import { PLACEMENT_CELL_SIZE as CELL, project } from "../src/world/grid.js";

test("placement guides cover nine cells per side and clip at map edges",()=>{
  const cells = new Set();
  const {lines,blocked} = placementGrid([2.01,2.01],(u,v)=>{
    cells.add(u+","+v);
    return u===2 && v===2;
  });
  assert.equal(cells.size,81);
  assert.equal(lines.length,20);
  assert.deepEqual(lines[0],[project(1.5,1.5),project(1.5,2.625)]);
  assert.deepEqual(blocked,[[project(2,2),project(2+CELL,2),project(2+CELL,2+CELL),project(2,2+CELL)]]);
  assert.equal(placementGrid([0,0],()=>true).blocked.length,25);
  assert.equal(placementGrid([-1,-1],()=>true).lines.length,0);
});

test("road guide tests endpoints at cell centres and checks the exact obstacle footprint",()=>{
  const roads = new RoadManager();
  roads.configure({existing:[],landAt:()=>true,waterways:{distance:()=>10},
    obstacle:(u,v,size)=>u===1 && v===1 && size===CELL ? "Building" : ""});
  assert.equal(roads.cellReason(1,1),"Building");
  assert.equal(roads.cellReason(1+CELL,1),"");
  roads.configure({existing:[],landAt:()=>true,waterways:{distance:()=>1}});
  assert.match(roads.cellReason(1,1),/dry ground/);
});

test("building guides mark occupied cells, cut corners and terrain by blueprint",()=>{
  const terrain={index:x=>x,land:[true,true,true,true],channel:[],estuary:[],lake:[,,,true],biomeAt:()=>Biome.GRASSLAND};
  const fields=new FieldManager(terrain);
  fields.fields=[shapeFromPoly([[1,1],[2,1],[1,2]])];
  const buildings=new BuildingManager(terrain,fields);
  buildings.buildings=[];
  const school=buildings.place("school",2,1);
  assert.match(buildings.cellReason("school",2,1),/building/);
  buildings.demolish(school);
  assert.equal(buildings.cellReason("school",2,1),"");
  assert.match(buildings.cellReason("school",1,1),/field/);
  assert.equal(buildings.cellReason("school",1.875,1.875),"");
  assert.match(buildings.cellReason("school",3,1),/dry land/);
  assert.match(buildings.cellReason("surface-mine",2,1),/mountain/);
  assert.equal(buildings.cellReason("water-mill",2,1),"");
  assert.ok(buildings.validate("water-mill",2,1).reason);
  buildings.setObstacles((u,v)=>u===2 && v===1 ? "Road" : "");
  assert.equal(buildings.cellReason("school",2,1),"Road");
  assert.equal(buildings.validate("school",2,1).reason,"Road");
});
