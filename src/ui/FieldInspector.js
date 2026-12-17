import { CROPS, PASTURE_TYPES, fieldGrowthPercent } from "../systems/FieldManager.js";
import { isResting, RECOVERY_TARGET } from "../systems/FarmWork.js";
import { GARDEN, gardenStatus } from "../systems/Gardens.js";
import { DAYS_PER_MONTH } from "../systems/Calendar.js";
import { BREEDING_STOCK } from "../systems/Slaughter.js";
import { canTransfer, feedState, herdSummary, livestockOf, rotationPlan, ROTATE_DAYS } from "../systems/Livestock.js";
import { fieldArea, fieldCells } from "../systems/field-shape.js";
import { project, unproject } from "../world/grid.js";

const pastureName = field => field.pastureType === "pasture" ? "Pasture" : PASTURE_TYPES[field.pastureType] ? PASTURE_TYPES[field.pastureType] + " pasture" : null;
const isGarden = field => field?.pastureType === GARDEN;
const GARDEN_SEASON = "Vegetables · Plant Mar–Apr · Harvest Jul–Oct";

// Label position: the covered cell nearest the plot's centroid, so signs on
// L-shaped or triangular plots never float over open ground.
function signAnchor(field) {
  const cells = fieldCells(field);
  if (!cells.length) return [(field.u0+field.u1)*.5,(field.v0+field.v1)*.5];
  const cu = cells.reduce((s,c)=>s+c[0],0)/cells.length, cv = cells.reduce((s,c)=>s+c[1],0)/cells.length;
  const best = cells.reduce((a,c)=>(c[0]-cu)**2+(c[1]-cv)**2 < (a[0]-cu)**2+(a[1]-cv)**2 ? c : a);
  const half = (field.u1-field.u0) > 0 ? .0625 : 0;
  return [best[0]+half,best[1]+half];
}

// Field and pasture signs are shown for every plot while farming is being
// planned (the Pastures/Fields tool is open or placing, or the Construct
// drawer is on Farming & Food or Livestock), and otherwise only for the plot
// under the pointer in settlement view.
function farmingOpen() {
  if (document.querySelector(".placing-field")) return true;
  if (document.getElementById("assign-field")?.open) return true;
  const drawer = document.getElementById("build-drawer");
  return Boolean(drawer && !drawer.hidden
    && document.querySelector('#build-tab-food[aria-selected="true"], #build-tab-livestock[aria-selected="true"]'));
}

export function createFieldInspector(panel, manager, signs, fieldTool) {
  const heading = panel.querySelector("h2");
  const name = panel.querySelector("#field-name");
  const size = panel.querySelector("#field-tile-count");
  const crop = panel.querySelector("#field-crop");
  const cropLabel = panel.querySelector('label[for="field-crop"]');
  const nameLabel = panel.querySelector('label[for="field-name"]');
  const season = panel.querySelector("#field-crop-season");
  const stage = panel.querySelector("#field-growth");
  const farm = panel.querySelector("#field-farm");
  const work = panel.querySelector("#field-work");
  const bar = panel.querySelector("#field-fertility");
  const fertility = panel.querySelector("#field-fertility-value");
  const autoFallow = panel.querySelector("#field-auto-fallow");
  const edit = panel.querySelector("#field-edit");
  const replow = panel.querySelector("#field-replow");
  const demolition = panel.querySelector("#field-demolish");
  const confirmation = panel.querySelector("#field-confirm");
  const keep = panel.querySelector("#field-keep");
  const messages = panel.querySelector("#field-message");
  const markers = new Map();
  const anchors = new WeakMap();
  let current;
  let previous = "";
  // Pointer over the map (canvas or a sign); null over panels or off-window.
  let pointer = null;
  window.addEventListener("pointermove", event => {
    const target = event.target;
    pointer = target instanceof HTMLCanvasElement || target?.classList?.contains("field-sign") ? [event.clientX,event.clientY] : null;
  }, {passive:true});
  document.documentElement.addEventListener("pointerleave", () => { pointer = null; });
  window.addEventListener("blur", () => { pointer = null; });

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
    const garden = isGarden(current);
    const pasture = Boolean(current.pastureType) && !garden;
    const kind = garden ? "Garden" : pasture ? "Pasture" : "Field";
    const npc = Boolean(current.npcTown);
    heading.textContent = npc ? kind+" · "+current.npcTown : kind + " Inspector";
    panel.setAttribute("aria-label",heading.textContent);
    nameLabel.textContent = kind + " name";
    cropLabel.textContent = pasture ? "Livestock" : "Crop";
    crop.replaceChildren();
    const options = pasture ? PASTURE_TYPES : CROPS;
    for (const [key,entry] of Object.entries(options)) crop.add(new Option(pasture ? entry : entry.name,key));
    name.readOnly = npc;
    name.value = current.name;
    crop.value = current.pastureType ?? current.crop;
    // Gardens grow a mix of vegetables chosen by the household.
    crop.hidden = cropLabel.hidden = garden;
    autoFallow.parentElement.hidden = edit.hidden = pasture || garden || npc;
    autoFallow.checked = !!current.autoFallow;
    replow.hidden = pasture || garden || npc;
    bar.hidden = pasture || garden || npc;
    fertility.parentElement.hidden = pasture || garden || npc;
    stage.parentElement.hidden = pasture;
    farm.parentElement.hidden = pasture || garden || npc;
    // Pastures (including town pastures) report their herd here.
    work.hidden = npc && !pasture;
    crop.disabled = npc;
    demolition.textContent = "Demolish " + kind;
    keep.textContent = "Keep " + kind;
    confirmation.querySelector("p").textContent = `Remove this ${kind.toLowerCase()} and restore the original ground?`;
    const cells = fieldCells(current).length;
    const area = Math.round(fieldArea(current)*100)/100;
    size.textContent = cells + " cells";
    size.title = area + (area === 1 ? " map tile" : " map tiles");
    size.setAttribute("aria-label", size.textContent + ", " + size.title);
    feedPanel.hidden = !pasture;
    if (pasture) setupPasture();
    if (garden) season.textContent = GARDEN_SEASON;
  }
  const control = id => panel.querySelector("#"+id);
  const feedPanel = control("pasture-feed"), supplement = control("supplement-feed");
  const transfer = control("herd-transfer"), form = control("herd-form");
  const destination = control("herd-target"), amount = control("herd-count");
  const units = n => Number(n.toFixed(2)).toString();
  const slaughter=control("allow-slaughter");
  slaughter.addEventListener("change",()=>{
    current.allowSlaughter=slaughter.checked;
    if (!slaughter.checked && !current.slaughterTask?.carrying) current.slaughterTask?.cancel();
    updatePasture();
  });
  const rotate=control("auto-rotate");
  rotate.addEventListener("change",()=>{
    current.autoRotate=rotate.checked;
    updatePasture();
  });
  function setupPasture() {
    slaughter.checked=current.allowSlaughter!==false;
    rotate.checked=!!current.autoRotate;
    control("pasture-controls").hidden = !!current.npcTown;
    supplement.checked = !!current.supplementFeed;
    form.hidden = true;
    transfer.setAttribute("aria-expanded","false");
    updatePasture();
  }
  function updatePasture() {
    const feed = feedState(current,manager.tick);
    const count = current.herd?.length ?? 0;
    const task = current.feedTask;
    const status = !supplement.checked ? "Herdsmen can bring grain from a granary."
      : !count ? "Waiting for livestock."
      : task ? (task.load ? "Delivering feed from " : "Collecting grain at ")+"granary #"+task.bin.id+"."
      : current.feedStatus ?? "Awaiting a herdsman.";
    const text = herdSummary(current,manager.tick);
    const plan=rotationPlan(current,manager.fields,manager.population,manager.tick);
    const rotation=!rotate.checked ? "Enable on each pasture in the cycle."
      : !count ? "In rotation · Waiting for livestock."
      : plan?.next ? "At "+ROTATE_DAYS+" days of feed, move to "+plan.next.name+"."
      : plan?.enrolled ? "Waiting for another pasture to recover."
      : "Enable on another local pasture of the same kind or an unassigned plot.";
    const job=current.slaughterTask;
    const policy="Keep "+BREEDING_STOCK+" healthy adults. At most one per species every "+DAYS_PER_MONTH+" days across the settlement.";
    const activity=job?.carrying ? "Taking a carcass to the barn." : job ? "Herdsman at work."
      : count ? current.slaughterStatus : "";
    const slaughterText=slaughter.checked ? [policy,activity].filter(Boolean).join(" ") : "All animals protected.";
    const snapshot = [slaughterText,rotation,current.pastureType,text,units(feed.grass),units(feed.hay),feed.season,status].join("/");
    if (snapshot === previous) return;
    previous = snapshot;
    work.textContent = text;
    season.textContent = feed.season[0].toUpperCase()+feed.season.slice(1)+" · "+
      (feed.growth ? "Grass grows by "+units(feed.growth)+" units/day" : "Grass growth paused");
    control("feed-total").textContent = units(feed.available)+" units";
    control("feed-grass").textContent = "Grass "+units(feed.grass)+" / "+units(feed.limit);
    control("feed-bar").value = 100*feed.grass/feed.limit;
    control("feed-hay").textContent = "Hay "+units(feed.hay);
    control("feed-rate").textContent = count ? "Herd needs "+units(feed.demand)+" units/day." : "No animals grazing.";
    control("feed-status").textContent = status;
    control("rotation-status").textContent = rotation;
    control("slaughter-status").textContent = slaughterText;
    crop.value=current.pastureType;
    if (!count) {
      form.hidden=true;
      transfer.setAttribute("aria-expanded","false");
    }
    amount.max = count;
    transfer.disabled = !count;
  }
  supplement.addEventListener("change",()=>{
    current.supplementFeed = supplement.checked;
    if (!supplement.checked) current.feedTask?.cancel();
    delete current.feedStatus;
    updatePasture();
  });
  transfer.addEventListener("click",()=>{
    form.hidden = !form.hidden;
    transfer.setAttribute("aria-expanded",String(!form.hidden));
    if (form.hidden) return;
    destination.replaceChildren();
    for (const plot of manager.fields.filter(f=>canTransfer(current,f))) {
      const {available} = feedState(plot,manager.tick);
      destination.add(new Option(plot.name+" · "+units(available)+" feed",plot.id));
    }
    control("herd-empty").hidden = !!destination.length;
    control("herd-options").hidden = !destination.length;
    amount.value = 1;
    if (destination.length) destination.focus();
  });
  control("herd-all").addEventListener("click",()=>{ amount.value = current.herd.length; });
  form.addEventListener("submit",event=>{
    event.preventDefault();
    const target = manager.fields.find(f=>f.id===Number(destination.value));
    const count = amount.valueAsNumber, kind = livestockOf(current);
    if (!manager.transferAnimals(current,target,count)) {
      messages.textContent = "Check the destination and herd size.";
      return;
    }
    setupPasture();
    messages.textContent = "Moved "+count+" "+(count===1 ? kind.one : kind.many)+" to "+target.name+".";
  });
  manager.addEventListener("selection",syncSelection);
  manager.addEventListener("footprintchange",({detail})=>anchors.delete(detail));
  edit.addEventListener("click", () => fieldTool.edit(current));
  autoFallow.addEventListener("change", () => {
    if (current && !current.pastureType) current.autoFallow = autoFallow.checked;
  });
  name.addEventListener("input", () => { if (current) manager.rename(current,name.value); });
  name.addEventListener("change", () => { if (current) name.value=current.name; });
  name.addEventListener("keydown", event => {
    if(event.key==="Enter") { event.preventDefault(); name.blur(); }
  });
  crop.addEventListener("change", () => {
    if (!current || isGarden(current)) return;
    if (current.pastureType) {
      if (manager.assignPasture(current,crop.value)) {
        const kind = livestockOf(current), count = current.herd?.length ?? 0;
        messages.textContent = !kind ? "Pasture unassigned."
          : count ? "A mature breeding pair has been brought in."
          : "Transfer animals here from another pasture.";
      } else {
        crop.value = current.pastureType;
        messages.textContent = "Transfer the herd before changing livestock.";
      }
      setupPasture();
    } else {
      manager.changeCrop(current,crop.value);
      messages.textContent = "";
    }
    previous = "";
  });
  replow.addEventListener("click", () => {
    if (!current || current.pastureType) return;
    manager.replow(current);
    previous = "";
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
      if (isGarden(current)) {
        const status = gardenStatus(current,manager.tick,manager.population);
        const snapshot = [status.phase,status.text,current.harvested ?? 0].join("/");
        if (snapshot !== previous) {
          stage.textContent = status.phase;
          work.textContent = status.text + (current.harvested ? ` · ${current.harvested} gathered so far.` : ".");
          season.textContent = GARDEN_SEASON;
          previous = snapshot;
        }
      } else if (current?.pastureType) {
        updatePasture();
      } else if (current?.npcTown) {
        stage.textContent = current.stage;
        season.textContent = CROPS[current.crop].label;
      } else if (current) {
        const resting = isResting(current);
        const percent = resting ? Math.floor(current.fertility) : Math.round(current.fertility);
        const {farmhouse,stage:phase,pass,produce,delivered,product,bin,plowRequested} = current;
        const progress = fieldGrowthPercent(current,manager.tick);
        const count = farmhouse?.workerCount ?? 0;
        const snapshot = [current.crop,phase,percent,progress,farmhouse?.id,count,produce,delivered,
          bin?.id,current.tasks.size,plowRequested,current.autoFallow,resting].join("/");
        if (snapshot !== previous) {
          stage.textContent = resting ? "Fallow" : phase + (pass || phase==="Growing" ? " · "+progress+"%" : "");
          farm.textContent = farmhouse ? "#"+farmhouse.id+" · "+count+(count===1 ? " worker" : " workers") : "Missing";
          crop.disabled = !!produce || phase==="Harvesting";
          replow.disabled = !!(resting || pass || produce || plowRequested || phase==="Plowed");
          replow.textContent = phase==="Unplowed" ? "Plow field" : "Re-plow field";
          const info = [];
          if (produce) info.push(produce+" "+product+" on field. "+(bin ? "Delivery to granary #"+bin.id+"." : "No reachable granary with space."));
          if (delivered) info.push(delivered+" "+product+" stored.");
          if (resting) info.push("Soil recovering to "+RECOVERY_TARGET+"%." +
            (current.crop==="fallow" ? "" : " "+CROPS[current.crop].name+" will resume in season."));
          else if (!farmhouse) info.push("Build a nearby farmhouse.");
          else if (!count) info.push("Assign workers to this farmhouse.");
          else if (pass) {
            const done = current.rows.filter(r=>r.done===r.cells.length).length;
            info.push(done+" of "+current.rows.length+" rows complete.");
            if (!current.tasks.size) info.push("Waiting for an available farmer and a clear route.");
          } else if (plowRequested) info.push("Plowing requested.");
          else if (current.crop==="fallow") info.push("Choose a crop to start farming.");
          else if (phase==="Plowed") info.push("Waiting for sowing season.");
          work.textContent = info.join(" ");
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
      const farming = farmingOpen();
      let hovered = null;
      if (!farming && pointer && document.body.dataset.view === "settlement") {
        const [u,v] = unproject(...camera.worldAt(...pointer));
        hovered = manager.fieldAt(u,v);
      }
      for (const field of manager.fields) {
        let marker=markers.get(field);
        if (field === fieldTool.editing || (!farming && field !== hovered)) { if(marker)marker.hidden=true; continue; }
        let anchor = anchors.get(field);
        if (!anchor) { anchor = field.poly ? signAnchor(field) : [(field.u0+field.u1)*.5,(field.v0+field.v1)*.5]; anchors.set(field,anchor); }
        const center=project(...anchor);
        const [x,y]=camera.screenAt(...center);
        const visible = lod !== 2 && x>28 && y>72 && x<camera.width-28 && y<camera.height-65;
        if(!visible){ if(marker)marker.hidden=true; continue; }
        if(!marker){
          marker=document.createElement("span");
          marker.className="field-sign";
          signs.appendChild(marker);
          markers.set(field,marker);
        }
        marker.hidden=false;
        let text;
        if (isGarden(field)) {
          const {phase} = gardenStatus(field,manager.tick,manager.population);
          text = lod === 0 ? field.name + " · " + phase : "\uD83E\uDD6C Garden · " + phase;
        } else {
          const pasture = pastureName(field);
          const growth = pasture ? "" : isResting(field) ? "Fallow" : field.stage + (field.pass || field.stage==="Growing"
            ? " "+fieldGrowthPercent(field,manager.tick)+"%" : "");
          const herd = livestockOf(field) ? " · "+field.herd.length : "";
          text = pasture ? (lod===0 && field.name !== pasture ? field.name + " · " + pasture : pasture) + herd
            : lod === 0 ? field.name + " · " + growth : "\uD83C\uDF3E " + CROPS[field.crop].name + " · " + growth;
        }
        if (marker.textContent !== text) marker.textContent = text;
        marker.classList.toggle("town-field-sign",lod === 1);
        marker.style.transform="translate("+x+"px,"+y+"px) translate(-50%,-155%)";
        marker.classList.toggle("is-selected",field===current);
      }
    },
  };
}
