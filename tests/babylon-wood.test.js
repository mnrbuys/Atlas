import test from "node:test";
import assert from "node:assert/strict";
import {Batch} from "../src/babylon/geometry.js";
import {trunkProfile} from "../src/babylon/wood.js";
import {toScene} from "../src/babylon/terrain-data.js";

test("trunks have round shared rings, a wider root and a tapered solid top",()=>{
  const {knots}=trunkProfile(15,23,2,.26,.012,314,"oak",true);
  assert.ok(knots[0][3]>knots[1][3]&&knots[1][3]>knots[2][3]&&knots[2][3]>knots[3][3]);
  assert.ok(knots[0][0]!==knots.at(-1)[0]||knots[0][1]!==knots.at(-1)[1]);
  const a=new Batch(),b=new Batch();
  for(const batch of [a,b])batch.wood(knots,[104,79,59],314,9);
  assert.deepEqual(a,b);
  assert.equal(a.positions.length/3,knots.length*9+10);
  assert.equal(a.indices.length/3,(knots.length-1)*18+9);
  assert.ok(a.indices.every(i=>i>=0&&i<a.positions.length/3));
  assert.ok(a.positions.every(Number.isFinite));
  assert.ok(a.colors.every(c=>Number.isFinite(c)&&c>=0&&c<=1));
  const root=toScene(...knots[0].slice(0,3));
  for(let i=0;i<9;i++){
    const v=a.positions.slice(3*i,3*i+3);
    const radius=Math.hypot(...v.map((x,k)=>x-root[k]));
    assert.ok(radius>knots[0][3]*.85&&radius<knots[0][3]*1.15);
  }
});

test("tube sides and end faces wind outwards in Babylon's left-handed coordinates",()=>{
  const a=new Batch(),knots=[[15,23,1,.02],[15,23,2,.015]];
  a.wood(knots,[100,80,60],7,8,false,true);
  const vertex=i=>a.positions.slice(i*3,i*3+3);
  const centre=toScene(15,23);
  for(let i=0;i<a.indices.length;i+=3){
    const [p,q,r]=a.indices.slice(i,i+3).map(vertex);
    const [x,y,z]=q.map((v,k)=>v-p[k]),[u,v,w]=r.map((t,k)=>t-p[k]);
    // Babylon uses reversed cross-product winding for its left-handed scene.
    const normal=[z*v-y*w,x*w-z*u,y*u-x*v];
    if(i<48){
      const mid=p.map((t,k)=>(t+q[k]+r[k])/3);
      assert.ok(normal[0]*(mid[0]-centre[0])+normal[2]*(mid[2]-centre[2])>0);
    }else assert.ok(i<72?normal[1]>0:normal[1]<0);
  }
});

test("medium trees use a cheaper profile and branches stay connected to the stem",()=>{
  const close=trunkProfile(1,2,3,.25,.01,8,"willow",true);
  const medium=trunkProfile(1,2,3,.25,.01,8,"willow",false);
  assert.ok(close.knots.length>medium.knots.length);
  assert.deepEqual(close.knots[0],medium.knots[0]);
  assert.deepEqual(close.knots.at(-1),medium.knots.at(-1));
  const t=.35,point=close.centre(t);
  assert.ok(Math.abs(point[2]-(3+t*.25))<1e-12);
  assert.deepEqual(close.centre(0),close.knots[0].slice(0,3));
});
