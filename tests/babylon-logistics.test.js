import test from "node:test";
import assert from "node:assert/strict";
import {cargoKind,counterPosition,deliveries,delivery,loadLabel,remainingPath,townResidents,tripLabel} from "../src/babylon/logistics.js";
import {supplyWorkshops} from "../src/systems/Haulage.js";
import {BUILDINGS,buildingFootprint} from "../src/systems/BuildingManager.js";
import {project} from "../src/world/grid.js";

const site=(id,type,x,output={})=>({id,type,...buildingFootprint(type,x,20,0),inventory:{output,input:{}}});
test("a real workshop trip shows the current leg and changes inventory only on handover",()=>{
  const source=site(1,"small-storehouse",2,{Logs:5}),saw=site(2,"sawyer-yard",3);
  const person={id:7,work:saw},village={sites:[source,saw],residents:[person],workers:b=>b===saw?[person]:[]};
  const population={villages:[village]};
  const path=(a,b)=>Array.from({length:9},(_,i)=>project(a.u0+(b.u0-a.u0)*i/8,20));
  path.revision=0;
  const tick=days=>supplyWorkshops(population,path,0,days,BUILDINGS);
  tick(.375);
  const [outbound]=deliveries(village);
  assert.equal(outbound.person,person);
  assert.ok(outbound.cart&&!outbound.loaded);
  assert.match(tripLabel(outbound),/Collecting up to .* Logs .*#1 → .*#2/);
  assert.deepEqual(remainingPath(outbound.task)[0],[2.8125,20]);
  assert.deepEqual(remainingPath(outbound.task).at(-1),[2,20]);
  tick(2);
  const [inbound]=deliveries(village);
  assert.ok(inbound.loaded&&inbound.cart);
  assert.equal(inbound.phase,"Delivering");
  assert.equal(loadLabel(inbound),"4 Logs");
  assert.deepEqual(remainingPath(inbound.task).at(-1),[3,20]);
  assert.equal(source.inventory.output.Logs,5);
  assert.deepEqual(saw.inventory.input,{});
  tick(1.625);
  assert.deepEqual(deliveries(village),[]);
  assert.equal(source.inventory.output.Logs,1);
  assert.equal(saw.inventory.input.Logs,4);
});

test("storage carts keep the same chassis for partial loads and disappear on cancellation",()=>{
  const task={haul:true,item:"Flour",want:4,load:1,path:[project(20,20)],travel:0,position:project(20,20)};
  const worker={farmTask:task};
  const [job]=deliveries({residents:[worker]});
  assert.equal(job.cart,true);
  assert.equal(loadLabel(job),"1 Flour");
  assert.deepEqual(remainingPath(task),[[20,20]]);
  worker.farmTask=null;
  assert.deepEqual(deliveries({residents:[worker]}),[]);
  assert.equal(delivery({...task,want:1}).cart,false);
});

test("grain, fodder, detours and blocked legs retain the simulation's destination",()=>{
  const field={id:6,produce:9,product:"Wheat Grain"},bin=site(3,"granary",4);
  const job=delivery({field,bin,action:"Carrying",unloading:.2});
  assert.equal(job.phase,"Unloading");
  assert.equal(job.destination,bin);
  assert.equal(loadLabel(job),"up to 6 Wheat Grain");
  const feed=delivery({field,bin,item:"Barley",feed:true,load:3,blocked:true});
  assert.equal(feed.phase,"Blocked");assert.equal(feed.source,bin);
  assert.equal(feed.destination,field);
  assert.equal(delivery({field,row:{cells:[]}}),null);
  const task={position:project(1,2),path:[project(0,1),project(1,3)],travel:.5};
  const copy=structuredClone(task);
  assert.deepEqual(remainingPath(task),[[1,2],[1,3]]);
  assert.deepEqual(task,copy);
  task.path=[project(1,2),project(1,5),project(2,5)];
  assert.deepEqual(remainingPath(task).at(-1),[2,5]);
});

test("market sellers and shoppers stand on opposite sides for every orientation",()=>{
  for(const diagonal of [true,false])for(let rotation=0;rotation<4;rotation++){
    const stall={type:"market-stall",rotation,...buildingFootprint("market-stall",100,100,rotation,diagonal)};
    const a=counterPosition(stall,true),b=counterPosition(stall,false,1);
    assert.ok(Math.abs(Math.cos(a.yaw-b.yaw)+1)<1e-8);
    assert.ok(Math.sin(a.yaw)*(b.u-a.u)+Math.cos(a.yaw)*(a.v-b.v)>.14);
    assert.notDeepEqual(b,counterPosition(stall,false,0));
  }
});
test("historic trade circuits require finished stops and never add residents to the world",()=>{
  const town={seed:3,sites:[site(1,"granary",1),site(2,"market-stall",2),site(3,"hovel-2x2",3),{...site(4,"market-stall",4),construction:true}]};
  const before=structuredClone(town);
  const people=townResidents(town);
  assert.equal(people.filter(p=>p.seller).length,1);
  assert.equal(people.find(p=>p.freight).home,town.sites[0]);
  assert.ok(people.some(p=>p.shopper));
  assert.ok(people.every(p=>!p.work.construction));
  assert.deepEqual(townResidents(town),people);
  assert.deepEqual(town,before);
});
test("loads distinguish timber, boards, minerals, barrels, crates and bagged goods",()=>{
  assert.equal(new Set(["Logs","Planks","Stone","Ale","Bread","Flour"].map(cargoKind)).size,6);
});
