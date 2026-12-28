import test from "node:test";
import assert from "node:assert/strict";
import { MAP_WIDTH,MAP_HEIGHT,TERRAIN_WIDTH,TERRAIN_HEIGHT,TERRAIN_TILE_SPAN,Biome } from "../src/config.js";
import { geoToTile } from "../src/world/britain.js";
import { toScene,fromScene,elevationAt,heightAt,visibleTerrainChunks,makeTerrainGeometry,meshHeightAt,makeAtlasPixels,makeDetailPixels,RELIEF_PER_METRE,MAX_CHUNKS } from "../src/babylon/terrain-data.js";
import { Batch,buildRivers,snapshotRoads,joinedRibbon } from "../src/babylon/geometry.js";
import { clipWetTriangle,makeLakeLevels,buildStandingWater } from "../src/babylon/water-geometry.js";
import { buildArchitecture } from "../src/babylon/architecture.js";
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

test("procedural geometry batches have valid positions, colours and triangles",()=>{
  const b=new Batch();
  b.box(10,20,1,.5,.6,.2,[150,120,80]);
  b.roof(10,20,1.2,.55,.65,.2,[110,80,55]);
  b.cone(10,20,1,.1,.2,[70,110,60]);
  assert.ok(b.positions.every(Number.isFinite));
  assert.equal(b.colors.length,b.positions.length/3*4);
  assert.ok(b.indices.every(i=>i>=0&&i<b.positions.length/3));
});

test("the draped overlays sample the rendered triangle, not a bilinear surface",()=>{
  const h=(u,v)=>u*v;
  assert.equal(meshHeightAt(h,.25,.25,1),0);
  assert.equal(meshHeightAt(h,.75,.75,1),.5);
  assert.equal(meshHeightAt(h,1,1,1),1);
});

test("flat terrain and ground overlays both have upward Babylon winding",()=>{
  const crossY=(data,i=0)=>{
    const [a,b,c]=data.indices.slice(i,i+3).map(n=>data.positions.slice(n*3,n*3+3));
    return (b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
  };
  const mesh=makeTerrainGeometry(terrain,{u0:0,v0:0,u1:1,v1:1,step:1},()=>0);
  assert.ok(crossY(mesh)<0);
  assert.deepEqual(mesh.normals.slice(0,3).map(n=>n||0),[0,1,0]);
  const batch=new Batch();
  batch.face([[0,0,0],[1,0,0],[1,0,-1],[0,0,-1]],[100,100,100]);
  assert.ok(crossY(batch)<0);
});

test("joined river ribbons reuse both corners through a bend",()=>{
  const batch=joinedRibbon(new Batch(),()=>0,[[10,10],[11,10],[11,11]],.10,[60,110,120]);
  const p=i=>batch.positions.slice(i*3,i*3+3);
  assert.deepEqual(p(1),p(4));
  assert.deepEqual(p(2),p(7));
  assert.equal(batch.indices.length,12);
  assert.ok(batch.positions.every(Number.isFinite));
});

test("clipped shoreline triangles preserve the wet side level at shared boundaries",()=>{
  const a={u:0,v:0,edge:-1,y:2,sea:false},b={u:1,v:0,edge:1,y:6,sea:false},c={u:0,v:1,edge:1,y:8,sea:false};
  const polygon=clipWetTriangle([a,b,c]);
  assert.equal(polygon.length,3);
  assert.ok(polygon.every(p=>p.y===2));
  assert.ok(polygon.some(p=>p.u===.5&&p.v===0));
  assert.ok(polygon.some(p=>p.u===0&&p.v===.5));
  assert.equal(clipWetTriangle([b,c,{...b,u:2}]).length,0);
  const batch=buildStandingWater({u0:0,v0:0,u1:1,v1:1,step:1},{wetAt:(u,v)=>({edge:u-.5,y:3,sea:false})},new Batch());
  assert.ok(batch.indices.length>0);
  assert.ok(batch.positions.filter((_,i)=>i%3===1).every(y=>y===3.006));
});

test("connected freshwater cells use one surveyed visual level; source elevation stays unchanged",()=>{
  const lake=new Uint8Array(TERRAIN_WIDTH*2), elevation=new Float32Array(lake.length);
  lake[1]=lake[2]=lake[TERRAIN_WIDTH+2]=lake[7]=1;
  elevation[1]=10;elevation[2]=20;elevation[TERRAIN_WIDTH+2]=30;elevation[7]=90;
  const before=elevation.slice(),levels=makeLakeLevels({lake,elevation});
  assert.equal(levels.get(1),20*RELIEF_PER_METRE);
  assert.equal(levels.get(TERRAIN_WIDTH+2),levels.get(1));
  assert.equal(levels.get(7),90*RELIEF_PER_METRE);
  assert.deepEqual(elevation,before);
});

test("terrain detail textures and architecture are deterministic, with no writes to model data",()=>{
  const pixels=makeDetailPixels(16);
  assert.equal(pixels.length,16*16*4);
  assert.deepEqual(pixels,makeDetailPixels(16));
  assert.ok(pixels.some((x,i)=>i%4===0&&x!==128));
  const site=Object.freeze({id:77,type:"timber-church",u0:11,v0:12,u1:11.5,v1:12.75,rotation:0});
  const a=new Batch(),b=new Batch();
  buildArchitecture(a,site,()=>1,.25);buildArchitecture(b,site,()=>1,.25);
  assert.ok(a.indices.length>200);
  assert.deepEqual(a.positions,b.positions);
  assert.deepEqual(a.colors,b.colors);
  assert.ok(a.positions.every(Number.isFinite));
});

test("woodland crowns have outward-facing upper facets in Babylon left-handed space",()=>{
  const crown=new Batch();
  crown.canopy(10,10,0,1,1,1,[86,112,53],31,8,4);
  for(let i=0;i<24;i+=3){
    const [a,b,c]=crown.indices.slice(i,i+3).map(n=>crown.positions.slice(3*n,3*n+3));
    const up=(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]);
    assert.ok(up>0);
  }
});

test("river shallows keep the original banks and a continuous darker channel through bends",()=>{
  const args=[()=>0,[[10,10],[11,10],[11,11]],.1,[39,92,110],.024];
  const original=joinedRibbon(new Batch(),...args);
  const graded=joinedRibbon(new Batch(),...args,[90,151,135]);
  const point=(batch,i)=>batch.positions.slice(i*3,i*3+3);
  for(let i=0;i<2;i++){
    assert.deepEqual([0,1,6,7].map(j=>point(graded,i*8+j)),[0,1,2,3].map(j=>point(original,i*4+j)));
  }
  assert.deepEqual(point(graded,2),point(graded,11));
  assert.ok(graded.colors[0]>graded.colors[8]);
});

test("damp grass darkens independently of the atlas land mask and baked shading stays subtle",()=>{
  const grass={land:[1],biome:[Biome.GRASSLAND],moisture:[.2],streamDistance:[90]};
  const colour=changes=>makeAtlasPixels({...grass,...changes}).slice(0,4);
  const dry=colour({}),wet=colour({moisture:[.85]}),bank=colour({streamDistance:[0]});
  assert.ok(wet[0]<dry[0]&&bank[0]<dry[0]);
  assert.equal(bank[3],255);
  assert.equal(wet[3],255);
  const bright=colour({hillshade:[.6]}),shade=colour({hillshade:[-.6]});
  assert.ok(bright[1]>shade[1]&&bright[1]<shade[1]*1.25);
});

test("packed ground material has four distinct signals and finite detail normals",()=>{
  const pixels=makeDetailPixels(128);
  const channels=[0,1,2,3].map(c=>pixels.filter((_,i)=>i%4===c));
  for(const [i,channel] of channels.entries()){
    assert.ok(new Set(channel).size>60);
    for(const other of channels.slice(i+1))assert.notDeepEqual(channel,other);
  }
  for(let i=0;i<channels[0].length;i++){
    const x=channels[3][i]/127.5-1,y=channels[1][i]/127.5-1;
    assert.ok(x*x+y*y<1);
  }
});

test("near-bank grass adds detail without moving the river or changing its flow",()=>{
  const terrain={channel:[1,0],downstream:[1,-1],lake:[]};
  const line=[1,2,3].map(u=>{
    const [x,y]=project(u,1);
    return {x,y,width:2,nx:0,ny:1,bank:1};
  });
  const world={waterways:{centerline:()=>line}};
  const area={u0:0,v0:0,u1:2,v1:2,step:.25};
  const banks=new Batch(),far=new Batch();
  const ribbon=buildRivers(terrain,area,world,()=>0,banks);
  assert.deepEqual(ribbon,buildRivers(terrain,area,world,()=>0));
  buildRivers(terrain,{...area,step:1},world,()=>0,far);
  assert.ok(banks.indices.length>far.indices.length&&far.indices.length>0);
  assert.ok(banks.positions.every(Number.isFinite));
});
