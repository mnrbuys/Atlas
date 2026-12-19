import test from "node:test";
import assert from "node:assert/strict";
import { navigationClass, navigationRoutes, surveyRivers, dimensions } from "../src/world/river-navigation.js";
import { tidalPaths } from "../src/world/navigation-tides.js";
import { geoToTile, tileToGeo } from "../src/world/britain.js";
import { project } from "../src/world/grid.js";
import { TERRAIN_WIDTH as W } from "../src/config.js";
import { NAVIGABLE_FLOW } from "../src/world/drainage.js";

// Cell 0 is the sea. Each following reach is approximately 330 metres.
function river(count, change=()=>{}, survey=navigationRoutes) {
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
  return survey(terrain,{centerline:i=>terrain.channel[i] ? [point(i),point(i-1)] : undefined});
}

test("navigation requires both dimensions and a gentle gradient",()=>{
  assert.equal(navigationClass(8.99,3,0),0);
  assert.equal(navigationClass(50,.74,0),0);
  assert.equal(navigationClass(9,.75,2),1);
  assert.equal(navigationClass(16,1,1),2);
  assert.equal(navigationClass(35,1.79,.7),2);
  assert.equal(navigationClass(35,1.8,.7),3);
  assert.equal(navigationClass(100,6,2.01),0);
  assert.deepEqual(dimensions(NAVIGABLE_FLOW),{width:20,depth:1.5});
});

test("requires three km of uninterrupted channel from an outlet",()=>{
  assert.equal(river(9).length,0);
  assert.equal(river(10).length,1);
  assert.equal(river(50,t=>t.channel[6]=0).length,0);
  assert.equal(river(50,t=>t.downstream[1]=5).length,0);
  assert.equal(river(50,t=>t.flow[20]=72)[0].reaches.at(-1).i,19);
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
  assert.equal(route.reaches.at(-1).stop,"Estimated rapids");
});

test("tributaries must independently support three km and reach the main stem",()=>{
  const split=t=>{t.downstream[41]=10; t.flow.fill(200,41);};
  assert.equal(river(49,split).length,1);
  const routes=river(50,split);
  assert.deepEqual(routes.map(r=>r.reaches.length),[40,10]);
  assert.equal(routes[1].reaches[0].tier,1);
  assert.equal(river(50,t=>{split(t); t.channel[5]=0;}).length,0);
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

test("width, depth and slope independently trigger smaller boats in order",()=>{
  for(const [width,depth,grade,tier] of [
    [35,1.8,.7,3], [34.99,2.5,.7,2], [15.99,2.5,.7,1],
    [40,1.79,.1,2], [40,.99,.1,1], [40,.74,.1,0],
    [40,2.5,.71,2], [40,2.5,1,2], [40,2.5,1.01,1], [40,2.5,2,1],
    [40,2.5,2.01,0], [40,2.5,Infinity,0],
  ]) assert.equal(navigationClass(width,depth,grade),tier);
});

test("gradual shallowing gives each craft its own last reachable point and distance",()=>{
  const [route]=river(100,t=>{
    for(let i=1;i<=100;i++)t.flow[i]=2500*Math.exp(-i/24);
  });
  assert.deepEqual([...new Set(route.reaches.map(r=>r.tier))],[3,2,1]);
  const [,small,merchant,barge]=route.limits;
  assert.ok(barge.km<merchant.km && merchant.km<small.km);
  assert.equal(small.km,route.km);
  assert.equal(small.point,route.limit);
  assert.equal(small.reach.stop,"Channel too shallow or narrow");
  for(const tier of [1,2,3]){
    const end=route.reaches.findLast(r=>r.tier>=tier);
    assert.equal(route.limits[tier].point,end.points[0]);
    assert.equal(route.limits[tier].km,route.reaches.slice(0,end.i).reduce((sum,r)=>sum+r.km,0));
  }
});

test("a steepening wide channel tapers through both smaller classes before stopping",()=>{
  const [route]=river(220,t=>{
    t.flow.fill(2400);
    for(let i=1;i<=220;i++)t.elevation[i]=2+.002*i*i;
  });
  assert.deepEqual([...new Set(route.reaches.map(r=>r.tier))],[3,2,1]);
  assert.ok(route.reaches.every(r=>r.depth>=2.5 && r.width>=40 && r.grade<=2));
  assert.equal(route.reaches.at(-1).stop,"Gradient exceeds 2 m/km");
  assert.ok(route.reaches.at(-1).blockedGrade>2);
});

test("a shallow confluence caps both branches even when the bed deepens upstream",()=>{
  const routes=river(75,t=>{
    t.flow.fill(2500);
    t.flow[10]=200;
    t.downstream[50]=12;
  });
  assert.equal(routes.length,2);
  assert.equal(routes[0].limits[3].reach.i,9);
  assert.equal(routes[1].limits[2],undefined);
  assert.ok(routes[1].reaches.every(r=>r.tier===1));
});

test("a genuine drop can end a deep route without inventing shallow water",()=>{
  const [route]=river(80,t=>{
    t.flow.fill(2500);
    t.elevation.fill(10,40);
  });
  assert.equal(route.limits[1].reach.i,39);
  assert.equal(route.limits[1].reach.stop,"Estimated rapids");
  assert.equal(route.limits[1].km,route.limits[3].km);
});

test("a connected lake carries the route through open water to the upstream river",()=>{
  const [route]=river(60,t=>{
    t.lake.fill(1,21,31);
    t.channel.fill(0,22,31);
    t.flow.fill(2500);
  });
  assert.equal(route.reaches.at(-1).i,60);
  assert.equal(route.lakes.length,1);
  assert.equal(route.lakes[0].cells.size,10);
  assert.ok([...route.lakes[0].cells.values()].every(cell=>cell.tier===3));
  assert.equal(route.reaches[24].grade,0);
  assert.equal(route.reaches[24].openWater,true);
});

test("a silty shallow lake closes the route even if its approach meets the river minimum",()=>{
  const [route]=river(60,t=>{
    t.lake.fill(1,21,23);
    t.channel[22]=0;
    t.flow.fill(135,21);
  });
  assert.equal(route.reaches.at(-1).i,20);
  assert.equal(route.reaches.at(-1).stop,"Lake too shallow");
  assert.ok([...route.lakes[0].cells.values()].every(cell=>cell.tier===0));
});

test("a navigable lake retains the restriction at its downstream entrance",()=>{
  const [route]=river(60,t=>{
    t.lake.fill(1,21,31);
    t.channel.fill(0,22,31);
    t.flow.fill(2500);
    t.flow[18]=200;
  });
  assert.ok([...route.lakes[0].cells.values()].every(cell=>cell.tier===1));
  assert.equal(route.reaches.at(-1).tier,1);
});

test("lake access can spread off the channel but cannot cross a dry gap",()=>{
  const [route]=river(60,t=>{
    t.lake.fill(1,21,26);
    t.lake[28]=1;
    t.channel.fill(0,22,26);
    t.downstream[26]=22;
    t.downstream[28]=-1;
    t.downstream[29]=27;
    t.flow.fill(0,23,26);
  });
  assert.equal(route.lakes.length,1);
  assert.equal(route.lakes[0].cells.get(25).tier,1);
  assert.equal(route.lakes[0].cells.has(28),false);
});

test("a high bank sample at a lake entrance does not create a waterfall",()=>{
  const [route]=river(70,t=>{
    t.lake.fill(1,31,42);
    t.channel.fill(0,32,42);
    t.elevation.fill(14,22,31);
  });
  assert.equal(route.reaches.at(-1).i,70);
  assert.ok(route.reaches.every(reach=>!reach.rapid));
});

test("a shallow neck within a lake restricts both deeper water and the upstream river",()=>{
  const [route]=river(65,t=>{
    t.lake.fill(1,21,32);
    t.channel.fill(0,22,32);
    t.flow.fill(2500);
    t.flow[25]=180;
  });
  const cells=route.lakes[0].cells;
  assert.equal(cells.get(24).tier,3);
  assert.equal(cells.get(25).tier,1);
  assert.ok(cells.get(26).depth>=2);
  assert.equal(cells.get(26).tier,1);
  assert.equal(route.reaches.at(-1).tier,1);
});

test("a short mapped stream qualifies by dimensions without changing its terrain class",()=>{
  const [route]=river(12,t=>{
    t.channel.fill(1,1);
    t.flow.fill(80,1);
    t.flow[12]=72;
  });
  assert.equal(route.reaches.length,11);
  assert.ok(route.reaches.every(p=>p.tier===1 && p.width>=9));
  assert.equal(route.reaches.at(-1).stop,"Channel too shallow or narrow");
});

test("a minor feeder does not turn bank samples into a barrier on the main river",()=>{
  const routes=river(72,t=>{
    t.flow.fill(800);
    t.flow.fill(710,31,61);
    t.flow.fill(90,61);
    t.downstream[61]=30;
    t.elevation.fill(40,21,32);
  });
  assert.equal(routes[0].reaches.at(-1).i,60);
  assert.ok(routes[0].reaches.every(p=>p.tier===2));
});

test("one low sample below a step cannot create rapids across the entire channel",()=>{
  const [route]=river(65,t=>{
    t.elevation.fill(4);
    t.elevation[29]=2;
    t.elevation.fill(9,30);
  });
  assert.equal(route.reaches.at(-1).i,65);
  assert.ok(route.reaches.every(p=>!p.rapid));
});

test("a second low reading confirms a drop even with a high bank between readings",()=>{
  const [route]=river(65,t=>{
    t.elevation.fill(4);
    t.elevation[28]=15;
    t.elevation.fill(10,30);
  });
  assert.equal(route.reaches.at(-1).i,29);
  assert.equal(route.reaches.at(-1).stop,"Estimated rapids");
});

test("whitewater starts on the first blocked reach and includes later drops upstream",()=>{
  const {rapids,routes}=river(100,t=>{
    t.elevation.fill(10,30,65);
    t.elevation.fill(22,65);
  },surveyRivers);
  assert.deepEqual(rapids.map(p=>p.index),[30,65]);
  const [route]=routes;
  assert.equal(route.reaches.at(-1).rapidIndex,30);
  assert.deepEqual(rapids[0].points.at(-1),route.limit);
  assert.deepEqual(rapids.map(p=>p.drop),[8,12]);
});

test("a width limit or a single low sample produces no whitewater",()=>{
  const {rapids,routes}=river(65,t=>{
    t.elevation.fill(4);
    t.elevation[29]=2;
    t.elevation.fill(9,30);
    t.flow.fill(70,50);
  },surveyRivers);
  assert.equal(rapids.length,0);
  assert.equal(routes[0].reaches.at(-1).rapidIndex,undefined);
});
