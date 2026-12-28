import test from "node:test";
import assert from "node:assert/strict";
import { makeWaterways } from "../src/render/waterways.js";
import { makePlacementObstacles } from "../src/render/cropland.js";
import { collectWaterMotion, drawWaterMotion, waterPhase } from "../src/render/water-motion.js";
import { BuildingManager } from "../src/systems/BuildingManager.js";
import { DEPTH } from "../src/systems/harbour.js";
import { makeWaterProbe } from "../src/world/navigable-water.js";
import { makeFootpaths } from "../src/systems/Footpaths.js";
import { makeRoadPainter } from "../src/render/roads.js";
import { Road } from "../src/world/roads.js";
import { RoadManager } from "../src/systems/RoadManager.js";
import { unproject } from "../src/world/grid.js";
import { SHORE_UNITS } from "../src/world/water-material.js";

function water({river = false, coast = () => 500, lake = () => Infinity, tide = 0} = {}) {
  // A single reach flowing east along y=0, plus independently positioned shores.
  const terrain = {
    channel: [river ? 2 : 0, 0], downstream: [1, 1], flow: [360, 360],
    land: [1, 1], lake: [0, 0], pond: [0, 0], estuary: [0, 0],
    biome: [6, 6], elevation: [16, 16], moisture: [.5, .5], riverGuides: new Set([0, 1]),
    channelCurve: () => [-60, -20, 20, 60].map(x => unproject(x, 0)),
  };
  return makeWaterways(terrain, {
    influence: [tide, tide],
    freshwaterWorld: (x, y) => lake(x, y) / SHORE_UNITS,
    sampleWorld: (x, y, out) => Object.assign(out, {distance: coast(x, y) / SHORE_UNITS, tide}),
  });
}

test("channel flow, width and signed edge match the rendered ribbon", () => {
  const river = water({river: true, tide: .7});
  const {edge, radius} = river.rasterChannels(-15, -15, 15, 15, 2);
  const sample = {};
  for (let i = 0; i < edge.length; i++) {
    const x = i % 15 * 2 - 14, y = Math.floor(i / 15) * 2 - 14;
    river.sampleSurface(x, y, sample);
    assert.ok(Math.abs(sample.edge - edge[i]) < 1e-5);
    assert.ok(Math.abs(sample.radius - radius[i]) < 1e-5);
    assert.equal(sample.dx, 1);
    assert.equal(sample.dy, 0);
    assert.equal(sample.tidal, .7);
    assert.equal(river.waterDistance(x, y), sample.edge);
  }
});

test("river mouths round into both lake and sea, while the sea stays outside bridge geometry", () => {
  for (const basin of ["lake", "coast"]) {
    const reach = water({river: true, [basin]: x => -x});
    const y = -reach.channelDistance(0, 0) + .5;
    const sample = reach.sampleSurface(-.5, y, {});
    assert.ok(sample.river > 0 && Math.min(sample.lake, sample.sea) > 0);
    assert.ok(sample.edge < 0);
    assert.equal(sample.edge, reach.waterDistance(-.5, y));
    assert.equal(reach.sampleSurface(100, 0, sample).channel, false);
    assert.equal(sample.radius, 0);
    assert.equal(sample.dx, 0);
    assert.equal(sample.fresh, basin === "lake");
    assert.equal(reach.distance(100, 0) < 0, basin === "lake");
  }
});

test("footprints and road endpoints observe wet cell corners and coastal clearance", () => {
  const terrain = {coast: [0], lakeDistance: [0], streamDistance: [0]};
  const roads = {occupies: () => false};
  const check = options => makePlacementObstacles(terrain, water(options), roads)(0, 0, 0);
  assert.equal(check({}), "");
  assert.match(check({lake: x => 4 - x}), /standing water/);
  assert.match(check({coast: y => 7 - y}), /coastal/);
  assert.match(check({river: true}), /river/);
  const manager = new RoadManager();
  manager.configure({existing: [], waterways: water({coast: x => 2 + x}), landAt: () => true, obstacle: () => ""});
  assert.match(manager.startReason([0, 0]), /dry ground/);
  assert.equal(manager.startReason([1, 0]), "");
});

test("a road can bridge a river but cannot use its mouth to span coastal water", () => {
  for (const open of [false, true]) {
    const coast = (x, y) => open ? Math.abs(y) - 10 : 500;
    const waterways = water({river: true, coast});
    const landAt = (x, y) => coast(x, y) >= 0;
    const layer = makeRoadPainter([], waterways, landAt);
    const manager = new RoadManager();
    manager.configure({existing: [], waterways, landAt, prepare: layer.prepare, obstacle: () => ""});
    const road = manager.plan([unproject(0, -70), unproject(0, 70)], Road.GRAVEL, false);
    if (open) assert.match(road.reason, /coastal water/);
    else {
      assert.equal(road.reason, "");
      assert.equal(road.prepared.bridges.length, 1);
      layer.add(road.prepared);
      assert.equal(layer.bridgeAt(0, 0), true);
      layer.remove(road.prepared);
      assert.equal(layer.bridgeAt(0, 0), false);
    }
  }
});

test("a painted deck without a connected ramp cannot open a wet inlet", () => {
  const buildings = Object.assign(new EventTarget(), {buildingAt: () => null});
  const paths = makeFootpaths(buildings, new EventTarget(), {bridgeAt: () => true},
    water({coast: x => Math.abs(x - 8) - 4}), () => true);
  assert.deepEqual(paths([0, 0], [.5, 0]), []);
});

test("pedestrians cross a river only along a built bridge and its ramps", () => {
  const buildings = Object.assign(new EventTarget(), {buildingAt: () => null});
  // Stay within this finite test reach so walkers cannot go around its ends.
  const waterways = water({river:true}), landAt = x => Math.abs(x)<36;
  const roads = makeRoadPainter([], waterways, landAt);
  const manager = new RoadManager();
  manager.configure({existing:[],waterways,landAt,prepare:roads.prepare,obstacle:()=>""});
  const paths = makeFootpaths(buildings,manager,roads,waterways,landAt);
  const banks = [unproject(0,-70),unproject(0,70)];
  assert.deepEqual(paths(...banks),[]);
  const crossing = manager.place(banks,Road.GRAVEL,false);
  assert.equal(crossing.reason,"");
  const route = paths(...banks);
  assert.ok(route.some(([x,y])=>waterways.waterDistance(x,y)<0));
  assert.ok(route.every(([x])=>x===0), "cross on the bridge centreline");
  assert.deepEqual(paths(banks[1],banks[0]),[...route].reverse());
  for(const section of crossing.road.sectionList)manager.demolish(section);
  assert.deepEqual(paths(...banks),[]);
});

test("a finished quay is a walkway across water, but not while it is being built", () => {
  const quay = {type: "timber-quay", u0: 0, v0: 0, u1: 1, v1: 1, construction: {}};
  const buildings = Object.assign(new EventTarget(), {buildingAt: (u, v) => u >= 0 && u < 1 && v >= 0 && v < 1 ? quay : null});
  const paths = makeFootpaths(buildings, new EventTarget(), {bridgeAt: () => false},
    water({coast: x => Math.abs(x - 8) - 4}), () => true);
  assert.deepEqual(paths([0, 0], [.5, 0]), []);
  quay.construction = null;
  buildings.dispatchEvent(new CustomEvent("completed", {detail: quay}));
  assert.ok(paths([0, 0], [.5, 0]).length > 0);
});

test("flow follows channels, reverses with tides and stays clear of bridge decks", () => {
  const bounds = [-50, -26, 50, 26], bridge = x => Math.abs(x) < 4;
  const river = water({river: true});
  const points = collectWaterMotion(bounds, river, bridge);
  assert.ok(points.length > 0);
  for (const p of points) {
    assert.ok(p.vx > 0 && p.vy === 0);
    assert.ok(Math.abs(p.x) - p.vx * .5 - p.length >= 4);
    assert.ok(river.waterDistance(p.x, p.y) < 0);
  }
  const phase = {phase: .5, tide: 1, speed: .1};
  const turn = Math.PI / .18;
  assert.ok(waterPhase(turn + .1, phase) < waterPhase(turn, phase));
  phase.tide = 0;
  assert.ok(waterPhase(turn + .1, phase) > waterPhase(turn, phase));
});

test("lakes have gentler motion than exposed seas and rain produces impact rings", () => {
  const collect = options => collectWaterMotion([0, 0, 60, 60], water(options), () => false);
  const lake = collect({lake: () => -50}), sea = collect({coast: () => -50});
  assert.ok(lake.length > 0 && lake.length === sea.length);
  assert.ok(lake.every((point, i) => point.speed < sea[i].speed && point.length < sea[i].length));
  let rings = 0;
  const context = {beginPath() {}, moveTo() {}, quadraticCurveTo() {}, stroke() {}, ellipse() { rings++; }};
  drawWaterMotion(context, lake, 1, {type: "snow", strength: 1});
  assert.equal(rings, 0);
  drawWaterMotion(context, lake, 1, {type: "storm", strength: 1});
  assert.ok(rings > 0);
  assert.equal(context.globalAlpha, 1);
});

test("zooming out thins the ripple grid without moving the remaining crests", () => {
  const sea = water({coast: () => -100});
  const collect = extent => collectWaterMotion([0, 0, extent, extent], sea, () => false);
  const close = collect(100), wide = collect(400);
  const shared = wide.filter(({x, y}) => x >= 0 && y >= 0 && x < 100 && y < 100);
  assert.ok(shared.length > 0 && shared.length < close.length);
  for (const point of shared) {
    assert.deepEqual(close.find(({x, y}) => x === point.x && y === point.y), point);
  }
});

test("a harbour survey follows the visible shoreline within a coarse ocean tile", () => {
  const terrain = {index: () => 0, land: [0], channel: [0], estuary: [0]};
  const coast = x => -x;
  const probe = makeWaterProbe(terrain, water({coast}));
  assert.equal(probe(...unproject(-2, 0)), DEPTH.LAND);
  assert.equal(probe(...unproject(2, 0)), DEPTH.SHALLOW);
  assert.equal(probe(...unproject(30, 0)), DEPTH.MEDIUM);
  assert.equal(probe(...unproject(80, 0)), DEPTH.DEEP);
  const tidal = makeWaterProbe(terrain, water({coast, tide: .9}));
  assert.equal(tidal(...unproject(80, 0)), DEPTH.MEDIUM);
  const lake = makeWaterProbe(terrain, water({lake: coast}));
  assert.equal(lake(...unproject(80, 0)), DEPTH.SHALLOW);
});

test("quay previews allow wet cells while still blocking roads on the water", () => {
  const terrain = {index: () => 0, land: [0], channel: [0], estuary: [0]};
  const manager = new BuildingManager(terrain, {fields: []});
  manager.setWaterProbe((u, v) => v < 10 ? DEPTH.LAND : DEPTH.SHALLOW);
  manager.setObstacles(() => "That area reaches coastal water.");
  assert.equal(manager.cellReason("timber-quay", 5, 10), "");
  assert.match(manager.cellReason("hovel-2x2", 5, 10), /dry land/);
  assert.equal(manager.validate("timber-quay", 5, 10).reason, "");
  assert.equal(manager.validate("timber-quay", 5, 9.875).reason, "");
  manager.setObstacles((u, v) => v >= 10 ? "Leave roads and tracks clear." : "");
  assert.match(manager.cellReason("timber-quay", 5, 10), /roads/);
  assert.match(manager.validate("timber-quay", 5, 10).reason, /roads/);
});

test("current accelerates through constrictions and slows in the shallows", () => {
  const river = water({river:true});
  function current(depth, contraction) {
    const stream = {...river, sampleSurface(x, y, out) {
      river.sampleSurface(x, y, out);
      out.edge = -depth * out.radius;
      out.contraction = contraction;
    }};
    return collectWaterMotion([-20, -3, 20, 3], stream, () => false);
  }
  const speed = p => Math.hypot(p.vx,p.vy) * p.speed;
  const centre = current(1, 1);
  const bank = current(.15, 1);
  const narrow = current(1, 1.3);
  assert.ok(centre.length && bank.length && narrow.length);
  assert.ok(Math.max(...bank.map(speed)) < Math.min(...centre.map(speed)));
  assert.ok(Math.max(...centre.map(speed)) < Math.min(...narrow.map(speed)));
});
