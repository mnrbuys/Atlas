import test from "node:test";
import assert from "node:assert/strict";
import { mapGesture,pinchView } from "../src/babylon/map-gesture.js";

const touch=(id,x,y=50)=>({pointerId:id,clientX:x,clientY:y,isPrimary:id===1,pointerType:"touch",button:0});
test("tap, drag and mouse buttons",()=>{
  const g=mapGesture(),mouse={...touch(1,10),pointerType:"mouse"};
  assert.equal(g.start({...mouse,button:2}),false);
  g.start(mouse);
  assert.equal(g.end(mouse),true);
  g.start(touch(1,10));
  g.move(touch(1,16),(dx,dy)=>assert.deepEqual([dx,dy],[6,0]));
  assert.equal(g.end(touch(1,16)),false);
});
test("either finger can continue panning without placing after a pinch",()=>{
  for(const id of [1,2]){
    const g=mapGesture();
    g.start(touch(1,10));g.start(touch(2,30));
    assert.equal(g.end(touch(id,20*id-10)),false);
    const other=3-id;
    let delta;
    g.move(touch(other,20*other-9),dx=>delta=dx);
    assert.equal(delta,1);
    assert.equal(g.end(touch(other,20*other-9)),false);
    assert.equal(g.active,false);
    g.start(touch(1,0));
    assert.equal(g.end(touch(1,0)),true);
  }
});
test("cancellation and capture loss cannot turn a pinch into a tap",()=>{
  const g=mapGesture();
  g.start(touch(1,0));g.start(touch(2,10));
  assert.equal(g.cancel(touch(2,10)),true);
  assert.equal(g.end(touch(2,10)),null);
  assert.equal(g.end(touch(1,0)),false);
});
test("pinch anchors the moving midpoint even at the zoom limit",()=>{
  for(const min of [1,8]){
    const g=mapGesture();
    g.start(touch(1,100));g.start(touch(2,200));
    let result;
    g.move(touch(2,300),assert.fail,(a,b)=>{
      const rect={left:10,top:20,width:600,height:400};
      const next=pinchView(a,b,rect,10,n=>Math.max(min,n),(dx,dy,span)=>{
        result=[dx*span,dy*span];
      });
      assert.equal(next,Math.max(min,5));
      assert.deepEqual(result,[(200-310)*next-(150-310)*10,(50-220)*(next-10)]);
    });
    assert.ok(result);
  }
});
