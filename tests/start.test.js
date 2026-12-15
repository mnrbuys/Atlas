import test from "node:test";
import assert from "node:assert/strict";
import { squareAt, squarePath, reachFromSquare, SQUARE_CELLS } from "../src/systems/hamlet.js";
import { Villagers, Village, SETTLER_GRACE_DAYS, isChild } from "../src/systems/Villagers.js";
import { serializeGame, applyGame, listSaves, writeSave, deleteSave } from "../src/systems/SaveGame.js";
import { Calendar, DAYS_PER_MONTH } from "../src/systems/Calendar.js";

const C = 1/8;
const fakeManager = () => {
  const m = new EventTarget();
  Object.assign(m,{buildings:[],projects:new Set(),tick:0,fieldManager:{},advance(){} ,select(){}});
  return m;
};

test("the founding square is 4 × 4 cells and its road covers every row", () => {
  const sq = squareAt(10.3, 20.7);
  assert.equal((sq.u1-sq.u0)/C, SQUARE_CELLS);
  assert.equal((sq.v1-sq.v0)/C, SQUARE_CELLS);
  const path = squarePath(sq);
  assert.equal(path.length, SQUARE_CELLS*2);
  assert.equal(new Set(path.map(p=>p.join())).size, path.length, "distinct PIs");
  // Consecutive PIs run along a grid axis and sit on cell centres.
  for (let i=1;i<path.length;i++) assert.ok(path[i][0]===path[i-1][0] || path[i][1]===path[i-1][1]);
  for (const [u,v] of path) for (const n of [u,v]) assert.ok(Math.abs((n/C)%1-.5)<1e-9);
  const rows = new Set(path.map(([,v])=>v));
  assert.equal(rows.size, SQUARE_CELLS);
  assert.ok(path.every(([u,v])=>u>sq.u0 && u<sq.u1 && v>sq.v0 && v<sq.v1));
});

test("workshop reach is measured from the square's edge", () => {
  const sq = {u0:10,v0:10,u1:10.5,v1:10.5};
  assert.equal(reachFromSquare(sq,{u0:10.5,v0:10,u1:11,v1:10.5}), 0);
  assert.equal(reachFromSquare(sq,{u0:13.5,v0:10,u1:14,v1:10.5}), 3);
});

test("founding brings eight settlers with provisions who stay through the first year", () => {
  const pop = new Villagers(fakeManager(), []);
  const sq = {u0:10,v0:10,u1:10.5,v1:10.5};
  const village = pop.found("Test Hamlet", sq);
  assert.equal(village.residents.length, 8);
  assert.equal(village.residents.filter(p=>!isChild(p)).length, 5);
  assert.ok(village.food >= 8*90);
  assert.equal(village.grace, SETTLER_GRACE_DAYS);
  // Homeless settlers would normally leave at month end; not during the grace year.
  for (let d=0; d<DAYS_PER_MONTH*3; d++) village.nextDay();
  assert.equal(village.residents.length, 8);
  // Yard spots are two different cells on the square.
  for (const p of village.residents) {
    const [a,b] = village.yard(p);
    assert.notDeepEqual(a,b);
    for (const [u,v] of [a,b]) assert.ok(u>sq.u0 && u<sq.u1 && v>sq.v0 && v<sq.v1);
    assert.equal(village.yard(p), village.yard(p), "stable identity for path caching");
  }
  // Grace over: an unhoused village starts to lose people.
  village.grace = 0;
  for (let d=0; d<DAYS_PER_MONTH; d++) village.nextDay();
  assert.ok(village.residents.length < 8);
});

test("the instant workshop employs three settlers as builders", () => {
  const m = fakeManager();
  const pop = new Villagers(m, []);
  const v = pop.found("H", {u0:10,v0:10,u1:10.5,v1:10.5});
  const ws = {id:1,type:"builders-workshop",u0:10.5,v0:10,u1:11,v1:10.5,inventory:{input:{},output:{}},activeDays:0};
  m.buildings.push(ws);
  m.dispatchEvent(new CustomEvent("footprintchange",{detail:ws}));
  assert.ok(v.sites.includes(ws));
  assert.equal(v.workers(ws).length, 3);
});

test("villagers and the clock survive a save round trip", () => {
  const m = fakeManager();
  const pop = new Villagers(m, []);
  const v = pop.found("Round Trip", {u0:10,v0:10,u1:10.5,v1:10.5});
  const ws = {id:1,type:"builders-workshop",u0:10.5,v0:10,u1:11,v1:10.5,rotation:0,completion:100,inventory:{input:{},output:{}},progress:0,activeDays:4};
  m.buildings.push(ws);
  m.dispatchEvent(new CustomEvent("footprintchange",{detail:ws}));
  for (let d=0; d<5; d++) v.nextDay();
  const calendar = new Calendar({year:1067, month:5, day:9});
  const roadManager = {placedRoads:[], sections:new Set()};
  const fields = {fields:[], select(){}, tick:0};
  const baseline = {buildings:[], fields:[], sections:[], roads:new Set()};
  const data = JSON.parse(JSON.stringify(serializeGame({calendar, buildings:m, fields, roadManager, population:pop, baseline,
    founding:{stage:"done",district:"X",square:v.square}, camera:{x:1,y:2,zoom:3}})));
  assert.equal(data.villages[0].residents.length, 8);

  // Fresh world.
  const m2 = fakeManager();
  m2.create = (type,u,v0,rotation) => { const b={id:9,type,u0:u,v0:v0,u1:u+.5,v1:v0+.5,rotation,inventory:{input:{},output:{}}}; m2.buildings.push(b); m2.dispatchEvent(new CustomEvent("footprintchange",{detail:b})); return b; };
  m2.place = m2.create;
  m2.demolish = () => {};
  const pop2 = new Villagers(m2, []);
  const cal2 = new Calendar();
  const problems = applyGame(data, {calendar:cal2, buildings:m2, fields:{fields:[],select(){},create(){}}, roadManager:{place(){},demolish(){}}, population:pop2, baseline});
  assert.deepEqual(problems, []);
  assert.equal(cal2.tick, calendar.tick);
  assert.equal(pop2.villages.length, 1);
  const r = pop2.villages[0];
  assert.equal(r.name, "Round Trip");
  assert.equal(r.residents.length, 8);
  assert.equal(r.records.length, v.records.length);
  assert.equal(r.workers(m2.buildings[0]).length, 3);
  assert.equal(m2.buildings[0].activeDays, 4);
  const a = v.residents[0], b = r.residents[0];
  assert.equal(b.name+b.surname, a.name+a.surname);
  assert.equal(b.spouse?.name, a.spouse?.name);
  assert.equal(b.parents.length, a.parents.length);
  assert.equal(r.grace, v.grace);
  assert.deepEqual(r.square, v.square);
});

test("save slots list newest first and can be deleted", () => {
  const store = new Map();
  const storage = {getItem:k=>store.get(k)??null, setItem:(k,val)=>store.set(k,val)};
  writeSave({id:"a",name:"A",savedAt:"2026-01-01T00:00:00Z",data:{}}, storage);
  writeSave({id:"b",name:"B",savedAt:"2026-02-01T00:00:00Z",data:{}}, storage);
  writeSave({id:"a",name:"A2",savedAt:"2026-03-01T00:00:00Z",data:{}}, storage);
  assert.deepEqual(listSaves(storage).map(s=>s.name), ["A2","B"]);
  deleteSave("a", storage);
  assert.deepEqual(listSaves(storage).map(s=>s.id), ["b"]);
});
