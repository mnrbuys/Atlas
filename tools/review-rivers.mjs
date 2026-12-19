// Rebuild the route table and check every reach on the shipped terrain.
// Run separately from unit tests because generating Britain is expensive.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { TerrainGen } from "../src/TerrainGen.js";
import { makeShoreline } from "../src/world/shoreline.js";
import { makeWaterways } from "../src/render/waterways.js";
import { riverNameAnchors } from "../src/world/river-names.js";
import { navigationRoutes, classes, MIN_ROUTE_KM } from "../src/world/river-navigation.js";
import { projectTerrain } from "../src/world/grid.js";
import { TERRAIN_WIDTH } from "../src/config.js";
import { coordinates } from "../src/world/navigation-names.js";

function raster(name) {
  const path = new URL("../assets/britain-" + name + ".bin.gz", import.meta.url);
  return gunzipSync(readFileSync(path)).subarray(8);
}

const dem = raster("elevation");
const terrain = new TerrainGen(undefined, new Int16Array(dem.buffer,dem.byteOffset,dem.length/2), raster("habitat"));
const shoreline = makeShoreline(terrain);
const water = makeWaterways(terrain,shoreline);
const rivers = riverNameAnchors(terrain,water,shoreline);
const routes = navigationRoutes(terrain,water,rivers).sort((a,b)=>b.km-a.km);
const owner = new Map();
for (const route of routes) {
  for (const reach of route.reaches) {
    assert.ok(!owner.has(reach.i), "Overlapping routes at "+route.name);
    owner.set(reach.i,route.name);
  }
}

// Check the base map independently of the navigation picker. A route may
// use a regional name (Yorkshire Ouse) or a different label along its coast.
const covered = new Set(routes.flatMap(route=>route.reaches.map(reach=>reach.points)));
const missing = rivers.filter(river=>!routes.some(route=>route.name===river.name)
  && !river.sections.some(section=>covered.has(section.points)));
assert.deepEqual(missing.map(river=>river.name),[], "Base map rivers without any charted route");
console.error("Rivers with mapped navigation",rivers.length);

const outlets = [];
for(let i=0;i<terrain.channel.length;i++){
  if(terrain.channel[i]===2 && terrain.land[i] && !terrain.land[terrain.downstream[i]]) outlets.push(i);
}
const excluded = outlets.filter(i=>!owner.has(i));
console.error("River mouths with routes",outlets.length-excluded.length,"of",outlets.length);
for(const i of excluded){
  const [x,y]=projectTerrain(i%TERRAIN_WIDTH+.5,Math.floor(i/TERRAIN_WIDTH)+.5);
  console.error("No continuous passage of",MIN_ROUTE_KM,"km at",coordinates({x,y}));
}

console.log("| Channel | Downstream | Upstream limit | Small boat | Merchant | Barge | Reason for stop |");
console.log("| --- | --- | --- | ---: | ---: | ---: | --- |");
for (const {name,km,reaches,limit,limits,approach} of routes) {
  const parent = reaches[0].below;
  const downstream = parent ? owner.get(parent.i) : approach?.estuary ?? "Coast";
  if(!parent)assert.equal(terrain.land[terrain.downstream[reaches[0].i]],0,name);
  assert.ok(downstream && km >= MIN_ROUTE_KM && reaches.at(-1).stop, name);
  const distances = [];
  const expected = new Map();
  for (const [index,reach] of reaches.entries()) {
    assert.equal(reach.below,index ? reaches[index-1] : parent,name);
    assert.ok(reach.tier > 0 && !reach.rapid,name);
    for (let tier=1; tier<=3; tier++) {
      const boat = classes[tier];
      const fits = Math.min(reach.below?.tier ?? 3,reach.below?.maxTier ?? 3) >= tier && reach.width >= boat.width
        && reach.depth >= boat.depth && reach.grade <= boat.maxGrade;
      assert.equal(reach.tier >= tier,fits,name);
      if (fits) expected.set(tier,{km:(expected.get(tier)?.km ?? 0)+reach.km,point:reach.points[0]});
    }
  }
  for (let tier=1; tier<=3; tier++) {
    assert.equal(limits[tier]?.point,expected.get(tier)?.point,name);
    assert.equal(limits[tier]?.km,expected.get(tier)?.km,name);
    distances.push(limits[tier]?.km.toFixed(1) ?? "—");
  }
  assert.equal(limits[1].km,km,name);
  assert.equal(limits[1].point,limit,name);
  const channel = name.startsWith("Channel at") ? "Unnamed channel" : name;
  console.log("| "+[channel,downstream,coordinates(limit),...distances,reaches.at(-1).stop].join(" | ")+" |");
}
const lakes = new Set(routes.flatMap(route=>route.lakes));
const open = [...lakes].filter(lake=>[...lake.cells.values()].some(cell=>cell.tier));
for (const lake of lakes) for (const cell of lake.cells.values()) {
  assert.ok(terrain.lake[cell.i]);
  if(cell.tier) assert.ok(cell.depth >= classes[cell.tier].depth && cell.river);
}
console.error("Connected lake basins",lakes.size,"with boat access",open.length);
const km = routes.reduce((total,route)=>total+route.km,0);
console.error("Verified",routes.length,"routes and",owner.size,"reaches covering",km.toFixed(1),"km.");
