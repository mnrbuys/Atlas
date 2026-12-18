import { Village } from "./Villagers.js";
import { STARTER_HEAT } from "./heating.js";
import { fieldPoly, shapeFromPoly } from "./field-shape.js";

// Saved games hold only what the player changed. The map, the NPC towns
// and their roads and fields are rebuilt the same way on every start, so a
// save records which of those were demolished, then the player's own roads,
// buildings, fields and villagers.
export const SAVE_VERSION = 1;
const STORE = "marches-atlas.saves";

const finite = x => Number.isFinite(x) ? x : null;
const infinite = x => x === null || x === undefined ? Infinity : x;
const missing = (list, alive) => list.flatMap((item, i) => alive(item) ? [] : [i]);
const clone = value => JSON.parse(JSON.stringify(value ?? null));
// Horses were removed from pastures; older saves reopen those as unassigned.
const pastureKind = type => type === "horse-pasture" ? "pasture" : type;

// Everything that exists before the player acts. Captured once at start-up.
export function captureBaseline({buildings, fields, roadManager}) {
  return {
    buildings: [...buildings.buildings],
    fields: [...fields.fields],
    sections: [...roadManager.sections],
    roads: new Set(roadManager.placedRoads),
  };
}

const PERSON_FIELDS = ["id","key","gender","age","name","surname","family","status","tier","birthday",
  "lifespan","education","hunger","morale","service","lastPractice","coldDays","entertainment"];
// Gardens also keep their care, part-grown produce and running harvest count.
// Pastures keep their herd (birth days) and the due days of expected young.
const FIELD_STATE = ["name","crop","fertility","autoFallow","produce","product","delivered","plowRequested",
  "stock","care","harvested","herd","pregnancies","grass","hay","supplementFeed","autoRotate","allowSlaughter","starved","hungry","lastDelivery"];

function saveVillage(village, ref) {
  const id = p => p?.id ?? null;
  return {
    lastSlaughter: {...village.lastSlaughter},
    starterHerds: [...(village.starterHerds ?? [])],
    name: village.name, seed: village.seed, u: village.u, v: village.v,
    portions: village.portions, aleServings: village.aleServings, elapsed: village.elapsed, nextFamily: village.nextFamily,
    heatReserve: village.heatReserve, unheatedHearths: village.unheatedHearths,
    history: [...village.history], grace: village.grace, square: clone(village.square),
    sites: village.sites.map(ref).filter(i => i !== null),
    residents: village.residents.map(id),
    records: village.records.map(p => ({
      ...Object.fromEntries(PERSON_FIELDS.map(k => [k, p[k] ?? null])),
      practice: {...p.practice},
      parents: p.parents.map(id), spouse: id(p.spouse), children: p.children.map(id),
      home: ref(p.home), work: ref(p.work), school: ref(p.school),
    })),
  };
}

export function serializeGame({calendar, buildings, fields, roadManager, population, baseline, founding, camera}) {
  const own = buildings.buildings.filter(b => !baseline.buildings.includes(b));
  // Trips restart after loading. Save carried grain back at its source and
  // slaughtered stock at its destination without mutating the live trip.
  const inventories = new Map(own.map(b => [b,clone(b.inventory)]));
  for (const {feedTask,slaughterTask} of fields.fields) {
    if (slaughterTask?.carrying && inventories.has(slaughterTask.barn)) {
      const output=inventories.get(slaughterTask.barn).output;
      output.Carcasses=(output.Carcasses??0)+1;
      output.Hides=(output.Hides??0)+1;
    }
    if (feedTask?.load && inventories.has(feedTask.bin))
      inventories.get(feedTask.bin).output[feedTask.item] += feedTask.load;
  }
  const index = new Map(own.map((b, i) => [b, i]));
  const ref = b => b && index.has(b) ? index.get(b) : null;
  return {
    version: SAVE_VERSION,
    starterHerds: [...(fields.starterHerds ?? [])],
    calendar: {tick: calendar.tick, speed: calendar.speed},
    camera: {x: camera.x, y: camera.y, zoom: camera.zoom},
    founding: clone(founding),
    npc: {
      buildings: missing(baseline.buildings, b => buildings.buildings.includes(b)),
      fields: missing(baseline.fields, f => fields.fields.includes(f)),
      sections: missing(baseline.sections, s => roadManager.sections.has(s)),
    },
    roads: roadManager.placedRoads.filter(road => !baseline.roads.has(road) && road.source).map(road => ({
      surface: road.surface, ...clone(road.source),
      removed: missing(road.sectionList ?? [], s => roadManager.sections.has(s)),
    })),
    buildings: own.map(b => ({
      type: b.type, u: b.u0, v: b.v0, rotation: b.rotation, diagonal: Boolean(b.poly),
      completion: b.completion, required: b.construction?.required ?? null,
      inventory: inventories.get(b), progress: b.progress, activeDays: b.activeDays,
      productionPaused: b.productionPaused === true,
      stallCanopy: b.stallCanopy ?? null, stallSeed: b.stallSeed ?? null,
    })),
    fields: fields.fields.filter(f => !baseline.fields.includes(f)).map(f => ({
      poly: fieldPoly(f), pastureType: f.pastureType ?? null,
      // A garden belongs to one of the player's houses.
      house: f.house ? ref(f.house) : null,
      ...Object.fromEntries(FIELD_STATE.map(k => [k, clone(f[k])])),
      // A pass in progress restarts from the stage it began in.
      stage: f.pass?.from ?? f.stage,
      sowAt: finite(f.sowAt), ripeAt: finite(f.ripeAt), plowAt: finite(f.plowAt),
    })),
    villages: population.villages.map(v => saveVillage(v, ref)),
  };
}

function restoreVillage(data, sites) {
  const anchor = {u0: data.u, v0: data.v, u1: data.u, v1: data.v};
  const village = new Village(data.name, data.sites.map(i => sites[i]).filter(Boolean), data.seed, anchor);
  Object.assign(village, {
    lastSlaughter: {...data.lastSlaughter},
    starterHerds: [...(data.starterHerds ?? [])],
    portions: data.portions, aleServings: data.aleServings ?? 0, elapsed: data.elapsed, nextFamily: data.nextFamily,
    heatReserve: data.heatReserve ?? STARTER_HEAT, unheatedHearths: data.unheatedHearths ?? 0,
    history: data.history ?? [], grace: data.grace ?? 0, square: data.square ?? null,
  });
  const people = new Map(data.records.map(r => [r.id, {
    ...Object.fromEntries(PERSON_FIELDS.map(k => [k, r[k]])),
    practice: {...r.practice}, parents: [], children: [], spouse: null,
    home: sites[r.home] ?? null, work: sites[r.work] ?? null, school: sites[r.school] ?? null,
  }]));
  for (const r of data.records) {
    const p = people.get(r.id);
    p.parents = r.parents.map(id => people.get(id)).filter(Boolean);
    p.children = r.children.map(id => people.get(id)).filter(Boolean);
    p.spouse = people.get(r.spouse) ?? null;
    p.coldDays ??= 0;
    p.entertainment ??= 0;
    if (p.lastPractice === null) p.lastPractice = p.work?.activeDays ?? 0;
  }
  village.records = [...people.values()].sort((a, b) => a.id - b.id);
  village.residents = data.residents.map(id => people.get(id)).filter(Boolean);
  village.refresh();
  return village;
}

// Rebuild a saved game on top of the freshly generated world. Returns a
// list of anything that could not be restored exactly.
export function applyGame(save, {calendar, buildings, fields, roadManager, population, baseline}) {
  if (save?.version !== SAVE_VERSION) throw new Error("This save was made by a different version of the game.");
  const problems = [];
  calendar.restore(save.calendar.tick, save.calendar.speed);
  buildings.tick = fields.tick = calendar.tick;

  for (const i of save.npc.sections) roadManager.demolish(baseline.sections[i]);
  for (const i of save.npc.buildings) if (baseline.buildings[i]) buildings.demolish(baseline.buildings[i]);
  for (const i of save.npc.fields) if (baseline.fields[i]) fields.demolish(baseline.fields[i]);

  for (const road of save.roads) {
    const result = roadManager.place(road.points, road.surface, road.rounded, road.grid);
    if (result.reason) { problems.push("A road could not be relaid: " + result.reason); continue; }
    for (const i of road.removed) roadManager.demolish(result.road.sectionList[i]);
  }

  const sites = save.buildings.map(s => {
    const appearance = s.stallSeed !== null ? {stallCanopy: s.stallCanopy, stallSeed: s.stallSeed} : undefined;
    const pending = s.required !== null;
    const site = (pending ? buildings.place : buildings.create).call(buildings, s.type, s.u, s.v, s.rotation, appearance, s.diagonal);
    if (!site) { problems.push("A " + s.type + " could not be rebuilt."); return null; }
    if (pending) {
      site.completion = s.completion;
      site.construction.required = s.required;
    }
    Object.assign(site, {inventory: clone(s.inventory) ?? {input:{}, output:{}}, progress: s.progress, activeDays: s.activeDays,
      productionPaused: s.productionPaused === true});
    return site;
  });
  // Staffing is rebuilt from the saved villagers below.
  for (const site of sites) if (site) { site.workerCount = 0; site.workRate = 0; }

  // Placing buildings lets the population invent hamlets and arrivals of
  // its own. Replace them with the saved villagers.
  population.villages.length = 0;
  for (const data of save.villages) population.villages.push(restoreVillage(data, sites));

  fields.starterHerds = [...(save.starterHerds ?? [])];
  for (const plot of save.fields) {
    const house = plot.house !== null && plot.house !== undefined ? sites[plot.house] ?? null : null;
    const field = fields.create(shapeFromPoly(plot.poly), pastureKind(plot.pastureType), undefined, house);
    if (!field) { problems.push((plot.name ?? "A field") + " could not be laid out again."); continue; }
    for (const key of FIELD_STATE) if (plot[key] !== null && plot[key] !== undefined) field[key] = clone(plot[key]);
    field.stage = plot.stage;
    field.sowAt = infinite(plot.sowAt);
    field.ripeAt = infinite(plot.ripeAt);
    if (plot.plowAt !== null) field.plowAt = plot.plowAt;
  }
  buildings.select(null);
  fields.select(null);
  buildings.dispatchEvent(new Event("appearancechange"));
  return problems;
}

// Local save slots (this browser only).
export function listSaves(storage = globalThis.localStorage) {
  try {
    const saves = JSON.parse(storage?.getItem(STORE) ?? "[]");
    return Array.isArray(saves) ? saves.sort((a, b) => b.savedAt.localeCompare(a.savedAt)) : [];
  } catch {
    return [];
  }
}

export function writeSave(entry, storage = globalThis.localStorage) {
  const saves = listSaves(storage).filter(save => save.id !== entry.id);
  saves.push(entry);
  storage.setItem(STORE, JSON.stringify(saves));
  return entry;
}

export function deleteSave(id, storage = globalThis.localStorage) {
  const saves = listSaves(storage).filter(save => save.id !== id);
  storage.setItem(STORE, JSON.stringify(saves));
}
