import test from "node:test";
import assert from "node:assert/strict";
import { MAP_WIDTH,MAP_HEIGHT,TERRAIN_WIDTH,TERRAIN_HEIGHT,TERRAIN_TILE_SPAN,Biome } from "../src/config.js";
import { geoToTile } from "../src/world/britain.js";
import { toScene,fromScene,elevationAt,heightAt,visibleTerrainChunks,makeTerrainGeometry,RELIEF_PER_METRE,MAX_CHUNKS } from "../src/babylon/terrain-data.js";
import { Batch,snapshotRoads } from "../src/babylon/geometry.js";
import { project } from "../src/world/grid.js";

const terrain={land:new Uint8Array(TERRAIN_WIDTH*TERRAIN_HEIGHT).fill(1),elevation:new Float32Array(TERRAIN_WIDTH*TERRAIN_HEIGHT).fill(50),estuary:new Uint8Array(TERRAIN_WIDTH*TERRAIN_HEIGHT),biome:new Uint8Array(TERRAIN_WIDTH*TERRAIN_HEIGHT).fill(Biome.GRASSLAND)};

test("Babylon coordinates preserve Atlas geographic positions and the original placement lattice",()=>{
  for(const [u,v] of [[0,0],[MAP_WIDTH,MAP_HEIGHT],geoToTile(-1.31,51.062),[12.125,25.875]]){
    const [x,y,z]=toScene(u,v,23);
    const [a,b]=fromScene(x,z);
    assert.ok(Math.abs(a-u)<1e-9 && Math.abs(b-v)<1e-9);
    assert.equal(y,23);
  }
});

test("original DEM samples are interpolated with sea level and correct relief scale",()=>{
  const id=10*TERRAIN_WIDTH+10;
  terrain.elevation[id]=100;terrain.elevation[id+1]=200;
  const u=10.5*TERRAIN_TILE_SPAN,v=10.5*TERRAIN_TILE_SPAN;
  assert.equal(elevationAt(terrain,u,v),100);
  assert.equal(elevationAt(terrain,u+TERRAIN_TILE_SPAN/2,v),150);
  assert.equal(heightAt(terrain,u,v),100*RELIEF_PER_METRE);
  terrain.land[id]=0;
  assert.equal(elevationAt(terrain,u,v),0);
  terrain.land[id]=1;
});

test("chunk streaming remains bounded for country and inspection views, including edges",()=>{
  for(const [u,v] of [[MAP_WIDTH/2,MAP_HEIGHT/2],[0,0],[MAP_WIDTH,MAP_HEIGHT]]) for(const span of [1,5,80,500,4000]){
    const chunks=visibleTerrainChunks(u,v,span*2,span);
    assert.ok(chunks.length>0 && chunks.length<=MAX_CHUNKS);
    assert.equal(new Set(chunks.map(c=>c.key)).size,chunks.length);
    assert.ok(chunks.every(c=>c.u0>=0&&c.v0>=0&&c.u1<=MAP_WIDTH&&c.v1<=MAP_HEIGHT));
    assert.ok(chunks.some(c=>u>=c.u0&&u<=c.u1&&v>=c.v0&&v<=c.v1));
    assert.ok(chunks.every(c=>c.step===chunks[0].step));
  }
});

test("adjacent terrain meshes share vertices and normals, with valid indices",()=>{
  const a=makeTerrainGeometry(terrain,{u0:0,v0:0,u1:4,v1:4,step:.5});
  const b=makeTerrainGeometry(terrain,{u0:4,v0:0,u1:8,v1:4,step:.5});
  for(let row=0;row<9;row++){
    const i=(row*9+8)*3,j=row*9*3;
    assert.deepEqual(a.positions.slice(i,i+3),b.positions.slice(j,j+3));
    assert.deepEqual(a.normals.slice(i,i+3),b.normals.slice(j,j+3));
  }
  assert.equal(a.indices.length,8*8*6);
  assert.ok(a.indices.every(i=>i>=0&&i<a.positions.length/3));
  assert.ok(a.uvs.every(x=>x>=0&&x<=1));
});

test("road snapshot retains original path coordinates and avoids duplicate long render sections",()=>{
  const data=snapshotRoads({sections:new Set([{road:{surface:2},points:[project(10,10),project(14,10)]}])});
  assert.equal(data.roadSegments.length,4);
  assert.deepEqual(data.roadSegments[0].a,[10,10]);
  assert.deepEqual(data.roadSegments.at(-1).b,[14,10]);
  assert.ok(data.nearRoad(11,10.04));
  assert.ok(!data.nearRoad(11,11));
});

test("placeholder geometry batches have valid positions, colours and triangles",()=>{
  const b=new Batch();
  b.box(10,20,1,.5,.6,.2,[150,120,80]);
  b.roof(10,20,1.2,.55,.65,.2,[110,80,55]);
  b.cone(10,20,1,.1,.2,[70,110,60]);
  assert.ok(b.positions.every(Number.isFinite));
  assert.equal(b.colors.length,b.positions.length/3*4);
  assert.ok(b.indices.every(i=>i>=0&&i<b.positions.length/3));
});
