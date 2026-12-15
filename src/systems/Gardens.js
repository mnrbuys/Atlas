import { BUILDINGS } from "./BuildingManager.js";
import { DAYS_PER_MONTH, MONTHS_PER_YEAR } from "./Calendar.js";
import { PLACEMENT_CELL_SIZE as CELL } from "../world/grid.js";
import { fieldCells, fieldContains } from "./field-shape.js";

// House gardens: a fenced plot laid out against a dwelling, like a field or
// pasture but owned by the house. The household tends it in their spare
// time and it yields Vegetables into the house's own store, which the
// village eats like any other food.
export const GARDEN = "garden";
// Largest plot a household can lay out, in placement cells (64 per map
// tile). Any shape is allowed within the usual plot rules.
export const GARDEN_MAX_CELLS = 256;
const YEAR = DAYS_PER_MONTH * MONTHS_PER_YEAR;
// One person working full time can keep this many cells in good order.
const CELLS_PER_GARDENER = 16;
// Vegetables per cell per day at full care, during the harvest months.
// A well-kept 16-cell plot gives roughly seven loads over the summer.
const YIELD = .004;
// Most Vegetables a house will keep before the surplus is left to rot.
// Larger plots get a larger store.
export const GARDEN_STORE = 24;
export const gardenStore = cells => Math.max(GARDEN_STORE, Math.round(cells / 4));

export const isHouse = b => !!b && !b.npcTown && !b.construction && (BUILDINGS[b.type]?.beds ?? 0) > 0;

// Calendar month 1–12 for a tick, matching the crop calendar.
export function gardenMonth(tick) {
  return Math.floor((((tick % YEAR) + YEAR) % YEAR) / DAYS_PER_MONTH) + 1;
}
// Planting Mar–Apr, Growing May–Jun, Harvest Jul–Oct, Dormant Nov–Feb.
export function gardenPhase(tick) {
  const m = gardenMonth(tick);
  return m >= 3 && m <= 4 ? "Planting" : m <= 6 && m >= 5 ? "Growing" : m >= 7 && m <= 10 ? "Harvest" : "Dormant";
}

// Spare-time effort from the household: adults without a job give a full
// day, working adults their evenings and rest days, older children a little.
export function gardeners(house, population) {
  const people = population?.forSite(house)?.occupants(house) ?? [];
  let effort = 0;
  for (const p of people) {
    if (p.age < 7) continue;
    effort += p.age < 16 ? .25 : p.work || p.buildTask ? .35 : 1;
  }
  return {people, effort};
}

// Must touch the house along at least one cell edge.
export function attached(cells, house) {
  return cells.some(([u,v]) => [[-1,0],[1,0],[0,-1],[0,1]].some(([du,dv]) =>
    fieldContains(house, u+(du+.5)*CELL, v+(dv+.5)*CELL)));
}

export function gardenReason(shape, cells, house, fields, editing = null) {
  if (!isHouse(house)) return "Select a finished house to draw a plot.";
  if (fields.some(f => f !== editing && f.pastureType === GARDEN && f.house === house))
    return "This house already has a plot.";
  if (cells.length > GARDEN_MAX_CELLS) return `A plot can cover at most ${GARDEN_MAX_CELLS} cells (this one is ${cells.length}).`;
  if (!attached(cells, house)) return "The plot must be placed against the house.";
  return "";
}

// Daily care follows the household's spare time; neglect in spring shows
// up as a thinner harvest later on. Produce goes straight into the house.
export function tendGarden(field, days, tick, population) {
  if (days <= 0) return;
  const phase = gardenPhase(tick);
  const cells = field.cells ??= fieldCells(field).length;
  const {effort} = gardeners(field.house, population);
  const need = Math.max(.25, cells / CELLS_PER_GARDENER);
  const target = phase === "Dormant" ? (field.care ?? 0) : Math.min(1, effort / need);
  field.care = (field.care ?? 0) + (target - (field.care ?? 0)) * Math.min(1, days / 10);
  if (phase !== "Harvest") return;
  field.stock = (field.stock ?? 0) + cells * YIELD * field.care * days;
  const inventory = field.house.inventory ??= {input:{}, output:{}};
  const output = inventory.output, limit = gardenStore(cells);
  while (field.stock >= 1) {
    field.stock--;
    if ((output.Vegetables ?? 0) >= limit) continue;
    output.Vegetables = (output.Vegetables ?? 0) + 1;
    field.harvested = (field.harvested ?? 0) + 1;
  }
}

export function gardenStatus(field, tick, population) {
  const {people, effort} = gardeners(field.house, population);
  const care = Math.round((field.care ?? 0) * 100);
  const phase = gardenPhase(tick);
  const tenders = people.filter(p => p.age >= 7).length;
  const store = field.house?.inventory?.output?.Vegetables ?? 0;
  return {phase, care, tenders, effort, store,
    text: !people.length ? "No one lives here to tend it"
      : `${tenders} ${tenders === 1 ? "person tends" : "people tend"} it in spare time · ${care}% cared for · ${store} Vegetables in the house`};
}
