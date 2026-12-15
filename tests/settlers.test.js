import test from "node:test";
import assert from "node:assert/strict";
import { Villagers, SETTLER_PROVISION_DAYS } from "../src/systems/Villagers.js";
import { BuildingManager } from "../src/systems/BuildingManager.js";
import { DAYS_PER_MONTH } from "../src/systems/Calendar.js";

const square = {u0: 10, v0: 10, u1: 10.5, v1: 10.5};
const terrain = {index: () => 0, land: [1], estuary: [0], channel: [0], lake: [0], biomeAt: () => 0};
function world() {
  const manager = new BuildingManager(terrain, {fields: []});
  manager.buildings = [];
  return {manager, population: new Villagers(manager, [])};
}

test("founding settlers bring three months of food and can starve without hunting or fishing", () => {
  const {population} = world();
  const village = population.found("Test", square);
  assert.equal(village.food, 8 * SETTLER_PROVISION_DAYS);
  for (let d = 0; d < SETTLER_PROVISION_DAYS - 1; d++) village.nextDay();
  assert.equal(village.residents.length, 8);
  for (let d = 0; d < DAYS_PER_MONTH; d++) village.nextDay();
  assert.ok(village.records.some(p => p.status === "Died of starvation"));
});

for (const [type, food] of [["hunters-lodge", "Game"], ["fishery", "Fish"]]) {
  test(`a staffed ${type} keeps the settlers fed once provisions run out`, () => {
    const {manager, population} = world();
    const village = population.found("Fed", square);
    if (type === "fishery") manager.setObstacles(() => "", () => ({kind: "river", distance: 0, edge: 2}));
    const site = manager.create(type, 11, 10);
    assert.ok(site, "site placed");
    assert.ok(village.sites.includes(site));
    assert.equal(village.workers(site).length, 2);
    population.advance(SETTLER_PROVISION_DAYS + 3 * DAYS_PER_MONTH);
    assert.equal(village.records.filter(p => p.status === "Died of starvation").length, 0);
    assert.ok(site.activeDays > 0, food + " produced");
  });
}
