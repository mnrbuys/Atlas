import { placementGrid } from "../render/placement-grid.js";
import { buildingLOD } from "../systems/BuildingRenderer.js";
import { BUILD_CATEGORIES, BUILDINGS, buildingFootprint, entranceSegment, placementHint } from "../systems/BuildingManager.js";
import { PLACEMENT_CELL_SIZE, PLACEMENT_CELLS_PER_TILE, project, snapPlacementCell, unproject } from "../world/grid.js";
import { randomStallAppearance } from "../world/market-stall.js";

// Q turns the building clockwise on screen in 45° steps. A diagonal placement
// reads 45° anticlockwise of the square one with the same rotation, so each
// square orientation is followed by the next rotation turned onto the diagonal.
// Quays and jetties stay square to the grid and turn in 90° steps.
const HEADINGS = 8;
const headingRotation = heading => heading & 1 ? ((heading + 1) >> 1) & 3 : heading >> 1;
const headingDiagonal = heading => (heading & 1) === 1;
const COMPASS = ["east", "south-east", "south", "south-west", "west", "north-west", "north", "north-east"];

// Screen compass direction the entrance faces (north is up the screen).
function entranceFacing(placement) {
  if (placement?.type === "timber-quay") return "";
  const entrance = placement?.rect && entranceSegment({...placement.rect, ...placement});
  if (!entrance) return "";
  const [x, y] = project(...entrance.out);
  return COMPASS[((Math.round(Math.atan2(y, x) / (Math.PI / 4)) % 8) + 8) % 8];
}

export function createBuildMenu(root, map, camera, manager, {focus, onStart}) {
  const button = root.querySelector("#build-toggle");
  button.replaceChildren();
  const icon = document.createElement("canvas");
  icon.className = "icon";
  icon.width = 48;
  icon.height = 48;
  icon.style.width = "24px";
  icon.style.height = "24px";
  icon.setAttribute("aria-hidden", "true");
  button.append(icon);
  function drawConstructIcon() {
    const pen = icon.getContext("2d");
    pen.clearRect(0, 0, 48, 48);
    pen.save();
    pen.scale(2, 2);
    // Match the same computed foreground color as the adjacent HUD canvases.
    const neighbour = document.querySelector("#road-toggle canvas, #road-demolish canvas, .field-tools canvas.icon");
    pen.strokeStyle = getComputedStyle(neighbour ?? button).color;
    pen.lineWidth = 1.5;
    pen.lineJoin = "round";
    pen.lineCap = "round";
    pen.beginPath();
    pen.moveTo(3, 21); pen.lineTo(21, 21);
    pen.moveTo(5, 21); pen.lineTo(5, 10); pen.lineTo(12, 4); pen.lineTo(19, 10); pen.lineTo(19, 21);
    pen.moveTo(9, 21); pen.lineTo(9, 14); pen.lineTo(15, 14); pen.lineTo(15, 21);
    pen.moveTo(4, 10); pen.lineTo(20, 10);
    pen.stroke();
    pen.restore();
  }
  drawConstructIcon();
  button.addEventListener("mouseenter", drawConstructIcon);
  button.addEventListener("focus", drawConstructIcon);
  button.addEventListener("mouseleave", drawConstructIcon);
  button.addEventListener("blur", drawConstructIcon);
  button.setAttribute("aria-label", "Construct");
  button.title = "Construct";
  const drawer = root.querySelector("#build-drawer");
  const tabs = root.querySelector("#build-tabs");
  const list = root.querySelector("#build-list");
  const actions = root.querySelector("#build-actions");
  const rotate = root.querySelector("#build-rotate");
  const cancel = root.querySelector("#build-cancel");
  const status = root.querySelector("#build-status");
  const categories = new Map();
  let currentCategory = BUILD_CATEGORIES[0].id;
  let blueprint = null;
  let heading = 0;
  let cursor = null;
  let placement = null;
  let appearance = null;
  // A founding grant: the next building is raised at once, without builders.
  let grant = null;
  function showCategory(id, focusTab = false) {
    currentCategory = id;
    for (const [category, tab] of categories) {
      const active = category === id;
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
      if (active && focusTab) tab.focus();
    }
    list.setAttribute("aria-labelledby", "build-tab-" + id);
    list.replaceChildren();
    for (const entry of Object.values(BUILDINGS)) {
      // Pastures are designated with the field tool; keep legacy types readable.
      if (entry.category !== id || entry.appearance === "pasture") continue;
      const item = document.createElement("button");
      item.type = "button";
      item.className = "build-item";
      const name = document.createElement("strong");
      name.textContent = entry.name;
      const description = document.createElement("span");
      const occupancy = entry.beds;
      description.textContent = occupancy === undefined
        ? entry.width + " × " + entry.height + " cell" + (entry.width * entry.height === 1 ? "" : "s")
          + (entry.workerCapacity ? ` · ${entry.workerCapacity} worker${entry.workerCapacity === 1 ? "" : "s"}` : "")
          + (entry.seats ? ` · ${entry.seats} pupils` : "")
          + (entry.constraint ? " · " + placementHint(entry.id) : "")
        : `Houses ${occupancy} people`;
      item.append(name, description);
      item.addEventListener("click", () => start(entry));
      list.append(item);
    }
  }
  for (const category of BUILD_CATEGORIES) {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.id = "build-tab-" + category.id;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", "build-list");
    tab.textContent = category.icon + " " + category.name;
    tab.addEventListener("click", () => showCategory(category.id));
    tabs.append(tab);
    categories.set(category.id, tab);
  }
  tabs.addEventListener("keydown", event => {
    const options = [...categories.keys()];
    const index = options.indexOf(currentCategory);
    const next = {ArrowLeft: (index + options.length - 1) % options.length,
      ArrowRight: (index + 1) % options.length, Home: 0, End: options.length - 1}[event.key];
    if (next === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    showCategory(options[next], true);
  });
  showCategory(currentCategory);
  function open(value) {
    drawer.hidden = !value;
    button.setAttribute("aria-expanded", String(value));
    if (value) {
      status.textContent = "";
      categories.get(currentCategory).focus();
    }
  }
  function message(text, invalid = false) {
    if (status.textContent !== text) status.textContent = text;
    status.classList.toggle("blocked", invalid);
  }
  // Dropping a grant (cancel, Escape or another tool) tells its owner, so
  // the founding panel can offer it again.
  function releaseGrant() {
    const dropped = grant;
    grant = null;
    dropped?.onCancel?.();
  }
  function finish(text = "") {
    blueprint = null;
    appearance = null;
    placement = null;
    cursor = null;
    releaseGrant();
    map.classList.remove("placing-building");
    actions.hidden = true;
    message(text);
  }
  function start(entry, options = null) {
    onStart();
    focus();
    open(false);
    if (grant !== options) releaseGrant();
    grant = options;
    blueprint = entry;
    appearance = entry.id === "market-stall" ? randomStallAppearance() : null;
    heading = 0;
    cursor = null;
    placement = null;
    map.classList.add("placing-building");
    actions.hidden = false;
    const turning = entry.squareOnly ? "Q rotates clockwise in 90° steps." : "Q rotates clockwise in 45° steps; the arrow marks the entrance.";
    message(entry.name + (grant ? " · " + grant.label : "") + " · " + PLACEMENT_CELLS_PER_TILE + " × " + PLACEMENT_CELLS_PER_TILE
      + " grid per tile. " + turning + " " + placementHint(entry.id));
    rotate.focus();
  }
  function update(force = false) {
    if (!blueprint || !cursor) return;
    if (buildingLOD(camera.zoom) === 2) {
      placement = null;
      message(blueprint.name + " · Zoom in to build.");
      return;
    }
    const rotation = headingRotation(heading), diagonal = headingDiagonal(heading);
    // Centre the footprint on the cursor so the building turns in place.
    const size = buildingFootprint(blueprint.id, 0, 0, rotation, diagonal);
    const [cu, cv] = unproject(...camera.worldAt(...cursor));
    const u = snapPlacementCell(cu - size.u1 / 2 + PLACEMENT_CELL_SIZE / 2);
    const v = snapPlacementCell(cv - size.v1 / 2 + PLACEMENT_CELL_SIZE / 2);
    if (!force && placement?.rect?.u0 === u && placement.rect.v0 === v
      && placement.rotation === rotation && placement.diagonal === diagonal) return;
    let result = manager.validate(blueprint.id, u, v, rotation, diagonal);
    const extra = !result.reason && grant?.check?.(result.rect);
    if (extra) result = {...result, reason: extra};
    const grid = placementGrid([u+size.u1/2,v+size.v1/2], (x,y)=>manager.cellReason(blueprint.id,x,y));
    placement = {type: blueprint.id, rotation, diagonal, grid, ...result, ...appearance};
    const facing = entranceFacing(placement);
    const ready = result.status && blueprint.squareOnly ? result.status : grant ? "Ready · " + grant.label : "Ready to build";
    message(blueprint.name + " · " + (result.reason || ready)
      + (facing ? " · Entrance faces " + facing : ""), Boolean(result.reason));
  }
  function rotatePlan() {
    if (!blueprint) return;
    heading = (heading + (blueprint.squareOnly ? 2 : 1)) % HEADINGS;
    update(true);
    if (!cursor) message(blueprint.name + " · Rotated " + heading * 45 + "° clockwise");
  }
  button.addEventListener("click", () => {
    finish();
    open(drawer.hidden);
  });
  root.querySelector("#build-close").addEventListener("click", () => { open(false); button.focus(); });
  cancel.addEventListener("click", () => { finish(); button.focus(); });
  rotate.addEventListener("click", rotatePlan);
  map.addEventListener("pointermove", event => {
    if (!blueprint || !event.isPrimary) return;
    cursor = [event.clientX, event.clientY];
    update();
  });
  map.addEventListener("pointerleave", () => {
    if (!blueprint) return;
    cursor = null;
    placement = null;
    message(blueprint.name + " · " + placementHint(blueprint.id));
  });
  map.addEventListener("contextmenu", event => {
    if (!blueprint) return;
    event.preventDefault();
    finish();
  });
  window.addEventListener("keydown", event => {
    if (event.key === "Escape" && (blueprint || !drawer.hidden)) {
      finish();
      open(false);
      button.focus();
    } else if (blueprint && event.key.toLowerCase() === "q" && !event.repeat
      && !event.ctrlKey && !event.altKey && !event.metaKey && !/INPUT|TEXTAREA|SELECT/.test(event.target.tagName)) {
      event.preventDefault();
      rotatePlan();
    }
  });
  return {
    get placement() { return placement; },
    update,
    cancel() { finish(); open(false); },
    // Place one building of this type straight away, with no construction
    // site. `check(rect)` may add a placement rule; `onPlaced` and
    // `onCancel` report the outcome.
    grant(type, options = {}) {
      const entry = BUILDINGS[type];
      if (!entry) return false;
      start(entry, {label: "Raised at once", ...options});
      return true;
    },
    placeAt(x, y) {
      if (!blueprint) return false;
      cursor = [x, y];
      update(true);
      if (!placement || placement.reason) return true;
      const args = [blueprint.id, placement.rect.u0, placement.rect.v0, headingRotation(heading), appearance, headingDiagonal(heading)];
      if (grant) {
        const building = manager.create(...args);
        if (!building) return true;
        const done = grant;
        grant = null;
        finish(blueprint.name + " · Built and ready for work.");
        done.onPlaced?.(building);
        return true;
      }
      const building = manager.place(...args);
      // Keep the quay tool in hand so a run of quays can be laid quickly.
      if (building && blueprint.id === "timber-quay") { placement = null; update(true); message(blueprint.name + " · Construction site placed. Keep clicking to add more."); }
      else if (building) finish(blueprint.name + " · Construction site placed.");
      return true;
    },
  };
}
