import { BUILDINGS } from "./BuildingManager.js";
import { DAYS_PER_MONTH, MONTHS_PER_YEAR } from "./Calendar.js";
import { PLACEMENT_CELL_SIZE as CELL } from "../world/grid.js";
import { fieldCells, fieldContains } from "./field-shape.js";

export const GARDEN = "garden";
// Household tofts are deliberately smaller than agricultural fields.
export const GARDEN_MAX_CELLS = 80;
const YEAR = DAYS_PER_MONTH * MONTHS_PER_YEAR;
const CELLS_PER_GARDENER = 16;
const YIELD = .004;
export const GARDEN_STORE = 24;
export const gardenStore = cells => Math.max(GARDEN_STORE, Math.round(cells / 4));
export const isHouse = b => !!b && !b.npcTown && !b.construction && (BUILDINGS[b.type]?.beds ?? 0) > 0;
export function gardenMonth(tick) { return Math.floor((((tick % YEAR) + YEAR) % YEAR) / DAYS_PER_MONTH) + 1; }
export function gardenPhase(tick) {
  const m = gardenMonth(tick);
  return m >= 3 && m <= 4 ? "Planting" : m <= 6 && m >= 5 ? "Growing" : m >= 7 && m <= 10 ? "Harvest" : "Dormant";
}
export function gardeners(house, population) {
  const people = population?.forSite(house)?.occupants(house) ?? [];
  let effort = 0;
  for (const p of people) {
    if (p.age < 7) continue;
    effort += p.age < 16 ? .25 : p.work || p.buildTask ? .35 : 1;
  }
  return {people, effort};
}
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
