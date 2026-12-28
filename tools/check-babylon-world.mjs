// Run with Node 22+ from the repository root. Uses the shipped DEM and
// habitat rasters and the production bootstrap (no browser / CDN required).
import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";
import {createPreviewWorld} from "../src/babylon/bootstrap.js";
import {visibleTerrainChunks,makeTerrainGeometry} from "../src/babylon/terrain-data.js";
import {Batch,BuildingBatch,buildDecorationLayers,buildRivers,snapshotRoads} from "../src/babylon/geometry.js";

import {makeStandingSampler,buildStandingWater} from "../src/babylon/water-geometry.js";

const fetch=globalThis.fetch;
globalThis.fetch=async (url,...args)=>String(url).startsWith("file:")?new Response(await readFile(url)):fetch(url,...args);
try {
  const world=await createPreviewWorld(console.log);
  assert.equal(world.towns.length,8);
  assert.ok(world.buildings.buildings.length>0);
  assert.ok(world.fields.fields.length>0);
  assert.ok(world.roadManager.sections.size>0);
  const winchester=world.towns.find(t=>t.name==="Winchester");
  assert.ok(winchester);
  const roads=snapshotRoads(world.roadManager);
  const chunks=visibleTerrainChunks(winchester.u,winchester.v,8,4.5);
  const sampler=makeStandingSampler(world.terrain,world.shoreline);
  const triangles=[0,0,0,0,0,0];
  const view={...world,...roads};
  for(const chunk of chunks){
    const banks=new Batch(),rivers=buildRivers(world.terrain,chunk,view,sampler.ground,banks);
    const architecture=new BuildingBatch();
    const layers=buildDecorationLayers(world.terrain,chunk,view,sampler.ground,{architecture});
    assert.equal(architecture.uvs.length,architecture.positions.length/3*2);
    assert.ok(architecture.uvs.every(n=>n>=0&&n<=1));
    const standing=buildStandingWater(chunk,sampler,new Batch());
    const meshes=[makeTerrainGeometry(world.terrain,chunk,sampler.ground),rivers,banks.append(layers.ground),layers.props,architecture,standing];
    for(const [i,data] of meshes.entries()){
      assert.ok(data.positions.every(Number.isFinite));
      assert.ok(data.indices.every(n=>n>=0&&n<data.positions.length/3));
      triangles[i]+=data.indices.length/3;
    }
  }
  assert.ok(triangles.slice(0,5).every(n=>n>0));
  console.log({towns:world.towns.length,buildings:world.buildings.buildings.length,plots:world.fields.fields.length,
    roadSections:world.roadManager.sections.size,chunks:chunks.length,triangles});
} finally {
  globalThis.fetch=fetch;
}
