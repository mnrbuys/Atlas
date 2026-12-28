import test from "node:test";
import assert from "node:assert/strict";
import {Batch,currentSpeed,buildRivers} from "../src/babylon/geometry.js";
import {createReflections,paintReflections,SIZE} from "../src/babylon/reflections.js";
import {buildHabitat} from "../src/babylon/habitat.js";
import {buildStandingWater} from "../src/babylon/water-geometry.js";
import {elevationAt,heightAt,RELIEF_PER_METRE,fromScene} from "../src/babylon/terrain-data.js";
import {Biome,TERRAIN_WIDTH} from "../src/config.js";
import {project} from "../src/world/grid.js";

test("the current accelerates down slopes and through narrows but stays bounded",()=>{
  const level=currentSpeed(0,.25,.25);
  assert.ok(currentSpeed(.03,.25,.25)>level);
  assert.ok(currentSpeed(0,.25,.15)>level);
  assert.equal(currentSpeed(-1,.2,.25),level);
  assert.equal(currentSpeed(5,20,0),.5);
});

test("broad reaches follow the intermediate bed and keep the projected current direction",()=>{
  const terrain={channel:[1,0],downstream:[1],lake:[]};
  const waterways={mainUpstream:i=>i===1?0:null,centerline:i=>[1,1.125,1.25].map(x0=>{
    const u=x0+i*.25;
    const [x,y]=project(u,1);
    return {x,y,nx:1,ny:0,width:24};
  })};
  const height=(u,v)=>Math.abs(1-v);
  const ribbon=buildRivers(terrain,{u0:0,v0:0,u1:2,v1:2,step:.125},{waterways},height);
  assert.ok(ribbon.positions.length>48);
  for(let i=0;i<ribbon.positions.length/3;i++){
    const [x,y,z]=ribbon.positions.slice(i*3,i*3+3);
    assert.ok(Math.abs(y-height(...fromScene(x,z))-.024)<1e-7);
    assert.ok(ribbon.uvs2[i*2]>0);
  }
});

test("relief easing preserves the survey, midpoint and summit without changing inspection",()=>{
  const terrain={elevation:[40,120],land:[1,1],estuary:[]};
  assert.equal(elevationAt(terrain,1.5,1),60);
  assert.ok(heightAt(terrain,1.5,1)<60*RELIEF_PER_METRE);
  for(const [x,h] of [[1,40],[2,80],[3,120]])assert.equal(heightAt(terrain,x,1),h*RELIEF_PER_METRE);
  assert.deepEqual(terrain.elevation,[40,120]);
});

const entry={step:.125,bounds:{u0:1998,u1:2002,v0:3198,v1:3202},hasWater:true,
  base:[{getVerticesData:()=>[0,3,0],isEnabled:()=>true}],
  silhouettes:[{u:2000,v:3200,y:3,h:.25,rx:.18,rz:.18,type:153},
    {u:2000,v:3200,y:3,h:.51,rx:.3,rz:.3,type:255}]};

test("reflection field keeps the tallest surface, supports high elevations and clears old cells",()=>{
  const pixels=new Uint8Array(SIZE*SIZE*4);
  const offset=SIZE/2*(SIZE+1)*4;
  const paint=objects=>paintReflections(pixels,[{...entry,silhouettes:objects}],0,0);
  paint(entry.silhouettes.slice().reverse());
  assert.equal(pixels[offset+2],255);
  assert.ok(Math.abs((pixels[offset]*256+pixels[offset+1])/2048-3.51)<.001);
  paint(entry.silhouettes.slice(0,1));
  assert.equal(pixels[offset+2],153);
  paint([]);
  assert.equal(pixels[offset+2],0);
  assert.equal(pixels[offset],24);
  paintReflections(pixels,[],0,0);
  assert.ok(!pixels.some(Boolean));
});

test("one reflection upload survives steady frames and defers rebuilds until streaming settles",()=>{
  let uploads=0,region;
  const B={RawTexture:{CreateRGBATexture:()=>({update(){uploads++;}})},Texture:{},
    Vector4:class{set(x,y,z,w){Object.assign(this,{x,y,z,w});}}};
  const water={setTexture(){return this;},setVector4(key,value){region=value;}};
  const map=createReflections(B,{},water);
  const draw=(flat=false,streaming=false)=>map.draw([entry],{x:0,z:0},2,flat,streaming);
  draw();draw();draw();
  assert.equal(uploads,1);
  map.invalidate();draw(false,true);assert.equal(uploads,1);
  draw();assert.equal(uploads,2);
  draw(true);assert.equal(region.w,0);
  draw();assert.equal(region.w,1);
  map.invalidate();map.draw([],{x:0,z:0},2,false,false);assert.equal(region.w,0);
});

test("only exposed salt water carries breaking waves",()=>{
  for(const [sea,marsh,tide,expected] of [[true,0,0,1],[false,0,0,0],[true,1,0,0],[true,0,1,0]]){
    const wetAt=(u,v)=>({sea,marsh,tide,edge:u-.5,y:0});
    const water=buildStandingWater({u0:0,v0:0,u1:1,v1:1,step:.25},{wetAt},new Batch());
    assert.ok(water.uvs.length>0);
    assert.ok(water.uvs.every((n,i)=>i%2===0||n===expected));
  }
});

test("woodland scenery and reflected crowns disappear together when land is cleared",()=>{
  const fill=n=>new Uint8Array(TERRAIN_WIDTH*5).fill(n);
  const terrain={biome:fill(Biome.OAK_WOODLAND),land:fill(1),lake:[],estuary:[],channel:[]};
  function grow(blocked){
    const world={buildings:{buildingAt:()=>blocked},fields:{fieldAt:()=>false},nearRoad:()=>false};
    const trunks=new Batch(),leaves=new Batch(),trees=[];
    buildHabitat(terrain,{u0:0,u1:4,v0:0,v1:4,step:.125},world,()=>0,trunks,leaves,null,trees);
    return [trunks.indices.length,leaves.indices.length,trees.length];
  }
  const counts=grow(false);
  assert.ok(counts.every(n=>n>0));
  assert.deepEqual(grow(false),counts);
  assert.deepEqual(grow(true),[0,0,0]);
});
