// Exercise the original road and footpath data, with no simulated residents.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import {createPreviewWorld} from "../src/babylon/bootstrap.js";
import {createBabylonRenderer} from "../src/babylon/renderer.js";
import {townResidents} from "../src/babylon/logistics.js";

const B=(await import(pathToFileURL(process.env.BABYLON_TEST_LIBRARY))).default??globalThis.BABYLON;
const fetchBefore=globalThis.fetch;
let world;
try{
  globalThis.fetch=async url=>new Response(await readFile(url));
  world=await createPreviewWorld(console.log,{sandbox:true});
}finally{globalThis.fetch=fetchBefore;}
const engine=new B.NullEngine({renderWidth:1152,renderHeight:720});
globalThis.window=new EventTarget();
const canvas=Object.assign(new EventTarget(),{clientWidth:1152,clientHeight:720});
const renderer=createBabylonRenderer(B,canvas,world.terrain,world,()=>{},{engine,autoRender:false});
const scene=engine.scenes[0],town=world.towns.find(t=>t.name==="Winchester");
const agents=townResidents(town);
const routes=agents.filter(p=>p.freight).map(p=>world.fields.path(p.home,p.work));
console.log("Market routes",routes.map(r=>r.length));
const clock=world.calendar.tick;
const stock=()=>JSON.stringify(town.sites.map(s=>s.inventory));
const before=stock();
try{
  renderer.jump(town.u,town.v,2.1,false);
  for(let i=0;i<60;i++)renderer.renderFrame();
  const loaded=()=>scene.transformNodes.filter(n=>n.name.startsWith("Load ")&&n.isEnabled());
  const carts=()=>scene.transformNodes.filter(n=>n.name==="Gear Cart"&&n.isEnabled());
  const returned=new Set();
  let turning=false;
  for(let i=0;i<=180;i++){
    renderer.updatePeople(i/12);
    if(i===0){
      assert.equal(carts().length,2);
      assert.equal(loaded().length,2);
    }
    for(const cart of carts())if(!loaded().some(n=>n.parent===cart))returned.add(cart);
    const wheel=scene.getTransformNodeByName("Wheel");
    if(!turning&&wheel?.rotation.x){
      turning=true;
      const pose=()=>wheel.parent.getDescendants().map(n=>n.rotation.asArray());
      const held=pose();
      renderer.updatePeople(i/12);
      assert.deepEqual(pose(),held,"a paused horse and cart must keep their pose");
    }
  }
  assert.equal(returned.size,2);
  assert.ok(routes.every(r=>r.length>1)&&turning);
  assert.equal(world.calendar.tick,clock);assert.equal(stock(),before);
  assert.ok(!scene.meshes.some(m=>m.metadata?.person));
  renderer.fit();renderer.updatePeople(16);renderer.renderFrame();
  assert.equal(carts().length,0);assert.equal(loaded().length,0);
  console.log("Market trips, cargo, wheel rotation, stock isolation and overview cleanup OK");
}finally{renderer.dispose();}
