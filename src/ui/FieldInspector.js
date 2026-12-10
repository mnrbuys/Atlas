import { CROPS, fieldGrowthPercent } from "../systems/FieldManager.js";
import { PLACEMENT_CELLS_PER_TILE, project } from "../world/grid.js";

const PASTURES = Object.freeze({
  "cow-pasture":"Cattle pasture",
  "horse-pasture":"Horse pasture",
  "sheep-pasture":"Sheep pasture",
});
const pastureName = field => PASTURES[field.pastureType];

export function createFieldInspector(panel, manager, signs) {
  const name = panel.querySelector("#field-name");
  const size = panel.querySelector("#field-tile-count");
  const crop = panel.querySelector("#field-crop");
  const season = panel.querySelector("#field-crop-season");
  const stage = panel.querySelector("#field-growth");
  const bar = panel.querySelector("#field-fertility");
  const fertility = panel.querySelector("#field-fertility-value");
  const replow = panel.querySelector("#field-replow");
  const demolition = panel.querySelector("#field-demolish");
  const confirmation = panel.querySelector("#field-confirm");
  const messages = panel.querySelector("#field-message");
  const markers = new Map();
  let current;
  let previous = "";

  for (const [key, entry] of Object.entries(CROPS)) crop.add(new Option(entry.name,key));
  const pastureOptions = document.createElement("optgroup");
  pastureOptions.label = "Pastures";
  for (const [key,label] of Object.entries(PASTURES)) pastureOptions.append(new Option(label,key));
  crop.append(pastureOptions);
  crop.setAttribute("aria-label","Crop or pasture");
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
    name.value = current.name;
    crop.value = current.pastureType ?? current.crop;
    replow.hidden = Boolean(pastureName(current));
    const area = (current.u1-current.u0) * (current.v1-current.v0);
    const cells = area * PLACEMENT_CELLS_PER_TILE ** 2;
    size.textContent = cells + " cells";
    size.title = area + (area === 1 ? " map tile" : " map tiles");
    size.setAttribute("aria-label", size.textContent + ", " + size.title);
  }
  manager.addEventListener("selection",syncSelection);
  name.addEventListener("input", () => {
    if (current) manager.rename(current,name.value);
  });
  name.addEventListener("change", () => { if (current) name.value=current.name; });
  name.addEventListener("keydown", event => {
    if(event.key==="Enter") { event.preventDefault(); name.blur(); }
  });
  crop.addEventListener("change", () => {
    if (!current) return;
    const wasPasture = Boolean(pastureName(current));
    const next = crop.value;
    if (Object.hasOwn(PASTURES,next)) {
      manager.changeCrop(current,"fallow");
      current.pastureType = next;
      if (current.name === "Field #" + current.id) manager.rename(current,"Pasture #" + current.id);
      messages.textContent = PASTURES[next] + " designated.";
    } else {
      delete current.pastureType;
      manager.changeCrop(current,next);
      if (wasPasture && current.name === "Pasture #" + current.id) manager.rename(current,"Field #" + current.id);
      messages.textContent = "";
    }
    name.value = current.name;
    replow.hidden = Boolean(pastureName(current));
    previous = "";
  });
  replow.addEventListener("click", () => {
    if (!current || pastureName(current)) return;
    manager.replow(current);
    messages.textContent = current.crop==="fallow" ? "Field re-plowed." : "Field re-plowed. Sowing follows the crop’s season.";
  });
  panel.querySelector("#field-close").addEventListener("click", () => manager.select(null));
  demolition.addEventListener("click", () => {
    confirmation.hidden=false;
    demolition.hidden=true;
    panel.querySelector("#field-keep").focus();
  });
  panel.querySelector("#field-keep").addEventListener("click", () => {
    collapseDemolition();
    demolition.focus();
  });
  panel.querySelector("#field-remove").addEventListener("click", () => {
    if (current) manager.demolish(current);
  });

  return {
    update(camera, lod) {
      if (current) {
        const percent = Math.round(current.fertility);
        const pasture = pastureName(current);
        const snapshot = [current.crop,current.stage,percent,pasture].join("/");
        if (snapshot !== previous) {
          stage.textContent = pasture ? "Pasture" : current.stage;
          season.textContent = pasture ?? CROPS[current.crop].label;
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
        const text = pasture ? (lod===0 ? field.name + " · " + pasture : pasture)
          : lod === 0 ? field.name + " · " + growth : "🌾 " + CROPS[field.crop].name + " · " + growth;
        if (marker.textContent !== text) marker.textContent = text;
        marker.classList.toggle("town-field-sign",lod === 1);
        marker.style.transform="translate("+x+"px,"+y+"px) translate(-50%,-155%)";
        marker.classList.toggle("is-selected",field===current);
      }
    },
  };
}
