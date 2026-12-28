import test from "node:test";
import assert from "node:assert/strict";
import { FoliageBatch,buildRivers,riverBends } from "../src/babylon/geometry.js";
import { leafPixels,LEAF_SIZE } from "../src/babylon/foliage.js";
import { project } from "../src/world/grid.js";

test("leaf texture has an opaque crown and a cutout silhouette with transparent corners",()=>{
  const pixels=leafPixels(),size=LEAF_SIZE;
  assert.deepEqual(pixels,leafPixels());
  let coverage=0;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=(y*size*2+x)*4+3;
    assert.equal(pixels[i],255);
    if(pixels[i+size*4])coverage++;
  }
  assert.ok(coverage>size*size*.25&&coverage<size*size*.8);
  assert.equal(pixels.at(-1),0);
});

test("leaf sprays share the packed mesh and use unit normals even at the poles",()=>{
  const leaves=new FoliageBatch();
  leaves.canopy(13,80,.1,.12,.1,.15,[86,90,55],7,8,4,.3,false,8);
  leaves.pack();
  assert.equal(leaves.indices.length,3*(48+16));
  assert.equal(leaves.normals.length,leaves.positions.length);
  assert.equal(leaves.uvs.length*3,leaves.positions.length*2);
  for(let i=0;i<leaves.normals.length;i+=3){
    assert.ok(Math.abs(Math.hypot(...leaves.normals.subarray(i,i+3))-1)<1e-5);
  }
  assert.ok(leaves.uvs.every(x=>x>=0&&x<=1));
  assert.ok(leaves.uvs.every((x,i)=>i%2||((i<leaves.uvs.length-64)?x<.5:x>.5)));
});

test("river smoothing preserves all surveyed sections and limits width at bends",()=>{
  const survey=[[1,1,0,.18],[2,1,-.08,.15],[2.5,2,-.18,0]].map(([u,v,du,dv],i)=>
    Object.freeze({u,v,du,dv,half:Math.hypot(du,dv),bank:i/2,distance:i,speed:.2}));
  const near=riverBends(survey,.125);
  assert.ok(near.length>riverBends(survey,.5).length);
  assert.equal(riverBends(survey,1),survey);
  for(const point of survey)assert.ok(near.includes(point));
  assert.ok(near.every(s=>s.half>=survey[1].half&&s.half<=.18&&s.bank>=0&&s.bank<=1));
  assert.ok(near.some(s=>s.u>1&&s.u<2&&s.v<1));
  assert.ok(near.every((s,j)=>!j||s.distance>near[j-1].distance));
});

test("the river current matches across chunks with a sloping bed and narrowing banks",()=>{
  const lines=[[[1,1,5],[2,1,4],[3,1,3]],[[3,1,3],[4,2,2],[5,3,1]]].map(line=>
    line.map(([u,v,width])=>{const [x,y]=project(u,v);return {x,y,width,nx:0,ny:1,bank:u===1?0:1};}));
  const terrain={channel:[1,1,0],downstream:[1,2,-1],lake:[]};
  const world={waterways:{centerline:i=>lines[i],mainUpstream:i=>i-1}};
  const draw=u0=>buildRivers(terrain,{u0,v0:0,u1:u0+2,v1:2,step:.125},world,(u,v)=>1-v*.17);
  const a=draw(0),b=draw(2);
  // Last quad on the right bank is wound in reverse.
  assert.deepEqual(a.uvs2.slice(-6,-4),b.uvs2.slice(0,2));
  assert.ok(a.uvs2.at(-6)>0&&a.uvs2.at(-5)<0);
});
