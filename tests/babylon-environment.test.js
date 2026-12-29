import test from "node:test";
import assert from "node:assert/strict";
import { Biome,TERRAIN_WIDTH } from "../src/config.js";
import { project } from "../src/world/grid.js";
import { Batch,buildRivers } from "../src/babylon/geometry.js";
import { buildHabitat } from "../src/babylon/habitat.js";
import { buildStandingWater } from "../src/babylon/water-geometry.js";

const bounds={u0:0,v0:0,u1:4,v1:4,step:.25};
function validWater(m){
  assert.ok(m.indices.length);
  assert.equal(m.uvs.length,m.positions.length/3*2);
  assert.ok([...m.positions,...m.colors,...m.uvs].every(Number.isFinite));
  assert.ok(m.indices.every(i=>i>=0&&i<m.positions.length/3));
}

test("breaking waves follow the coast, leaving tidal marsh and lakes calm",()=>{
  function coast(sea,marsh=0,tide=0){
    const colors=Array(17*17*4).fill(1);
    const m=buildStandingWater(bounds,{wetAt:u=>({edge:u-1.8,sea,y:0,marsh,tide,width:.6})},new Batch(),colors);
    validWater(m);
    assert.ok(colors.some(n=>n!==1));
    return {exposure:m.uvs.filter((_,i)=>i%2),colors};
  }
  const beach=coast(true);
  assert.ok(beach.exposure.every(n=>n===1));
  for(const sheltered of [coast(false),coast(true,1),coast(true,0,1)])
    assert.ok(sheltered.exposure.every(n=>n===0));
  assert.notDeepEqual(beach.colors,coast(true,1).colors);
});

test("river current advances downstream and bank joins coincide between chunks",()=>{
  const point=(u,v,width)=>{const [x,y]=project(u,v);return {x,y,width,nx:0,ny:1,bank:1};};
  const lines=[[point(1,1,2),point(3,1,2)],[point(3,1,3),point(4,2,3)]];
  const terrain={channel:[1,1,0],downstream:[1,2,-1],lake:[]};
  const world={waterways:{centerline:i=>lines[i],mainUpstream:i=>i-1}};
  const a=new Batch(),b=new Batch();
  const first=buildRivers(terrain,{...bounds,u1:2,v1:2},world,()=>0,a);
  const second=buildRivers(terrain,{...bounds,u0:2,v1:2},world,()=>0,b);
  validWater(first);validWater(second);
  assert.ok(first.uvs[2]>first.uvs[0]);
  assert.ok(first.uvs.every((n,i)=>!(i%2)||n<0));
  const vertex=(m,i)=>m.positions.slice(i*3,i*3+3);
  for(const [end,start] of [[1,0],[2,3],[5,4],[6,7]]){
    assert.deepEqual(vertex(a,end),vertex(b,start));
    assert.deepEqual(vertex(first,end),vertex(second,start));
  }
});

test("forest thinning retains existing trunks, respects roads and keeps pines evergreen",()=>{
  function forest(step,biome,blocked=false){
    const terrain={land:new Uint8Array(TERRAIN_WIDTH*3).fill(1),lake:[],estuary:[],biome:new Uint8Array(TERRAIN_WIDTH*3).fill(biome)};
    const world={buildings:{buildingAt:()=>false},fields:{fieldAt:()=>false},nearRoad:()=>blocked};
    const trunks=[],leaves=new Batch(),props=new Batch();
    const wood=props.wood.bind(props);
    props.wood=(knots,...args)=>{
      const [u,v,y]=knots[0];
      if(y===-.009)trunks.push([u,v].join(","));
      wood(knots,...args);
    };
    buildHabitat(terrain,{...bounds,step},world,()=>0,props,leaves);
    return {trunks,leaves};
  }
  const fine=forest(.25,Biome.OAK_WOODLAND),far=forest(.5,Biome.OAK_WOODLAND);
  assert.ok(fine.trunks.length>far.trunks.length&&far.trunks.length>0);
  assert.ok(far.trunks.every(t=>fine.trunks.includes(t)));
  assert.ok(fine.leaves.indices.length);
  assert.equal(forest(.5,Biome.PINEWOOD).leaves.indices.length,0);
  assert.equal(forest(.25,Biome.OAK_WOODLAND,true).trunks.length,0);
});
