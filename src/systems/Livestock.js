import { DAYS_PER_MONTH, MONTHS_PER_YEAR } from "./Calendar.js";
import { fieldArea } from "./field-shape.js";

// Pasture livestock. Each pasture holds one herd: every animal records the
// day it was born, so age (and maturity) follows the calendar. Mature
// animals breed in pairs; young take time to grow before they can breed.
// The herd, including unborn young, never exceeds what the pasture's area
// can carry.
const YEAR = DAYS_PER_MONTH * MONTHS_PER_YEAR;
export const LIVESTOCK = Object.freeze({
  "cow-pasture": Object.freeze({name:"Cattle", one:"cow", many:"cattle", young:"calf", youngs:"calves",
    perTile:1, mature:2*YEAR, gestation:9*DAYS_PER_MONTH}),
  "sheep-pasture": Object.freeze({name:"Sheep", one:"sheep", many:"sheep", young:"lamb", youngs:"lambs",
    perTile:4, mature:YEAR, gestation:5*DAYS_PER_MONTH}),
});

export const livestockOf = field => LIVESTOCK[field?.pastureType] ?? null;

// Animals per map tile (64 placement cells): one cow or four sheep; minimum one.
export function pastureCapacity(field, type = field.pastureType) {
  const kind = LIVESTOCK[type];
  return Math.max(1, Math.floor(fieldArea(field) * (kind?.perTile ?? 1)));
}

// A newly assigned pasture is stocked with a mature breeding pair (or a
// single animal if the pasture only has room for one). Reassigning the
// pasture replaces the herd.
export function stockPasture(field, tick) {
  const kind = livestockOf(field);
  field.herd = [];
  field.pregnancies = [];
  if (!kind) return;
  const count = Math.min(2, pastureCapacity(field));
  for (let i = 0; i < count; i++) field.herd.push({born: tick - kind.mature - i * DAYS_PER_MONTH});
}

export function herdCounts(field, tick) {
  const kind = livestockOf(field), herd = field.herd ?? [];
  const adults = kind ? herd.filter(animal => tick - animal.born >= kind.mature).length : 0;
  return {adults, young: herd.length - adults, total: herd.length, expecting: (field.pregnancies ?? []).length,
    capacity: pastureCapacity(field)};
}

// Advance one pasture to `tick`: deliver any young that are due, then start
// new pregnancies. Breeding needs at least two mature animals; each pair
// carries one young at a time, and only while there is room for it.
export function tendHerd(field, tick) {
  const kind = livestockOf(field);
  if (!kind) return;
  field.herd ??= [];
  field.pregnancies ??= [];
  const capacity = pastureCapacity(field);
  field.pregnancies.sort((a, b) => a - b);
  while (field.pregnancies.length && field.pregnancies[0] <= tick) {
    const due = field.pregnancies.shift();
    if (field.herd.length < capacity) field.herd.push({born: due});
  }
  const {adults} = herdCounts(field, tick);
  const pairs = adults >= 2 ? Math.floor(adults / 2) : 0;
  while (field.pregnancies.length < pairs && field.herd.length + field.pregnancies.length < capacity)
    field.pregnancies.push(tick + kind.gestation);
}

// Inspector text for a pasture's herd.
export function herdSummary(field, tick) {
  const kind = livestockOf(field);
  if (!kind) return "Choose Cattle or Sheep to stock this pasture.";
  const {adults, young, total, expecting, capacity} = herdCounts(field, tick);
  const plural = (n, one, many) => n + " " + (n === 1 ? one : many);
  const info = [`${total} of ${capacity} ${kind.many}: ${adults} mature, ${plural(young, kind.young, kind.youngs)} growing.`];
  if (expecting) info.push(plural(expecting, kind.young, kind.youngs) + " expected.");
  if (adults < 2) info.push("Breeding needs at least two mature " + kind.many + ".");
  else if (total >= capacity) info.push("The pasture is full; lay out another pasture to grow the herd.");
  return info.join(" ");
}
