import test from "node:test";
import assert from "node:assert/strict";
import {Biome,TERRAIN_WIDTH} from "../src/config.js";
import {buildingFootprint} from "../src/systems/BuildingManager.js";
import {buildingLOD,LOD_PIXELS} from "../src/babylon/architecture.js";
import {terrainWindow,chunksInWindow,MAX_CHUNKS,CHUNK_SEGMENTS} from "../src/babylon/terrain-data.js";
import {Batch,FoliageBatch,buildDecorationLayers} from "../src/babylon/geometry.js";
import {buildHabitat} from "../src/babylon/habitat.js";

const site={type:"hovel-3x3",id:1,rotation:0,...buildingFootprint("hovel-3x3",2,2,0)};

test("thresholds retain either adjacent model during minor zoom reversals",()=>{
  for(const [i,boundary] of LOD_PIXELS.entries()){
    const scale=boundary/(site.u1-site.u0);
    assert.equal(buildingLOD(site,scale*1.04,i),i);
    assert.equal(buildingLOD(site,scale*1.08,i),i+1);
    assert.equal(buildingLOD(site,scale*.94,i+1),i+1);
    assert.equal(buildingLOD(site,scale*.88,i+1),i);
  }
  assert.equal(buildingLOD(site,500,0),3);
  assert.equal(buildingLOD(site,1,3),0);
});

test("terrain grid has a dead band without clipping the camera or exceeding the mesh cap",()=>{
  for(const step of [.125,.25,.5,1,2,4]){
    const windowAt=(ratio,last)=>{
      const reach=step*CHUNK_SEGMENTS*3*ratio;
      const size=(reach-4)/1.45/Math.SQRT2;
      const area=terrainWindow(2100,3200,size,size,last);
      assert.ok(chunksInWindow(area).length<=MAX_CHUNKS);
      assert.ok(area.minU*area.size<=2100-reach&&(area.maxU+1)*area.size>=2100+reach);
      return area.step;
    };
    assert.equal(windowAt(1.04,step),step);
    assert.equal(windowAt(1.1,step),step*2);
    assert.equal(windowAt(.96,step*2),step*2);
    assert.equal(windowAt(.9,step*2),step);
  }
});

const bounds={u0:0,v0:0,u1:4,v1:4,step:1};
const terrain={land:new Uint8Array(TERRAIN_WIDTH*3).fill(1),lake:[],estuary:[],biome:new Uint8Array(TERRAIN_WIDTH*3).fill(Biome.OAK_WOODLAND)};
const world={buildings:{buildings:[],buildingAt:()=>false},fields:{fields:[],fieldAt:()=>false},nearRoad:()=>false};
test("regional woodland uses cheap crowns with no buried faces and keeps clearings",()=>{
  function forest(quality,blocked=false){
    const leaves=new FoliageBatch();
    buildHabitat(terrain,bounds,{...world,nearRoad:()=>blocked},()=>0,new Batch(),leaves,null,null,quality);
    const count=leaves.crowns.length;
    leaves.pack();
    assert.equal(leaves.indices.length,count*5*3);
    assert.ok(leaves.indices.every(i=>i<leaves.positions.length/3));
    assert.ok(leaves.positions.every(Number.isFinite));
    return count;
  }
  assert.ok(forest("balanced")>forest("performance"));
  assert.ok(forest("high")>=forest("balanced"));
  assert.equal(forest("balanced",true),0);
});

test("regional silhouettes survive one grid level beyond road and field detail",()=>{
  const town={...world,buildings:{...world.buildings,buildings:[site]}};
  const draw=step=>{
    const architecture=new Batch();
    buildDecorationLayers(terrain,{...bounds,step},town,()=>0,{architecture});
    return architecture.indices.length;
  };
  assert.ok(draw(2)>0);
  assert.equal(draw(4),0);
});
