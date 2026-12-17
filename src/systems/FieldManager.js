import { drawPlacementGrid } from "../render/placement-grid.js";
import { DAYS_PER_MONTH, MONTHS_PER_YEAR } from "./Calendar.js";
import { clamp } from "../math.js";
import { WOODLAND_BIOMES, MAP_HEIGHT, MAP_WIDTH } from "../config.js";
import { initFarm, resetRows, isResting, RECOVERY_TARGET, prepareField, workFields, cancelFieldWork } from "./FarmWork.js";
import { buildings, nearestFarmhouse } from "./BuildingManager.js";
import { GARDEN, GARDEN_MAX_CELLS, gardenReason, tendGarden } from "./Gardens.js";
import { supplyPastures } from "./PastureWork.js";
import { moveHerd, stockPasture, tendPastures } from "./Livestock.js";
import { PLACEMENT_CELL_SIZE, PLACEMENT_CELLS_PER_TILE, project, unproject } from "../world/grid.js";
import { coversField, fieldPoly, constrain, fieldCells, fieldContains, fieldOverlapsRect, fieldHasCell,
  isSimple, joinPath, projectedPoly, shapeFromPoly, sideAllowed } from "./field-shape.js";

const MIN_CELLS = 4;
const MAX_SIDE = 10;
const FARMHOUSE_REQUIRED = "Build a nearby Small Farmhouse or Farmhouse under Construct → Farming & Food before assigning a field.";
const BARN_REQUIRED = "Build a Barn under Construct → Livestock before designating a pasture.";
export const PASTURE_TYPES = Object.freeze({pasture:"Unassigned", "cow-pasture":"Cattle", "sheep-pasture":"Sheep"});

export const fields = [];
export const CROPS = Object.freeze({
  wheat: {name: "Wheat", sow: [10, 11], harvest: 8, label: "Sow Oct–Nov · Harvest Aug"},
  rye: {name: "Rye", sow: [10, 11], harvest: 8, label: "Sow Oct–Nov · Harvest Aug"},
  barley: {name: "Barley", sow: [3, 4], harvest: 8, label: "Sow Mar–Apr · Harvest Aug"},
  flax: {name: "Flax", sow: [3, 4], harvest: 8, label: "Sow Mar–Apr · Harvest Aug"},
  fallow: {name: "Fallow", label: "Restores soil fertility"},
});

const hasBarn = town => buildings.some(b => b.npcTown === town && !b.construction && b.type === "barn");
const plotName = type => type === GARDEN ? "Garden #" : type ? "Pasture #" : "Field #";

// Ambient town plots follow the crop calendar without dispatching workers.
function townCrop(field,tick) {
  const {sow,harvest} = CROPS[field.crop];
  const year = DAYS_PER_MONTH * MONTHS_PER_YEAR;
  const start = (sow[0]-1)*DAYS_PER_MONTH;
  field.sowAt = Math.floor((tick-start)/year)*year+start;
  field.ripeAt = field.sowAt+((harvest-sow[0]+MONTHS_PER_YEAR)%MONTHS_PER_YEAR)*DAYS_PER_MONTH;
  field.stage = tick < field.sowAt+14 ? "Sown" : tick < field.ripeAt ? "Growing"
    : tick < field.ripeAt+15 ? "Ripe" : tick < field.sowAt+year-15 ? "Stubble" : "Plowed";
}

export function fieldRectangle(a, b) {
  return {u0: Math.min(a.u,b.u), v0: Math.min(a.v,b.v), u1: Math.max(a.u,b.u)+PLACEMENT_CELL_SIZE, v1: Math.max(a.v,b.v)+PLACEMENT_CELL_SIZE};
}

export function fieldGrowthPercent(field, tick) {
  if (field.pass) return Math.floor(100*field.pass.done/field.pass.total);
  if (field.stage === "Unplowed" || field.stage === "Plowed") return 0;
  if (field.stage === "Ripe" || field.stage === "Stubble") return 100;
  const span = field.ripeAt - field.sowAt;
  return span > 0 ? Math.round(clamp((tick - field.sowAt) / span, 0, 1) * 100) : 0;
}

// Projected outline: four corners for rectangles, every vertex for shaped plots.
export function fieldCorners(field) {
  return projectedPoly(field);
}

// Store rectangles in their compact form even when drawn corner by corner.
function geometry({u0,v0,u1,v1,poly}) {
  const rectangular = poly?.length === 4 && poly.every(([u,v]) =>
    (u === u0 || u === u1) && (v === v0 || v === v1));
  return {u0,v0,u1,v1,poly: rectangular ? undefined : poly};
}

function sameLayout(field,shape) {
  const a = fieldPoly(field), b = fieldPoly(shape);
  const start = b.findIndex(([u,v])=>u===a[0][0] && v===a[0][1]);
  return a.length===b.length && start>=0 && [1,-1].some(dir=>a.every(([u,v],i)=>{
    const point = b[(start+dir*i+b.length)%b.length];
    return point[0]===u && point[1]===v;
  }));
}

// A finished pass still applies if every cell was already part of the plot.
function keepsStage(field,shape) {
  if (field.stage === "Unplowed" || field.stage === "Stubble") return true;
  return !field.pass && coversField(field,shape);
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

  // True when any designated plot covers part of a grid-aligned rectangle.
  overlapsRect(rect) {
    return this.fields.some(field => fieldOverlapsRect(field, rect));
  }

  farmhouse(shape) {
    const village = this.population?.near((shape.u0+shape.u1)/2,(shape.v0+shape.v1)/2);
    return nearestFarmhouse(shape, this.population ? village?.sites ?? [] : buildings);
  }

  // `house` is only used for gardens, which must be laid against it.
  validate(shape, pastureType = null, editing = null, town, house = null) {
    const {u0, v0, u1, v1} = shape;
    const garden = pastureType === GARDEN;
    if (!garden) {
      if (!pastureType && !town && !this.farmhouse(shape)) return FARMHOUSE_REQUIRED;
      // Livestock need a barn for shelter and fodder before any pasture is laid out.
      if (pastureType && !hasBarn(town)) return BARN_REQUIRED;
    }
    if (u0 < 0 || v0 < 0 || u1 > MAP_WIDTH || v1 > MAP_HEIGHT) return "The plot must stay inside the map.";
    if (shape.poly) {
      const {poly} = shape;
      if (poly.length < 3) return "Mark at least three corners.";
      if (!poly.every((p, i) => sideAllowed(p, poly[(i + 1) % poly.length]))) return "Sides must run straight or at 45°.";
      if (!isSimple(poly)) return "The sides of a plot cannot cross.";
    }
    if (u1-u0 > MAX_SIDE || v1-v0 > MAX_SIDE) return "Keep the plot within 10 map tiles across.";
    const cells = fieldCells(shape);
    if (cells.length < MIN_CELLS || u1-u0 < 2*PLACEMENT_CELL_SIZE || v1-v0 < 2*PLACEMENT_CELL_SIZE)
      return "Use at least 2 × 2 cells.";
    if (garden) {
      const reason = gardenReason(shape, cells, house, this.fields, editing);
      if (reason) return reason;
    }
    for (const [u,v] of cells) {
      const reason = this.cellReason(u,v,editing,Boolean(town));
      if (reason) return reason;
    }
    return "";
  }

  // A blocked cell is independent of plot size and village prerequisites.
  // Use this for both the red overlay and the final placement decision.
  cellReason(u,v,editing = null, cleared = false) {
    if (u < 0 || v < 0 || u >= MAP_WIDTH || v >= MAP_HEIGHT) return "The plot must stay inside the map.";
    if (this.fields.some(field => field !== editing && fieldHasCell(field,u,v)))
      return "That area overlaps a designated field, pasture or garden.";
    if (this.#buildingOverlap({u0:u, v0:v, u1:u+PLACEMENT_CELL_SIZE, v1:v+PLACEMENT_CELL_SIZE}))
      return "That area overlaps a building.";
    const x = Math.floor(u), y = Math.floor(v);
    const index = this.terrain.index(x,y);
    if (!this.terrain.land[index] || this.terrain.estuary[index] || this.terrain.lake?.[index]
      || (!this.#occupiedCell && this.terrain.channel[index])) return "Fields and pastures need dry land.";
    // Existing town cropland is already cleared when the forest is painted.
    if (!cleared && WOODLAND_BIOMES.has(this.terrain.biomeAt(x,y))) return "Choose open ground outside dense woodland.";
    if (!this.#occupiedCell) return "";
    const key = (v * MAP_WIDTH * PLACEMENT_CELLS_PER_TILE + u) * PLACEMENT_CELLS_PER_TILE;
    if (!this.#staticReasons.has(key)) {
      if (this.#staticReasons.size >= 32768) this.#staticReasons.clear();
      this.#staticReasons.set(key, this.#occupiedCell(u,v,index));
    }
    return this.#staticReasons.get(key);
  }

  create(shape, pastureType = null, townPlot, house = null) {
    if (pastureType !== null && pastureType !== GARDEN && !Object.hasOwn(PASTURE_TYPES,pastureType)) return null;
    if (this.validate(shape,pastureType,null,townPlot?.npcTown,house)) return null;
    while (this.fields.some(field => field.id === this.#nextId)) this.#nextId++;
    const id = this.#nextId++;
    const field = {...geometry(shape), id,
      name: townPlot?.name ?? plotName(pastureType) + id,
      crop: townPlot?.crop ?? "fallow", stage: "Unplowed", fertility: 100};
    if (pastureType) field.pastureType = pastureType;

    if (Object.hasOwn(PASTURE_TYPES,pastureType)) this.stock(field,townPlot?.npcTown);
    if (pastureType === GARDEN) {
      field.house = house;
      field.stock = 0;
      field.care = 0;
      field.harvested = 0;
      house.garden = field;
    } else if (townPlot) {
      field.npcTown = townPlot.npcTown;
      if (!pastureType) townCrop(field,this.tick);
    } else if (!pastureType) {
      field.farmhouse = this.farmhouse(shape);
      initFarm(field);
    }
    this.fields.push(field);
    this.dispatchEvent(new CustomEvent("footprintchange", {detail: field}));
    this.select(field);
    return field;
  }

  amend(field, shape) {
    if (field.npcTown || !this.fields.includes(field) || field.pastureType || this.validate(shape,null,field)) return false;
    if (sameLayout(field,shape)) return true;
    const old = geometry(field);
    // Shrinking a planted plot keeps the crop. New land needs a fresh
    // pass through the rows so expanding a ripe field cannot create grain.
    const keep = keepsStage(field,shape);
    cancelFieldWork(field);
    Object.assign(field,geometry(shape),{farmhouse:this.farmhouse(shape)});
    resetRows(field);
    if (!keep) {
      field.stage = "Unplowed";
      field.sowAt = field.ripeAt = Infinity;
    }
    // Invalidate both terrain footprints, including any vacated chunks.
    this.dispatchEvent(new CustomEvent("footprintchange", {detail:old}));
    this.dispatchEvent(new CustomEvent("footprintchange", {detail:field}));
    return true;
  }

  fieldAt(u, v) {
    return this.fields.find(field => fieldContains(field, u, v)) ?? null;
  }

  select(field) {
    if ((field && !this.fields.includes(field)) || field === this.selected) return;
    this.selected = field;
    this.dispatchEvent(new Event("selection"));
  }

  rename(field, name) {
    if (field.npcTown) return;
    const trimmed = name.trim().slice(0,48);
    field.name = trimmed || plotName(field.pastureType) + field.id;
  }

  stock(field,npc=false) {
    const village = this.population?.near((field.u0+field.u1)/2,(field.v0+field.v1)/2) ?? this;
    const type = field.pastureType;
    const starter = npc || !village.starterHerds?.includes(type);
    if (!npc && starter && type !== "pasture") (village.starterHerds ??= []).push(type);
    stockPasture(field,this.tick,starter);
  }

  assignPasture(field, type) {
    if (field.npcTown || !this.fields.includes(field) || !field.pastureType || !Object.hasOwn(PASTURE_TYPES,field.pastureType)
      || !Object.hasOwn(PASTURE_TYPES,type)) return false;
    if (field.pastureType === type) return true;
    if (field.herd?.length) return false;
    field.pastureType = type;
    this.stock(field);
    return true;
  }

  transferAnimals(from,to,count) {
    if (!this.fields.includes(from) || !this.fields.includes(to)) return false;
    return moveHerd(from,to,count,this.tick);
  }

  changeCrop(field, crop) {
    if (field.npcTown || field.pastureType || field.produce || field.stage === "Harvesting" ||
        !Object.hasOwn(CROPS,crop) || field.crop === crop) return;
    field.crop = crop;
    if (field.stage === "Plowing" || field.stage === "Plowed") return;
    cancelFieldWork(field);
    field.stage = "Unplowed";
    field.delivered = 0;
  }

  replow(field) {
    if (!field.npcTown && !field.pastureType && !isResting(field) && !field.pass && !field.produce && field.stage !== "Plowed")
      field.plowRequested = true;
  }

  demolish(field) {
    const index = this.fields.indexOf(field);
    if (index < 0) return;
    if (!field.pastureType && !field.npcTown) cancelFieldWork(field);
    field.feedTask?.cancel();
    if (field.house?.garden === field) delete field.house.garden;
    field.slaughterTask?.cancel();
    this.fields.splice(index,1);
    this.dispatchEvent(new CustomEvent("footprintchange", {detail: field}));
    if (this.selected === field) this.select(null);
  }

  advance(tick) {
    if (tick <= this.tick) return;
    // A garden goes with its house.
    for (const field of this.fields.filter(f => f.pastureType === GARDEN && !buildings.includes(f.house)))
      this.demolish(field);
    const jobs = new Map(), pastures = [];
    for (const field of this.fields) {
      if (field.pastureType === GARDEN) {
        tendGarden(field,tick-this.tick,this.tick,this.population);
        continue;
      }
      if (field.pastureType) {
        pastures.push(field);
        continue;
      }
      if (field.npcTown) {
        if (Math.floor(tick)!==Math.floor(this.tick)) townCrop(field,tick);
        continue;
      }
      const village = this.population?.near((field.u0+field.u1)/2,(field.v0+field.v1)/2);
      if (!village?.sites.includes(field.farmhouse)) field.farmhouse = this.farmhouse(field);
      const resting = isResting(field);
      const manual = field.crop === "fallow";
      const rate = manual || resting ? .16 : ["Sown","Growing"].includes(field.stage) ? -.073 : 0;
      prepareField(field,CROPS[field.crop],this.tick,village,this.path);
      field.fertility = clamp(field.fertility + (tick-this.tick)*rate,0,resting && !manual ? RECOVERY_TARGET : 100);
      if (!village || !field.farmhouse) continue;
      if (!jobs.has(field.farmhouse)) jobs.set(field.farmhouse,{village,plots:[]});
      jobs.get(field.farmhouse).plots.push(field);
    }
    tendPastures(pastures,this.population,this.tick,tick);
    supplyPastures(pastures,this.population,this.path,this.tick,tick);
    for (const [farm,{village,plots}] of jobs) {
      // A worker has one time budget shared across all of the farm's plots.
      plots.sort((a,b)=>Number(b.stage==="Harvesting")-Number(a.stage==="Harvesting"));
      for (const worker of village.workers(farm))
        workFields(worker,plots,CROPS,this.path,this.tick,tick);
    }
    this.tick = tick;
  }
}

// Placement: drag to mark a rectangle as before, or click corner by corner.
// Each new side snaps to the grid or to 45°. Double-click, click the first
// corner or press Enter to close the plot; a closing side at another angle
// gets one bend. Right-click or Backspace removes the last corner.
export function bindFieldTool(map, camera, manager, {button, cancel, save, redraw, status, focus}) {
  const canvas = document.createElement("canvas");
  canvas.className = "field-preview";
  canvas.setAttribute("aria-hidden","true");
  map.appendChild(canvas);
  const context = canvas.getContext("2d");
  let editing = null, draft = null;
  let placing = false, pointer = null, hover = null, lastPosition = null;
  let vertices = [], dragStart = null, dragging = false;
  let flashUntil = 0, dirty = true, ratio = 1;
  let invalid = "", preview = null, previewKey = "", pastureType = null;
  // The house a garden is being laid out for.
  let house = null;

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
    option.addEventListener("click", event => {
      chooser.close();
      pastureType = type;
      house = null;
      manager.select(null);
      focus();
      setMode(true, "", event.detail ? [event.clientX,event.clientY] : null);
    });
    choices.append(option);
  }
  const dismiss = document.createElement("button");
  dismiss.type = "button";
  dismiss.textContent = "Cancel";
  dismiss.addEventListener("click", () => chooser.close());
  choices.append(dismiss);
  document.body.append(chooser);
  // The building inspector asks for a garden through this event, so the
  // two tools stay independent of each other.
  window.addEventListener("atlas:plant-garden", ({detail}) => tool.garden(detail));

  const IDLE = `Drag for a rectangle, or click corners for any shape. Sides run straight or at 45°.`;
  const GARDEN_IDLE = `Draw the plot against the house: drag a rectangle or click corners. Up to ${GARDEN_MAX_CELLS} cells.`;
  const DRAWING = "Click the next corner. Double-click, click the first corner or press Enter to finish; right-click or Backspace removes the last corner.";

  // Nearest grid intersection: corners sit between cells.
  function gridPointAt(x,y) {
    const [u,v] = unproject(...camera.worldAt(x,y));
    return [Math.round(u*PLACEMENT_CELLS_PER_TILE)/PLACEMENT_CELLS_PER_TILE, Math.round(v*PLACEMENT_CELLS_PER_TILE)/PLACEMENT_CELLS_PER_TILE];
  }
  const near = (a,b) => Math.abs(a[0]-b[0]) < PLACEMENT_CELL_SIZE*.6 && Math.abs(a[1]-b[1]) < PLACEMENT_CELL_SIZE*.6;
  function nextCorner() {
    if (!hover) return null;
    if (!vertices.length) return hover;
    if (vertices.length >= 3 && near(hover, vertices[0])) return vertices[0];
    return constrain(vertices.at(-1), hover);
  }
  function rectShape(a,b) {
    const poly = [[Math.min(a[0],b[0]),Math.min(a[1],b[1])],[Math.max(a[0],b[0]),Math.min(a[1],b[1])],
      [Math.max(a[0],b[0]),Math.max(a[1],b[1])],[Math.min(a[0],b[0]),Math.max(a[1],b[1])]];
    return shapeFromPoly(poly);
  }
  function closedPoly(points) {
    if (points.length < 2) return null;
    const ring = [...points];
    if (ring.length > 1 && near(ring.at(-1), ring[0])) ring.pop();
    return [...ring, ...joinPath(ring.at(-1), ring[0])];
  }
  function draggedCorner() {
    const {index,poly} = pointer;
    if (poly.length === 4 && !geometry(draft).poly)
      return rectShape(poly[(index+2)%4],hover);
    // Keep neighbours fixed and connect an off-axis corner with a bend.
    const a = poly.at(index-1), b = poly[(index+1)%poly.length];
    const points = [...poly];
    points.splice(index,1,...joinPath(a,hover),hover,...joinPath(hover,b));
    return shapeFromPoly(points);
  }

  function review(shape) {
    draft = shape;
    vertices = [];
    dragStart = null;
    dragging = false;
    previewKey = null;
    updatePreview();
  }

  function updatePreview() {
    let shape = null;
    if (draft) shape = pointer && hover ? draggedCorner() : draft;
    else if (dragging && dragStart && hover) shape = rectShape(dragStart, hover);
    else if (vertices.length) {
      const next = nextCorner(), points = next && !near(next, vertices.at(-1)) ? [...vertices, next] : vertices;
      const ring = closedPoly(points);
      if (ring && ring.length >= 3) shape = shapeFromPoly(ring);
    }
    // The live marker and first edge move before a polygon exists.
    const key = shape ? shape.poly.map(p=>p.join(",")).join(";") : nextCorner()?.join(",") ?? "";
    if (key === previewKey) return;
    previewKey = key;
    preview = shape;
    invalid = shape ? manager.validate(shape,pastureType,editing,undefined,house) : "";
    if (house && shape && !draft) status.textContent = invalid || (fieldCells(shape).length + " of " + GARDEN_MAX_CELLS + " cells · " + GARDEN_IDLE);
    if (editing) {
      save.disabled = !draft || !!invalid || sameLayout(editing,shape);
      if (draft) {
        const warning = !save.disabled && !keepsStage(editing,shape)
          ? " Saving resets the soil to unplowed and clears standing crops." : "";
        status.textContent = invalid || (fieldCells(shape).length+" cells · Drag a corner or redraw the boundary."+warning);
      }
    }
    dirty = true;
  }
  function setMode(active, message = "", start = null) {
    placing = active;
    if (!active && editing) {
      manager.select(editing);
      editing = draft = null;
    }
    if (!active) {
      house = null;
      if (pastureType === GARDEN) pastureType = null;
    }
    save.hidden = redraw.hidden = !editing;
    if (!active && pointer && map.hasPointerCapture(pointer.id)) map.releasePointerCapture(pointer.id);
    pointer = null;
    lastPosition = active ? start ?? [camera.width/2,camera.height/2] : null;
    hover = lastPosition && gridPointAt(...lastPosition);
    vertices = []; dragStart = null; dragging = false;
    preview = null; previewKey = ""; flashUntil = 0; invalid = "";
    dirty = true;
    button.setAttribute("aria-pressed", String(active));
    cancel.hidden = !active;
    map.classList.toggle("placing-field",active);
    map.classList.toggle("field-corner-set",false);
    status.textContent = message || (active ? (house ? GARDEN_IDLE : IDLE) : "");
    // Say up front when a pasture cannot be laid out yet.
    if (active && !message && pastureType && pastureType !== GARDEN && !hasBarn()) status.textContent = BARN_REQUIRED;
  }
  function fail(reason) {
    flashUntil = performance.now()+620;
    status.textContent = reason === FARMHOUSE_REQUIRED || reason === BARN_REQUIRED ? reason : reason + " Adjust the corners and try again.";
    dirty = true;
  }
  function commit(shape) {
    if (editing) {
      const reason = manager.validate(shape,null,editing);
      if (reason) return fail(reason);
      review(shape);
      return;
    }
    const field = manager.create(shape,pastureType,undefined,house);
    if (field) setMode(false, field.name + (field.pastureType === GARDEN ? " laid out." : " designated."));
    else fail(manager.validate(shape,pastureType,null,undefined,house));
  }
  function closePlot() {
    const ring = closedPoly(vertices);
    if (!ring || ring.length < 3) { fail("Mark at least three corners."); return; }
    commit(shapeFromPoly(ring));
  }
  function removeLastCorner() {
    if (!vertices.length) return;
    vertices.pop();
    status.textContent = vertices.length ? DRAWING : house ? GARDEN_IDLE : IDLE;
    map.classList.toggle("field-corner-set", vertices.length > 0);
    previewKey = "\u0000"; updatePreview();
    dirty = true;
  }

  save.addEventListener("click", () => {
    if (!editing || !draft || save.disabled) return;
    if (manager.amend(editing,draft)) setMode(false);
    else fail(manager.validate(draft,null,editing));
  });
  redraw.addEventListener("click", () => {
    draft = null;
    setMode(true);
    save.disabled = true;
  });

  button.addEventListener("click", () => {
    if (placing) return setMode(false);
    if (!chooser.open) chooser.showModal();
  });
  cancel.addEventListener("click", () => { setMode(false); button.focus(); });
  manager.addEventListener("selection", () => { dirty = true; });

  window.addEventListener("keydown", event => {
    if (chooser.open) return;
    if (event.key === "Escape") {
      if (placing) { setMode(false); button.focus(); } else manager.select(null);
      return;
    }
    if (!placing || /INPUT|TEXTAREA|SELECT/.test(event.target.tagName)) return;
    if (draft && event.key === "Enter" && event.target.tagName !== "BUTTON") {
      event.preventDefault();
      save.click();
    } else if (event.key === "Enter" && vertices.length >= 2) { event.preventDefault(); closePlot(); }
    else if (event.key === "Backspace" && vertices.length) {
      event.preventDefault();
      removeLastCorner();
    }
  });

  map.addEventListener("pointerdown", event => {
    if (!placing) return;
    event.stopPropagation();
    // Right-click steps back one corner.
    if (event.isPrimary && event.button === 2) {
      event.preventDefault();
      if (!pointer && !dragging) removeLastCorner();
      return;
    }
    if (!event.isPrimary || event.button !== 0) return;
    map.setPointerCapture(event.pointerId);
    pointer = {id:event.pointerId, x:event.clientX, y:event.clientY};
    lastPosition = [event.clientX,event.clientY];
    hover = gridPointAt(...lastPosition);
    if (draft) {
      const poly = draft.poly;
      let index = -1, distance = 16;
      poly.forEach((point,i) => {
        const [x,y] = camera.screenAt(...project(...point));
        const d = Math.hypot(x-event.clientX,y-event.clientY);
        if (d < distance) { distance = d; index = i; }
      });
      if (index < 0) { pointer = null; map.releasePointerCapture(event.pointerId); return; }
      Object.assign(pointer,{index,poly});
    } else if (!vertices.length) dragStart = hover;
    updatePreview();
  });

  // Keep the browser menu away while placing; right-click is the undo.
  map.addEventListener("contextmenu", event => {
    if (!placing) return;
    event.preventDefault();
    event.stopPropagation();
  });

  // Double-click accepts the shape as drawn. The first click of the pair has
  // already set the final corner; the second lands on it and adds nothing.
  map.addEventListener("dblclick", event => {
    if (!placing) return;
    event.preventDefault();
    event.stopPropagation();
    if (dragging || pointer || vertices.length < 2) return;
    closePlot();
  });

  map.addEventListener("pointermove", event => {
    if (!placing || !event.isPrimary) return;
    if (pointer) event.stopPropagation();
    lastPosition = [event.clientX,event.clientY];
    const point = gridPointAt(...lastPosition);
    if (!near(point,hover)) dirty = true;
    hover = point;
    if (pointer && dragStart && !vertices.length && Math.hypot(event.clientX-pointer.x,event.clientY-pointer.y) > 6) {
      dragging = true;
      map.classList.add("field-corner-set");
    }
    updatePreview();
  });

  map.addEventListener("pointerup", event => {
    if (!pointer || event.pointerId !== pointer.id) return;
    event.stopPropagation();
    lastPosition = [event.clientX,event.clientY];
    hover = gridPointAt(...lastPosition);
    if (draft) {
      updatePreview();
      pointer = null;
      const reason = invalid;
      review(reason ? draft : preview);
      if (reason) fail(reason);
      return;
    }
    pointer = null;
    if (dragging) {
      const shape = rectShape(dragStart, hover);
      dragging = false; dragStart = null;
      commit(shape);
      return;
    }
    dragStart = null;
    const corner = nextCorner();
    if (!corner) return;
    if (vertices.length >= 3 && corner === vertices[0]) { closePlot(); return; }
    if (vertices.length && near(corner, vertices.at(-1))) return;
    vertices.push(corner);
    map.classList.add("field-corner-set");
    status.textContent = DRAWING;
    previewKey = "\u0000"; updatePreview();
  });

  map.addEventListener("pointercancel", () => {
    if (!pointer) return;
    pointer = null; dragging = false; dragStart = null;
    updatePreview();
  });

  function trace(points, close = true) {
    points.forEach(([u,v],i) => {
      const [sx,sy] = camera.screenAt(...project(u,v));
      if (!i) context.moveTo(sx,sy); else context.lineTo(sx,sy);
    });
    if (close) context.closePath();
  }
  function outline(field) {
    fieldCorners(field).forEach(([x,y],i) => {
      const [sx,sy] = camera.screenAt(x,y);
      if (!i) context.moveTo(sx,sy); else context.lineTo(sx,sy);
    });
    context.closePath();
  }
  function boundary(points,closed=false) {
    context.beginPath();
    trace(points,closed);
    context.strokeStyle="#35220ced"; context.lineWidth=4.5; context.stroke();
    context.strokeStyle=flashUntil ? "#ff9677" : "#ffdf4b";
    context.lineWidth=2.5; context.stroke();
  }

  // PI node: dark halo, bold ground-plane diamond, ink outline and a centre
  // pip marking the exact grid intersection. `ring` adds a snap highlight.
  function marker([u,v], fill, size = 5, ring = null) {
    const [x,y] = camera.screenAt(...project(u,v));
    const diamond = s => {
      context.beginPath();
      context.moveTo(x,y-s);context.lineTo(x+s*1.6,y);context.lineTo(x,y+s);context.lineTo(x-s*1.6,y);context.closePath();
    };
    context.save();
    context.lineJoin = "round";
    diamond(size+3.2);
    context.fillStyle = "#1d150b4d"; context.fill();
    if (ring) {
      context.beginPath();
      context.ellipse(x,y,size*3.1,size*1.95,0,0,Math.PI*2);
      context.strokeStyle = "#362917"; context.lineWidth = 3.4; context.stroke();
      context.strokeStyle = ring; context.lineWidth = 1.8; context.stroke();
    }
    diamond(size);
    context.fillStyle = fill; context.fill();
    context.strokeStyle = "#2a1f10"; context.lineWidth = 2; context.stroke();
    context.beginPath();
    context.arc(x,y,Math.max(1.3,size*.26),0,Math.PI*2);
    context.fillStyle = "#362917"; context.fill();
    context.restore();
  }

  const tool = {
    get placing() { return placing; },
    get editing() { return editing; },
    edit(field) {
      if (!field || field.pastureType || placing) return;
      focus();
      editing = field;
      pastureType = null;
      house = null;
      manager.select(null);
      setMode(true);
      review(shapeFromPoly(fieldPoly(field)));
    },
    // Lay out a garden plot against a house, using the same drag/corner tool.
    garden(target) {
      if (!target) return;
      if (chooser.open) chooser.close();
      if (placing) setMode(false);
      focus();
      pastureType = GARDEN;
      house = target;
      manager.select(null);
      setMode(true);
    },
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
        hover = gridPointAt(...lastPosition);
        updatePreview();
      }
      if (flashUntil && now >= flashUntil) {
        flashUntil = 0;
        if (draft) { previewKey = null; updatePreview(); }
        dirty = true;
      }
      if (!dirty && !moved) return;
      dirty = false;
      context.setTransform(ratio,0,0,ratio,0,0);
      context.clearRect(0,0,canvas.width/ratio,canvas.height/ratio);
      if (manager.selected && lod !== 2) {
        context.beginPath();
        outline(manager.selected);
        context.strokeStyle = "#362917"; context.lineWidth = 4; context.stroke();
        context.strokeStyle = "#ffd76b"; context.lineWidth = 2; context.stroke();
      }
      if (!placing) return;
      // Show which house the garden belongs to.
      if (house) {
        context.beginPath();
        outline(house);
        context.setLineDash([4,3]);
        context.strokeStyle = "#362917"; context.lineWidth = 3.5; context.stroke();
        context.strokeStyle = "#9fe07a"; context.lineWidth = 1.8; context.stroke();
        context.setLineDash([]);
      }
      const next = nextCorner();
      if (preview) {
        context.beginPath();
        trace(preview.poly);
        context.fillStyle = flashUntil ? "#f1685170" : invalid ? "#d0a34e48" : "#cbd65d55";
        context.fill();
      }
      drawPlacementGrid(context,camera,next,(u,v)=>manager.cellReason(u,v,editing));
      if (editing) {
        context.beginPath();
        outline(editing);
        context.setLineDash([5,4]);
        context.strokeStyle = "#ffdc83"; context.lineWidth = 2; context.stroke();
        context.setLineDash([]);
      }
      if (draft || dragging) {
        boundary(preview.poly,true);
        for (const point of preview.poly) marker(point,invalid ? "#ff9677" : "#ffdf4b",5);
        if (dragging || pointer) marker(hover,"#fff9d7",5,"#ffdf4b");
        return;
      }

      const first = vertices[0], last = vertices.at(-1);
      const closing = vertices.length >= 3 && next === first;
      const live = last && !near(last,next);
      // Solid yellow follows the actual snapped PI. Only the suggested
      // return to the start is dashed.
      if (preview && !closing) {
        context.beginPath();
        trace([next,...joinPath(next,first),first],false);
        context.setLineDash([5,4]);
        context.strokeStyle="#382913ad"; context.lineWidth=3; context.stroke();
        context.strokeStyle="#ffe590"; context.lineWidth=1.5; context.stroke();
        context.setLineDash([]);
      }
      if (last) boundary(live ? [...vertices,next] : vertices);
      for (let i=1;i<vertices.length;i++) marker(vertices[i],"#ffdf4b",4.6);
      if (first) marker(first,vertices.length>=3 ? "#9fe07a" : "#ffdf4b",5.5,closing ? "#9fe07a" : null);
      if (!closing && (!last || live)) marker(next,"#fff9d7",5,"#ffdf4b");
    },
  };
  return tool;
}
