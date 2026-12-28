import test from "node:test";
import assert from "node:assert/strict";
import {cacheTerrainGrid,makeTerrainGeometry,meshHeightAt,terrainWindow} from "../src/babylon/terrain-data.js";
import {Batch,FoliageBatch,snapshotRoads} from "../src/babylon/geometry.js";
import {buildStandingWater} from "../src/babylon/water-geometry.js";
import {contourSegments} from "../src/babylon/map-overlays.js";
import {frameMeter,streamSlice} from "../src/babylon/performance.js";
import {project} from "../src/world/grid.js";

const bounds={u0:8,v0:8,u1:16,v1:16,step:.25};
test("height grid reuses samples across normals, shared edges and draped triangles",()=>{
  const terrain={land:[]},height=(u,v)=>u*v+Math.sin(3*v);
  let calls=0;
  const cached=cacheTerrainGrid(bounds,(u,v)=>{calls++;return height(u,v);});
  assert.deepEqual(makeTerrainGeometry(terrain,bounds,cached),makeTerrainGeometry(terrain,bounds,height));
  assert.equal(calls,33*33+4*33);
  assert.equal(meshHeightAt(cached,10.2,9.7,.25),meshHeightAt(height,10.2,9.7,.25));
  assert.equal(calls,33*33+4*33);
  for(const p of [[8.01,9],[25,13],[16.5,8],[7.75,7.75]])assert.equal(cached(...p),height(...p));
});

test("dry chunks still tint exposed beach vertices",()=>{
  const colors=new Float32Array(33*33*4).fill(1);
  const wetAt=()=>({edge:.05,sea:true,y:0});
  const batch=buildStandingWater(bounds,{wetAt},new Batch(),colors);
  assert.equal(batch.indices.length,0);
  assert.ok(colors.some(n=>n!==1));
});

test("terrain window key is stable across a small pan and changes at the next boundary or LOD",()=>{
  const key=(u,h=4.5)=>terrainWindow(u,500,h*1.7,h).key;
  assert.equal(key(500),key(500.001));
  assert.notEqual(key(500),key(509));
  assert.notEqual(key(500),key(500,45));
});

test("indexed road candidates preserve both sides of a region boundary and intersection order",()=>{
  const section=(x,y)=>({points:[project(x,5),project(y,5)],road:{surface:1}});
  const roads=snapshotRoads({sections:[section(31,33),section(31,32),section(80,81)]});
  assert.deepEqual(roads.roadCandidates({u0:24,u1:32,v0:0,v1:8}),[roads.roadSegments[0],roads.roadSegments[2]]);
  assert.deepEqual(roads.roadCandidates({u0:32,u1:36,v0:4,v1:8}),[roads.roadSegments[1]]);
  assert.deepEqual(roads.roadCandidates({u0:20,u1:40,v0:0,v1:8}),roads.roadSegments);
});

test("packed crowns preserve positions, colours and winding at every detail level",()=>{
  const expected=new Batch(),packed=new FoliageBatch();
  for(const [segments,rings] of [[5,2],[6,3],[8,4]]){
    for(const batch of [expected,packed])batch.canopy(12,100,.25,.2,.24,.18,[117,142,89],84,segments,rings,.32);
  }
  packed.pack();
  assert.deepEqual(packed.positions,new Float64Array(expected.positions));
  assert.deepEqual(packed.colors,new Float32Array(expected.colors));
  assert.deepEqual(packed.indices,new Uint16Array(expected.indices));
});

test("dense woodland does not wrap indices beyond 65,535 vertices",()=>{
  const batch=new FoliageBatch();
  for(let i=0;i<600;i++)batch.canopy(i,0,0,1,1,1,[10,20,30],i,8,4);
  batch.pack();
  assert.ok(batch.indices instanceof Uint32Array);
  assert.equal(batch.indices.at(-2),batch.positions.length/3-1);
  assert.equal(batch.indices.length,600*48*3);
});

test("survey contours read packed geometry without making Array copies",()=>{
  const positions=[0,0,0,1,.5,0,0,1,1],indices=[0,1,2];
  const expected=contourSegments(positions,indices,10);
  assert.ok(expected.length);
  for(const Type of [Uint16Array,Uint32Array])
    assert.deepEqual(contourSegments(new Float32Array(positions),new Type(indices),10),expected);
});

test("streaming always advances and yields on elapsed time or four builds",()=>{
  function tick(cost,count=20){
    let t=0,builds=0;
    streamSlice(()=>{t+=cost;return ++builds<count;},()=>t);
    return builds;
  }
  assert.equal(tick(20),1);
  assert.equal(tick(3),2);
  assert.equal(tick(.2),4);
  assert.equal(tick(.2,1),1);
});

test("meter excludes idle callbacks, reports slow submissions and resets each second",()=>{
  const reports=[],record=frameMeter(r=>reports.push(r));
  record(0,false,0,0);
  for(let i=1;i<=100;i++)record(i*10,i%2===0,i===6?23:3,5);
  record(2000,false,0,0);
  assert.deepEqual(reports,[{fps:50,worstMs:23,pending:5,idle:false},{fps:0,worstMs:0,pending:0,idle:true}]);
});
