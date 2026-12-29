import test from "node:test";
import assert from "node:assert/strict";
import { Biome,TERRAIN_WIDTH } from "../src/config.js";
import { project } from "../src/world/grid.js";
import { fromScene,sampleAt } from "../src/babylon/terrain-data.js";
import { coverAt } from "../src/babylon/habitat.js";
import { tuft } from "../src/babylon/meadow.js";
import { Batch,buildRivers } from "../src/babylon/geometry.js";
import { buildStandingWater,waterColor } from "../src/babylon/water-geometry.js";

test("forest edges interleave species on both sides, with stable interiors and no seed from water",()=>{
  const {OAK_WOODLAND:oak,GRASSLAND:grass}=Biome;
  const terrain={land:new Uint8Array(TERRAIN_WIDTH*24).fill(1),lake:[],estuary:[]};
  terrain.biome=terrain.land.map((_,i)=>i%TERRAIN_WIDTH<5?oak:grass);
  const samples=i=>Array.from({length:120},(_,j)=>{
    const u=(i+.5)*.25,v=(j+.5)*.25;
    return coverAt(terrain,u,v,i,j,sampleAt(terrain,u,v));
  });
  assert.ok(samples(20).every(b=>b===oak));
  assert.ok(samples(60).every(b=>b===grass));
  for(const i of [39,40]){
    const cover=samples(i);
    assert.deepEqual(samples(i),cover);
    assert.ok(cover.includes(oak)&&cover.includes(grass));
  }
  terrain.lake=terrain.biome.map(b=>Number(b===oak));
  assert.ok(samples(40).every(b=>b===grass));
});

test("close grass bends between roots and tips and multi-petal flowers share their bloom threshold",()=>{
  const draw=close=>{
    const b=new Batch();b.uvs=[];
    for(let i=0;i<12;i++)tuft(b,i,1,0,i,8,0,Biome.HAY_MEADOW,close);
    assert.equal(b.uvs.length*3,b.positions.length*2);
    assert.ok(b.positions.every(Number.isFinite));
    const heights=new Set(),flowers=new Map();
    for(let i=0;i<b.uvs.length;i+=2){
      const t=b.uvs[i+1];
      if(t<0)heights.add(b.uvs[i]);
      else flowers.set(t,(flowers.get(t)??0)+1);
    }
    return {heights,flowers};
  };
  const near=draw(true),far=draw(false);
  assert.ok(near.heights.size>far.heights.size*2);
  assert.ok(near.flowers.size>0);
  for(const [t,count] of near.flowers)assert.ok(count>far.flowers.get(t));
});

const bounds={u0:0,v0:0,u1:2,v1:2,step:.125};
function point(u,v,width=4){
  const [x,y]=project(u,v);
  return {x,y,nx:0,ny:1,width,bank:1};
}
const line=[1,1.5,2,2.5,3].map(x=>point(x,1));
const terrain={channel:[1,1],downstream:[1,-1],lake:[]};

test("a tributary turns into the receiving current and loses the cross-channel end cap",()=>{
  const parent=[point(3,1,6),point(3,1.5,6),point(3,2,6)];
  const waterways={centerline:i=>i===0?line:parent,mainUpstream:i=>i===1?9:null};
  const banks=new Batch();
  const b=buildRivers(terrain,bounds,{waterways},()=>0,banks);
  assert.ok(banks.positions.every(Number.isFinite));
  assert.ok(b.uvs2[0]>0);
  assert.ok(b.uvs2.at(-5)<0);
  assert.ok(Math.abs(b.uvs2.at(-6))<1e-9);
  assert.ok(b.colors.at(-9)<.3);
  assert.ok(b.positions.every((x,i)=>i%3!==0||fromScene(x,0)[0]<=3));
  assert.equal(b.uvs2.length*3,b.positions.length*2);
});

test("lake, estuary and sea mouths settle beneath the pool with matching colour and no terminal disc",()=>{
  const waterways={centerline:()=>line};
  const level=.21;
  for(const [sea,tide] of [[false,0],[true,.92],[true,0]]){
    const wetAt=(u,v)=>({edge:2.5-u+(v-1)*.12,sea,tide,y:level});
    const height=u=>level+(u<2.5?.02:-.04);
    const b=buildRivers(terrain,bounds,{waterways},height,new Batch(),wetAt);
    let submerged=0,transition=0;
    for(let i=0;i<b.positions.length/3;i++){
      const [x,y,z]=b.positions.slice(i*3,i*3+3),[u,v]=fromScene(x,z);
      const strength=b.colors[i*4+3];
      assert.ok(u<=3&&Number.isFinite(y));
      if(strength>0&&strength<1)transition++;
      if(u<2.99)continue;
      submerged++;
      assert.equal(strength,0);
      assert.ok(y<level+.006);
      const color=waterColor(wetAt(u,v));
      for(let k=0;k<3;k++)assert.ok(Math.abs(b.colors[i*4+k]*255-color[k])<1e-6);
    }
    assert.ok(transition&&submerged);
  }
});

test("the channel interrupts surf and shoreline transparency only inside the mouth",()=>{
  const wetAt=(u,v)=>({sea:true,edge:u-1,y:0});
  const channelDistance=(x,y)=>y<36?-18:20;
  const b=buildStandingWater(bounds,{wetAt,channelDistance},new Batch());
  const exposure=b.uvs.filter((_,i)=>i%2);
  assert.ok(exposure.includes(0)&&exposure.includes(1));
  assert.deepEqual(exposure,b.colors.filter((_,i)=>i%4===3));
});
