import test from "node:test";
import assert from "node:assert/strict";
import {BUILDINGS,buildingFootprint} from "../src/systems/BuildingManager.js";
import {Batch} from "../src/babylon/geometry.js";
import {buildArchitecture} from "../src/babylon/architecture.js";
import {WINDOW_UV} from "../src/babylon/building-kit.js";

const hovels=Object.keys(BUILDINGS).filter(t=>t.startsWith("hovel-"));
const site=(type,id=31,rotation=0)=>Object.freeze({type,id,rotation,...buildingFootprint(type,20,20,rotation,false)});
function model(b,lod){
  const batch=new Batch();
  batch.uvs=[];
  buildArchitecture(batch,b,(x,z)=>.1+x*.013-z*.015,.125,null,lod);
  const n=batch.positions.length/3;
  assert.ok(n>0&&batch.positions.every(Number.isFinite),b.type);
  assert.equal(batch.uvs.length,2*n,b.type);
  return batch;
}
test("hovels gain detail at every closer level for any household seed",()=>{
  assert.ok(hovels.length>0);
  for(const type of hovels)for(const id of [1,2,7,31,500]){
    const counts=[0,1,2,3].map(lod=>model(site(type,id),lod).indices.length);
    for(let i=1;i<4;i++)assert.ok(counts[i]>counts[i-1],type+" "+counts);
  }
});
test("timber hovels have unglazed openings",()=>{
  for(const type of hovels.filter(t=>!t.includes("stone"))){
    const {uvs}=model(site(type),3);
    for(let i=0;i<uvs.length;i+=2)
      assert.ok(!(uvs[i]===WINDOW_UV[0]&&uvs[i+1]===WINDOW_UV[1]),type);
  }
});
