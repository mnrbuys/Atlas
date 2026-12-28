// BABYLON_TEST_LIBRARY=/path/to/babylon-9.40.0.js node --expose-gc tools/bench-babylon.mjs
// NullEngine measures JS streaming, CPU submission and retained managed
// memory. Browser display cadence and GPU time cannot be inferred from it.
import {readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";
import {createPreviewWorld} from "../src/babylon/bootstrap.js";
import {createBabylonRenderer} from "../src/babylon/renderer.js";
const lib=process.env.BABYLON_TEST_LIBRARY;
if(!lib||!global.gc)throw new Error("Set BABYLON_TEST_LIBRARY and use node --expose-gc");
const B=(await import(pathToFileURL(lib))).default??globalThis.BABYLON;
const originalFetch=globalThis.fetch;
globalThis.fetch=async url=>new Response(await readFile(url));
let world;
try{world=await createPreviewWorld(console.log);}
finally{globalThis.fetch=originalFetch;}
// A checked canopy has twice as many panels. Hold the test fixture
// constant across runs without changing how the game generates markets.
for(const [i,site] of world.buildings.buildings.entries()){
  if(site.type==="market-stall"){site.stallCanopy="madder";site.stallSeed=i;}
}
const engine=new B.NullEngine({renderWidth:1280,renderHeight:720});
globalThis.window=new EventTarget();
const canvas=Object.assign(new EventTarget(),{clientHeight:720,clientWidth:1280});
let updates=0,state;
const r=createBabylonRenderer(B,canvas,world.terrain,world,s=>{state=s;updates++;},{engine,autoRender:false});
const scene=engine.scenes[0],town=world.towns.find(t=>t.name==="Winchester");
const memory=()=>{global.gc();global.gc();const m=process.memoryUsage();return m.heapUsed+m.arrayBuffers;};
const baseline=memory();
const round=x=>Number(x.toFixed(2));
function frame(times){
  const t=performance.now();
  r.renderFrame();
  times.push(performance.now()-t);
}
function settle(times){
  for(let i=0;i<200;i++){
    const before=updates;
    frame(times);
    if(before===updates)return;
  }
  throw new Error("Camera did not settle");
}
function report(label,times){
  const sorted=times.slice().sort((a,b)=>a-b);
  const result={label,frames:times.length,totalMs:round(times.reduce((a,b)=>a+b,0)),
    p95Ms:round(sorted[Math.ceil(times.length*.95)-1]),longestMs:round(sorted.at(-1)),
    retainedMiB:round((memory()-baseline)/1048576),meshes:scene.meshes.length,chunks:state.chunks,triangles:state.triangles};
  console.log(JSON.stringify(result));
  const land=scene.meshes.filter(m=>m.name.startsWith("land:"));
  assert.equal(land.length,state.chunks);
  assert.ok(land.every(m=>m.isEnabled()));
  assert.equal(scene.meshes.filter(m=>m.name.includes(":")).reduce((n,m)=>n+m.getTotalIndices()/3,0),state.triangles);
}
try{
  const views=[["overview",2000,3200,3840,true],["Winchester",town.u,town.v,4.5,false],
    ["Dorset",1714.08,5978.88,3,false],["woodland",1710,5974,4.5,false]];
  for(const [label,u,v,span,flat] of views){
    const times=[];
    r.jump(u,v,span,flat);
    settle(times);
    report(label,times);
    assert.ok(state.chunks>0&&state.chunks<=81);
    if(label==="Winchester"){
      const pan=[];
      for(let i=1;i<=90;i++){r.jump(u+i*.16,v+i*.06,span,flat);frame(pan);}
      settle(pan);report("pan",pan);
      const stable=[];
      for(let i=0;i<90;i++){r.jump(u+14.4+i*.001,v+5.4,span,flat);frame(stable);}
      report("small pan",stable);
    }
  }
}finally{r.dispose();}
