import test from "node:test";
import assert from "node:assert/strict";
import { hedgeDepth, walkerHedgeDepth } from "../src/systems/hedge-depth.js";
import { project } from "../src/world/grid.js";

for (const b of [[2.5,2],[2,2.5]]) {
  test("feet determine which side of a sloped hedge is visible toward "+b,()=>{
    const a=[2,2], zIndex=hedgeDepth(a,b,[]);
    const piece={start:project(...a),end:project(...b),sprite:{zIndex}};
    for(const t of [.15,.5,.95]){
      const point=a.map((v,i)=>v+(b[i]-v)*t);
      const [x,y]=project(...point);
      const base=(point[0]+point[1])*100;
      assert.ok(walkerHedgeDepth(x,y+1,base+6.25,[piece])>zIndex);
      assert.ok(walkerHedgeDepth(x,y-1,base-6.25,[piece])<zIndex);
    }
  });
}
test("building-adjusted gates respect feet and leave distant walkers unchanged",()=>{
  const pieces=[{start:[0,10],end:[8,10],sprite:{zIndex:500.002}}];
  assert.ok(walkerHedgeDepth(4,11,500.001,pieces)>500.002);
  assert.ok(walkerHedgeDepth(4,9,510,pieces)<500.002);
  assert.equal(walkerHedgeDepth(20,11,300,pieces),300);
  assert.equal(walkerHedgeDepth(4,28,300,pieces),300);
});
