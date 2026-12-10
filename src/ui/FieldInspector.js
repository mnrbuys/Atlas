import { CROPS, PASTURE_TYPES, fieldGrowthPercent, pastureCapacity } from "../systems/FieldManager.js";
import { PLACEMENT_CELLS_PER_TILE, project } from "../world/grid.js";

const pastureName = field => field.pastureType === "pasture" ? "Pasture" : PASTURE_TYPES[field.pastureType] ? PASTURE_TYPES[field.pastureType] + " pasture" : null;

export function createFieldInspector(panel, manager, signs) {
  const heading = panel.querySelector("h2");
  const name = panel.querySelector("#field-name");
  const size = panel.querySelector("#field-tile-count");
  const crop = panel.querySelector("#field-crop");
  const cropLabel = panel.querySelector('label[for="field-crop"]');
  const nameLabel = panel.querySelector('label[for="field-name"]');
  const season = panel.querySelector("#field-crop-season");
  const stage = panel.querySelector("#field-growth");
  const bar = panel.querySelector("#field-fertility");
  const fertility = panel.querySelector("#field-fertility-value");
  const replow = panel.querySelector("#field-replow");
  const demolition = panel.querySelector("#field-demolish");
  const confirmation = panel.querySelector("#field-confirm");
  const keep = panel.querySelector("#field-keep");
  const messages = panel.querySelector("#field-message");
  const markers = new Map();
  let current;
  let previous = "";

  function collapseDemolition() {
    confirmation.hidden = true;
    demolition.hidden = false;
  }
  function syncSelection() {
    current = manager.selected;
    panel.hidden = !current;
    collapseDemolition();
    messages.textContent = "";
    previous = "";
    if (!current) return;
    const pasture = Boolean(current.pastureType), kind = pasture ? "Pasture" : "Field";
    heading.textContent = kind + " Inspector";
    panel.setAttribute("aria-label",heading.textContent);
    nameLabel.textContent = kind + " name";
    cropLabel.textContent = pasture ? "Livestock" : "Crop";
    crop.replaceChildren();
    const options = pasture ? PASTURE_TYPES : CROPS;
    for (const [key,entry] of Object.entries(options)) crop.add(new Option(pasture ? entry : entry.name,key));
    name.value = current.name;
    crop.value = current.pastureType ?? current.crop;
    replow.hidden = pasture;
    bar.hidden = pasture;
    fertility.parentElement.hidden = pasture;
    stage.parentElement.hidden = pasture;
    demolition.textContent = "Demolish " + kind;
    keep.textContent = "Keep " + kind;
    confirmation.querySelector("p").textContent = `Remove this ${kind.toLowerCase()} and restore the original ground?`;
    const area = (current.u1-current.u0) * (current.v1-current.v0);
    const cells = area * PLACEMENT_CELLS_PER_TILE ** 2;
    size.textContent = cells + " cells";
    size.title = area + (area === 1 ? " map tile" : " map tiles");
    size.setAttribute("aria-label", size.textContent + ", " + size.title);
    if (pasture) showCapacity(current);
  }
  function showCapacity(field) {
    const max = pastureCapacity(field);
    season.textContent = `Maximum capacity: ${max} ${max === 1 ? "animal" : "animals"}`;
  }
  manager.addEventListener("selection",syncSelection);
  name.addEventListener("input", () => { if (current) manager.rename(current,name.value); });
  name.addEventListener("change", () => { if (current) name.value=current.name; });
  name.addEventListener("keydown", event => {
    if(event.key==="Enter") { event.preventDefault(); name.blur(); }
  });
  crop.addEventListener("change", () => {
    if (!current) return;
    if (current.pastureType) {
      if (manager.assignPasture(current,crop.value)) messages.textContent = crop.value === "pasture" ? "Pasture unassigned." : PASTURE_TYPES[crop.value] + " designated.";
      showCapacity(current);
    } else {
      manager.changeCrop(current,crop.value);
      messages.textContent = "";
    }
    previous = "";
  });
  replow.addEventListener("click", () => {
    if (!current || current.pastureType) return;
    manager.replow(current);
    messages.textContent = current.crop==="fallow" ? "Field re-plowed." : "Field re-plowed. Sowing follows the crop’s season.";
  });
  panel.querySelector("#field-close").addEventListener("click", () => manager.select(null));
  demolition.addEventListener("click", () => {
    confirmation.hidden=false;
    demolition.hidden=true;
    keep.focus();
  });
  keep.addEventListener("click", () => { collapseDemolition(); demolition.focus(); });
  panel.querySelector("#field-remove").addEventListener("click", () => { if (current) manager.demolish(current); });

  return {
    update(camera, lod) {
      if (current && !current.pastureType) {
        const percent = Math.round(current.fertility);
        const snapshot = [current.crop,current.stage,percent].join("/");
        if (snapshot !== previous) {
          stage.textContent = current.stage;
          season.textContent = CROPS[current.crop].label;
          bar.value = percent;
          fertility.textContent = percent+"%";
          previous = snapshot;
        }
      }
      for (const [field, marker] of markers) {
        if (manager.fields.includes(field)) continue;
        marker.remove();
        markers.delete(field);
      }
      for (const field of manager.fields) {
        const center=project((field.u0+field.u1)*.5,(field.v0+field.v1)*.5);
        const [x,y]=camera.screenAt(...center);
        const visible = lod !== 2 && x>28 && y>72 && x<camera.width-28 && y<camera.height-65;
        let marker=markers.get(field);
        if(!visible){ if(marker)marker.hidden=true; continue; }
        if(!marker){
          marker=document.createElement("span");
          marker.className="field-sign";
          signs.appendChild(marker);
          markers.set(field,marker);
        }
        marker.hidden=false;
        const pasture = pastureName(field);
        const growth = pasture ? "" : fieldGrowthPercent(field,manager.tick) + "%";
        const text = pasture ? (lod===0 && field.name !== pasture ? field.name + " · " + pasture : pasture)
          : lod === 0 ? field.name + " · " + growth : "🌾 " + CROPS[field.crop].name + " · " + growth;
        if (marker.textContent !== text) marker.textContent = text;
        marker.classList.toggle("town-field-sign",lod === 1);
        marker.style.transform="translate("+x+"px,"+y+"px) translate(-50%,-155%)";
        marker.classList.toggle("is-selected",field===current);
      }
    },
  };
}
