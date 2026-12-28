import test from "node:test";
import assert from "node:assert/strict";
import { Biome,TERRAIN_WIDTH } from "../src/config.js";
import { buildHabitat } from "../src/babylon/habitat.js";
import { lightingAt } from "../src/babylon/lighting.js";
import { Batch,BuildingBatch } from "../src/babylon/geometry.js";
import { buildArchitecture } from "../src/babylon/architecture.js";
import { buildingFootprint } from "../src/systems/BuildingManager.js";
import { fromScene } from "../src/babylon/terrain-data.js";
import { flightPaths,flock } from "../src/babylon/wildlife.js";
import { litHearth } from "../src/babylon/nature.js";
import { soundLevels,bindAmbience } from "../src/babylon/ambience.js";

function landscape(){
  const values=n=>new Uint8Array(TERRAIN_WIDTH*30).fill(n);
  return {biome:values(Biome.HAY_MEADOW),land:values(1),channel:[],estuary:[],lake:[],elevation:values(10)};
}
test("meadows follow terrain ownership, dry banks and nested levels of detail",()=>{
  const terrain=landscape();
  const world={buildings:{buildingAt:()=>false},fields:{fieldAt:()=>false},nearRoad:()=>false};
  const build=(step=.125)=>{
    const batch=new Batch();batch.uvs=[];
    buildHabitat(terrain,{u0:4,v0:4,u1:8,v1:8,step},world,()=>0,new Batch(),new Batch(),batch);
    return batch;
  };
  const fine=build(),medium=build(.25);
  assert.ok(fine.indices.length>medium.indices.length&&medium.indices.length>0);
  assert.equal(fine.uvs.length*3,fine.positions.length*2);
  assert.ok(fine.uvs.some((t,i)=>i%2&&t>0));
  assert.deepEqual(fine,build());
  assert.equal(build(.5).indices.length,0);
  for(const [obj,key] of [[world.buildings,"buildingAt"],[world.fields,"fieldAt"],[world,"nearRoad"]]){
    obj[key]=()=>true;
    assert.equal(build().indices.length,0);
    obj[key]=()=>false;
  }
  terrain.streamDistance=new Uint8Array(terrain.land.length);
  world.waterways={sampleSurface:(x,y,s)=>{s.edge=-1;}};
  assert.equal(build().indices.length,0);
  terrain.land.fill(0);
  assert.equal(build().indices.length,0);
});

test("bloom peaks in spring and early summer and recedes with cold or snow",()=>{
  const bloom=m=>lightingAt(m,.5).bloom;
  assert.ok(bloom(5)>bloom(10)&&bloom(7)>bloom(11));
  assert.equal(bloom(1),0);
  assert.equal(lightingAt(5,.5,{type:"snow",strength:1}).bloom,0);
});

test("bounded flocks follow the coast and keep their world anchors",()=>{
  const terrain=landscape(),paths=flightPaths(terrain,1,1);
  assert.ok(paths.length>0&&paths.length<=36&&paths.every(p=>!p.gull));
  assert.deepEqual(paths,flightPaths(terrain,1,1));
  const next=flightPaths(terrain,2,1);
  assert.ok(next.some(p=>paths.some(q=>p.phase===q.phase&&p.origin[0]===q.origin[0])));
  terrain.coast=new Uint8Array(terrain.land.length);
  const gulls=flightPaths(terrain,1,1);
  assert.ok(gulls.every(p=>p.gull));
  terrain.land.fill(0);
  terrain.seaDepth=new Uint8Array(terrain.land.length).fill(90);
  assert.equal(flightPaths(terrain,1,1).length,0);
  const batch=new Batch();batch.uvs=[];batch.uvs2=[];
  flock(batch,gulls);
  assert.equal(batch.positions.length*2,batch.uvs2.length*3);
  assert.equal(batch.uvs.length,batch.uvs2.length);
  assert.ok(batch.positions.every(Number.isFinite));
});

test("smoke comes from finished roofs and rotated ovens within the site",()=>{
  for(const type of ["hovel-2x3","bakery","smokehouse","blacksmith","barn"]){
    for(let rotation=0;rotation<4;rotation++)for(const diagonal of [false,true]){
      const site={id:3,type,rotation,...buildingFootprint(type,10,10,rotation,diagonal)};
      let count=0;
      const batch=new BuildingBatch();
      batch.hearth=(source,[x,y,z])=>{
        count++;
        assert.equal(source,site);
        const [u,v]=fromScene(x,z);
        assert.ok(y>0&&u>site.u0&&u<site.u1&&v>site.v0&&v<site.v1);
      };
      buildArchitecture(batch,site,()=>0,.125);
      assert.equal(count,type==="barn"?0:1);
      count=0;
      buildArchitecture(batch,{...site,construction:true,completion:90},()=>0,.125);
      assert.equal(count,0);
    }
  }
});

test("occupied houses and actual production generate heat, with a short cooling tail",()=>{
  const history=new WeakMap(),home={type:"hovel-2x3"},oven={type:"bakery",activeDays:4};
  const residents=[],population={forSite:()=>({residents})};
  const lit=(site,t=1)=>litHearth(site,population,history,t);
  assert.ok(!lit(home)&&!lit(oven));
  residents.push({home});oven.activeDays++;
  assert.ok(lit(home)&&lit(oven)&&lit(oven,2)&&!lit(oven,3));
  oven.activeDays++;assert.ok(lit(oven,4));
  oven.productionPaused=true;assert.ok(!lit(oven,4));
});

test("the mix changes with river proximity, storm, snow, night and map scale",()=>{
  const at=(state,span=4,d=0)=>soundLevels(span,state,true,d);
  const clear=lightingAt(5,0),storm=lightingAt(5,0,{type:"storm",strength:1});
  assert.ok(at(clear)[0]>0&&at(clear)[1]>at(clear,4,300)[1]);
  assert.equal(at(clear)[2],0);
  assert.equal(at(storm)[0],0);assert.ok(at(storm)[2]>0);
  assert.equal(at(lightingAt(5,0,{},"night"))[0],0);
  assert.equal(at(lightingAt(1,0,{type:"snow",strength:1}))[2],0);
  assert.deepEqual(at(storm,40),[0,0,0]);
});

test("audio waits for a gesture, suspends in the background and releases its context",async t=>{
  const saved=["AudioContext","document","fetch"].map(key=>[key,globalThis[key]]);
  t.after(()=>{for(const [key,value] of saved)if(value===undefined)delete globalThis[key];else globalThis[key]=value;});
  const button=Object.assign(new EventTarget(),{setAttribute(){}}),volume=Object.assign(new EventTarget(),{value:"55"});
  globalThis.document=new EventTarget();
  let starts=0,fetches=0,state="idle";
  globalThis.fetch=async()=>{fetches++;return new Response("clip");};
  globalThis.AudioContext=class {
    async resume(){state="playing";}
    async suspend(){state="suspended";}
    async close(){state="closed";}
    async decodeAudioData(data){return data;}
    createGain(){return {gain:{setTargetAtTime(){}},connect(){}};}
    createBufferSource(){return {connect(){},start(){starts++;}};}
  };
  const sound=bindAmbience(button,volume,{terrain:landscape()});
  sound.update(6,6,4,lightingAt(5,.5));
  assert.equal(fetches,0);assert.equal(state,"idle");
  button.dispatchEvent(new Event("click"));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(fetches,3);assert.equal(starts,3);assert.equal(state,"playing");
  document.hidden=true;document.dispatchEvent(new Event("visibilitychange"));assert.equal(state,"suspended");
  document.hidden=false;document.dispatchEvent(new Event("visibilitychange"));assert.equal(state,"playing");
  button.dispatchEvent(new Event("click"));assert.equal(state,"suspended");
  button.dispatchEvent(new Event("click"));assert.equal(starts,3);
  sound.dispose();assert.equal(state,"closed");
});
