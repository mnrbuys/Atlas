import test from "node:test";
import assert from "node:assert/strict";
import {BUILDINGS,buildingFootprint} from "../src/systems/BuildingManager.js";
import {Batch} from "../src/babylon/geometry.js";
import {buildArchitecture,buildingLOD} from "../src/babylon/architecture.js";
import {buildingTexture} from "../src/babylon/building-kit.js";

const site=(type,rotation=0,diagonal=false)=>Object.freeze({
  type,id:31,rotation,...buildingFootprint(type,20,20,rotation,diagonal)
});
function model(b,lod,rotor=null){
  const batch=new Batch();
  batch.uvs=[];
  buildArchitecture(batch,b,(x,z)=>.1+x*.013-z*.015,.125,rotor,lod);
  const n=batch.positions.length/3;
  assert.ok(n>0&&batch.positions.every(Number.isFinite),b.type);
  assert.equal(batch.colors.length,4*n);
  assert.equal(batch.uvs.length,2*n,b.type);
  assert.ok(batch.uvs.every(t=>t>=0&&t<=1));
  assert.ok(batch.indices.every(i=>i>=0&&i<n));
  return batch;
}
test("all building types support every viewing distance, orientation and construction stage",()=>{
  const totals=[0,0,0,0];
  for(const type of Object.keys(BUILDINGS)){
    const building=site(type);
    for(let lod=0;lod<=3;lod++)totals[lod]+=model(building,lod).indices.length;
    for(let r=0;r<4;r++)model(site(type,r,true),3);
    const phases=[5,45,80,100].map(completion=>model(Object.freeze({...building,completion,construction:completion<100?{}:null}),3));
    for(let i=1;i<4;i++)assert.notDeepEqual(phases[i].positions,phases[i-1].positions,type);
  }
  assert.ok(totals[0]<totals[3]/5&&totals[0]<totals[1]&&totals[1]<totals[2]&&totals[2]<totals[3]);
});
test("projected size picks each detail level independently of the terrain grid",()=>{
  const house=site("hovel-3x3");
  assert.deepEqual([13,14,41,42,111,112].map(px=>buildingLOD(house,px*2)),[0,1,1,2,2,3]);
  assert.ok(buildingLOD(site("barn"),60)>buildingLOD(site("timber-quay"),60));
  const tex=buildingTexture();
  assert.equal(tex.length,512*256*4);
  assert.deepEqual(tex,buildingTexture());
});
test("mill rotors appear on completion and the water wheel follows the shoreline",()=>{
  for(const type of ["water-mill","windmill"])for(let edge=0;edge<4;edge++){
    const b={...site(type,1),waterEdge:edge};
    const moving=[];
    const rotor=(_,centre,axis)=>{const data=new Batch();moving.push({centre,axis,data});return data;};
    model({...b,construction:{},completion:90},3,rotor);
    model(b,0,rotor);
    assert.equal(moving.length,0);
    model(b,3,rotor);
    assert.equal(moving.length,1);
    const {axis,data}=moving[0];
    assert.ok(data.indices.length&&data.positions.every(Number.isFinite));
    if(type==="water-mill"){
      const direction=[[0,0,1],[1,0,0],[0,0,-1],[-1,0,0]][edge];
      assert.ok(axis.every((c,i)=>Math.abs(c-direction[i])<1e-6));
    }
  }
});
