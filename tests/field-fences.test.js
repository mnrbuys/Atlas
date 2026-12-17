import test from "node:test";
import assert from "node:assert/strict";
import { FieldManager } from "../src/systems/FieldManager.js";
import { makeFootpaths } from "../src/systems/Footpaths.js";
import { fieldFences } from "../src/systems/FieldFences.js";
import { fieldCells } from "../src/systems/field-shape.js";
import { setPastureRoadProbe } from "../src/render/pasture-art.js";
import { unproject } from "../src/world/grid.js";
import { serializeGame, applyGame } from "../src/systems/SaveGame.js";

const rect={u0:2,v0:2,u1:3,v1:3};
const cattle="cow-pasture", sheep="sheep-pasture";
function manager(){
  const fields=new FieldManager({});
  fields.fields=[];
  fields.validate=()=>"";
  return fields;
}
test("starter herds are once per village and species, including dropdown changes",()=>{
  const fields=manager(), a={}, b={};
  fields.population={near:u=>u<10?a:b};
  fields.create(rect,cattle,{npcTown:"Test"});
  const first=fields.create(rect,cattle), second=fields.create(rect,"pasture");
  assert.equal(first.herd.length,2);
  assert.ok(!fields.assignPasture(first,sheep));
  assert.ok(fields.assignPasture(second,cattle));
  assert.equal(second.herd.length,0);
  assert.ok(fields.transferAnimals(first,second,2));
  assert.ok(fields.assignPasture(first,sheep));
  assert.equal(first.herd.length,2);
  fields.demolish(second);
  assert.equal(fields.create(rect,cattle).herd.length,0);
  assert.equal(fields.create({...rect,u0:20,u1:21},cattle).herd.length,2);
});

test("demolishing the last pasture and saving cannot renew a starter pair",()=>{
  const fields=manager();
  fields.demolish(fields.create(rect,cattle));
  const context={fields,buildings:{buildings:[],select(){},dispatchEvent(){}},population:{villages:[]},
    roadManager:{placedRoads:[]},baseline:{buildings:[],fields:[],sections:[],roads:new Set()},
    calendar:{tick:0,speed:1,restore(){}},camera:{}};
  const save=serializeGame(context), restored=manager();
  assert.deepEqual(applyGame(save,{...context,fields:restored}),[]);
  assert.equal(restored.create(rect,cattle).herd.length,0);
});

function paths(fields){
  const buildings=Object.assign(new EventTarget(),{fieldManager:fields,buildingAt:()=>null});
  const roads=new EventTarget();
  const walk=makeFootpaths(buildings,roads,{}, {distance:()=>1},()=>true);
  return {walk,roads};
}
const cells=path=>path.map(p=>unproject(...p).map(x=>Math.floor(x*8)));
test("a field interrupts an existing shortcut and removing it reopens the route",()=>{
  const fields=manager(), {walk}=paths(fields);
  const from=[1,2.5],to=[4,2.5], old=walk(from,to);
  const field=fields.create(rect);
  const repaired=walk.repair(old,2.4,from,to);
  for (const path of [repaired,walk(from,to)]) {
    assert.ok(path.length);
    assert.ok(cells(path).every(([x,y])=>x<16||x>=24||y<16||y>=24));
  }
  fields.demolish(field);
  assert.deepEqual(walk(from,to),old);
});

test("herdsmen enter and exit via the rendered road gate after roads move",t=>{
  t.after(()=>setPastureRoadProbe(()=>false));
  let road=2.125;
  setPastureRoadProbe((u,v)=>u===road && v===1.875);
  const fields=manager(), {walk,roads}=paths(fields);
  const field=fields.create(rect,cattle);
  for (road of [2.125,2.75]) {
    roads.dispatchEvent(new Event("roadplaced"));
    assert.equal(walk.gatesFor(field)[0].t,road-2+.0625);
    for(const p of [walk([2.5,4],[2.5,2.5]),walk([2.5,2.5],[2.5,4])]){
      const route=cells(p);
      assert.ok(route.some(([x,y])=>x===road*8 && y===15));
      assert.ok(route.some(([x,y])=>x===road*8 && y===16));
    }
  }
});

test("diagonal and concave sides block each crossing in both directions outside a gate",()=>{
  const field={...rect,poly:[[2,2],[3,2],[3,2.5],[2.5,2.5],[2.5,3],[2,2.5]]};
  const inside=new Set(fieldCells(field).map(([u,v])=>[u*8,v*8].join()));
  const closed=fieldFences([field],()=>[]);
  const gated=fieldFences([field],()=>[{edge:4,t:.375}]);
  let openings=0;
  for (const [u,v] of fieldCells(field)) {
    const x=u*8,y=v*8;
    for(let a=x-1;a<=x+1;a++) for(let b=y-1;b<=y+1;b++){
      if(inside.has([a,b].join())) continue;
      assert.ok(!closed(x,y,a,b) && !closed(a,b,x,y));
      if(gated(x,y,a,b)){
        assert.ok(gated(a,b,x,y));
        assert.ok([x,a].includes(18) && [y,b].includes(22));
        openings++;
      }
    }
  }
  assert.ok(openings>0);
});

test("a building doorstep cannot bypass a fence and a blocked gate moves to an open side",()=>{
  const fields=manager(), {walk}=paths(fields);
  const barn={id:41,type:"barn",u0:1,v0:2,u1:2,v1:3};
  const field=fields.create(rect,cattle);
  const route=cells(walk(barn,[2.5,2.5]));
  assert.ok(route.length>2);
  assert.ok(route[1][0]<16);
  const gate=walk.gatesFor(field)[0];
  const [du,dv]=[[0,-1],[1,0],[0,1],[-1,0]][gate.edge];
  fields.create({u0:2+du,v0:2+dv,u1:3+du,v1:3+dv});
  assert.notEqual(walk.gatesFor(field)[0].edge,gate.edge);
});
