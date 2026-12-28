import {deliveries,tripLabel,remainingPath} from "./logistics.js";
import {productionRows,orderForm,used,label,space} from "./economy.js";
import {waitingReason} from "../systems/Construction.js";
import {BUILDINGS} from "../systems/BuildingManager.js";
import {fullName,isChild,occupation} from "../systems/Villagers.js";

export function summary(v){
  const people=v.residents;
  return {
    Residents:people.length,
    Beds:v.homes.reduce((n,b)=>n+BUILDINGS[b.type].beds,0),
    "Food portions":Math.floor(v.food),
    "Heat reserve":Math.floor(v.heatReserve),
    "Idle adults":people.filter(p=>!isChild(p)&&!p.work&&!p.buildTask).length,
    Morale:v.morale,
    unhoused:people.filter(p=>!p.home).length
  };
}

export function projectsFor(world,v){
  return [...world.buildings.projects].filter(b=>world.population.near((b.u0+b.u1)/2,(b.v0+b.v1)/2)===v);
}

export function stockRows(v){
  const items=new Map();
  for(const b of v.sites){
    if(b.construction||b.npcTown)continue;
    for(const bin of ["input","output"]){
      for(const [name,n] of Object.entries(b.inventory?.[bin]??{})){
        if(!(n>0))continue;
        if(!items.has(name))items.set(name,{name,input:0,output:0,sites:new Set()});
        const item=items.get(name);
        item[bin]+=n;item.sites.add(b);
      }
    }
  }
  return [...items.values()].sort((a,b)=>a.name.localeCompare(b.name));
}

const el=id=>document.getElementById(id);
function node(type,text){
  const n=document.createElement(type);n.textContent=text;return n;
}
export function bindLedger({world,session,calendar,renderer,inspect,selectPerson,placement}){
  const dialog=el("ledger"),filter=el("filter-ledger"),records=el("records");
  let current,page="stocks",last="",located=null;
  function show(next,item=null){
    located=item;
    page=next;filter.value="";filter.hidden=page==="trade"||page==="storage";
    for(const b of dialog.querySelectorAll("[data-page]"))b.setAttribute("aria-pressed",String(b.dataset.page===page));
    render();
  }
  function locate(b){
    dialog.close();placement.cancel();
    const u=(b.u0+b.u1)/2,v=(b.v0+b.v1)/2;
    renderer.jump(u,v,3,false);inspect(u,v);
    el("inspect-title").scrollIntoView({block:"nearest"});
  }
  function render(){
    const v=current,q=filter.value.toLowerCase().trim();
    records.replaceChildren();
    if(located){
      const reset=node("button","Showing "+located.name+" · Show all buildings");
      reset.onclick=()=>show("sites");records.append(reset);
    }
    const row=(name,info,action,label="Inspect")=>{
      if(![name,info].join(" ").toLowerCase().includes(q))return;
      const line=node("div",""),copy=node("div","");
      copy.append(node("strong",name),node("small",info));line.append(copy);
      if(action){
        const button=node("button",label);
        button.setAttribute("aria-label",label+" "+name);button.onclick=action;line.append(button);
      }
      records.append(line);return line;
    };
    if(page==="deliveries"){
      const trips=deliveries(v);
      records.append(node("h3","Active deliveries · "+trips.length));
      if(!trips.length)records.append(node("p","No active deliveries. Workers collect ingredients, move goods to storage and bring in the harvest when supplies and routes are available."));
      let matches=0;
      for(const job of trips){
        const {person,task}=job;
        const locateTrip=()=>{
          const point=remainingPath(task)[0];
          if(!point)return;
          dialog.close();placement.cancel();
          renderer.jump(...point,1.25,false);
          const layer=el("layer");layer.value="deliveries";layer.dispatchEvent(new Event("change"));
          selectPerson(person);
        };
        const entry=row(fullName(person)+" · "+(job.cart?"Cart":"On foot"),tripLabel(job),locateTrip,"Show route");
        if(!entry)continue;
        matches++;
        const segments=task.path.length-1;
        if(segments>0){
          const progress=node("progress","");
          progress.max=segments;progress.value=task.travel;
          progress.setAttribute("aria-label","Current leg for "+fullName(person));
          entry.firstChild.append(progress);
        }
      }
      if(q&&trips.length&&!matches)records.append(node("p","No matching deliveries."));
    }else if(page==="queues"){
      const projects=projectsFor(world,v);
      const shops=productionRows(v);
      records.append(node("h3","Construction · "+projects.length));
      if(!projects.length)records.append(node("small","No construction queued."));
      for(const [i,b] of projects.entries()){
        const n=b.construction.crew.size;
        const status=n?n+" on crew":waitingReason(world.population,b);
        row((i+1)+". "+label(b),Math.floor(b.completion)+"% · "+status,()=>locate(b));
      }
      records.append(node("h3","Production · "+shops.length));
      if(!shops.length)records.append(node("small","No workshops with production recipes."));
      for(const {b,chain,status,missing} of shops){
        const line=row(label(b),[chain,status,missing.length?"Short by "+missing.join(" and "):""].filter(Boolean).join(" · "),()=>locate(b));
        if(!line)continue;
        const progress=node("progress","");
        progress.max=BUILDINGS[b.type].recipe.days;progress.value=b.progress;
        progress.setAttribute("aria-label",label(b)+" cycle");
        line.firstChild.append(progress);
        const pause=node("button",b.productionPaused?"Resume":"Pause");
        pause.onclick=()=>{
          const y=records.scrollTop;
          world.buildings.setProductionPaused(b,!b.productionPaused);render();records.scrollTop=y;
        };
        line.append(pause);
      }
      if(q&&!records.querySelector("strong"))records.append(node("p","No matching work."));
    }else if(page==="production"){
      const lines=productionRows(v);
      for(const {b,chain,status,missing,blocked} of lines){
        const reason=missing.length?"Short by "+missing.join(" and "):"";
        row(label(b),[chain,status,reason].filter(Boolean).join(" · "),()=>locate(b));
      }
      if(!lines.length)records.append(node("div","Build a workshop or gathering site to start production."));
    }else if(page==="storage"||page==="trade"){
      const trade=page==="trade";
      records.append(orderForm(v,trade,message=>{
        render();
        const result=node("p",message);result.className="receipt";result.setAttribute("role","status");records.prepend(result);
      }));
      for(const b of v.sites){
        const d=BUILDINGS[b.type];
        if(b.npcTown||b.construction||!(trade?b.type==="trade-house":["Storage","Logistics"].includes(d.role)))continue;
        const stock=Object.entries(b.inventory.output).filter(([,n])=>n>0).map(([name,n])=>n+" "+name);
        row(label(b),[used(b)+"/"+d.capacity+" used",space(v,b)+" free",b.workerCount+(b.workerCount===1?" worker":" workers"),...stock].join(" · "),()=>locate(b));
      }
    }else if(page==="stocks"){
      row("Food portions",Math.floor(v.food)+" total · "+Math.floor(v.portions)+" ready to serve · "+Math.floor(v.food-v.portions)+" in buildings");
      row("Heat reserve",Math.floor(v.heatReserve)+" heat units · "+v.unheatedHearths+" unheated hearths");
      for(const item of stockRows(v)){
        const name=item.name;
        row(name,item.output+" in stock · "+item.input+" in production inputs",()=>{
          show("sites",item);
        },"Locate");
      }
    }else if(page==="sites"){
      for(const b of v.sites){
        if(located&&!located.sites.has(b))continue;
        const d=BUILDINGS[b.type],info=[];
        if(d.beds)info.push(v.occupants(b).length+"/"+d.beds+" beds occupied");
        if(d.workerCapacity)info.push(b.workerCount+"/"+d.workerCapacity+" workers");
        if(b.productionPaused)info.push("Production paused");
        for(const bin of ["output","input"])for(const [name,n] of Object.entries(b.inventory?.[bin]??{})){
          if(n>0)info.push(name+" × "+n+(bin==="input"?" (input)":""));
        }
        row(d.name+" #"+b.id,info.join(" · ")||d.role,()=>locate(b));
      }
    }else{
      for(const p of v.residents){
        row(fullName(p),[occupation(p),p.age+" years",p.home?"Housed":"Unhoused","Morale "+Math.round(p.morale)].join(" · "),()=>{
          dialog.close();placement.cancel();selectPerson(p);
        });
      }
    }
    if(!records.childElementCount)records.append(node("p",q?"No matching records.":"No records yet."));
    records.scrollTop=0;
  }
  function open(page){
    if(!current)return;
    el("ledger-title").textContent=current.name;
    el("ledger-date").textContent=calendar.day+" "+calendar.period.name+" "+calendar.year+" · Time paused";
    show(page);dialog.showModal();filter.focus();
  }
  el("open-ledger").onclick=()=>open("stocks");
  el("view-queues").onclick=()=>open("queues");
  el("close-ledger").onclick=()=>dialog.close();
  filter.oninput=render;
  for(const b of dialog.querySelectorAll("[data-page]"))b.onclick=()=>show(b.dataset.page);
  function update(v){
    current=v;
    el("open-ledger").hidden=!session.running||!v;
    el("reserves").hidden=!session.running||!v;
    if(!v)return;
    const {unhoused,...stats}=summary(v),key=JSON.stringify([stats,unhoused]);
    if(last===key)return;
    last=key;
    const grid=el("hamlet-stats");grid.replaceChildren();
    for(const [label,value] of Object.entries(stats)){
      const cell=node("div","");
      cell.append(node("strong",value.toLocaleString()),node("small",label));grid.append(cell);
    }
    const warning=el("housing-warning");
    warning.hidden=!unhoused;
    warning.textContent=unhoused+" unhoused · Families need beds together";
  }
  return {update,open};
}
