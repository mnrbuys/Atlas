import test from "node:test";
import assert from "node:assert/strict";
import { rockProfile } from "../src/render/rocks.js";
import { makeRapids, rapidBreakers } from "../src/render/rapids.js";

const reach = {index:42, drop:9, points:[{x:0,y:0,width:14},{x:140,y:0,width:14}]};
const river = {waterDistance:(x,y)=>Math.abs(y)-14};
const bounds = [-10,-20,150,20];

test("foam and rocks stay on the same shelf across redraws and respect the river banks",()=>{
  const waves=rapidBreakers(reach,river);
  assert.deepEqual(waves,rapidBreakers(reach,river));
  assert.ok(waves.some(w=>w.rock));
  for(const w of waves){
    assert.ok(river.waterDistance(w.x,w.y)<-w.size);
    assert.ok(river.waterDistance(w.x+w.u*w.tail,w.y+w.v*w.tail)<0);
  }
  assert.deepEqual(rapidBreakers(reach,{waterDistance:()=>1}),[]);
});

test("foam moves downstream around rocks and leaves bridge decks clear",()=>{
  const layer=makeRapids([reach],river);
  const particles=[];
  layer.addMotion(particles,bounds,x=>x>=40&&x<=70);
  assert.ok(particles.length);
  for(const p of particles){
    assert.ok(p.vx>0 && p.vy===0 && p.tide===0);
    assert.ok(p.foam && p.dx===1 && p.dy===0);
    assert.ok(p.x+p.vx/2+p.length<40 || p.x-p.vx/2-p.length>70);
    assert.ok(Math.abs(p.y)+p.width+Math.abs(p.splay)<14);
  }
  const hidden=[];
  layer.addMotion(hidden,bounds,()=>true);
  layer.addMotion(hidden,[500,500,600,600],()=>false);
  assert.deepEqual(hidden,[]);
});

test("foam spreads to both sides and moves faster at steeper drops",()=>{
  function velocities(drop){
    const spray=[];
    makeRapids([{...reach,drop}],river).addMotion(spray,bounds,()=>false);
    assert.ok(spray.some(p=>p.splay>0) && spray.some(p=>p.splay<0));
    return spray.map(p=>Math.hypot(p.vx,p.vy)*p.speed);
  }
  assert.ok(Math.min(...velocities(18))>Math.max(...velocities(6)));
});

test("moving reflections leave the painted rock faces exposed",()=>{
  const layer=makeRapids([reach],river);
  const mask=layer.addMotion([],bounds,()=>false);
  const rocks=rapidBreakers(reach,river).filter(w=>w.rock);
  assert.deepEqual(mask,rocks.map(({x,y,size,seed})=>rockProfile(x,y,size*.96,seed,"slate").silhouette));
  assert.deepEqual(layer.addMotion([],[500,500,600,600],()=>false),[]);
});
