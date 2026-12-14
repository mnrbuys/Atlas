import test from "node:test";
import assert from "node:assert/strict";
import { Biome } from "../src/config.js";
import { FieldManager } from "../src/systems/FieldManager.js";
import { BuildingManager } from "../src/systems/BuildingManager.js";
import { fieldCells, shapeFromPoly } from "../src/systems/field-shape.js";

function setup() {
  const terrain = {index:x=>x,land:Array(12).fill(true),lake:[],estuary:[],channel:[],
    biomeAt:x=>x===4 ? Biome.OAK_WOODLAND : Biome.GRASSLAND};
  const fields = new FieldManager(terrain);
  fields.fields = [];
  const buildings = new BuildingManager(terrain,fields);
  buildings.buildings = [];
  fields.setBuildingOverlap(rect=>buildings.overlaps(rect));
  return {fields,buildings,terrain};
}

test("the grid separates physical blockers from farmhouse and plot size requirements",()=>{
  const {fields,terrain,buildings}=setup();
  const plot={u0:1,v0:1,u1:1.5,v1:1.5};
  assert.match(fields.validate(plot),/Farmhouse/);
  assert.equal(fields.cellReason(1,1),"");
  fields.farmhouse=()=>true;
  const site=buildings.place("school",1,1);
  assert.match(fields.cellReason(1,1),/building/);
  assert.equal(fields.cellReason(1.5,1),"");
  assert.equal(fields.validate(plot),fields.cellReason(1,1));
  buildings.demolish(site);
  assert.equal(fields.cellReason(1,1),"");
  assert.match(fields.cellReason(-.125,0),/map/);
  terrain.lake[3]=true;
  assert.match(fields.cellReason(3,1),/dry land/);
  assert.match(fields.cellReason(4,1),/woodland/);
  fields.setObstacles((u,v)=>u===1.125 && v===1 ? "Road" : "");
  assert.equal(fields.cellReason(1.125,1),"Road");
  assert.equal(fields.validate(plot),"Road");
  fields.setObstacles(()=>"");
  assert.equal(fields.validate(plot),"");
});

test("the placement grid follows diagonal coverage, edits, pastures and demolition",()=>{
  const {fields}=setup();
  fields.farmhouse=()=>true;
  const field=fields.create(shapeFromPoly([[1,1],[2,1],[1,2]]));
  const used=fieldCells(field);
  for(let u=1;u<2;u+=.125) for(let v=1;v<2;v+=.125) {
    assert.equal(!!fields.cellReason(u,v),used.some(([x,y])=>x===u && y===v));
    assert.equal(fields.cellReason(u,v,field),"");
  }
  assert.ok(fields.amend(field,shapeFromPoly([[2,2],[1,2],[2,1]])));
  assert.equal(fields.cellReason(1,1),"");
  assert.match(fields.cellReason(1.875,1.875),/designated/);
  const pasture={u0:2,v0:1,u1:3,v1:2,pastureType:"pasture"};
  fields.fields.push(pasture);
  assert.match(fields.cellReason(2,1,field),/pasture/);
  fields.demolish(pasture);
  assert.equal(fields.cellReason(2,1),"");
});
