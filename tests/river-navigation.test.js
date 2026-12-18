import test from "node:test";
import assert from "node:assert/strict";
import { navigationClass, navigationRoutes, dimensions } from "../src/world/river-navigation.js";
import { tidalPaths } from "../src/world/navigation-tides.js";
import { geoToTile, tileToGeo } from "../src/world/britain.js";
import { project } from "../src/world/grid.js";
import { TERRAIN_WIDTH as W } from "../src/config.js";
import { NAVIGABLE_FLOW } from "../src/world/drainage.js";

// Cell 0 is the sea. Each following reach is approximately 330 metres.
function river(count, change=()=>{}) {
  const n=count+1;
  const terrain={
    channel:new Uint8Array(n).fill(2,1),
    land:new Uint8Array(n).fill(1,1),
    lake:new Uint8Array(n),
    elevation:new Float32Array(n).fill(2),
    flow:new Float32Array(n).fill(NAVIGABLE_FLOW),
    downstream:Int32Array.from({length:n},(_,i)=>i-1),
  };
  const point=i=>{
    const [x,y]=project(i*2,0);
    return {x,y};
  };
  change(terrain);
  return navigationRoutes(terrain,{centerline:i=>[point(i),point(i-1)]});
}

test("navigation requires both dimensions and a gentle gradient",()=>{
  assert.equal(navigationClass(11.99,3,0),0);
  assert.equal(navigationClass(50,1.19,0),0);
  assert.equal(navigationClass(12,1.2,1),1);
  assert.equal(navigationClass(20,1.5,.5),2);
  assert.equal(navigationClass(40,2.49,1),2);
  assert.equal(navigationClass(40,2.5,1),3);
  assert.equal(navigationClass(100,6,1.01),0);
  assert.deepEqual(dimensions(NAVIGABLE_FLOW),{width:20,depth:1.5});
});

test("requires five km of uninterrupted channel from an outlet",()=>{
  assert.equal(river(15).length,0);
  assert.equal(river(16).length,1);
  assert.equal(river(50,t=>t.channel[10]=0).length,0);
  assert.equal(river(50,t=>t.downstream[1]=5).length,0);
  assert.equal(river(50,t=>t.flow[20]=120)[0].reaches.at(-1).i,19);
});

test("a shallow reach restricts larger craft everywhere above it",()=>{
  const [route]=river(45,t=>{t.flow.fill(2200); t.flow[16]=200;});
  assert.equal(route.reaches[0].tier,3);
  assert.equal(route.reaches[15].tier,1);
  assert.equal(route.reaches.at(-1).tier,1);
  assert.deepEqual(route.limit,route.reaches.at(-1).points[0]);
});

test("sustained steep terrain or a drop cuts off upstream reaches",()=>{
  assert.equal(river(60,t=>{for(let i=1;i<=60;i++)t.elevation[i]=i*2;}).length,0);
  const [route]=river(70,t=>t.elevation.fill(10,30));
  assert.equal(route.reaches.at(-1).i,29);
});

test("tributaries must independently support five km and reach the main stem",()=>{
  const split=t=>{t.downstream[41]=10; t.flow.fill(200,41);};
  assert.equal(river(55,split).length,1);
  const routes=river(56,split);
  assert.deepEqual(routes.map(r=>r.reaches.length),[40,16]);
  assert.equal(routes[1].reaches[0].tier,1);
  assert.equal(river(56,t=>{split(t); t.channel[5]=0;}).length,0);
});

test("a tidal approach follows water around headlands and stops at a land barrier",()=>{
  const land=new Uint8Array(W*5).fill(1);
  for(let y=1;y<4;y++)land.fill(0,y*W+1,y*W+8);
  const start=W+1, end=W+7;
  land[W+4]=land[2*W+4]=1;
  const next=tidalPaths({land},end,[start]);
  for(let i=start;i!==end;i=next.get(i))assert.equal(land[i],0);
  land[3*W+4]=1;
  assert.equal(tidalPaths({land},end,[start]).has(start),false);
});

test("upstream coordinates reverse the rotated map projection",()=>{
  for(const [lon,lat] of [[-.125,51.505],[-3.11,56.408],[1.74,52.64]]){
    const [x,y]=tileToGeo(...geoToTile(lon,lat));
    assert.ok(Math.abs(x-lon)<.00001 && Math.abs(y-lat)<.00001);
  }
});

test("a strong headwater behind an impassable confluence cannot start a route",()=>{
  const routes=river(80,t=>{
    t.downstream[41]=30;
    t.elevation.fill(20,25,41);
    t.flow.fill(2200,41);
  });
  assert.equal(routes.length,1);
  assert.equal(routes[0].reaches.at(-1).i,24);
});

test("the tidal approach prefers the deeper centre when water is connected",()=>{
  const land=new Uint8Array(W*5).fill(1);
  for(let y=1;y<4;y++)land.fill(0,y*W+1,y*W+12);
  const seaDepth=new Uint16Array(land.length).fill(10);
  seaDepth.fill(20,2*W+1,2*W+12);
  const next=tidalPaths({land,seaDepth},W+11,[W+1]);
  assert.equal(next.get(W+1),2*W+2);
});
