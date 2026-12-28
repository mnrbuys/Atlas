import test from "node:test";
import assert from "node:assert/strict";
import { Calendar } from "../src/systems/Calendar.js";
import { skyState } from "../src/babylon/sky.js";
import { buildArchitecture } from "../src/babylon/architecture.js";
import { Batch } from "../src/babylon/geometry.js";
import { buildingFootprint } from "../src/systems/BuildingManager.js";

test("automatic light follows the saved calendar, including pause and fast forward",()=>{
  const c=new Calendar({month:3,speed:10});
  assert.equal(skyState(c).label,"Daylight");
  c.advance(13.5);
  const state=skyState(c);
  assert.equal(state.label,"Night");
  const saved=c.tick;
  c.setSpeed(0);
  c.advance(5);
  assert.deepEqual(skyState(c),state);
  c.restore(60);
  assert.equal(skyState(c).glow,0);
  c.restore(saved);
  assert.deepEqual(skyState(c),state);
  assert.equal(skyState(c,{},"auto",true).label,"Daylight");
  assert.equal(skyState(c,{},"night",true).label,"Night");
});

test("sunrise and sunset cast opposite shadows without changing simulation time",()=>{
  for(let month=1;month<=12;month++){
    const c=new Calendar({month}),tick=c.tick;
    const dawn=skyState(c,{},"dawn"),dusk=skyState(c,{},"dusk");
    assert.ok(dawn.direction[0]<0&&dusk.direction[0]>0);
    assert.equal(dawn.label,"Dawn");assert.equal(dusk.label,"Dusk");
    assert.equal(c.tick,tick);
    assert.ok(skyState(c,{},"day").sunlight>skyState(c,{},"night").sunlight);
  }
});

test("winter lowers the sun and snow responds to current conditions",()=>{
  const c=new Calendar({month:1,day:16});
  const frost=skyState(c,{},"day"),snow=skyState(c,{type:"snow",strength:1},"day");
  assert.ok(frost.snow>0&&snow.snow>frost.snow&&snow.sunlight<frost.sunlight);
  c.restore(195);
  const july=skyState(c,{},"day");
  assert.equal(july.snow,0);
  assert.ok(july.direction[1]<frost.direction[1]);
  assert.equal(skyState(c,{type:"shower",strength:.8}).rain,.8);
  assert.equal(skyState(c).rain,0);
});

test("light geometry follows finished occupied homes and stays out of distant LODs",()=>{
  function lamps(type,occupied,construction,lod,rotation,diagonal){
    const b={type,rotation,id:27,construction,completion:construction?70:100,
      ...buildingFootprint(type,10,20,rotation,diagonal)};
    const batch=new Batch();
    batch.lamps=new Batch();batch.lamps.uvs=[];
    batch.occupied=()=>occupied;
    buildArchitecture(batch,b,()=>0,.125,null,lod);
    return batch.lamps;
  }
  for(const diagonal of [false,true])for(let i=0;i<4;i++){
    const type="hovel-2x3-stone";
    const windows=lamps(type,true,false,3,i,diagonal);
    assert.ok(windows.positions.length>0&&windows.positions.every(Number.isFinite));
    assert.equal(windows.positions.length*2,windows.uvs.length*3);
    assert.equal(lamps(type,false,false,3,i,diagonal).indices.length,0);
    assert.equal(lamps(type,true,true,3,i,diagonal).indices.length,0);
    assert.equal(lamps(type,true,false,0,i,diagonal).indices.length,0);
    assert.equal(lamps("barn",true,false,3,i,diagonal).indices.length,0);
  }
});
