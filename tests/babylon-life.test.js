import test from "node:test";
import assert from "node:assert/strict";
import {Batch,buildDecorationLayers,joinedRibbon} from "../src/babylon/geometry.js";
import {buildStandingWater} from "../src/babylon/water-geometry.js";
import {pasturePose} from "../src/babylon/life.js";
import {fieldCells,pointInPoly} from "../src/systems/field-shape.js";
import {farmRows} from "../src/systems/FarmWork.js";

test("each animal stays in a continuous run of cells in a concave pasture",()=>{
  const field={id:14,u0:0,v0:0,u1:1,v1:1,poly:[[0,0],[1,0],[1,1],[.75,1],[.75,.25],[.25,.25],[.25,1],[0,1]]};
  const before=structuredClone(field);
  for(let i=0;i<8;i++){
    const states=new Set();
    for(let step=0;step<121;step++){
      const p=pasturePose(field,i,step/10);
      assert.ok(pointInPoly(field.poly,p.u,p.v));
      states.add(p.rest?"rest":p.moving?"walk":"graze");
    }
    assert.equal(states.size,3);
  }
  assert.deepEqual(field,before);
});

function plot(field,growth=2){
  const world={growth:new Map([[field,growth]]),fields:{fields:[field],fieldAt:()=>true},
    buildings:{buildings:[]},roadSegments:[],nearRoad:()=>false};
  return buildDecorationLayers({land:[],biome:[]},{u0:0,v0:0,u1:1,v1:1,step:.125},world,()=>0);
}

test("farm rows preserve upward winding on either long axis and follow partial harvest",()=>{
  for(const [u1,v1] of [[.25,.5],[.5,.25]]){
    const field={u0:0,v0:0,u1,v1,stage:"Ripe",crop:"barley"};
    const {ground,props}=plot(field);
    const [x,,z,a,,b,c,,d]=ground.positions;
    assert.ok((a-x)*(d-z)-(b-z)*(c-x)<0);
    field.rows=farmRows(field);
    field.pass={from:"Ripe",to:"Stubble"};
    field.stage="Harvesting";
    assert.deepEqual(plot(field).props.positions,props.positions);
    field.rows[0].done=1;
    const mid=plot(field).props;
    assert.ok(mid.indices.length<props.indices.length);
    assert.equal(field.rows[0].done,1);
    field.rows.forEach(row=>row.done=row.cells.length);
    const after=plot(field).props;
    assert.ok(after.indices.length<mid.indices.length);
    assert.equal(fieldCells(field).length,8);
    field.pass=null;field.stage="Growing";
    const height=step=>Math.max(...plot(field,step).props.positions.filter((_,k)=>k%3===1));
    assert.ok(height(4)>height(1));
  }
});

test("river flow follows bends, accelerates on steeper reaches and has a UV per vertex",()=>{
  const river=new Batch();
  joinedRibbon(river,(x,z)=>-z,[[0,0],[1,0],[1,1]],.05,[60,90,100],.02,[90,130,150]);
  assert.equal(river.uvs.length*3,river.positions.length*2);
  assert.ok(river.uvs[0]>0&&river.uvs[1]===0);
  assert.ok(river.uvs.at(-1)<-river.uvs[0]);
});

test("foam mask distinguishes the sea from lakes and shore geometry stays on dry land",()=>{
  for(const sea of [true,false]){
    const banks=new Batch();
    const water=buildStandingWater({u0:0,v0:0,u1:1,v1:1,step:.125},
      {wetAt:(u,v)=>({sea,edge:u-.55,y:0,rock:.7}),ground:()=>0},new Batch(),null,banks);
    assert.equal(water.uvs.length*3,water.positions.length*2);
    assert.ok(water.uvs.every(value=>value>=0));
    assert.equal(water.uvs2.length,water.uvs.length);
    assert.ok(water.uvs2.every((value,i)=>i%2?value===(sea?-4:-3):value===0));
    assert.equal(banks.indices.length>0,sea);
    assert.ok(banks.positions.every(Number.isFinite));
    if(sea)assert.ok(banks.colors.some((value,i)=>i%4===3&&value>0&&value<1));
  }
});
