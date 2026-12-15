import test from "node:test";
import assert from "node:assert/strict";
import { DEPTH, QUAY, JETTY, assessJetty, assessQuay, harbourLayout, isHarbourStructure, quayBerths } from "../src/systems/harbour.js";
import { BuildingManager, BUILDINGS, entranceEdge, productionStatus } from "../src/systems/BuildingManager.js";
import { PLACEMENT_CELL_SIZE as C } from "../src/world/grid.js";

// Land where v < 10, then shallow, medium and deep bands.
const shore = (u, v) => v < 10 ? DEPTH.LAND : v < 10.5 ? DEPTH.SHALLOW : v < 11 ? DEPTH.MEDIUM : DEPTH.DEEP;
const cell = (i, j, type = QUAY) => ({type, u0: i * C, v0: j * C, u1: (i + 1) * C, v1: (j + 1) * C});
const J = 80; // first water row: v = 10 is cell row 80

test("only the quay and jetty remain in the harbour catalogue", () => {
  const harbour = Object.values(BUILDINGS).filter(b => b.category === "harbour").map(b => [b.id, b.width, b.height]);
  assert.deepEqual(harbour, [[QUAY, 1, 1], [JETTY, 2, 4]]);
  for (const gone of ["landing-stage", "timber-wharf", "stone-quay"]) assert.ok(!BUILDINGS[gone] && !isHarbourStructure(gone));
});

test("a quay stands on dry ground or water, but not on marsh", () => {
  assert.equal(assessQuay(cell(10, J - 1), shore).reason, "");
  assert.equal(assessQuay(cell(10, J - 1), shore).wet, false);
  assert.equal(assessQuay(cell(10, J + 2), shore).wet, true);
  assert.match(assessQuay(cell(10, J), () => DEPTH.UNUSABLE).reason, /Marsh/);
});

test("three quays in a line beside open water make one berth; two do not", () => {
  const two = [cell(10, J - 1), cell(11, J - 1)];
  assert.equal(quayBerths(two, shore).length, 0);
  const three = [...two, cell(12, J - 1)];
  const berths = quayBerths(three, shore);
  assert.equal(berths.length, 1);
  assert.equal(berths[0].edge, 2);
  assert.deepEqual(berths[0].out, [0, 1]);
  assert.equal(berths[0].length, 3);
  // Six in a line make two berths; a seventh is a spare.
  const seven = Array.from({length: 7}, (_, n) => cell(10 + n, J - 1));
  assert.equal(quayBerths(seven, shore).length, 2);
});

test("a quay pier with water on both sides gets a berth on each side", () => {
  const pier = [0, 1, 2].map(n => cell(10, J + n));
  const berths = quayBerths(pier, shore);
  assert.deepEqual(berths.map(b => b.edge).sort(), [1, 3]);
  // Bend the line: no straight run of three, no berth.
  assert.equal(quayBerths([cell(10, J), cell(10, J + 1), cell(11, J + 1)], shore).length, 0);
});

test("neighbouring quays join into one deck and inner rows lose their berth", () => {
  const block = [];
  for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) block.push(cell(10 + i, J + j));
  const {joins, berths} = harbourLayout(block, shore);
  // Middle of the front row joins east, west and the row behind (edges 1, 2, 3).
  assert.equal(joins.get(block[1]), 0b1110);
  assert.equal(joins.get(block[0]), 0b0110);
  // Only the outer side of the two-deep block faces water: one berth on the far row.
  assert.deepEqual(berths.map(b => b.edge), [2]);
});

test("a jetty runs out from the bank with a berth along each long side", () => {
  const jetty = {type: JETTY, u0: 10 * C, v0: (J - 1) * C, u1: 12 * C, v1: (J + 3) * C};
  const result = assessJetty(jetty, shore);
  assert.equal(result.reason, "");
  assert.equal(result.landEdge, 0);
  assert.equal(result.waterEdge, 2);
  assert.deepEqual(result.berths.map(b => b.edge).sort(), [1, 3]);
  // Turned along u: bank to the west (u < 10).
  const west = (u, v) => shore(v, u);
  const turned = {type: JETTY, u0: (J - 1) * C, v0: 10 * C, u1: (J + 3) * C, v1: 12 * C};
  const side = assessJetty(turned, west);
  assert.equal(side.waterEdge, 1);
  assert.deepEqual(side.berths.map(b => b.edge).sort(), [0, 2]);
});

test("a jetty must touch the bank or a quay and face open water", () => {
  const offshore = {type: JETTY, u0: 10 * C, v0: (J + 4) * C, u1: 12 * C, v1: (J + 8) * C};
  assert.match(assessJetty(offshore, shore).reason, /bank or a quay/);
  const quays = [cell(10, J + 3), cell(11, J + 3)];
  assert.equal(assessJetty(offshore, shore, quays).reason, "");
  const inland = {type: JETTY, u0: 10 * C, v0: (J - 8) * C, u1: 12 * C, v1: (J - 4) * C};
  assert.match(assessJetty(inland, shore).reason, /over the water/);
});

test("BuildingManager places quays, forms berths and updates them on demolition", () => {
  const terrain = {index: () => 0, land: [1], estuary: [0], channel: [0], biomeAt: () => 0};
  const manager = new BuildingManager(terrain, {fields: []});
  manager.buildings = [];
  manager.setWaterProbe(shore);
  manager.setObstacles(() => "That area reaches coastal water.");
  const placed = [10, 11, 12].map(i => manager.create(QUAY, i * C, (J - 1) * C));
  assert.ok(placed.every(Boolean));
  assert.equal(manager.berths.length, 1);
  assert.ok(placed.every(q => q.berths.length === 1));
  assert.equal(placed[1].joins, 0b1010);
  assert.match(productionStatus(placed[0]), /1 berth/);
  assert.equal(entranceEdge(placed[0]), 2);
  // Preview of a fourth quay reports no new berth; removing one breaks the berth.
  assert.equal(manager.validate(QUAY, 13 * C, (J - 1) * C).berths.length, 0);
  manager.demolish(placed[2]);
  assert.equal(manager.berths.length, 0);
  assert.equal(placed[1].joins, 0b1000);
  assert.match(manager.validate(QUAY, 12 * C, (J - 1) * C).status, /Completes 1 berth/);
  // Diagonal placements are refused; roads still block.
  assert.match(manager.validate(QUAY, 20 * C, (J - 1) * C, 0, true).reason, /square to the grid/);
  manager.setObstacles(() => "Leave roads and tracks clear.");
  assert.match(manager.validate(QUAY, 20 * C, (J - 1) * C).reason, /roads/);
});

test("a fishery's jetty row may stand in the water, but the rest must be on the bank", () => {
  const terrain = {index: () => 0, land: [1], estuary: [0], channel: [0], biomeAt: () => 0};
  const manager = new BuildingManager(terrain, {fields: []});
  manager.buildings = [];
  manager.setWaterProbe(shore);
  manager.setObstacles((u, v) => v >= 10 - C / 2 ? "That area reaches coastal water." : "");
  // 4 x 5 cells, last row (v = 10 .. 10 + C) out over the water.
  const placed = manager.validate("fishery", 5, 10 + C - 5 * C);
  assert.equal(placed.reason, "");
  assert.equal(placed.waterEdge, 2);
  // Two rows in the water is too far.
  assert.match(manager.validate("fishery", 5, 10 + 2 * C - 5 * C).reason, /Only the jetty row/);
  // Wet cells show as allowed in the placement grid; roads do not.
  assert.equal(manager.cellReason("fishery", 5, 10), "");
  manager.setObstacles(() => "Leave roads and tracks clear.");
  assert.match(manager.validate("fishery", 5, 10 + C - 5 * C).reason, /roads/);
});
