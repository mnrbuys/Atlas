const total = buffer => Object.values(buffer).reduce((sum, value) => sum + value, 0);

// Move a whole set of missing ingredients or nothing. The caller supplies
// only completed buildings belonging to the same settlement.
export function takeProductionInputs(sources, missing) {
  const buffers = sources.map(site => site.inventory.output);
  if (missing.some(([item, amount]) => buffers.reduce((sum, b) => sum + (b[item] ?? 0), 0) < amount)) return false;
  for (const [item, amount] of missing) {
    let left = amount;
    for (const buffer of buffers) {
      if (!left) break;
      const take = Math.min(left, buffer[item] ?? 0);
      if (take) buffer[item] -= take;
      left -= take;
    }
  }
  return true;
}

// Nothing is conjured. Every ingredient must already sit in the input
// buffer (carried in by the building's workers, see Haulage.js) or, when no
// path network exists yet, be drawn from real stock in `sources`.
export function advanceProduction(building, recipe, capacity, days, sources = []) {
  const {workRate, inventory} = building;
  if (building.productionPaused || building.construction || building.npcTown || !(workRate > 0) || !(days > 0)) return;
  const {input, output} = inventory;
  const inputs = Object.entries(recipe.inputs), outputs = Object.entries(recipe.outputs);
  const batchSize = total(recipe.outputs);
  let work = days * workRate;
  while (work > 0 && total(output) + batchSize <= capacity) {
    const missing = inputs.map(([item, amount]) => [item, Math.max(0, amount - (input[item] ?? 0))]).filter(([, amount]) => amount > 0);
    if (total(input) + missing.reduce((sum, [, amount]) => sum + amount, 0) > capacity) break;
    if (missing.length && !takeProductionInputs(sources, missing)) break;
    for (const [item, amount] of missing) input[item] = (input[item] ?? 0) + amount;
    const needed = Math.max(0, recipe.days - building.progress);
    const spent = Math.min(work, needed);
    building.activeDays += spent / workRate;
    work -= spent;
    if (spent < needed) {
      building.progress += spent;
      break;
    }
    building.progress = 0;
    for (const [item, amount] of inputs) input[item] -= amount;
    for (const [item, amount] of outputs) output[item] = (output[item] ?? 0) + amount;
  }
}
