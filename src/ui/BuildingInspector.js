import { PLACEMENT_CELLS_PER_TILE } from "../world/grid.js";
import { BUILD_CATEGORIES, BUILDINGS, productionStatus } from "../systems/BuildingManager.js";
import { DEFAULT_STALL_CANOPY, STALL_CANOPIES } from "../world/market-stall.js";

export function setFarmhouseWorkerCount(building, count) {
  const capacity = BUILDINGS[building?.type]?.workerCapacity;
  if (!capacity || !Number.isInteger(count) || count < 0 || count > capacity) return false;
  building.workerCount = count;
  return true;
}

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
  const workerRow = document.createElement("div");
  workerRow.hidden = true;
  const workerLabel = document.createElement("label");
  const workerText = document.createTextNode("");
  const workerSelect = document.createElement("select");
  workerLabel.append(workerText, workerSelect);
  workerRow.append(workerLabel);
  el("coordinates").after(workerRow);
  workerSelect.addEventListener("change", () => {
    if (!selected || !manager.buildings.includes(selected)) return;
    if (setFarmhouseWorkerCount(selected, Number(workerSelect.value))) update();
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
    const state = productionStatus(selected);
    const {input, output} = selected.inventory;
    const key = JSON.stringify([selected.id, input, output, state, selected.workerCount]);
    if (previous === key) return;
    previous = key;
    if (BUILDINGS[selected.type].workerCapacity) workerSelect.value = String(selected.workerCount ?? 0);
    el("state").textContent = state;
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
    const workerCapacity = BUILDINGS[selected?.type]?.workerCapacity;
    workerRow.hidden = !workerCapacity;
    const stall = selected?.type === "market-stall";
    el("canopy").hidden = !stall;
    el("production").hidden = stall;
    if (!selected) return;
    if (workerCapacity) {
      workerText.textContent = `Workers assigned (max ${workerCapacity}) `;
      workerSelect.replaceChildren();
      for (let count = 0; count <= workerCapacity; count++) workerSelect.add(new Option(String(count), String(count)));
    }
    const {name, role, recipe, category} = BUILDINGS[selected.type];
    el("title").textContent = name;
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
