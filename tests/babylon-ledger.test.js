import test from "node:test";
import assert from "node:assert/strict";
import {summary,stockRows} from "../src/babylon/ledger.js";

test("ledger separates available goods from production inputs without counting historic or unfinished sites",()=>{
  const site={inventory:{output:{Logs:2,Grain:0},input:{Logs:1}}};
  const store={inventory:{output:{Logs:5}}};
  const v={sites:[site,store,{...site,npcTown:true},{...site,construction:{}}]};
  const items=stockRows(v);
  assert.equal(items.length,1);
  assert.deepEqual(items[0],{name:"Logs",input:1,output:7,sites:new Set([site,store])});
  assert.equal(site.inventory.output.Logs,2);
});

test("settlement summary uses available food and actual housing and counts idle adults only",()=>{
  const home={type:"hovel-3x3"};
  const v={residents:[{age:32,home},{age:7},{age:34,work:{}},{age:27,buildTask:{}}],
    homes:[home],food:100,portions:4,heatReserve:20,morale:70};
  assert.deepEqual(summary(v),{Residents:4,Beds:4,"Food portions":100,"Heat reserve":20,"Idle adults":1,Morale:70,unhoused:3});
});
