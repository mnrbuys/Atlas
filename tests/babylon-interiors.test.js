import test from "node:test";
import assert from "node:assert/strict";
import {BUILDINGS,buildingFootprint} from "../src/systems/BuildingManager.js";
import {BuildingBatch} from "../src/babylon/geometry.js";
import {buildArchitecture,buildStage,hasInterior} from "../src/babylon/architecture.js";
import {bindCutaway} from "../src/babylon/cutaway.js";

function model(type,rotation=0,diagonal=false){
  return {type,id:17,rotation,...buildingFootprint(type,102,117,rotation,diagonal)};
}
function draw(site,inside,lod=3){
  const batch=new BuildingBatch();
  if(inside)batch.interior=site;
  buildArchitecture(batch,site,()=>.2,.125,null,lod);
  return batch;
}

test("all 42 covered plans support rotated cutaways without changing the building",()=>{
  const types=Object.keys(BUILDINGS).filter(hasInterior);
  assert.equal(types.length,42);
  for(const type of types){
    for(const diagonal of BUILDINGS[type].squareOnly?[false]:[false,true])for(let r=0;r<4;r++){
      const site=Object.freeze(model(type,r,diagonal)),mesh=draw(site,true);
      const n=mesh.positions.length/3;
      assert.ok(n>0&&mesh.positions.every(Number.isFinite),type);
      assert.ok(mesh.indices.every(i=>i>=0&&i<n),type);
      assert.equal(mesh.colors.length,n*4,type);
      assert.equal(mesh.uvs.length,n*2,type);
      assert.ok(mesh.uvs.every(c=>c>=0&&c<=1),type);
    }
    const site=model(type);
    assert.notDeepEqual(draw(site,true).positions,draw(site,false).positions,type);
  }
});

test("only one finished hall gets furniture and the exterior is reproducible",()=>{
  const site=model("tavern"),other=model("tavern");
  const exterior=draw(site,false);
  const pair=draw(site,true),start=pair.positions.length;
  buildArchitecture(pair,other,()=>.2,.125,null,3);
  assert.deepEqual(pair.positions.slice(start),exterior.positions);
  for(const b of [model("quarry"),model("timber-quay"),{...site,construction:{},completion:74}]){
    assert.deepEqual(draw(b,true).positions,draw(b,false).positions);
  }
  assert.deepEqual(draw(site,false),exterior);
});

test("six visual milestones respect the simulation phases and completion flag",()=>{
  for(const type of ["hovel-2x2","blacksmith","stone-church","windmill"]){
    const b=model(type);
    b.construction={};
    const meshes=[];
    for(const [i,p] of [5,23,42,59,74,91].entries()){
      b.completion=p;
      assert.equal(buildStage(b),i+1);
      meshes.push(draw(b,false).positions);
      if(i)assert.notDeepEqual(meshes[i],meshes[i-1],type);
    }
    b.completion=100;assert.equal(buildStage(b),6);
    b.construction=null;assert.equal(buildStage(b),0);
  }
});

test("closing restores the camera, switching selections and zooming away preserve navigation",()=>{
  const button={setAttribute(k,v){this[k]=v;}};
  let active=null,restored=0;
  const view={u:41,v:42,bearing:.9,halfHeight:4};
  const ui=bindCutaway(button,{getView:()=>view,setInterior:s=>active=s,jump(){},
    restoreView:s=>{assert.equal(s,view);restored++;}});
  const b=model("school");
  b.construction={};ui.update(b);assert.ok(button.hidden);
  b.construction=null;ui.update(b);assert.ok(!button.hidden);
  button.onclick();assert.equal(active,b);
  assert.equal(button["aria-pressed"],"true");
  button.onclick();assert.equal(active,null);assert.equal(restored,1);
  button.onclick();ui.update(model("fish-pond"));assert.ok(button.hidden);
  assert.equal(active,null);
  ui.update(b);button.onclick();ui.view(4);assert.equal(active,null);
  assert.equal(restored,1);
});
