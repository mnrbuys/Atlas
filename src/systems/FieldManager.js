import { clamp } from "../math.js";
import { Biome, MAP_HEIGHT, MAP_WIDTH } from "../config.js";
import { DAYS_PER_MONTH, MONTHS_PER_YEAR } from "./Calendar.js";
import { nearestFarmhouse } from "./BuildingManager.js";
import { PLACEMENT_CELL_SIZE, PLACEMENT_CELLS_PER_TILE, project, snapPlacementCell, unproject } from "../world/grid.js";

const YEAR_DAYS = DAYS_PER_MONTH * MONTHS_PER_YEAR;
const MIN_SIDE = 2 * PLACEMENT_CELL_SIZE;
const MAX_SIDE = 10;
const WOODLAND = new Set([Biome.OAK_WOODLAND, Biome.BEECH_WOODLAND, Biome.ROYAL_FOREST]);
const FARMHOUSE_REQUIRED = "Build a Farmhouse under Construct → Farming & Food before assigning a field.";
export const PASTURE_TYPES = Object.freeze({pasture:"Unassigned", "cow-pasture":"Cattle", "horse-pasture":"Horses", "sheep-pasture":"Sheep"});
// Prototype balance: one animal per map tile (64 placement cells), minimum one.
export function pastureCapacity({u0,v0,u1,v1}) {
  return Math.max(1,Math.floor((u1-u0)*(v1-v0)));
}

export const fields = [];
export const CROPS = Object.freeze({
  wheat: {name: "Wheat", sow: [10, 11], harvest: 8, label: "Sow Oct–Nov · Harvest Aug"},
  rye: {name: "Rye", sow: [10, 11], harvest: 8, label: "Sow Oct–Nov · Harvest Aug"},
  barley: {name: "Barley", sow: [3, 4], harvest: 8, label: "Sow Mar–Apr · Harvest Aug"},
  flax: {name: "Flax", sow: [3, 4], harvest: 8, label: "Sow Mar–Apr · Harvest Aug"},
  fallow: {name: "Fallow", label: "Restores soil fertility"},
});

export function fieldRectangle(a, b) {
  return {u0: Math.min(a.u,b.u), v0: Math.min(a.v,b.v), u1: Math.max(a.u,b.u)+PLACEMENT_CELL_SIZE, v1: Math.max(a.v,b.v)+PLACEMENT_CELL_SIZE};
}

export function fieldGrowthPercent(field, tick) {
  if (field.stage === "Plowed") return 0;
  if (field.stage === "Ripe" || field.stage === "Stubble") return 100;
  const span = field.ripeAt - field.sowAt;
  return span > 0 ? Math.round(clamp((tick - field.sowAt) / span, 0, 1) * 100) : 0;
}

export function fieldCorners({u0, v0, u1, v1}) {
  return [project(u0,v0), project(u1,v0), project(u1,v1), project(u0,v1)];
}

function intersects(a,b) {
  return a.u0 < b.u1 && a.u1 > b.u0 && a.v0 < b.v1 && a.v1 > b.v0;
}

function nextSowing(crop, tick) {
  const startOfYear = Math.floor(tick / YEAR_DAYS) * YEAR_DAYS;
  const start = startOfYear + (crop.sow[0] - 1) * DAYS_PER_MONTH;
  const end = startOfYear + crop.sow.at(-1) * DAYS_PER_MONTH;
  if (tick < start) return start;
  if (tick < end) return tick;
  return start + YEAR_DAYS;
}

export class FieldManager extends EventTarget {
  #nextId = 1;
  #occupiedCell;
  #buildingOverlap = () => false;
  #staticReasons = new Map();

  constructor(terrain, tick = 0) {
    super();
    this.terrain = terrain;
    this.tick = tick;
    this.fields = fields;
    this.selected = null;
  }

  setObstacles(occupiedCell) {
    this.#occupiedCell = occupiedCell;
    this.#staticReasons.clear();
  }

  setBuildingOverlap(overlap) {
    this.#buildingOverlap = overlap;
  }

  validate(rect, pastureType = null) {
    const {u0, v0, u1, v1} = rect;
    if (!pastureType && !nearestFarmhouse(rect)) return FARMHOUSE_REQUIRED;
    if (![u0,v0,u1,v1].every(value => Number.isInteger(value * PLACEMENT_CELLS_PER_TILE))
      || u0 < 0 || v0 < 0 || u1 > MAP_WIDTH || v1 > MAP_HEIGHT) {
      return "The plot must use the placement grid inside the map.";
    }
    if (u1-u0 < MIN_SIDE || v1-v0 < MIN_SIDE || u1-u0 > MAX_SIDE || v1-v0 > MAX_SIDE) {
      return "Use at least 2 × 2 cells and at most 10 map tiles per side.";
    }
    if (this.#buildingOverlap(rect)) return "That area overlaps a building.";
    if (this.fields.some(field => intersects(rect, field))) return "That area overlaps a designated field or pasture.";
    for (let v = v0; v < v1; v += PLACEMENT_CELL_SIZE) {
      for (let u = u0; u < u1; u += PLACEMENT_CELL_SIZE) {
        const index = this.terrain.index(Math.floor(u),Math.floor(v));
        if (!this.terrain.land[index] || this.terrain.estuary[index]
          || (!this.#occupiedCell && this.terrain.channel[index])) {
          return "Fields and pastures need dry land.";
        }
        if (WOODLAND.has(this.terrain.biome[index])) return "Choose open ground outside dense woodland.";
        if (!this.#occupiedCell) continue;
        const key = (v * MAP_WIDTH * PLACEMENT_CELLS_PER_TILE + u) * PLACEMENT_CELLS_PER_TILE;
        if (!this.#staticReasons.has(key)) this.#staticReasons.set(key, this.#occupiedCell(u,v,index));
        const reason = this.#staticReasons.get(key);
        if (reason) return reason;
      }
    }
    return "";
  }

  create(rect, pastureType = null) {
    if (pastureType !== null && !Object.hasOwn(PASTURE_TYPES,pastureType)) return null;
    if (this.validate(rect,pastureType)) return null;
    while (this.fields.some(field => field.id === this.#nextId)) this.#nextId++;
    const id = this.#nextId++;
    const field = {...rect, id, name: (pastureType ? "Pasture #" : "Field #") + id,
      crop: "fallow", stage: "Plowed", fertility: 100,
      ...(pastureType ? {pastureType} : {farmhouseId: nearestFarmhouse(rect).id})};
    this.fields.push(field);
    this.dispatchEvent(new CustomEvent("footprintchange", {detail: field}));
    this.select(field);
    return field;
  }

  fieldAt(u, v) {
    return this.fields.find(field => u >= field.u0 && u < field.u1 && v >= field.v0 && v < field.v1) ?? null;
  }

  select(field) {
    if ((field && !this.fields.includes(field)) || field === this.selected) return;
    this.selected = field;
    this.dispatchEvent(new Event("selection"));
  }

  rename(field, name) {
    const trimmed = name.trim().slice(0,48);
    field.name = trimmed || (field.pastureType ? "Pasture #" : "Field #") + field.id;
  }

  assignPasture(field, type) {
    if (!this.fields.includes(field) || !field.pastureType || !Object.hasOwn(PASTURE_TYPES,type)) return false;
    field.pastureType = type;
    return true;
  }

  changeCrop(field, crop) {
    if (field.pastureType || !Object.hasOwn(CROPS,crop) || field.crop === crop) return;
    field.crop = crop;
    this.schedule(field, this.tick);
  }

  replow(field) {
    if (!field.pastureType) this.schedule(field, Math.floor(this.tick) + 1);
  }

  schedule(field, earliestSowing) {
    const crop = CROPS[field.crop];
    field.stage = "Plowed";
    field.sowAt = crop.sow ? nextSowing(crop, earliestSowing) : Infinity;
    const year = Math.floor(field.sowAt / YEAR_DAYS);
    field.ripeAt = crop.sow ? (year + (crop.harvest < crop.sow[0] ? 1 : 0)) * YEAR_DAYS
      + (crop.harvest-1)*DAYS_PER_MONTH : Infinity;
    this.updateStage(field, this.tick);
  }

  demolish(field) {
    const index = this.fields.indexOf(field);
    if (index < 0) return;
    this.fields.splice(index,1);
    this.dispatchEvent(new CustomEvent("footprintchange", {detail: field}));
    if (this.selected === field) this.select(null);
  }

  updateStage(field, tick) {
    if (field.crop === "fallow" || tick < field.sowAt) field.stage = "Plowed";
    else if (tick >= field.ripeAt + DAYS_PER_MONTH) field.stage = "Stubble";
    else if (tick >= field.ripeAt) field.stage = "Ripe";
    else if (tick < field.sowAt + 14) field.stage = "Sown";
    else field.stage = "Growing";
  }

  advance(tick) {
    if (tick <= this.tick) return;
    for (const field of this.fields) {
      if (field.pastureType) continue;
      const days = field.crop === "fallow" ? tick - this.tick
        : -Math.max(0, Math.min(tick, field.ripeAt) - Math.max(this.tick, field.sowAt));
      field.fertility = Math.max(0, Math.min(100, field.fertility + days * (field.crop === "fallow" ? .16 : .073)));
      this.updateStage(field, tick);
    }
    this.tick = tick;
  }
}

export function bindFieldTool(map, camera, manager, {button, cancel, status, focus}) {
  const canvas = document.createElement("canvas");
  canvas.className = "field-preview";
  canvas.setAttribute("aria-hidden","true");
  map.appendChild(canvas);
  const context = canvas.getContext("2d");
  let placing = false, pointer, start, hover, lastPosition;
  let flashUntil = 0, dirty = true, ratio = 1;
  let invalid = "", failure = "";
  let preview, pastureType = null;

  button.setAttribute("aria-label","Pastures/Fields");
  button.title = "Pastures/Fields";
  button.setAttribute("aria-haspopup","dialog");
  button.setAttribute("aria-controls","assign-field");
  const chooser = document.createElement("dialog");
  chooser.id = "assign-field";
  chooser.className = "build-paper";
  chooser.setAttribute("aria-labelledby","assign-field-title");
  const heading = document.createElement("h2");
  heading.id = "assign-field-title";
  heading.textContent = "Assign field";
  const choices = document.createElement("div");
  choices.className = "build-actions";
  choices.style.flexWrap = "wrap";
  chooser.append(heading,choices);
  for (const [type,text] of [[null,"Field"],["pasture","Pasture"]]) {
    const option = document.createElement("button");
    option.type = "button";
    option.textContent = text;
    option.addEventListener("click", () => {
      chooser.close();
      pastureType = type;
      manager.select(null);
      focus();
      setMode(true);
    });
    choices.append(option);
  }
  const dismiss = document.createElement("button");
  dismiss.type = "button";
  dismiss.textContent = "Cancel";
  dismiss.addEventListener("click", () => chooser.close());
  choices.append(dismiss);
  document.body.append(chooser);

  function cellAt(x,y) {
    const [u,v] = unproject(...camera.worldAt(x,y));
    return {u: snapPlacementCell(u), v: snapPlacementCell(v)};
  }

  function updatePreview() {
    const next = start && hover ? fieldRectangle(start, hover) : null;
    if (next && preview && ["u0","v0","u1","v1"].every(key=>preview[key]===next[key])) return;
    preview = next;
    invalid = preview ? manager.validate(preview,pastureType) : "";
    dirty = true;
  }

  function setMode(active, message = "") {
    placing = active;
    if (!active && pointer && map.hasPointerCapture(pointer.id)) map.releasePointerCapture(pointer.id);
    pointer = null;
    start = null;
    hover = null;
    lastPosition = null;
    preview = null;
    flashUntil = 0;
    invalid = "";
    failure = "";
    dirty = true;
    button.setAttribute("aria-pressed", String(active));
    cancel.hidden = !active;
    map.classList.toggle("placing-field",active);
    map.classList.toggle("field-corner-set",false);
    status.textContent = message || (active ? `Choose a corner or drag. Each tile has ${PLACEMENT_CELLS_PER_TILE} × ${PLACEMENT_CELLS_PER_TILE} cells.` : "");
  }

  button.addEventListener("click", () => {
    if (placing) return setMode(false);
    if (!chooser.open) chooser.showModal();
  });
  cancel.addEventListener("click", () => {
    setMode(false);
    button.focus();
  });
  manager.addEventListener("selection", () => { dirty = true; });

  window.addEventListener("keydown", event => {
    if (event.key !== "Escape" || chooser.open) return;
    if (placing) {
      setMode(false);
      button.focus();
    } else manager.select(null);
  });

  map.addEventListener("pointerdown", event => {
    if (!placing) return;
    event.stopPropagation();
    if (!event.isPrimary || event.button !== 0) return;
    map.setPointerCapture(event.pointerId);
    pointer = {id:event.pointerId, x:event.clientX, y:event.clientY, second:Boolean(start)};
    lastPosition = [event.clientX,event.clientY];
    hover = cellAt(...lastPosition);
    start ??= hover;
    map.classList.add("field-corner-set");
    status.textContent = "Choose the opposite corner.";
    updatePreview();
  });

  map.addEventListener("pointermove", event => {
    if (!placing || !event.isPrimary) return;
    if (pointer) event.stopPropagation();
    lastPosition = [event.clientX,event.clientY];
    hover = cellAt(...lastPosition);
    updatePreview();
  });

  map.addEventListener("pointerup", event => {
    if (!pointer || event.pointerId !== pointer.id) return;
    event.stopPropagation();
    const {x,y,second} = pointer;
    pointer = null;
    const dragged = Math.hypot(event.clientX-x,event.clientY-y)>6;
    if (!second && !dragged) return;
    lastPosition = [event.clientX,event.clientY];
    hover = cellAt(...lastPosition);
    updatePreview();
    const field = manager.create(preview,pastureType);
    if (field) setMode(false, field.name + " designated.");
    else {
      flashUntil = performance.now()+620;
      failure = manager.validate(preview,pastureType);
      status.textContent = failure === FARMHOUSE_REQUIRED ? failure : failure + " Choose another corner.";
      dirty = true;
    }
  });

  map.addEventListener("pointercancel", () => {
    if (pointer) setMode(true);
  });

  function outline(rect) {
    fieldCorners(rect).forEach(([x,y],i) => {
      const [sx,sy] = camera.screenAt(x,y);
      if (!i) context.moveTo(sx,sy);
      else context.lineTo(sx,sy);
    });
    context.closePath();
  }

  function drawGrid(rect, color) {
    context.beginPath();
    function line(a,b) {
      context.moveTo(...camera.screenAt(...a));
      context.lineTo(...camera.screenAt(...b));
    }
    for (let u=rect.u0+PLACEMENT_CELL_SIZE;u<rect.u1;u+=PLACEMENT_CELL_SIZE) line(project(u,rect.v0),project(u,rect.v1));
    for (let v=rect.v0+PLACEMENT_CELL_SIZE;v<rect.v1;v+=PLACEMENT_CELL_SIZE) line(project(rect.u0,v),project(rect.u1,v));
    context.strokeStyle = color;
    context.lineWidth = .8;
    context.stroke();
  }

  return {
    get placing() { return placing; },
    cancel() { if (chooser.open) chooser.close(); if (placing) setMode(false); },
    selectAt(x,y) {
      if (placing) return;
      const [u,v] = unproject(...camera.worldAt(x,y));
      manager.select(manager.fieldAt(u,v));
    },
    resize(width,height) {
      ratio = Math.min(2,window.devicePixelRatio || 1);
      canvas.width = Math.ceil(width*ratio);
      canvas.height = Math.ceil(height*ratio);
      dirty = true;
    },
    draw(now,moved,lod) {
      if (moved && placing && lastPosition) {
        hover = cellAt(...lastPosition);
        updatePreview();
      }
      if (flashUntil && now >= flashUntil) {
        flashUntil = 0;
        dirty = true;
      }
      if (!dirty && !moved) return;
      dirty = false;
      context.setTransform(ratio,0,0,ratio,0,0);
      context.clearRect(0,0,canvas.width/ratio,canvas.height/ratio);
      if (manager.selected && lod !== 2) {
        context.beginPath();
        outline(manager.selected);
        context.strokeStyle = "#362917";
        context.lineWidth = 4;
        context.stroke();
        context.strokeStyle = "#ffd76b";
        context.lineWidth = 2;
        context.stroke();
      }
      if (!placing || !hover) return;
      if (!preview) {
        const u = Math.floor(hover.u), v = Math.floor(hover.v);
        const tile = {u0:u,v0:v,u1:u+1,v1:v+1};
        context.beginPath();
        outline(tile);
        context.strokeStyle = "#f6e4a879";
        context.lineWidth = 1;
        context.stroke();
        drawGrid(tile,"#f6e4a854");
      }
      const rect = preview ?? fieldRectangle(hover,hover);
      context.beginPath();
      outline(rect);
      context.fillStyle = flashUntil ? "#f16851a0" : invalid && preview && rect.u1-rect.u0>=MIN_SIDE && rect.v1-rect.v0>=MIN_SIDE
        ? "#d0a34e58" : "#cbd65d65";
      context.strokeStyle = flashUntil ? "#ff9677" : "#f7dfa1";
      context.lineWidth = 1.6;
      context.fill();
      context.stroke();
      if (!preview || rect.u1-rect.u0>MAX_SIDE || rect.v1-rect.v0>MAX_SIDE) return;
      drawGrid(rect,"#f6e4a879");
    },
  };
}
