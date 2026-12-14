import { isResting } from "../systems/FarmWork.js";
import { PLACEMENT_CELLS_PER_TILE } from "../world/grid.js";
import { BUILD_CATEGORIES, BUILDINGS, productionStatus } from "../systems/BuildingManager.js";
import { DEFAULT_STALL_CANOPY, STALL_CANOPIES } from "../world/market-stall.js";

const describe = items => Object.entries(items).map(([name, count]) => name + (count === 1 ? "" : " × " + count)).join(" + ");
const used = buffer => Object.values(buffer).reduce((sum, amount) => sum + amount, 0);
function renderBuffer(list, buffer, expected) {
  const items = new Set([...Object.keys(expected), ...Object.keys(buffer)]);
  list.replaceChildren();
  if (!items.size) {
    const empty = document.createElement("li");
    empty.textContent = "Empty";
    list.append(empty);
  }
  for (const item of items) {
    const row = document.createElement("li");
    const name = document.createElement("span");
    const amount = document.createElement("strong");
    name.textContent = item;
    amount.textContent = buffer[item] ?? 0;
    row.append(name, amount);
    list.append(row);
  }
}

export function createBuildingInspector(panel, manager) {
  const el = name => panel.querySelector("#building-" + name);
  let selected = null;
  let previous = "";
  const canopySelect = el("canopy-style");
  for (const [value, label] of Object.entries(STALL_CANOPIES)) canopySelect.add(new Option(label,value));
  canopySelect.addEventListener("change", () => {
    if (manager.setStallCanopy(selected, canopySelect.value)) update();
  });
  function update() {
    if (!selected) return;
    if (selected.type === "market-stall") {
      const canopy = Object.hasOwn(STALL_CANOPIES, selected.stallCanopy) ? selected.stallCanopy : DEFAULT_STALL_CANOPY;
      if (canopySelect.value !== canopy) canopySelect.value = canopy;
      el("stock").hidden = true;
      return;
    }
    const {recipe, capacity} = BUILDINGS[selected.type];
    const farm = BUILDINGS[selected.type].role === "Agriculture";
    const grain = selected.type === "granary" || selected.type === "small-granary";
    const plots = farm && manager.fieldManager.fields.filter(f=>f.farmhouse===selected);
    const state = farm ? plots.map(f=>f.name+" · "+(isResting(f) ? "Fallow" : f.stage)).join(" / ") || "Designate a nearby field to start farming."
      : grain ? "Farmers deliver harvested crops here." : productionStatus(selected);
    const {input, output} = selected.inventory;
    const key = JSON.stringify([selected.id, input, output, state, selected.workRate]);
    if (previous === key) return;
    previous = key;
    el("buffers").hidden = farm;
    el("input").closest("section").hidden = grain;
    el("output-label").textContent = grain ? "Stored crops" : "Outputs";
    el("production-title").textContent = farm ? "Assigned fields" : grain ? "Storage" : "Production";
    el("recipe").hidden = farm || grain;
    el("state").textContent = recipe && selected.workRate ? state + " · " + selected.workRate + "× output rate" : state;
    el("input-capacity").textContent = used(input) + " / " + capacity;
    el("output-capacity").textContent = used(output) + " / " + capacity;
    renderBuffer(el("input"), input, recipe?.inputs ?? {});
    renderBuffer(el("output"), output, recipe?.outputs ?? {});
    el("stock").hidden = !recipe || !Object.keys(recipe.inputs).length;
    el("stock").disabled = used(input) + used(recipe?.inputs ?? {}) > capacity;
  }

  const close = () => manager.select(null);
  const confirm = el("confirm");
  el("close").addEventListener("click", close);
  el("demolish").addEventListener("click", () => { confirm.hidden = false; el("keep").focus(); });
  el("keep").addEventListener("click", () => { confirm.hidden = true; el("demolish").focus(); });
  el("remove").addEventListener("click", () => {
    if (selected) manager.demolish(selected);
  });
  el("stock").addEventListener("click", () => {
    if (selected && manager.stockBatch(selected)) update();
  });
  window.addEventListener("keydown", event => { if (event.key === "Escape" && selected) close(); });

  manager.addEventListener("selection", () => {
    selected = manager.selected;
    confirm.hidden = true;
    panel.hidden = !selected;
    const stall = selected?.type === "market-stall";
    el("canopy").hidden = !stall;
    el("production").hidden = stall || !!BUILDINGS[selected?.type]?.seats || (!!BUILDINGS[selected?.type]?.beds && !Object.keys(selected.inventory.output).length);
    if (!selected) return;
    const {name, role, recipe, category} = BUILDINGS[selected.type];
    el("title").textContent = name + " #" + selected.id;
    el("category").textContent = BUILD_CATEGORIES.find(entry => entry.id === category).name + " · " + role;
    el("terrain").textContent = selected.terrainStatus;
    const {u0, v0, u1, v1} = selected;
    const tileU = Math.floor(u0), tileV = Math.floor(v0);
    const cell = offset => offset * PLACEMENT_CELLS_PER_TILE + 1;
    el("coordinates").textContent = "Tile " + tileU + ", " + tileV
      + " · Cell " + cell(u0 - tileU) + ", " + cell(v0 - tileV)
      + " · " + (u1 - u0) * PLACEMENT_CELLS_PER_TILE + " × " + (v1 - v0) * PLACEMENT_CELLS_PER_TILE + " cells";
    el("recipe").textContent = recipe
      ? (describe(recipe.inputs) || "Local resources") + " → " + describe(recipe.outputs) + " · " + recipe.days + " days"
      : "No recipe assigned";
    previous = "";
    update();
  });

  return {update};
}
