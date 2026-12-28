// BABYLON_TEST_LIBRARY=/path/to/babylon-9.40.0.js node tools/check-babylon-actors.mjs
// Exercises real transforms, instancing, picking and cleanup without WebGL.
import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
import {createPeople} from "../src/babylon/people.js";
import {project} from "../src/world/grid.js";
import {moveHerd} from "../src/systems/Livestock.js";

const engineFile=process.env.BABYLON_TEST_LIBRARY;
if(!engineFile)throw new Error("Set BABYLON_TEST_LIBRARY to the pinned local Babylon.js build");
const B=(await import(pathToFileURL(engineFile))).default??globalThis.BABYLON;
const engine=new B.NullEngine({renderWidth:800,renderHeight:500}),scene=new B.Scene(engine);
const camera=new B.FreeCamera("camera",new B.Vector3(0,2,-3),scene);
camera.setTarget(B.Vector3.Zero());camera.mode=B.Camera.ORTHOGRAPHIC_CAMERA;
camera.orthoTop=.8;camera.orthoBottom=-.8;camera.orthoLeft=-1.28;camera.orthoRight=1.28;
new B.HemisphericLight("sky",new B.Vector3(0,1,-1),scene);
const u=2000,v=3200,view={u,v,halfHeight:.8},village={u,v,residents:[],sites:[]};
const world={population:{villages:[village]},fields:{fields:[]}};
const media={matches:false};
const previous=globalThis.matchMedia;
globalThis.matchMedia=()=>media;
const people=createPeople(B,scene,world,()=>0);
function frame(tick){people.update(tick,view);scene.render();}
function mesh(name){return scene.getMeshByName(name);}
try{
  for(const count of [8,100,400]){
    village.residents=Array.from({length:count},(_,id)=>({id,age:id%5?25:8,
      buildTask:{position:project(u+(id%20-9.5)*.115,v+(Math.floor(id/20)-9.5)*.119)}}));
    frame(0);frame(.01);
    const sources=scene.meshes.filter(m=>m.instances?.length);
    const rigSources=sources.filter(m=>m.name.startsWith("Model "));
    assert.ok(rigSources.length<=12);
    assert.equal(sources.length-rigSources.length,1,"one shared contact shadow");
    const body=scene.meshes.find(m=>m.metadata?.person===village.residents[1]&&m.name==="person:body");
    const screen=B.Vector3.Project(body.getAbsolutePosition(),B.Matrix.Identity(),scene.getTransformMatrix(),camera.viewport.toGlobal(800,500));
    const pick=scene.pick(screen.x,screen.y,m=>!!m.metadata?.person&&m.isEnabled());
    assert.equal(pick.pickedMesh?.metadata?.person,village.residents[1]);
    console.log(count,"residents,",sources.length,"shared mesh sources, picking OK");
  }
  const worker=village.residents[1];
  village.residents=[worker];
  const task=worker.buildTask;
  task.action="Hammering";frame(1);
  const hammer=mesh("person:hammer");
  const pose=m=>m.getWorldMatrix().asArray().slice();
  const first=pose(hammer);
  frame(1);assert.deepEqual(pose(hammer),first);
  frame(1.1);assert.notDeepEqual(pose(hammer),first);
  media.matches=true;frame(1.2);
  const reduced=pose(hammer);frame(1.4);assert.deepEqual(pose(hammer),reduced);
  media.matches=false;
  worker.farmTask=task;worker.buildTask=null;
  for(const [action,name] of [["Sowing","seedbag"],["Harvesting","sickle"],["Plowing","hoe"],["Carrying Grain","sack"]]){
    task.action=action;frame(2);
    const gear=mesh("person:"+name);
    assert.ok(gear.isEnabled()&&!hammer.isEnabled());
    assert.equal(gear.metadata.person,worker);
    task.action="Fetching Grain";frame(2.1);assert.ok(!gear.isEnabled());
  }
  task.position=project(u,v);frame(3);
  const stride=pose(mesh("person:boot"));
  task.position=project(u+.015,v);frame(3.04);
  assert.notDeepEqual(pose(mesh("person:boot")),stride);
  task.unloading=1;frame(3.1);assert.ok(!mesh("person:body").isEnabled());
  village.residents=[];
  const field={id:1,pastureType:"cow-pasture",u0:u,v0:v,u1:u+.5,v1:v+.5,
    herd:[{born:-900},{born:0}],pregnancies:[]};
  const dest={...field,id:2,u0:u+1,u1:u+1.5,herd:[],pregnancies:[]};
  world.fields.fields=[field,dest];frame(4);
  const animals=scene.meshes.filter(m=>m.name==="cow:body");
  assert.equal(animals.length,2);
  assert.ok(animals[0].parent.scaling.x>animals[1].parent.scaling.x);
  assert.ok(animals.every(m=>!m.isPickable));
  assert.ok(moveHerd(field,dest,1,4));
  frame(4.1);
  assert.ok(scene.meshes.some(m=>m.name==="cow:body"&&m.getAbsolutePosition().x>1));
  const fieldHead=mesh("cow:head"),before=pose(fieldHead);frame(4.3);
  assert.notDeepEqual(pose(fieldHead),before);
  field.herd=[];dest.herd=[];frame(5);
  assert.equal(scene.meshes.filter(m=>m.sourceMesh).length,0);
  assert.equal(scene.transformNodes.length,0);
  console.log("Work poses, pause, reduced motion, transfers and disposal OK");
}finally{
  globalThis.matchMedia=previous;
  scene.dispose();engine.dispose();
}
