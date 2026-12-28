import { WINDOW_UV } from "../src/babylon/building-kit.js";
import test from "node:test";
import assert from "node:assert/strict";
import { Biome } from "../src/config.js";
import { lightingAt,LIGHTS } from "../src/babylon/lighting.js";
import { dropCount } from "../src/babylon/precipitation.js";
import { makeAtlasPixels } from "../src/babylon/terrain-data.js";
import { BuildingBatch } from "../src/babylon/geometry.js";
import { buildArchitecture } from "../src/babylon/architecture.js";
import { buildingFootprint } from "../src/systems/BuildingManager.js";

test("lower winter sun lengthens shadows and afternoon reverses the east-west direction",()=>{
  const cold=lightingAt(1,.5),warm=lightingAt(7,.5);
  assert.ok(cold.direction[1]>warm.direction[1]);
  assert.ok(lightingAt(7,.5,{},"morning").direction[0]<0);
  assert.ok(lightingAt(7,.5,{},"evening").direction[0]>0);
  assert.equal(warm.lamps,0);
  assert.ok(lightingAt(7,.5,{},"night").lamps>0);
  for(const light of Object.keys(LIGHTS))for(let month=1;month<=12;month++){
    const {direction}=lightingAt(month,.4,{},light);
    assert.ok(direction[1]<0);
    assert.ok(Math.abs(Math.hypot(...direction)-1)<1e-12);
  }
});

test("annual colour cycle meets at month and year boundaries, even at high speed",()=>{
  for(let month=1;month<=12;month++){
    const a=lightingAt(month,1),b=lightingAt(month%12+1,0);
    for(const k of Object.keys(a)){
      const previous=[a[k]].flat(),next=[b[k]].flat();
      assert.ok(previous.every((x,i)=>Math.abs(x-next[i])<1e-10),month+" "+k);
    }
  }
  assert.ok(lightingAt(10,.5).autumn>.99);
  assert.ok(lightingAt(1,.5).winter>.99);
});

test("local clouds soften shadows and change light, water and snow without moving the sun",()=>{
  const clear=lightingAt(1,.5),rain=lightingAt(1,.5,{type:"rain",strength:.6});
  const storm=lightingAt(1,.5,{type:"storm",strength:1});
  const snow=lightingAt(1,.5,{type:"snow",strength:1});
  assert.deepEqual(clear.direction,storm.direction);
  assert.ok(clear.shadowLift<rain.shadowLift&&rain.shadowLift<storm.shadowLift);
  assert.ok(storm.sunPower<rain.sunPower&&rain.sunPower<clear.sunPower);
  assert.ok(storm.water.every((v,i)=>v<clear.water[i]));
  assert.equal(rain.snow,0);assert.equal(snow.wet,0);
  assert.ok(snow.mist>clear.mist);
  assert.deepEqual(clear,lightingAt(1,.5,{type:"clear",strength:1}));
});

test("land mask keeps frost off the ocean, estuaries and freshwater",()=>{
  const terrain={land:[0,1,1,1],biome:[Biome.SEA,Biome.GRASSLAND,Biome.ESTUARY,Biome.FRESHWATER]};
  const pixels=makeAtlasPixels(terrain);
  assert.deepEqual([3,7,11,15].map(i=>pixels[i]),[0,255,0,0]);
});

test("weather load is bounded, fades at distance and stops at atlas zoom",()=>{
  assert.equal(dropCount(3840,2160,1,1),768);
  assert.equal(dropCount(640,480,0,1),0);
  assert.ok(dropCount(640,480,1,50)<dropCount(640,480,1,10));
  assert.equal(dropCount(640,480,1,65),0);
});

test("only glazed house panes get the reserved candlelight coordinate",()=>{
  function panes(type,completion=100){
    const batch=new BuildingBatch();
    buildArchitecture(batch,{id:4,type,completion,construction:completion===100?null:{},...buildingFootprint(type,10,20,0,false)},()=>0,.125);
    return batch.uvs.filter((x,i)=>i%2===0&&x===WINDOW_UV[0]&&batch.uvs[i+1]===WINDOW_UV[1]).length;
  }
  assert.ok(panes("hovel-2x3")>0);
  assert.ok(panes("farmhouse")>0);
  assert.equal(panes("hovel-2x3",75),0);
  for(const type of ["barn","dairy","market-stall","windmill"])assert.equal(panes(type),0,type);
});
