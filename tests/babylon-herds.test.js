import test from "node:test";
import assert from "node:assert/strict";
import { fieldContains, shapeFromPoly, edgeDistance } from "../src/systems/field-shape.js";
import { grazingLanes, grazingPose } from "../src/babylon/herds.js";

test("grazing routes stay within concave fences and use distinct endpoints",()=>{
  const pasture=shapeFromPoly([[0,0],[1,0],[1,.25],[.375,.25],[.375,1],[0,1]]);
  const lanes=grazingLanes(pasture);
  assert.ok(lanes.length>1);
  const seen=new Set();
  for(const lane of lanes){
    for(const end of new Set(lane)){
      assert.ok(!seen.has(end.join(",")));
      seen.add(end.join(","));
    }
    for(let k=0;k<=150;k++){
      const p=grazingPose(lane,k/30,.35,false);
      assert.ok(fieldContains(pasture,p.u,p.v));
      assert.ok(edgeDistance(pasture.poly,p.u,p.v)>=.06);
      assert.ok([p.u,p.v,p.yaw,p.gait,p.grazing].every(Number.isFinite));
    }
  }
  assert.equal(grazingLanes(pasture),lanes);
  Object.assign(pasture,shapeFromPoly([[2,2],[3,2],[3,3],[2,3]]));
  assert.notEqual(grazingLanes(pasture),lanes);
});

test("livestock alternate walking and feeding, and hold still under reduced motion",()=>{
  const lane=[[0,0],[.125,0]];
  const walk=grazingPose(lane,.13,0,false),feed=grazingPose(lane,1.45,0,false);
  assert.ok(walk.u>0&&walk.u<.125&&walk.gait!==0&&walk.grazing===0);
  assert.equal(feed.u,.125);
  assert.equal(feed.grazing,1);
  assert.deepEqual(grazingPose(lane,5,.34,true),grazingPose(lane,10,.34,true));
});

test("crowded and narrow plots use stationary positions inside the pasture",()=>{
  const small=shapeFromPoly([[0,0],[.25,0],[.25,.25],[0,.25]]);
  const packed=grazingLanes(small,4);
  assert.equal(packed.length,4);
  assert.ok(packed.every(([a,b])=>a===b));
  const narrow=shapeFromPoly([[0,0],[.25,0],[1, .75],[.75,.75]]);
  const lanes=grazingLanes(narrow);
  assert.ok(lanes.length);
  assert.ok(lanes.every(([a,b])=>a===b&&fieldContains(narrow,...a)));
});
