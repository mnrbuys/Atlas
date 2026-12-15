import { buildingLOD } from "../systems/BuildingRenderer.js";
import { clamp, fade, mix } from "../math.js";
import { COUNTRYSIDE_ZOOM, DETAIL_THRESHOLD, MAP_HEIGHT, MAP_SCALE, MAP_WIDTH, MAX_ZOOM, MIN_ZOOM, TERRAIN_FADE_END } from "../config.js";
import { project, unproject } from "../world/grid.js";
import { ROAD_SURFACES } from "../world/roads.js";
import { features, places } from "../world/geography.js";
import { RIVER_LABEL_FULL_ZOOM, RIVER_LABEL_ZOOM, visibleRiverPoints } from "../world/river-names.js";
import { drawIcon, icon } from "./decoration.js";

const el = id => document.getElementById(id);

export function createHud(camera, roads, riverNames, towns) {
  const centres = new Map(towns);
  const labels = el("labels");
  const directory = el("places");
  const regionalTab = el("regional");
  const countrysideTab = el("countryside");
  const settlementTab = el("settlement");
  const helpToggle = el("help-toggle");
  const controls = el("controls");
  const placesToggle = el("places-toggle");
  const zoomIn = el("zoom-in");
  const zoomOut = el("zoom-out");
  const tabs = [[regionalTab, "regional"], [countrysideTab, "countryside"], [settlementTab, "settlement"]];
  let selected = places[0];
  let activeHUD = "";
  let previousMode = null;
  let previousView = "";
  let labelOpacity = -1;
  const mapLabels = [];
  const riverLabels = [];
  const realmRibbon = el("realm-ribbon");
  const ribbonName = el("realm-ribbon-name");

  const subregionRibbon = el("subregion-ribbon-name");
  const subregionLabels = [];
  // Lets a new game claim the district a player picks, from a label or a map click.
  let visitHook = null;
  function visitSubregion(place) {
    camera.flyTo(...place.point, COUNTRYSIDE_ZOOM);
    visitHook?.(place);
  }
  function addSubregionLabels(places) {
    for (const place of places) {
      const label = document.createElement("button");
      label.type = "button";
      label.className = "map-label subregion";
      label.textContent = place.name;
      label.title = place.kind;
      label.setAttribute("aria-label", `Visit ${place.name} · ${place.kind}`);
      label.addEventListener("click", () => visitSubregion(place));
      label.hidden = true;
      labels.append(label);
      subregionLabels.push({...place, label});
    }
  }

  function setupLabels() {
    for (const place of places) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.place = place.id;
      button.setAttribute("aria-pressed", String(place === selected));
      const detail = document.createElement("span");
      const name = document.createElement("strong");
      name.textContent = place.name;
      const kind = document.createElement("small");
      kind.textContent = place.kind;
      detail.append(name, kind);
      button.append(icon(place.icon), detail, icon("chevron", "chevron"));
      button.addEventListener("click", () => {
        choosePlace(place);
        placesToggle.setAttribute("aria-expanded", "false");
      });
      directory.append(button);
      if (place.viewpoint) continue;

      const label = document.createElement(place.region ? "div" : "button");
      label.className = `map-label ${place.region ? "region" : "town"}`;
      if (place.region) {
        label.textContent = place.name;
        const small = document.createElement("small");
        small.textContent = place.kind;
        label.append(small);
      } else {
        label.type = "button";
        label.dataset.place = place.id;
        label.setAttribute("aria-pressed", String(place === selected));
        label.title = `Center on ${place.name}`;
        const seal = document.createElement("span");
        seal.className = "town-seal";
        seal.append(icon(place.icon));
        const nameLabel = document.createElement("span");
        nameLabel.className = "town-name";
        nameLabel.textContent = place.name;
        const kindLabel = document.createElement("span");
        kindLabel.className = "map-kind";
        kindLabel.textContent = place.kind;
        label.append(seal, nameLabel, kindLabel);
        label.addEventListener("click", () => choosePlace(place));
      }
      mapLabels.push({label, ...place, town: !place.region});
      labels.append(label);
    }
    for (const feature of features) {
      const label = document.createElement("div");
      label.className = "map-label " + feature.style;
      label.textContent = feature.name;
      mapLabels.push({label, ...feature, secondary: true});
      labels.append(label);
    }
    for (const river of riverNames) {
      const label = document.createElement("div");
      label.className = "map-label river-name";
      label.textContent = river.name;
      label.hidden = true;
      riverLabels.push({ ...river, label });
      labels.append(label);
    }
  }

  function updateRoadTimes(place) {
    const links = roads.filter(({from, to}) => from === place.id || to === place.id);
    el("road-links").hidden = !links.length;
    el("road-links-title").textContent = "Roads from " + place.name;
    const rows = links.sort((a, b) => a.hours - b.hours).map(({from, to, surface, hours}) => {
      const destination = places.find(item => item.id === (from === place.id ? to : from));
      const {label} = ROAD_SURFACES[surface];
      const row = document.createElement("li");
      const name = document.createElement("strong");
      name.textContent = destination.name + " · ~" + Math.round(hours) + " h on foot";
      const detail = document.createElement("small");
      detail.textContent = label;
      row.append(name, detail);
      return row;
    });
    el("road-times").replaceChildren(...rows);
  }

  function selectPlace(place) {
    selected = place;
    updateRoadTimes(place);
    document.querySelectorAll("[data-place]").forEach(button => {
      button.setAttribute("aria-pressed", String(button.dataset.place === selected.id));
      button.querySelectorAll(".icon").forEach(drawIcon);
    });
  }

  function choosePlace(place) {
    selectPlace(place);
    if (place.viewpoint) camera.flyTo(place.x, place.y, place.zoom ? place.zoom * (camera.narrow ? .79 : 1) : camera.narrow ? .9 : 1.11);
    else if (place.region) camera.flyTo(place.x, place.y, .15 / MAP_SCALE);
    else {
      const centre = centres.get(place.name);
      const [x,y] = centre ? project(...centre) : [place.x,place.y];
      camera.flyTo(x, y, camera.settlementZoom);
    }
  }

  function resetCamera() {
    selectPlace(places[0]);
    camera.fitIsland();
  }

  function centerDetailed() {
    choosePlace(selected.region ? places[0] : selected);
  }

  function centerRegional() {
    camera.fitIsland();
  }

  function update(chunkCount, detailOpacity, realm, subregion, showSubregions) {
    const [u, v] = unproject(camera.x, camera.y);
    const coordinates = `${clamp(Math.floor(u), 0, MAP_WIDTH - 1)} / ${clamp(Math.floor(v), 0, MAP_HEIGHT - 1)}`;
    const zoomText = `${camera.zoom.toFixed(camera.zoom < .1 ? 3 : 2)}×`;
    const nextHUD = coordinates + " " + zoomText + " " + chunkCount;
    if (nextHUD !== activeHUD) {
      el("coordinates").textContent = coordinates;
      el("zoom-value").textContent = zoomText;
      el("chunks").textContent = chunkCount;
      activeHUD = nextHUD;
    }
    const mode = camera.zoom > DETAIL_THRESHOLD ? "settlement"
      : camera.zoom >= TERRAIN_FADE_END ? "countryside" : "regional";
    if (previousMode !== mode) {
      for (const [tab, name] of tabs) {
        tab.setAttribute("aria-pressed", String(name === mode));
        tab.querySelectorAll(".icon").forEach(drawIcon);
      }
      document.body.dataset.view = mode;
      previousMode = mode;
    }
    const base = {settlement:"Settlement", countryside:"Countryside", regional:"Regional atlas"}[mode];
    const ribbon = mode === "countryside" && realm;
    realmRibbon.hidden = !ribbon;
    if (ribbon && ribbonName.textContent !== realm.name) ribbonName.textContent = realm.name;
    subregionRibbon.hidden = !ribbon || !subregion;
    if (subregion && subregionRibbon.textContent !== subregion.name) subregionRibbon.textContent = subregion.name;
    const view = realm && !ribbon ? `${base} · ${realm.name}` + (mode === "settlement" && subregion ? ` · ${subregion.name}` : "") : base;
    if (view !== previousView) {
      el("current-view").textContent = view;
      el("current-view").title = realm && !ribbon ? `${realm.name}, ${realm.kind} (1066)` : "";
      previousView = view;
    }
    zoomIn.disabled = camera.targetZoom >= MAX_ZOOM;
    zoomOut.disabled = camera.targetZoom <= MIN_ZOOM;
    const [a, b, c, d] = camera.projection;
    const [tileX, tileY] = project(1, 0);
    const pixelsPerTile = Math.hypot(a * tileX + c * tileY, b * tileX + d * tileY) * camera.zoom;
    const scaleInTiles = [1, 2, 3, 5, 10, 20, 30, 50, 75, 100, 150, 200, 300, 500, 750, 1000, 1500, 2000]
      .filter(tiles => tiles * pixelsPerTile <= 121).at(-1) ?? 1;
    el("scale-label").textContent = `${scaleInTiles} ${scaleInTiles === 1 ? "tile" : "tiles"}`;
    el("scale-bar").style.width = `${scaleInTiles * pixelsPerTile}px`;
    const paperOpacity = 1 - detailOpacity;
    if (paperOpacity !== labelOpacity) {
      el("paper").style.opacity = paperOpacity;
      labelOpacity = paperOpacity;
    }
    el("compass").style.transform = "rotate(" + Math.atan2(a * tileX - c * tileY, d * tileY - b * tileX) + "rad)";
    const labelScale = clamp(camera.zoom / .42, camera.narrow ? .68 : .80, 1.13);
    const markers = [];
    const occupied = [];
    labels.classList.toggle("settlement-banners", buildingLOD(camera.zoom) === 2);
    for (const item of mapLabels) {
      const [x, y] = camera.screenAt(item.x, item.y);
      const margin = camera.narrow ? 27 : 42;
      const outside = x < margin || x > camera.width - margin || y < 73 || y > camera.height - 48;
      const opacity = item.town ? clamp((.96 - camera.zoom) / .30, 0, 1)
        : item.region ? clamp((.63 - camera.zoom) / .23, 0, 1) : paperOpacity;
      const collides = item.town && camera.zoom < .18
        && markers.some(([mx, my]) => Math.abs(x - mx) < 62 && Math.abs(y - my) < 20);
      item.label.hidden = (mode !== "regional" && item.region) || opacity < .025 || outside || collides || (item.secondary && camera.zoom > .18);
      if (item.label.hidden) continue;
      if (item.town) markers.push([x, y]);
      occupied.push([x, item.town ? y - 20 : y, item.name.length * (item.town ? 3.6 : 5.5) + 12, item.town ? 15 : 19]);
      item.label.style.opacity = opacity;
      item.label.style.transform = `translate(${x}px,${y}px) translate(-50%,${item.town ? "-30px" : "-50%"}) scale(${labelScale}) rotate(${item.angle ?? 0}deg)`;
    }
    const riverOpacity = fade(clamp((camera.zoom - RIVER_LABEL_ZOOM) / (RIVER_LABEL_FULL_ZOOM - RIVER_LABEL_ZOOM), 0, 1));
    const riverBounds = riverOpacity > 0 ? camera.bounds() : null;
    for (const { label, name, sections } of riverLabels) {
      label.hidden = true;
      if (!riverBounds) continue;
      const visible = visibleRiverPoints(sections, camera, riverBounds);
      if (!visible.length) continue;
      const halfWidth = name.length * (camera.narrow ? 3.2 : 3.9) + 6;
      const offsets = detailOpacity > .5 ? [-12, 12, -27, 27] : [0, 18, -18, 27, -27];
      let best, score = Infinity, fallback, fallbackScore = Infinity;
      for (const [sx, sy] of visible) {
        const x = clamp(sx, halfWidth + 10, camera.width - halfWidth - 10);
        for (const offset of offsets) {
          const y = clamp(sy + offset, 75, camera.height - 48);
          const dy = y - sy;
          const rank = (sx - camera.originX) ** 2 + (sy - camera.originY) ** 2
            + 10 * ((x - sx) ** 2 + dy ** 2);
          if (rank < fallbackScore) {
            fallback = [x, y, dy];
            fallbackScore = rank;
          }
          if (rank >= score || occupied.some(([mx, my, width, height]) =>
            Math.abs(mx - x) < width + halfWidth && Math.abs(my - y) < height + 9)) continue;
          best = [x, y, dy];
          score = rank;
        }
      }
      const [x, y, dy] = best ?? fallback;
      occupied.push([x, y, halfWidth, 10]);
      label.hidden = false;
      label.style.opacity = riverOpacity;
      label.style.setProperty("--river-leader-length", clamp(Math.abs(dy) - 8, 0, 22) + "px");
      label.style.setProperty("--river-leader-top", dy > 0 ? "auto" : "100%");
      label.style.setProperty("--river-leader-bottom", dy > 0 ? "100%" : "auto");
      label.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
    }
    const districtSize = mix(camera.narrow ? 10 : 11, 15, clamp((camera.zoom - .005) / .012, 0, 1));
    labels.style.setProperty("--district-label-size", districtSize + "px");
    for (const {label, name, point} of subregionLabels) {
      label.hidden = true;
      if (!showSubregions || mode !== "regional") continue;
      const [x, y] = camera.screenAt(...point);
      const width = name.length * districtSize * .25 + 6;
      if (x < Math.max(38, width) || x > camera.width - Math.max(38, width)
        || y < 77 || y > camera.height - 49
        || occupied.some(([px, py, w, h]) => Math.abs(x - px) < w + width && Math.abs(y - py) < h + 10)) continue;
      occupied.push([x, y, width, 9]);
      label.hidden = false;
      label.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
    }
  }

  function closeHelp() {
    controls.hidden = true;
    helpToggle.setAttribute("aria-expanded", "false");
  }


  el("biome-legend").open = !camera.narrow;
  setupLabels();
  updateRoadTimes(selected);
  document.querySelectorAll(".icon").forEach(drawIcon);
  regionalTab.addEventListener("click", centerRegional);
  countrysideTab.addEventListener("click", () => camera.flyTo(selected.x, selected.y, COUNTRYSIDE_ZOOM));
  settlementTab.addEventListener("click", centerDetailed);
  zoomIn.addEventListener("click", () => camera.aimZoom(camera.targetZoom * 1.28));
  zoomOut.addEventListener("click", () => camera.aimZoom(camera.targetZoom / 1.28));
  el("recenter").addEventListener("click", resetCamera);
  placesToggle.addEventListener("click", () => {
    const expanded = placesToggle.getAttribute("aria-expanded") === "true";
    placesToggle.setAttribute("aria-expanded", String(!expanded));
  });
  helpToggle.addEventListener("click", () => {
    controls.hidden = !controls.hidden;
    helpToggle.setAttribute("aria-expanded", String(!controls.hidden));
  });
  document.addEventListener("pointerdown", event => {
    if (!controls.hidden && !controls.contains(event.target) && !helpToggle.contains(event.target)) closeHelp();
  });
  window.addEventListener("keydown", event => {
    if (event.key === "Escape" && !controls.hidden) {
      closeHelp();
      helpToggle.focus();
    }
  });

  function focusPlace(id) {
    const place = id && places.find(entry => entry.id === id || entry.legacyId === id);
    if (!place) return false;
    choosePlace(place);
    return true;
  }

  return {refreshRoads: () => updateRoadTimes(selected), labels, update, resetCamera, focusPlace, addSubregionLabels, visitSubregion,
    onVisitSubregion(callback) { visitHook = callback; } };
}
