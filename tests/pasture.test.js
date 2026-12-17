import test from "node:test";
import assert from "node:assert/strict";
import { FieldManager } from "../src/systems/FieldManager.js";
import { feedingSpot, feedState, grassLimit, stockPasture, tendHerd } from "../src/systems/Livestock.js";
import { supplyPastures } from "../src/systems/PastureWork.js";
import { grazingWalk } from "../src/render/livestock-art.js";
import { fieldContains } from "../src/systems/field-shape.js";
import { serializeGame, applyGame } from "../src/systems/SaveGame.js";
import { project } from "../src/world/grid.js";

function plot(id=1,pastureType="cow-pasture",width=1) {
  const f={id,pastureType,u0:id,v0:0,u1:id+width,v1:1};
  stockPasture(f,0);
  return f;
}

test("small pastures stock a pair and births continue beyond the old area limit",()=>{
  const f=plot(1,"sheep-pasture",.25);
  assert.equal(f.herd.length,2);
  f.hay=200;
  tendHerd(f,300,0);
  assert.equal(f.herd.length,4);
  assert.equal(f.herd[2].born,150);
  assert.ok(f.grass>=0 && f.grass<=grassLimit(f));
});

test("winter demand scales with herd size, uses both sources, never goes negative",()=>{
  const a=plot(), b=plot();
  b.herd.push({born:0},{born:0});
  a.hay=5;
  tendHerd(a,4,0);
  tendHerd(b,4,0);
  assert.deepEqual([a.grass,a.hay,b.grass],[96,1,84]);
  tendHerd(b,40);
  assert.equal(feedState(b,40).available,0);
  assert.ok(b.hungry);
  b.hay=20;
  tendHerd(b,41);
  assert.equal(b.hay,16);
  assert.equal(b.hungry,false);
});

test("resting ground follows the seasons across midnight and caps at full grass",()=>{
  const f=plot(1,"pasture");
  f.grass=0;
  const rates=[0,60,150,240,330].map(t=>feedState(f,t).growth);
  assert.equal(rates[0],0);
  assert.equal(rates[4],0);
  assert.ok(rates[2]>rates[1] && rates[2]>rates[3] && rates[3]>0);
  tendHerd(f,60.5,59);
  assert.equal(f.grass,rates[1]/2);
  tendHerd(f,160);
  assert.equal(f.grass,grassLimit(f));
});

test("rotation moves exact animal records and pending births, leaving grass and hay behind",()=>{
  const a=plot(), b=plot(2,"pasture"), other=plot(3,"sheep-pasture"), npc=plot(4);
  npc.npcTown="York";
  const fields = new FieldManager({},100);
  fields.fields=[a,b,other,npc];
  a.grass=8; a.hay=2; a.pregnancies=[150];
  const original=a.herd.slice();
  for (const count of [0,-1,1.5,3,NaN]) assert.equal(fields.transferAnimals(a,b,count),false);
  for (const bad of [other,npc,a,plot(7)]) assert.equal(fields.transferAnimals(a,bad,1),false);
  assert.ok(fields.transferAnimals(a,b,1));
  assert.equal(b.herd[0],original[0]);
  assert.equal(b.pastureType,"cow-pasture");
  assert.deepEqual(b.pregnancies,[150]);
  assert.ok(fields.transferAnimals(a,b,1));
  assert.equal(a.herd.length,0);
  assert.equal(a.hay,2);
  assert.equal(b.hay,0);
  fields.advance(151);
  assert.ok(a.grass>8);
  assert.equal(b.herd.length,3);
  assert.ok(fields.transferAnimals(b,a,3));
  assert.equal(b.herd.length,0);
});

function delivery() {
  const field=plot();
  field.supplementFeed=true;
  const barn={type:"barn"}, worker={work:barn};
  const bin={type:"small-granary",id:2,inventory:{output:{Barley:5,Flax:4}}};
  const village={sites:[barn,bin],workers:()=>[worker]};
  const path=(a,b)=>[[0,0],[1,1],[2,2]];
  const work=(start,end)=>supplyPastures([field],{near:()=>village},path,start,end);
  return {work,field,bin,worker,village,path};
}

test("one barn worker brings real grain only after two walks and returns interrupted loads",()=>{
  const {work,field,bin,worker,village}=delivery();
  village.sites[0].construction={};
  work(0,1);
  assert.equal(field.hay,0);
  delete village.sites[0].construction;
  work(1,1.25);
  assert.equal(bin.inventory.output.Barley,5);
  assert.equal(field.feedTask,worker.farmTask);
  work(1.25,1.5);
  assert.equal(worker.farmTask.action,"Carrying");
  assert.equal(bin.inventory.output.Barley,2);
  assert.equal(field.hay,0);
  worker.farmTask.cancel();
  assert.equal(bin.inventory.output.Barley,5);
  work(2,3);
  assert.equal(field.hay,36);
  assert.equal(bin.inventory.output.Barley,2);
  assert.equal(bin.inventory.output.Flax,4);
  assert.equal(worker.farmTask,null);
  work(3,4);
  assert.equal(field.hay,36);
});

test("save and reload preserve feed and restart in-flight deliveries without duplicating grain",()=>{
  const {work,field,bin}=delivery();
  field.grass=17;field.hay=3;
  work(0,.5);
  const context={fields:{fields:[field]},buildings:{buildings:[bin]},population:{villages:[]},roadManager:{placedRoads:[]},
    baseline:{buildings:[],fields:[],sections:[],roads:new Set()},calendar:{tick:.5,speed:1},camera:{}};
  const save=serializeGame(context);
  assert.equal(bin.inventory.output.Barley,2);
  assert.equal(save.buildings[0].inventory.output.Barley,5);
  const restored=plot();
  const problems=applyGame(save,{...context,calendar:{restore(){}},buildings:{create:()=>({}),select(){},dispatchEvent(){}},
    fields:{create:()=>restored,select(){}}});
  assert.deepEqual(problems,[]);
  assert.deepEqual([restored.grass,restored.hay,restored.supplementFeed],[17,3,true]);
});

test("a grazing animal walks inside its fence, faces the hay and stops there",()=>{
  const f=plot(), at=[1.22,.47], origin=[...at];
  const move=grazingWalk(f,at,0,0,3);
  const [x,y]=project(...feedingSpot(f));
  for (let i=1;i<=400;i++) {
    if(i===80) { f.hay=36; f.grass=0; }
    const pose=move(i*.1);
    assert.ok(fieldContains(f,...at));
    if(i===70) assert.notDeepEqual(at,origin);
    if(i===400) {
      assert.deepEqual(pose,{frame:0,facing:1});
      assert.ok(Math.abs(project(...at)[0]+5-x)<.01);
      assert.ok(Math.abs(project(...at)[1]-y)<1);
    }
  }
});

test("no feed is created by an empty store, blocked route or missing worker",()=>{
  const {work,field,bin,worker,village}=delivery();
  bin.inventory.output.Barley=0;
  work(0,1);
  assert.equal(worker.farmTask,undefined);
  bin.inventory.output["Rye Grain"]=1;
  supplyPastures([field],{near:()=>village},()=>[],1,2);
  assert.match(field.feedStatus,/route/);
  village.workers=()=>[];
  work(2,3);
  assert.equal(field.hay,0);
  assert.equal(bin.inventory.output["Rye Grain"],1);
  village.workers=()=>[worker];
  work(3,4);
  assert.equal(field.hay,12);
  assert.equal(bin.inventory.output["Rye Grain"],0);
});

test("a herdsman shares a single time budget and disabling deliveries keeps existing hay",()=>{
  const {field,bin,village,path}=delivery();
  const second=plot(2);
  second.supplementFeed=true;
  const work=(a,b)=>supplyPastures([field,second],{near:()=>village},path,a,b);
  work(0,1);
  assert.equal(field.hay,36);
  assert.equal(second.hay,0);
  work(1,1.5);
  assert.equal(bin.inventory.output.Barley,0);
  field.supplementFeed=second.supplementFeed=false;
  work(1.5,2);
  assert.equal(bin.inventory.output.Barley,2);
  assert.equal(field.hay,36);
  assert.equal(second.hay,0);
});

test("animals respect a concave hedge and reduced motion",()=>{
  const f=plot();
  f.poly=[[1,0],[2,0],[2,.25],[1.25,.25],[1.25,1],[1,1]];
  const at=[1.1,.8], move=grazingWalk(f,at,1,0,3);
  move(2,true);
  assert.deepEqual(at,[1.1,.8]);
  for(let i=21;i<900;i++) {
    move(i/10);
    assert.ok(fieldContains(f,...at));
  }
});

test("cattle can reach hay on a two-cell-wide plot without moving between turns in reduced motion",()=>{
  const f=plot(1,"cow-pasture",.25);
  f.v1=.25;
  f.hay=24;
  f.grass=0;
  f.herd.push({born:0},{born:0},{born:0});
  const at=[1.125,.125], move=grazingWalk(f,at,0,0,3);
  const {facing}=move(1,true);
  assert.ok(fieldContains(f,...at));
  assert.equal(project(...at)[0]+5*facing,project(...feedingSpot(f))[0]);
  const feeding=[...at];
  move(15,true);
  assert.deepEqual(at,feeding);
});
