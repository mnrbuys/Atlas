import test from "node:test";
import assert from "node:assert/strict";
import { Road } from "../src/world/roads.js";
import { project } from "../src/world/grid.js";
import { makeRoadPainter } from "../src/render/roads.js";
import { makeFootpaths, travel, walkPath, WALK_SPEED } from "../src/systems/Footpaths.js";

const cell = (i,j=0)=>[(i+.5)/8,(j+.5)/8];
const point = (i,j)=>project(...cell(i,j));
const close = (a,b)=>assert.ok(Math.abs(a-b)<1e-9, a+" vs "+b);
function setup() {
  const water={distance:()=>50};
  const roads=makeRoadPainter([],water);
  const events=new EventTarget();
  const land=Object.assign(new EventTarget(),{buildingAt:()=>null});
  const paths=makeFootpaths(land,events,roads,water,()=>true);
  function add(surface,points=[point(0),point(24)]) {
    const road=roads.prepare({surface,points});
    roads.add(road);
    events.dispatchEvent(new Event("roadplaced"));
    return ()=>{
      roads.remove(road);
      events.dispatchEvent(new Event("roaddemolished"));
    };
  }
  return {paths,add};
}

test("errands and work trips use the same road bonuses and return unused time",()=>{
  assert.equal(WALK_SPEED,4);
  for(const [surface,rate] of [[null,1],[Road.MUD,1],[Road.GRAVEL,1.2],[Road.STONE,1.5]]) {
    const {paths,add}=setup();
    if(surface) add(surface);
    const path=paths(cell(0),cell(24));
    close(walkPath(path,0,5,paths.speedAt).distance,5*rate);
    const task={path,travel:0};
    close(travel(task,1,paths.speedAt),1);
    close(task.travel,WALK_SPEED*rate);
    close(travel(task,6,paths.speedAt),24/(WALK_SPEED*rate)-1);
    assert.deepEqual(task.position,point(24));
  }
});

test("changing surface mid-trip works in either direction and across long frames",()=>{
  const {paths,add}=setup();
  add(Road.GRAVEL,[point(2),point(7)]);
  add(Road.STONE,[point(8),point(13)]);
  for(const path of [paths(cell(0),cell(15)),paths(cell(15),cell(0))]){
    const task={path,travel:0};
    // Three steps of earth, six gravel and six stone.
    const duration=(3+6/1.2+6/1.5)/WALK_SPEED;
    close(travel(task,4,paths.speedAt),duration);
    task.travel=0;
    for(let i=0;i<duration*100;i++) travel(task,.01,paths.speedAt);
    close(task.travel,15);
  }
});

test("existing trips see new roads and demolition without a bonus on adjacent ground",()=>{
  const {paths,add}=setup();
  const path=paths(cell(0),cell(24));
  const walk=d=>walkPath(path,d,1,paths.speedAt).distance;
  close(walk(0),1);
  const removeGravel=add(Road.GRAVEL);
  close(walk(1),2.2);
  const removeStone=add(Road.STONE);
  close(walk(2.2),3.7);
  assert.equal(paths.speedAt(point(3,1)),1);
  removeStone();
  close(walk(3.7),4.9);
  removeGravel();
  close(walk(4.9),5.9);
});
