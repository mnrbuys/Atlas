import test from "node:test";
import assert from "node:assert/strict";
import { BuildingManager, BUILDINGS, productionStatus } from "../src/systems/BuildingManager.js";
import { Village } from "../src/systems/Villagers.js";
import { supplyPastures } from "../src/systems/PastureWork.js";
import { surplusAnimal } from "../src/systems/Slaughter.js";
import { stockPasture, moveHerd } from "../src/systems/Livestock.js";
import { serializeGame, applyGame } from "../src/systems/SaveGame.js";

function pasture(id=1,type="cow-pasture",count=6) {
  const f={id,u0:id,v0:2,u1:id+1,v1:3,pastureType:type};
  stockPasture(f,0,false);
  f.herd=Array.from({length:count},(_,i)=>({born:-1000+i}));
  f.pregnancies=[150,170];
  return f;
}
function site(type,id) {
  return {type,id,u0:id,v0:0,u1:id+.5,v1:.5,inventory:{input:{},output:{}},activeDays:0,progress:0};
}
function farm(plots=[pasture()],barns=1) {
  const barn=site("barn",1), shop=site("butcher",2);
  const village=new Village("Holt",[barn,shop],42);
  village.arrive(1);
  for(let i=1;i<barns;i++){
    const more=site("barn",i+2);
    village.sites.push(more);
    village.arrive(1,[more]);
  }
  const population={near:()=>village,forSite:()=>village,villages:[village]};
  const fields={fields:plots,population};
  const buildings=new BuildingManager({},fields);
  buildings.buildings=village.sites;
  const path=()=>[[0,0],[1,1],[2,2]];
  const work=(a,b,route=path)=>supplyPastures(plots,population,route,a,b);
  return {barn,shop,field:plots[0],village,worker:village.workers(barn)[0],work,fields,buildings,population};
}

test("protect the young, pregnant, recovering and four healthy adults",()=>{
  const f=pasture();
  assert.equal(surplusAnimal(f,0),f.herd[2]);
  f.herd[2].hunger=.1;
  assert.equal(surplusAnimal(f,0),f.herd[3]);
  f.herd[5].born=-1;
  assert.equal(surplusAnimal(f,0),null);
  for (const flag of [{hungry:true},{npcTown:1},{allowSlaughter:false}])
    assert.equal(surplusAnimal({...pasture(),...flag},0),null);
  assert.equal(surplusAnimal(pasture(1,"sheep-pasture",4),0),null);
});

test("only a completed round trip delivers a carcass, with no change to pending births",()=>{
  const {field,barn,worker,work,village}=farm();
  const original=field.herd.slice();
  work(0,.5);
  assert.equal(worker.farmTask.action,"Slaughtering");
  assert.equal(field.herd.length,6);
  work(.5,1);
  assert.equal(field.herd.length,5);
  assert.ok(!field.herd.includes(original[2]));
  assert.deepEqual(field.pregnancies,[150,170]);
  assert.equal(worker.farmTask.action,"Carrying");
  assert.equal(barn.inventory.output.Carcasses,undefined);
  work(1,1.5);
  assert.equal(worker.farmTask,null);
  assert.equal(barn.inventory.output.Carcasses,1);
  assert.equal(village.food,0);
});

test("rotation, transfers, disabled slaughter or interrupted routes can cancel before removal",()=>{
  for(const interrupt of ["transfer","off","unassign","blocked"]){
    const {work,field,worker,barn,village}=farm();
    const empty=pasture(2,"cow-pasture",0);
    empty.pregnancies=[];
    work(0,.25);
    if(interrupt==="transfer")moveHerd(field,empty,2,.25);
    if(interrupt==="off")field.allowSlaughter=false;
    if(interrupt==="unassign")village.assign(worker,null);
    work(.25,2,interrupt==="blocked"?()=>[]:undefined);
    assert.equal(field.herd.length+empty.herd.length,6);
    assert.equal(worker.farmTask,null);
    assert.equal(barn.inventory.output.Carcasses,undefined);
  }
});

test("feeding takes priority and missing workers, full barns or unreachable gates prevent slaughter",()=>{
  const {work,field,barn,village,worker}=farm();
  work(0,2,()=>[]);
  barn.inventory.output.Logs=BUILDINGS.barn.capacity;
  work(2,4);
  barn.inventory.output.Logs=0;
  village.assign(worker,null);
  work(4,6);
  village.assign(worker,barn);
  const granary=site("granary",4);
  granary.inventory.output.Barley=6;
  village.sites.push(granary);
  field.supplementFeed=true;
  work(6,8);
  assert.ok(field.hay>0);
  assert.equal(field.herd.length,6);
  assert.equal(barn.inventory.output.Carcasses,undefined);
});

test("barns share a 30-day limit per species and a two-carcass stock limit",()=>{
  const plots=[pasture(),pasture(2),pasture(3,"sheep-pasture")];
  const {work,village}=farm(plots,3);
  work(0,2);
  assert.deepEqual(plots.map(f=>f.herd.length),[5,6,5]);
  work(32,34);
  assert.deepEqual(plots.map(f=>f.herd.length),[5,6,5]);
  for(const b of village.sites)b.inventory.output.Carcasses=0;
  work(34,36);
  assert.deepEqual(plots.map(f=>f.herd.length),[4,6,4]);
  work(36,39);
  assert.deepEqual(plots.map(f=>f.herd.length),[4,6,4]);
});

test("a staffed butcher consumes real local stock and produces edible meat only once",()=>{
  const {shop,barn,village,buildings}=farm();
  village.arrive(1,[shop]);
  const other=site("barn",4);
  other.inventory.output.Carcasses=3;
  buildings.buildings=[barn,shop,other];
  assert.equal(buildings.stockBatch(shop),false);
  assert.match(productionStatus(shop,buildings.productionSources(shop)),/carcasses/);
  buildings.advance(8);
  assert.equal(shop.inventory.output.Meat,undefined);
  assert.equal(other.inventory.output.Carcasses,3);
  barn.inventory.output.Carcasses=1;
  buildings.setProductionPaused(shop,true);
  buildings.advance(10);
  assert.equal(barn.inventory.output.Carcasses,1);
  buildings.setProductionPaused(shop,false);
  buildings.advance(12);
  assert.equal(shop.inventory.input.Carcasses,1);
  assert.equal(barn.inventory.output.Carcasses,0);
  buildings.advance(40);
  assert.equal(shop.inventory.output.Meat,4);
  assert.equal(village.food,96);
  assert.ok(village.eat());
  assert.equal(shop.inventory.output.Meat,3);
});

test("saving a trip home keeps the carcass, cooldown and protection settings",()=>{
  const {field,work,fields,buildings,population,barn,worker}=farm();
  work(0,1);
  assert.ok(worker.farmTask.carrying);
  field.allowSlaughter=false;
  const context={fields,buildings,population,baseline:{fields:[],buildings:[],sections:[],roads:new Set()},
    calendar:{tick:1,speed:1,restore(){}},camera:{},roadManager:{placedRoads:[]}};
  const save=serializeGame(context);
  assert.equal(barn.inventory.output.Carcasses,undefined);
  worker.farmTask.cancel();
  assert.equal(barn.inventory.output.Carcasses,1);
  const restored={}, towns={villages:[]};
  const problems=applyGame(save,{...context,population:towns,
    buildings:{select(){},dispatchEvent(){},create:site},fields:{select(){},create:()=>restored}});
  assert.deepEqual(problems,[]);
  assert.equal(towns.villages[0].sites[0].inventory.output.Carcasses,1);
  assert.equal(towns.villages[0].lastSlaughter["cow-pasture"],1);
  assert.equal(restored.allowSlaughter,false);
  assert.equal(restored.herd.length,5);
});

test("moving a herd to a different plot cannot restart the slaughter clock",()=>{
  const a=pasture(), b=pasture(2,"pasture",0);
  b.pregnancies=[];
  const {work,barn}=farm([a,b]);
  work(0,2);
  assert.equal(barn.inventory.output.Carcasses,1);
  assert.ok(moveHerd(a,b,5,2));
  work(2,4);
  assert.equal(b.herd.length,5);
  work(32,34);
  assert.equal(b.herd.length,4);
  assert.equal(barn.inventory.output.Carcasses,2);
});

test("a skilled herdsman finishes the same work sooner",()=>{
  const {work,barn,field}=farm();
  barn.workRate=1.5;
  work(0,.85);
  assert.equal(field.herd.length,5);
  assert.ok(field.slaughterTask.carrying);
  work(.85,1.35);
  assert.equal(barn.inventory.output.Carcasses,1);
});
