import test from "node:test";
import assert from "node:assert/strict";
import { supplyWorkshops } from "../src/systems/Haulage.js";

const defs = {
  "small-storehouse":{role:"Storage",capacity:30},
  storehouse:{role:"Storage",capacity:120},
  granary:{role:"Storage",capacity:60},
  "sawyer-yard":{recipe:{inputs:{Logs:2},outputs:{Planks:3}},capacity:20},
  "joiners-workshop":{recipe:{inputs:{Planks:2},outputs:{"Wooden Furniture":1}},capacity:20},
};
const site = (type, output = {}, workers = 0) => ({
  type, inventory:{input:{},output}, workers:Array.from({length:workers}, () => ({})),
});
function simulate(sites) {
  const village = {sites, workers:building => building.workers};
  const path = () => [[0,0],[1,1]];
  path.revision = 0;
  return (days = 1) => supplyWorkshops({villages:[village]}, path, 0, days, defs);
}

test("both storehouse sizes collect real producer stock that workshops can use", () => {
  for (const type of ["small-storehouse", "storehouse"]) {
    const store = site(type, {}, 1), sawyer = site("sawyer-yard", {Planks:4});
    const sites = [store, sawyer], tick = simulate(sites);
    tick();
    assert.deepEqual(store.inventory, {input:{},output:{Planks:4}});
    assert.equal(sawyer.inventory.output.Planks, 0);
    const joiner = site("joiners-workshop", {}, 1);
    sites.push(joiner);
    tick();
    assert.equal(joiner.inventory.input.Planks, 4);
    assert.equal(store.inventory.output.Planks, 0);
  }
});

test("storehouse respects capacity and does not raid other stores or granaries", () => {
  const store = site("small-storehouse", {Stone:29}, 1);
  const other = site("storehouse", {Planks:10});
  const granary = site("granary", {"Wheat Grain":10});
  const sawyer = site("sawyer-yard", {Planks:8});
  const tick = simulate([store, other, granary, sawyer]);
  tick();
  tick();
  assert.deepEqual(store.inventory.output, {Stone:29,Planks:1});
  assert.equal(sawyer.inventory.output.Planks, 7);
  delete store.inventory.output.Stone;
  sawyer.inventory.output.Planks = 0;
  tick();
  assert.deepEqual(store.inventory.output, {Planks:1});
  assert.equal(other.inventory.output.Planks, 10);
  assert.equal(granary.inventory.output["Wheat Grain"], 10);
});

test("interrupted pickup leaves goods at the producer", () => {
  const store = site("storehouse", {}, 1), sawyer = site("sawyer-yard", {Planks:6});
  const sites = [store, sawyer], tick = simulate(sites);
  tick(.3);
  assert.equal(store.workers[0].farmTask.load, 6);
  assert.equal(sawyer.inventory.output.Planks, 6);
  sites.pop();
  tick();
  assert.equal(store.workers[0].farmTask, null);
  assert.deepEqual(store.inventory.output, {});
  assert.equal(sawyer.inventory.output.Planks, 6);
});
