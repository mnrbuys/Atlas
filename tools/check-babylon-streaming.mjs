// BABYLON_TEST_LIBRARY=/path/to/babylon-9.40.0.js node tools/check-babylon-streaming.mjs
import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
import {createBabylonRenderer} from "../src/babylon/renderer.js";
import {buildingFootprint} from "../src/systems/BuildingManager.js";
import {Biome,TERRAIN_WIDTH} from "../src/config.js";
import {MAX_CHUNKS} from "../src/babylon/terrain-data.js";

const lib=process.env.BABYLON_TEST_LIBRARY;
if(!lib)throw new Error("Set BABYLON_TEST_LIBRARY to a local copy of the pinned engine");
const base=(await import(pathToFileURL(lib))).default??globalThis.BABYLON;
// Enable the real shadow generator on NullEngine to exercise scheduling.
// This checks render passes, not shader output or GPU timings.
let engine;
class ShadowTestEngine extends base.NullEngine{
  constructor(){super({renderWidth:1280,renderHeight:720});engine=this;this.getCaps().maxTextureSize=4096;}
}
const B=Object.create(base);
Object.defineProperty(B,"Engine",{value:ShadowTestEngine});
globalThis.window=new EventTarget();
const canvas=Object.assign(new EventTarget(),{clientHeight:720,clientWidth:1280});
const n=TERRAIN_WIDTH*165;
const terrain={land:new Uint8Array(n).fill(1),elevation:new Uint8Array(n).fill(25),
  biome:new Uint8Array(n).fill(Biome.GRASSLAND),channel:[],downstream:[],estuary:[],lake:[]};
const manager=data=>Object.assign(new EventTarget(),data);
const stall=(id,u)=>({id,type:"market-stall",stallCanopy:"madder",...buildingFootprint("market-stall",u,100,0,false)});
const sites=[stall(1,100),stall(2,110)];
const buildings=manager({buildings:sites,buildingAt:()=>false});
const fields=manager({fields:[],fieldAt:()=>false});
const world={buildings,fields,roadManager:manager({sections:[]})};
let state,changes=0;
const renderer=createBabylonRenderer(B,canvas,terrain,world,s=>{state=s;changes++;},{autoRender:false});
const scene=engine.scenes[0],land=()=>scene.meshes.filter(m=>m.name.startsWith("land:"));
function settle(){
  for(let i=0;i<200;i++){
    const previous=changes;
    renderer.renderFrame();
    const meshes=land(),active=meshes.filter(m=>m.isEnabled());
    assert.ok(meshes.length<=MAX_CHUNKS*2);
    assert.equal(active.length,state.chunks);
    assert.ok(active.every(m=>m.name.startsWith("land:"+state.step+"/")));
    if(previous===changes){
      assert.equal(meshes.length,active.length);
      return;
    }
  }
  assert.fail("Streaming did not settle");
}
try{
  renderer.jump(100,100,4.5,false);settle();
  const map=scene.getLightByName("Sun").getShadowGenerator().getShadowMap();
  // Allow the engine to resolve its asynchronous shader modules.
  for(let i=0;i<10;i++){renderer.renderFrame();await new Promise(resolve=>setImmediate(resolve));}
  let updates=0;map.onBeforeRenderObservable.add(()=>updates++);
  assert.equal(map.refreshRate,0);
  for(let i=0;i<6;i++)renderer.renderFrame();
  assert.equal(updates,0);
  const original=land();
  const pick=scene.pick(640,360,m=>m.name.startsWith("land:")&&m.isEnabled());
  assert.ok(pick.hit);
  const models=scene.meshes.filter(m=>m.name.startsWith("buildings:"));
  assert.equal(models.length,2);
  sites[0].stallCanopy="moss";
  buildings.dispatchEvent(new Event("appearancechange"));settle();
  assert.ok(updates>0);
  assert.equal(models.filter(m=>m.isDisposed()).length,1);
  assert.ok(original.every(m=>m.isEnabled()&&!m.isDisposed()));

  // Start a zoom, reverse it, then finish a fresh transition.
  renderer.jump(100,100,1,false);renderer.renderFrame();
  assert.ok(land().some(m=>!m.isEnabled()));
  assert.ok(original.every(m=>m.isEnabled()));
  renderer.jump(100,100,4.5,false);settle();
  assert.ok(original.every(m=>m.isEnabled()&&!m.isDisposed()));
  renderer.jump(100,100,1,false);settle();
  assert.ok(original.every(m=>m.isDisposed()));
  const previous=land();
  renderer.jump(245,245,4.5,true);renderer.renderFrame();
  assert.ok(previous.every(m=>m.isDisposed()));
  assert.ok(land().some(m=>m.isEnabled()));
  settle();
  console.log("Shadow reuse, local edits, picking, interrupted zoom, LOD swaps and distant jumps OK");
}finally{
  renderer.dispose();
  assert.equal(scene.meshes.length,0);
}
