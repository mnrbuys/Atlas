import { buildingLOD } from "../systems/BuildingRenderer.js";
import { BUILD_CATEGORIES, BUILDINGS, placementHint } from "../systems/BuildingManager.js";
import { PLACEMENT_CELLS_PER_TILE, snapPlacementCell, unproject } from "../world/grid.js";
export function createBuildMenu(root, map, camera, manager, {focus, onStart}) {
  const button = root.querySelector("#build-toggle");
  // The icon-only control lives in the HUD, immediately beside Field.
  button.replaceChildren();
  const icon = document.createElementNS("http://<scrubbed-url-domain>/2000/svg", "svg");
  icon.setAttribute("class", "icon");
  icon.setAttribute("width", "24");
  icon.setAttribute("height", "24");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("fill", "none");
  icon.setAttribute("stroke", "currentColor");
  icon.setAttribute("stroke-width", "1.5");
  icon.setAttribute("stroke-linecap", "round");
  icon.setAttribute("stroke-linejoin", "round");
  icon.setAttribute("aria-hidden", "true");
  const shape = document.createElementNS("http://<scrubbed-url-domain>/2000/svg", "path");
  shape.setAttribute("d", "M3 21h18M5 21V10l7-6 7 6v11M9 21v-7h6v7M4 10h16M12 4v6");
  icon.append(shape);
  button.append(icon);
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
  let rotation = 0;
  let cursor = null;
  let placement = null;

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
      if (entry.category !== id) continue;
      const item = document.createElement("button");
      item.type = "button";
      item.className = "build-item";
      const name = document.createElement("strong");
      name.textContent = entry.name;
      const description = document.createElement("span");
      description.textContent = entry.width + " × " + entry.height + " cells"
        + (entry.constraint ? " · " + placementHint(entry.id) : "");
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

  function finish(text = "") {
    blueprint = null;
    placement = null;
    cursor = null;
    map.classList.remove("placing-building");
    actions.hidden = true;
    message(text);
  }

  function start(entry) {
    onStart();
    focus();
    open(false);
    blueprint = entry;
    rotation = 0;
    cursor = null;
    placement = null;
    map.classList.add("placing-building");
    actions.hidden = false;
    message(entry.name + " · " + PLACEMENT_CELLS_PER_TILE + " × " + PLACEMENT_CELLS_PER_TILE + " grid per tile. " + placementHint(entry.id));
    rotate.focus();
  }

  function update(force = false) {
    if (!blueprint || !cursor) return;
    if (buildingLOD(camera.zoom) === 2) {
      placement = null;
      message(blueprint.name + " · Zoom in to build.");
      return;
    }
    const [u, v] = unproject(...camera.worldAt(...cursor)).map(snapPlacementCell);
    if (!force && placement?.rect?.u0 === u && placement.rect.v0 === v && placement.rotation === rotation) return;
    const result = manager.validate(blueprint.id, u, v, rotation);
    placement = {type: blueprint.id, rotation, ...result};
    message(blueprint.name + " · " + (result.reason || "Ready to build"), Boolean(result.reason));
  }

  function rotatePlan() {
    if (!blueprint) return;
    rotation = (rotation + 1) % 4;
    update(true);
    if (!cursor) message(blueprint.name + " · Rotated " + rotation * 90 + "°");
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
    placeAt(x, y) {
      if (!blueprint) return false;
      cursor = [x, y];
      update(true);
      if (!placement || placement.reason) return true;
      const building = manager.create(blueprint.id, placement.rect.u0, placement.rect.v0, rotation);
      if (building) finish(blueprint.name + " constructed.");
      return true;
    },
  };
}
