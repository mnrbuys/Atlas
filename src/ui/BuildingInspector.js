import { constructionStages, waitingReason, WORKSHOP } from "../systems/Construction.js";
import { fullName, centre } from "../systems/Villagers.js";
import { isResting } from "../systems/FarmWork.js";
import { gardenStatus, isHouse } from "../systems/Gardens.js";
import { PLACEMENT_CELLS_PER_TILE } from "../world/grid.js";
import { BUILD_CATEGORIES, BUILDINGS, constructionPhase, productionStatus } from "../systems/BuildingManager.js";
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
// The tavern keeps ale in its cellar and serves adults every other day.
function tavernStatus(site, village) {
  if (!site.workRate) return "Closed · Assign an innkeeper to open the tavern.";
  const ale = Math.floor(site.inventory.input.Ale ?? 0);
  if (!ale && !village?.aleServings) return "Out of ale · The innkeeper fetches it from a brew house or store.";
  return "Open · Serving ale · " + ale + " in the cellar" + (village?.aleServings ? " · " + village.aleServings + " servings left in the barrel" : "");
}

// `options.garden(house)` starts laying out a garden plot against a house.
// Without it, the request goes out as an "atlas:plant-garden" window event.
export function createBuildingInspector(panel, manager, options = {}) {
  const el = name => panel.querySelector("#building-" + name);
  let selected = null;
  let previous = "";
  const productionButton = el("stock");
  productionButton.textContent = "Pause production";
  productionButton.removeAttribute("title");
  const canopySelect = el("canopy-style");
  for (const [value, label] of Object.entries(STALL_CANOPIES)) canopySelect.add(new Option(label,value));
  canopySelect.addEventListener("change", () => {
    if (manager.setStallCanopy(selected, canopySelect.value)) update();
  });
  const population = manager.fieldManager.population;
  // Houses: draw a garden plot, or jump to the one they already have.
  const gardenButton = document.createElement("button");
  gardenButton.type = "button";
  gardenButton.id = "building-garden";
  gardenButton.className = el("stock").className;
  gardenButton.hidden = true;
  el("demolish").before(gardenButton);
  gardenButton.addEventListener("click", () => {
    if (!selected) return;
    const plot = selected.garden;
    if (plot && manager.fieldManager.fields.includes(plot)) {
      manager.select(null);
      manager.fieldManager.select(plot);
    } else if (options.garden) options.garden(selected);
    else window.dispatchEvent(new CustomEvent("atlas:plant-garden", {detail: selected}));
  });
  function syncGardenButton() {
    const home = isHouse(selected);
    gardenButton.hidden = !home;
    if (home) gardenButton.textContent = selected.garden ? "Show garden" : "Draw plot";
  }

  function updateConstruction() {
    const job = selected.construction;
    const percent = Math.floor(selected.completion);
    let heading = "Construction complete", detail = "";
    if (job) {
      const stage = constructionPhase(selected);
      const stages = constructionStages(selected.type);
      heading = stage+" / 3 · "+stages[stage-1];
      detail = job.crew.size ? [...job.crew].map(t=>fullName(t.worker)+" · "+(t.action ?? "On the way")).join("\n")
        : waitingReason(population,selected);
    } else if (selected.type === WORKSHOP) {
      const village = population.forSite(selected);
      const sites = [...manager.projects].filter(b=>population.near(...centre(b))===village);
      const working = village.workers(selected).filter(p=>p.buildTask).length;
      detail = !selected.workerCount ? "Assign an adult to build nearby projects."
        : !sites.length ? "Builders ready · No nearby projects."
        : working+" of "+selected.workerCount+" dispatched · "+sites.length+" unfinished";
    }
    const key = [selected.id,percent,heading,detail].join("/");
    if (previous === key) return;
    previous = key;
    el("phase").textContent = heading;
    el("percent").textContent = percent+"%";
    el("progress").value = percent;
    el("crew").textContent = detail;
    el("crew").hidden = !detail;
  }
  function update() {
    if (!selected || selected.npcTown) return;
    if (selected.construction || selected.type === WORKSHOP) {
      updateConstruction();
      return;
    }
    if (selected.type === "market-stall") {
      const canopy = Object.hasOwn(STALL_CANOPIES, selected.stallCanopy) ? selected.stallCanopy : DEFAULT_STALL_CANOPY;
      if (canopySelect.value !== canopy) canopySelect.value = canopy;
      productionButton.hidden = true;
      return;
    }
    const {recipe, capacity, stocks} = BUILDINGS[selected.type];
    const farm = BUILDINGS[selected.type].role === "Agriculture";
    const barn = selected.type === "barn";
    const tavern = selected.type === "tavern";
    const grain = selected.type === "granary" || selected.type === "small-granary";
    const home = isHouse(selected);
    const plots = farm && manager.fieldManager.fields.filter(f=>f.farmhouse===selected);
    const garden = home && selected.garden ? "Garden · " + gardenStatus(selected.garden, manager.fieldManager.tick, population).text : "";
    const sources = recipe?.stockBacked ? manager.productionSources(selected) : undefined;
    const state = farm ? [plots.map(f=>f.name+" · "+(isResting(f) ? "Fallow" : f.stage)).join(" / ") || "Designate a nearby field to start farming.", garden].filter(Boolean).join(" · ")
      : barn ? "Herdsmen carry grain from the granary to the pastures, then bring surplus livestock back as carcasses and hides."
      : tavern ? tavernStatus(selected, population?.forSite(selected))
      : grain ? "Farmers deliver harvested crops here."
      : home ? garden || "No garden yet. Use Draw plot to lay one out beside the house and grow Vegetables." : productionStatus(selected, sources);
    const {input, output} = selected.inventory;
    const key = JSON.stringify([selected.id, input, output, state, selected.workRate, !!selected.garden, !!selected.productionPaused]);
    if (previous === key) return;
    previous = key;
    syncGardenButton();
    // A house only shows its store once it has a garden or something in it.
    if (home && !farm && !BUILDINGS[selected.type].seats) el("production").hidden = !Object.keys(output).length && !selected.garden;
    el("buffers").hidden = farm || (home && !Object.keys(output).length);
    el("input").closest("section").hidden = grain || home || barn;
    el("output").closest("section").hidden = tavern;
    el("output-label").textContent = grain ? "Stored crops" : home ? "Household stores" : "Outputs";
    el("production-title").textContent = farm ? "Assigned fields" : barn ? "Husbandry" : tavern ? "Ale cellar" : grain ? "Storage" : home ? "Household" : "Production";
    el("recipe").hidden = farm || grain || home || tavern;
    el("state").textContent = recipe && selected.workRate && !selected.productionPaused ? state + " · " + selected.workRate + "× output rate" : state;
    el("input-capacity").textContent = used(input) + " / " + capacity;
    el("output-capacity").textContent = home && !capacity ? String(used(output)) : used(output) + " / " + capacity;
    renderBuffer(el("input"), input, recipe?.inputs ?? stocks ?? {});
    renderBuffer(el("output"), output, barn ? {Carcasses:1, Hides:1} : recipe?.outputs ?? {});
    productionButton.hidden = !recipe;
    productionButton.textContent = selected.productionPaused ? "Resume production" : "Pause production";
  }

  const close = () => manager.select(null);
  const confirm = el("confirm");
  el("close").addEventListener("click", close);
  el("demolish").addEventListener("click", () => { confirm.hidden = false; el("keep").focus(); });
  el("keep").addEventListener("click", () => { confirm.hidden = true; el("demolish").focus(); });
  el("remove").addEventListener("click", () => {
    if (selected) manager.demolish(selected);
  });
  productionButton.addEventListener("click", () => {
    if (selected && manager.setProductionPaused(selected, !selected.productionPaused)) update();
  });
  window.addEventListener("keydown", event => { if (event.key === "Escape" && selected) close(); });

  function syncSelection() {
    selected = manager.selected;
    confirm.hidden = true;
    panel.hidden = !selected;
    const building = !!selected?.construction;
    const workshop = !selected?.npcTown && selected?.type === WORKSHOP;
    el("construction").hidden = !building && !workshop;
    productionButton.hidden = true;
    const stall = !selected?.npcTown && !building && selected?.type === "market-stall";
    el("canopy").hidden = !stall;
    el("production").hidden = !!selected?.npcTown || building || workshop || stall || !!BUILDINGS[selected?.type]?.seats || (!!BUILDINGS[selected?.type]?.beds && !Object.keys(selected.inventory.output).length && !selected.garden);
    syncGardenButton();
    if (!selected) return;
    const {name, role, recipe, category} = BUILDINGS[selected.type];
    el("title").textContent = selected.npcTown ? name : name + " #" + selected.id;
    el("category").textContent = BUILD_CATEGORIES.find(entry => entry.id === category).name + " · " + role;
    el("terrain").textContent = selected.npcTown ? "NPC town · "+selected.npcTown : selected.terrainStatus + (!building && !workshop ? " · 100% complete" : "");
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
  }
  manager.addEventListener("selection",syncSelection);
  manager.addEventListener("completed",({detail})=>{ if (detail === selected) syncSelection(); });

  return {update};
}
