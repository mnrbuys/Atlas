import test from "node:test";
import assert from "node:assert/strict";
import {order,space,available,productionRows} from "../src/babylon/economy.js";

function setup(){
  const site=(type,output)=>({type,workerCount:1,workRate:1,inventory:{input:{},output},progress:0});
  const source=site("logging-camp",{Logs:10}),destination=site("trade-house",{});
  const v={sites:[source,destination],residents:[],note(){}};
  return {v,source,destination,request:{source,destination,item:"Logs",count:4}};
}
test("manual storage protects both collected and incoming loads",()=>{
  const {v,request,source,destination}=setup();
  v.residents=[{farmTask:{haul:true,site:destination,source,item:"Logs",load:6,want:6,storageCapacity:60}}];
  assert.equal(available(v,source,"Logs"),4);
  assert.equal(space(v,destination),54);
  assert.ok(order(v,{...request,count:5},true));
  assert.equal(order(v,request,true),"");
  assert.equal(source.inventory.output.Logs,6);
  assert.equal(destination.inventory.output.Logs,4);
});
test("failed trade and transfer orders never debit inventory",()=>{
  const {v,request,source,destination}=setup();
  for(const count of [0,-1,1.2,NaN,11])assert.ok(order(v,{...request,count},true));
  const trade={...request,offer:0};
  assert.equal(order(v,trade),"");
  destination.workerCount=0;assert.ok(order(v,trade,true));
  destination.workerCount=1;destination.inventory.output.Stone=59;assert.ok(order(v,trade,true));
  destination.inventory.output.Stone=0;source.npcTown=true;assert.ok(order(v,trade,true));
  source.npcTown=false;assert.ok(order(v,{...trade,source:{...source}},true));
  assert.equal(source.inventory.output.Logs,10);
  assert.equal(destination.inventory.output["Wheat Grain"],undefined);
});
test("bakery identifies the supply buildings needed for the next batch",()=>{
  const {v,source,destination}=setup();
  source.type="bakery";source.inventory.output={};destination.inventory.output.Flour=1;
  const [line]=productionRows(v);
  assert.match(line.missing.join(),/1 Flour from Water Mill or Windmill/);
  assert.match(line.missing.join(),/1 Firewood from Firewood Yard/);
  assert.ok(line.blocked);
});
