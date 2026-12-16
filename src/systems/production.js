const total = buffer => Object.values(buffer).reduce((sum, value) => sum + value, 0);

export function advanceProduction(building, recipe, capacity, days) {
  const {workRate, inventory} = building;
  if (building.productionPaused || building.construction || building.npcTown || !(workRate > 0) || !(days > 0)) return;
  const {input, output} = inventory;
  const inputs = Object.entries(recipe.inputs), outputs = Object.entries(recipe.outputs);
  const batchSize = total(recipe.outputs);
  let work = days * workRate;
  while (work > 0 && total(output) + batchSize <= capacity) {
    // Use the existing manual-stock supply model, but stage only the missing
    // ingredients for the current batch. Preserve any stock from old saves.
    const missing = inputs.map(([item, amount]) => [item, Math.max(0, amount - (input[item] ?? 0))]);
    if (total(input) + missing.reduce((sum, [, amount]) => sum + amount, 0) > capacity) break;
    for (const [item, amount] of missing) if (amount) input[item] = (input[item] ?? 0) + amount;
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
