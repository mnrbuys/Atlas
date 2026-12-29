import test from "node:test";
import assert from "node:assert/strict";
import {Biome,TERRAIN_WIDTH} from "../src/config.js";
import {Batch,buildDecorationLayers} from "../src/babylon/geometry.js";
import {buildHabitat} from "../src/babylon/habitat.js";
import {fieldContains} from "../src/systems/field-shape.js";

const world={fields:{fields:[],fieldAt:()=>false},buildings:{buildings:[],buildingAt:()=>false},
  roadSegments:[],nearRoad:()=>false};
const bounds={u0:0,v0:0,u1:8,v1:8,step:.25};

test("heath and marsh have distinct repeatable vegetation that respects land use",()=>{
  function draw(biome,blocked=false){
    const values=n=>new Uint8Array(TERRAIN_WIDTH*5).fill(n);
    const terrain={land:values(1),biome:values(biome),channel:[],lake:[],estuary:[]};
    const props=new Batch();
    buildHabitat(terrain,bounds,{...world,nearRoad:()=>blocked},()=>0,props,new Batch());
    return props;
  }
  const heath=draw(Biome.HEATHER_MOOR),marsh=draw(Biome.MARSH);
  assert.ok(heath.indices.length&&marsh.indices.length);
  assert.deepEqual(heath,draw(Biome.HEATHER_MOOR));
  assert.notDeepEqual(heath.colors,draw(Biome.GORSE_HEATH).colors);
  assert.notEqual(heath.indices.length,marsh.indices.length);
  assert.equal(draw(Biome.FEN,true).indices.length,0);
});

test("hedges follow diagonal plots and survive chunk splits without duplicates",()=>{
  const field={u0:1,v0:1,u1:3,v1:3,stage:"Plowed",crop:"barley",poly:[[1,1],[3,1],[3,2],[2,3],[1,3]]};
  const scene={...world,fields:{fields:[field],fieldAt:()=>true}};
  const draw=area=>{
    const anchors=[];
    const leaves={canopy:(u,v)=>anchors.push([u,v])};
    buildDecorationLayers({land:[],biome:[]},area,scene,()=>0,{leaves});
    return anchors;
  };
  const all=draw(bounds);
  assert.ok(all.length>5&&all.every(([u,v])=>fieldContains(field,u,v)));
  assert.deepEqual([...draw({...bounds,u1:2}),...draw({...bounds,u0:2})].sort(),all.sort());
  assert.equal(draw({...bounds,step:1}).length,0);
  field.pastureType="sheep";
  assert.equal(draw(bounds).length,0);
});
