import test from "node:test";
import assert from "node:assert/strict";
import { Villagers, SETTLER_GRACE_DAYS } from "../src/systems/Villagers.js";
import { DAYS_PER_MONTH } from "../src/systems/Calendar.js";

const manager = () => Object.assign(new EventTarget(), {buildings: [], projects: new Set(), tick: 0, fieldManager: {}, advance() {}});

test("founding settlers have a year's food and nobody starves in the first year", () => {
  const village = new Villagers(manager(), []).found("Test", {u0: 10, v0: 10, u1: 10.5, v1: 10.5});
  assert.equal(village.food, 8 * SETTLER_GRACE_DAYS);
  // Through the last day of the year (homeless settlers may leave once it ends).
  for (let d = 0; d < SETTLER_GRACE_DAYS - 1; d++) village.nextDay();
  assert.equal(village.residents.length, 8);
  assert.ok(village.residents.every(p => p.hunger === 0), "provisions last the whole first year");
});

test("if provisions run out early, foraging keeps settlers alive until the year ends", () => {
  const village = new Villagers(manager(), []).found("Lean", {u0: 10, v0: 10, u1: 10.5, v1: 10.5});
  village.portions = 8 * DAYS_PER_MONTH;
  for (let d = 0; d < SETTLER_GRACE_DAYS - 1; d++) village.nextDay();
  assert.equal(village.records.filter(p => p.status === "Died of starvation").length, 0);
  assert.ok(village.residents.every(p => p.hunger > 0 && p.hunger < 21));
  // With the year over and no food at all, hunger becomes deadly again.
  for (let d = 0; d < 30; d++) village.nextDay();
  assert.ok(village.records.some(p => p.status === "Died of starvation" || p.status === "Moved away"));
});
