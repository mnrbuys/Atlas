import test from "node:test";
import assert from "node:assert/strict";
import { DEPTH, assessWaterfront, harbourSummary, harbourTier, vesselsFor, isHarbourStructure } from "../src/systems/harbour.js";
import { PLACEMENT_CELL_SIZE as C } from "../src/world/grid.js";

// A straight bank: land where v < bank, then shallow, medium and deep bands.
const shore = (bank = 10) => (u, v) => v < bank ? DEPTH.LAND : v < bank + .5 ? DEPTH.SHALLOW : v < bank + 1 ? DEPTH.MEDIUM : DEPTH.DEEP;
const rect = (u, v, w, h) => ({u0: u, v0: v, u1: u + w * C, v1: v + h * C});
const cells = r => {
  const out = [];
  for (let v = r.v0; v < r.v1 - 1e-9; v += C) for (let u = r.u0; u < r.u1 - 1e-9; u += C) out.push([u, v]);
  return out;
};
const assess = (type, r, probe, adjoins) => assessWaterfront(type, r, cells(r), probe, adjoins);

test("a wharf straddling the bank faces the water and records berths", () => {
  const r = rect(5, 10 - 2 * C, 4, 4);
  const result = assess("timber-wharf", r, shore());
  assert.equal(result.reason, "");
  assert.equal(result.landEdge, 0);
  assert.equal(result.waterEdge, 2);
  assert.equal(result.berths.length, 1);
  assert.equal(result.berths[0].edge, 2);
  assert.match(result.status, /berth/);
});

test("the water side follows the bank whichever way it runs", () => {
  // Bank along u instead: land where u < 10.
  const probe = (u, v) => shore()(v, u);
  const r = rect(10 - 2 * C, 5, 4, 4);
  const result = assess("timber-wharf", r, probe);
  assert.equal(result.reason, "");
  assert.equal(result.landEdge, 3);
  assert.equal(result.waterEdge, 1);
});

test("dry-land and open-water sites are refused unless joined to the harbour", () => {
  assert.match(assess("timber-wharf", rect(5, 5, 4, 4), shore()).reason, /over navigable water/);
  const offshore = rect(5, 10.25, 4, 4);
  assert.match(assess("timber-wharf", offshore, shore()).reason, /bank or join/);
  assert.equal(assess("timber-wharf", offshore, shore(), true).reason, "");
});

test("jetties offer berths along both flanks; quays need deeper water", () => {
  const jetty = assess("wooden-jetty", rect(5, 10 - C, 2, 6), shore());
  assert.equal(jetty.reason, "");
  assert.deepEqual(jetty.berths.map(b => b.edge).sort(), [1, 2, 3]);
  // A quay right at the bank only has shallow water alongside.
  assert.match(assess("stone-quay", rect(5, 10 - 2 * C, 4, 4), shore()).reason, /shallow/);
  assert.equal(assess("stone-quay", rect(5, 10.5 - 2 * C, 4, 4), shore(), true).reason, "");
});

test("marsh cells and blocked water sides are refused", () => {
  const marsh = (u, v) => (u > 5.15 && u < 5.25 ? DEPTH.UNUSABLE : shore()(u, v));
  assert.match(assess("timber-wharf", rect(5, 10 - 2 * C, 4, 4), marsh).reason, /Marsh/);
  // A narrow creek: water only in a thin strip, land again beyond it.
  const creek = (u, v) => (v >= 10 && v < 10 + 3 * C ? DEPTH.SHALLOW : DEPTH.LAND);
  assert.match(assess("timber-wharf", rect(5, 10 - C, 4, 4), creek).reason, /water side is blocked|Too much/);
});

test("vessel classes respect draft and structure type", () => {
  assert.deepEqual(vesselsFor("landing-stage", DEPTH.DEEP), ["river-boat"]);
  assert.deepEqual(vesselsFor("timber-wharf", DEPTH.MEDIUM), ["river-boat", "coastal-trader"]);
  assert.deepEqual(vesselsFor("stone-quay", DEPTH.DEEP), ["river-boat", "coastal-trader", "merchant-ship"]);
  assert.ok(isHarbourStructure("wooden-jetty") && !isHarbourStructure("fishery"));
});

test("harbour tiers come from finished infrastructure only", () => {
  const stage = {type: "landing-stage", berths: [{}]};
  assert.equal(harbourTier(harbourSummary([])).tier, 0);
  assert.equal(harbourTier(harbourSummary([{...stage, construction: {}}])).tier, 0);
  const tier1 = harbourTier(harbourSummary([stage]));
  assert.equal(tier1.tier, 1);
  assert.ok(tier1.missing.includes("Harbourmaster's house"));
  const town = [stage, {type: "timber-wharf"}, {type: "harbourmasters-house"}, {type: "dockside-warehouse"}];
  assert.equal(harbourTier(harbourSummary(town, {road: true})).tier, 2);
  assert.equal(harbourTier(harbourSummary(town)).tier, 1);
});

test("diagonal (45°) wharves pick the edge that faces the water", () => {
  // Same construction as buildingFootprint(..., diagonal = true) for a 4 × 4 site.
  const a = 3 * C, b = 3 * C, u = 5, v = 10 - 3 * C;
  const poly = [[u, v + a], [u + a, v], [u + a + b, v + b], [u + b, v + a + b]];
  const r = {u0: u, v0: v, u1: u + a + b, v1: v + a + b, poly};
  // Land where u + v < 15.3: the bank runs along the diagonal.
  const probe = (x, y) => x + y < 15.3 ? DEPTH.LAND : DEPTH.SHALLOW;
  const inside = [];
  for (let y = r.v0; y < r.v1; y += C) for (let x = r.u0; x < r.u1; x += C) {
    const [cx, cy] = [x + C / 2, y + C / 2];
    const s = (cx - poly[0][0]) - (cy - poly[0][1]), t = (cx - poly[0][0]) + (cy - poly[0][1]);
    if (s > 0 && s < 2 * a && t > 0 && t < 2 * b) inside.push([x, y]);
  }
  const result = assessWaterfront("timber-wharf", r, inside, probe);
  assert.equal(result.reason, "");
  assert.equal(result.landEdge, 0);
  assert.equal(result.waterEdge, 2);
});
