import test from "node:test";
import assert from "node:assert/strict";
import { BUILDINGS, buildingFootprint, buildingModelSize, entranceEdge } from "../src/systems/BuildingManager.js";
import { BuildingBatch, Batch } from "../src/babylon/geometry.js";
import { buildArchitecture } from "../src/babylon/architecture.js";
import { buildingTexture, PLAIN, LINEN, buildingUV } from "../src/babylon/building-kit.js";
import { fromScene } from "../src/babylon/terrain-data.js";

function model(type,rotation=0,diagonal=false){
  return {id:31,type,rotation,...buildingFootprint(type,10,20,rotation,diagonal)};
}
function draw(site,step=.25,rotor){
  const batch=new BuildingBatch();
  buildArchitecture(batch,Object.freeze(site),()=>.1,step,rotor);
  return batch;
}

test("building material atlas has repeatable patterns and neutral trim",()=>{
  const pixels=buildingTexture(),ATLAS_WIDTH=512,ATLAS_HEIGHT=256;
  assert.equal(pixels.length,ATLAS_WIDTH*ATLAS_HEIGHT*4);
  assert.deepEqual(pixels,buildingTexture());
  for(let tile=PLAIN;tile<=LINEN;tile++){
    const values=new Set();
    for(let i=0;i<64;i++){
      const [u,v]=buildingUV(tile,i/64,i/64);
      values.add(pixels[4*(Math.floor(u*ATLAS_WIDTH)+Math.floor(v*ATLAS_HEIGHT)*ATLAS_WIDTH)]);
    }
    if(tile===PLAIN)assert.deepEqual([...values],[255]);
    else assert.ok(values.size>4);
  }
});

test("all catalogue rotations and legal diagonals have valid textured meshes at each construction phase",()=>{
  for(const [type,def] of Object.entries(BUILDINGS)){
    for(const diagonal of def.squareOnly?[false]:[false,true])for(let turn=0;turn<4;turn++){
      const site=model(type,turn,diagonal);
      for(const completion of [0,40,75,100]){
        const m=draw({...site,completion,construction:completion===100?null:{}});
        assert.ok(m.indices.length>0,type);
        assert.equal(m.uvs.length,m.positions.length/3*2,type);
        assert.equal(m.colors.length,m.positions.length/3*4,type);
        assert.ok(m.uvs.every(n=>n>=0&&n<=1)&&m.colors.every(n=>n>=0&&n<=1),type);
        assert.ok(m.positions.every(Number.isFinite)&&m.indices.every(i=>i>=0&&i<m.positions.length/3),type);
      }
    }
  }
});

test("construction shows footings, framing and rafters before completion",()=>{
  for(const type of ["hovel-2x2","bakery","barn","stone-church"]){
    const site=model(type,1,true);
    const tops=[0,40,75,100].map(completion=>{
      const mesh=draw({...site,completion,construction:completion===100?null:{}});
      return Math.max(...mesh.positions.filter((_,i)=>i%3===1));
    });
    assert.ok(tops.every((h,i)=>i===0||h>tops[i-1]),type);
  }
});

test("wheel pivot follows every water edge, including when it differs from the building rotation",()=>{
  for(const diagonal of [false,true])for(let edge=0;edge<4;edge++){
    const site={...model("water-mill",2,diagonal),waterEdge:edge};
    const wheel=new Batch();
    let pivot,axis;
    draw(site,.25,(_,p,a)=>{pivot=p;axis=a;return wheel;});
    assert.ok(wheel.indices.length);
    const [u,v]=fromScene(pivot[0],pivot[2]);
    const dx=u-(site.u0+site.u1)/2,dv=v-(site.v0+site.v1)/2;
    const angle=(edge-1)*Math.PI/2-(diagonal?Math.PI/4:0);
    const radius=.366*Math.min(...buildingModelSize(site));
    assert.ok(Math.abs(dx-radius*Math.cos(angle))<1e-8);
    assert.ok(Math.abs(dv-radius*Math.sin(angle))<1e-8);
    assert.ok(Math.abs(axis[0]*Math.cos(angle)-axis[2]*Math.sin(angle)-1)<1e-8);
    assert.notEqual(entranceEdge(site),edge);
  }
});

test("stall canopy selection and saved house appearance persist across rebuilds",()=>{
  const stall=model("market-stall");
  const colors=["madder","woad","moss","ochre"].map(stallCanopy=>draw({...stall,stallCanopy}).colors.join());
  assert.equal(new Set(colors).size,4);
  const home={...model("hovel-2x3"),appearanceSeed:{seed:20,roof:3,variant:2}};
  assert.deepEqual(draw(home),draw({...home,id:12}));
  assert.ok(draw(home,.5).indices.length<draw(home).indices.length);
});
