import { BUILDINGS } from "../systems/BuildingManager.js";
import { HIGH_MORALE, LOW_MORALE, centre, entertainment, experience, fullName, generations, isChild, level, occupation, skill, workRate } from "../systems/Villagers.js";
import { project, unproject } from "../world/grid.js";
import { paintPeasant } from "../render/peasant-art.js";

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function button(text, action, className) {
  const node = element("button",text,className);
  node.type = "button";
  node.addEventListener("click",action);
  return node;
}
const siteName = b => BUILDINGS[b.type].name.split(" · ")[0] + " #" + b.id;
const resident = p => p.status === "Resident";

export function createVillagerInspector(map, camera, population, renderer, focusBuilding) {
  const dialog = document.getElementById("villager-dialog");
  const tip = document.getElementById("villager-tip");
  const roster = document.getElementById("village-roster");
  const staff = document.getElementById("building-people");
  const manager = population.manager;
  let pointer, pressed, nearby, lastStaff = "";
  const active = () => document.body.dataset.view === "settlement";
  const canPick = () => active() && !dialog.open &&
    !map.matches(".placing-road,.demolishing-road,.placing-field,.placing-building");
  const pick = (x,y) => canPick() && renderer.pick(camera,x,y);
  map.addEventListener("pointerdown", e => {
    pressed = pick(e.clientX,e.clientY);
    pointer = null;
  });
  map.addEventListener("pointermove", e => {
    pointer = !e.buttons && e.pointerType !== "touch" ? [e.clientX,e.clientY] : null;
  });
  map.addEventListener("pointerleave", () => { pointer = null; });
  window.addEventListener("blur", () => { pointer = null; });
  dialog.addEventListener("keydown", event => event.stopPropagation());
  dialog.addEventListener("click", e => {
    const rect = dialog.getBoundingClientRect();
    if (e.target === dialog && (e.clientX < rect.left || e.clientX > rect.right ||
      e.clientY < rect.top || e.clientY > rect.bottom)) dialog.close();
  });
  roster.addEventListener("click", () => showRoster(nearby));

  function page(title, subtitle, back) {
    const heading = element("div",null,"register-head");
    const close = button("×", () => dialog.close(), "register-close");
    close.setAttribute("aria-label","Close");
    const h = element("h2",title);
    h.id = "register-title";
    const text = element("div");
    text.append(element("small",subtitle),h);
    heading.append(text,close);
    const body = element("div",null,"register-body");
    const foot = element("div",null,"register-foot");
    if (back) foot.append(back);
    foot.append(element("span","Time paused"));
    dialog.replaceChildren(heading,body,foot);
    if (!dialog.open) dialog.showModal();
    close.focus();
    dialog.scrollTop = 0;
    pointer = null;
    return body;
  }

  function showRoster(v) {
    const body = page(v.name,"Village register");
    const stats = element("div",null,"register-stats");
    for (const [label,value] of [["Villagers",v.residents.length],["Morale",v.morale+"%"],["Food portions",v.food],["Ale",v.ale]]) {
      const cell = element("div");
      cell.append(element("small",label),element("strong",String(value)));
      stats.append(cell);
    }
    body.append(stats);
    if (v.morale >= HIGH_MORALE) body.append(element("p","High morale attracts newcomers when housing is available."));
    else if (v.morale < LOW_MORALE) body.append(element("p","Low morale may drive households away.","shortage"));
    const list = element("div",null,"resident-list");
    for (const p of v.residents) {
      const row = button("",() => showPerson(v,p));
      row.append(element("b",fullName(p)),element("span",String(p.age)),element("span",occupation(p)),
        element("span",p.morale+"%",p.morale < LOW_MORALE ? "shortage" : ""));
      list.append(row);
    }
    const labels = element("div",null,"register-labels");
    for (const title of ["Name","Age","Occupation","Morale"]) labels.append(element("small",title));
    body.append(labels,list,element("h3","Recent events"));
    for (const line of v.history) body.append(element("div",line,"village-event"));
  }

  function jump(site) {
    dialog.close();
    focusBuilding(site);
    camera.flyTo(...project(...centre(site)),Math.max(3.5,camera.zoom));
  }

  function showPerson(v,p) {
    const body = page(fullName(p), v.name+"  ·  "+p.tier,button("‹ Village register",() => showRoster(v)));
    const top = element("div",null,"person-summary");
    const description = element("div");
    description.append(element("h3",occupation(p)),element("div",p.gender+" · Age "+p.age+" · "+skill(p)));
    const portrait = paintPeasant(p.gender === "Female",p.key%6);
    portrait.setAttribute("aria-hidden","true");
    top.append(portrait,description,button("Family tree",() => showTree(v,p)));
    body.append(top);
    if (p.buildTask) {
      const {site,action} = p.buildTask;
      body.append(button((action ? "Building " : "Walking to ")+siteName(site)+" · "+Math.floor(site.completion)+"%",()=>jump(site)));
    }
    if (p.farmTask) {
      const {field,action,bin} = p.farmTask;
      // Workshop and tavern supply runs have no field.
      const activity = p.farmTask.haul ? (p.farmTask.load ? action+" to "+siteName(p.farmTask.site) : action+" at "+siteName(p.farmTask.source)) :
        p.farmTask.slaughter ? (p.farmTask.carrying ? "Returning a carcass to the barn" :
        (action ? "Slaughtering surplus livestock at " : "Collecting surplus livestock at ")+field.name) :
        p.farmTask.feed ? (action === "Carrying" ? "Bringing feed to "+field.name : "Collecting feed at granary #"+bin.id) :
        p.farmTask.unloading ? "Unloading at granary #"+bin.id :
        action === "Carrying" ? "Taking "+field.product+" to granary #"+bin.id :
        (action ?? "Walking to")+" · "+field.name;
      body.append(element("p",activity));
    }
    const morale = element("div",null,"need-line");
    morale.append(element("h3","Morale"),element("strong",p.morale+"%"));
    const bar = element("meter");
    bar.max = 100; bar.low = LOW_MORALE; bar.high = HIGH_MORALE; bar.optimum = 100; bar.value = p.morale;
    bar.setAttribute("aria-label","Morale");
    body.append(morale,bar);
    const cheer = entertainment(p);
    for (const [label,value,good] of [
      ["Housing",p.home ? "Hovel" : "Homeless",p.home],
      ["Food",p.hunger ? p.hunger+" days without food" : "Fed",!p.hunger],
      ["Service",p.service ? "Church" : "No church",p.service],
      ["Entertainment",isChild(p) ? "Children's games" : cheer ? "Ale at the tavern" : "No tavern or ale",cheer > 0],
    ]) {
      const line = element("div",null,"need-line");
      line.append(element("span",label),element("b",value,good ? "" : "shortage"));
      body.append(line);
    }
    const child = isChild(p), current = child ? p.school : p.work;
    const actions = element("div",null,"register-actions");
    const home = button("Go to home",() => jump(p.home));
    const work = button(child ? "Go to school" : "Go to workplace",() => jump(current));
    home.disabled = !p.home;
    work.disabled = !current;
    actions.append(home,work);
    body.append(actions);
    const label = element("label",child ? "School" : "Workplace");
    const select = element("select");
    select.add(new Option(child ? "Not enrolled" : "Unassigned",""));
    for (const site of v.sites) {
      const def = BUILDINGS[site.type], capacity = child ? def.seats : def.workerCapacity;
      if (!capacity) continue;
      const used = child ? v.pupils(site).length : site.workerCount;
      const option = new Option(siteName(site)+" · "+used+"/"+capacity,site.id);
      option.disabled = site !== current && used >= capacity;
      select.add(option);
    }
    select.value = current?.id ?? "";
    select.addEventListener("change", () => {
      v.assign(p,v.sites.find(b => b.id === Number(select.value)) ?? null);
      showPerson(v,p);
    });
    label.append(select);
    body.append(label);
    if (child && select.length === 1) body.append(element("p","Build a school under Construct → Civic to enrol this child."));
    if (current) {
      const progress = level(p) === 2 ? "Training complete" :
        Math.floor(experience(p))+" / "+(level(p) ? 180 : 60)+" points to "+(level(p) ? "highly skilled" : "skilled");
      body.append(element("p",progress+" · "+(child ? "Lessons carry over to all trades" : workRate(p)+"× work speed")));
    }
  }

  function showTree(v,p) {
    const back = resident(p) ? button("‹ Profile",() => showPerson(v,p)) : button("‹ Village register",() => showRoster(v));
    const body = page(fullName(p),"Family tree",back);
    const link = relative => {
      const entry = button(fullName(relative),() => showTree(v,relative),"relative");
      entry.append(element("small",resident(relative) ? "Age "+relative.age : relative.status));
      return entry;
    };
    body.append(element("h3",p.spouse ? "Spouses" : "Individual"));
    const pair = element("div",null,"kin-pair");
    const root = resident(p) ? button(fullName(p),() => showPerson(v,p),"kin-root") : element("b",fullName(p)+" · "+p.status);
    pair.append(root);
    if (p.spouse) pair.append(link(p.spouse));
    body.append(pair);
    if (p.children.length) {
      body.append(element("h3","Children"));
      const children = element("div",null,"kin-pair");
      children.append(...p.children.map(link));
      body.append(children);
    }
    const rows = generations(p);
    // Keep the selected villager and the closest relations together on small screens.
    const titles = ["Household","Parents","Grandparents","Great-grandparents"];
    for (let i = 1; i < rows.length; i++) {
      body.append(element("h3",titles[i]));
      for (const child of rows[i-1]) {
        if (!child.parents.length) continue;
        const pair = element("div",null,"kin-pair");
        pair.append(...child.parents.map(link));
        body.append(pair,element("div","Parents of "+fullName(child),"kin-branch"));
      }
    }
  }

  function updateStaff(site) {
    staff.hidden = !site || !!site.npcTown || !!site.construction || !active();
    if (staff.hidden) return;
    const v = population.forSite(site);
    const key = [site.id,v.revision].join("/");
    if (staff.contains(document.activeElement) && document.activeElement.tagName === "SELECT" && lastStaff.startsWith(site.id+"/")) return;
    if (lastStaff === key) return;
    lastStaff = key;
    const def = BUILDINGS[site.type];
    const people = def.beds ? v.occupants(site) : v.workers(site);
    const group = (name, members, limit) => {
      staff.append(element("h3",name+" · "+members.length+" / "+limit));
      for (const p of members) staff.append(button(fullName(p)+" · "+(isChild(p) ? "Age "+p.age : skill(p)),() => showPerson(v,p)));
    };
    staff.replaceChildren();
    group(def.beds ? "Residents" : "Workers", people, def.beds || def.workerCapacity);
    if (def.seats) group("Pupils",v.pupils(site),def.seats);
    if (!def.beds) {
      const candidates = v.residents.filter(p => isChild(p) ? def.seats && !p.school && v.pupils(site).length < def.seats :
        !p.work && site.workerCount < def.workerCapacity);
      if (candidates.length) {
        const select = element("select");
        select.setAttribute("aria-label","Assign at "+siteName(site));
        select.add(new Option(def.seats ? "Assign teacher or pupil…" : "Assign worker…",""));
        for (const p of candidates) select.add(new Option(fullName(p)+(isChild(p) ? " · Pupil" : ""),p.id));
        select.addEventListener("change", () => {
          const person = candidates.find(p => p.id === Number(select.value));
          if (person) v.assign(person,site);
          select.blur();
        });
        staff.append(select);
      }
      staff.append(button("Village register",() => showRoster(v)));
    }
  }

  function update() {
    nearby = active() && population.near(...unproject(camera.x,camera.y));
    roster.hidden = !nearby;
    if (nearby) {
      const text = "Villagers "+nearby.residents.length+"  ·  "+nearby.morale+"% morale";
      if (roster.textContent !== text) roster.textContent = text;
    }
    updateStaff(manager.selected);
    const p = pointer && pick(...pointer);
    tip.hidden = !p;
    map.classList.toggle("over-villager",!!p);
    if (p) {
      tip.textContent = fullName(p)+" · "+p.tier;
      tip.style.left = Math.max(5,Math.min(innerWidth-tip.offsetWidth-5,pointer[0]+12))+"px";
      tip.style.top = Math.max(5,pointer[1]-40)+"px";
    }
  }

  return {
    update,
    get paused() { return dialog.open; },
    click(x,y) {
      const p = canPick() && (pressed || pick(x,y));
      const v = p && population.villages.find(v => v.residents.includes(p));
      if (!v) return false;
      showPerson(v,p);
      return true;
    },
  };
}
