import {buildStage,hasInterior,milestones} from "./architecture.js";
import {delivery,tripLabel} from "./logistics.js";
import {bindHouseholds,showCard} from "./households.js";
import {bindLedger} from "./ledger.js";
import { BUILDINGS,productionStatus,constructionPhase } from "../systems/BuildingManager.js";
import { CROPS,PASTURE_TYPES,fieldGrowthPercent } from "../systems/FieldManager.js";
import { constructionStages,waitingReason } from "../systems/Construction.js";
import { GARDEN,gardenStatus,isHouse } from "../systems/Gardens.js";
import { fullName,occupation,isChild,skill } from "../systems/Villagers.js";
import { STALL_CANOPIES } from "../world/market-stall.js";
import { canTransfer,herdSummary } from "../systems/Livestock.js";
import { listSaves,writeSave,deleteSave } from "../systems/SaveGame.js";
import { babylonStorage,validateSave } from "./game-session.js";
import { project,unproject,TILE_HEIGHT } from "../world/grid.js";

const el=id=>document.getElementById(id);
const tag=(type,text)=>{const n=document.createElement(type);if(text!==undefined)n.textContent=text;return n;};
const button=(text,action)=>{const n=tag("button",text);n.type="button";n.className="wide";n.addEventListener("click",action);return n;};
function choose(label,options,value,change){
  const wrap=tag("label",label),input=tag("select");
  for(const [id,name] of options)input.append(new Option(name,id));
  input.value=value;input.addEventListener("change",()=>change(input.value));wrap.append(input);return wrap;
}
function toggle(label,checked,change){
  const wrap=tag("label"),input=tag("input");input.type="checkbox";input.checked=checked;
  input.addEventListener("change",()=>change(input.checked));wrap.className="check";wrap.append(input,document.createTextNode(label));return wrap;
}
const inventory=buffer=>Object.entries(buffer??{}).map(([item,count])=>item+" "+Math.round(count*10)/10).join(" · ")||"Empty";
const center=site=>[(site.u0+site.u1)/2,(site.v0+site.v1)/2];

export function bindGameplayUI(world,session,renderer,placement,{inspect,showPanel,cutaway,onChange=()=>{}}){
  const {calendar,population,buildings,fields,roadManager}=world;
  const actions=el("inspect-actions"),details=el("inspect-live"),villagePanel=el("village-panel");
  let selected=null,kind=null,person=null,peopleKey="",controlKey="",slot=null;
  const ledger=bindLedger({world,session,calendar,renderer,inspect,selectPerson,placement});
  const households=bindHouseholds(world,session,ledger,selectPerson);
  function select(nextKind,site){
    el("build-progress").hidden=true;
    if(!nextKind||nextKind==="person")if(!placement.active)renderer.setPreview(null);
    cutaway?.update(nextKind==="building"?site:null);
    showCard(nextKind,site);
    kind=nextKind;selected=site;person=null;controlKey="";
    actions.replaceChildren();details.textContent="";update();
  }
  function refreshControls(key,render){
    if(controlKey===key)return;
    // Do not replace a control while someone is entering a value.
    if(actions.contains(document.activeElement)&&controlKey)return;
    controlKey=key;actions.replaceChildren();render();
  }
  function remove(text,fn){return button(text,()=>{if(!window.confirm(text+"? This cannot be undone."))return;fn();select(null,null);onChange();renderer.refreshSimulation();});}
  function update(){
    el("game-date").textContent=calendar.day+" "+calendar.period.name+" "+calendar.year+" · "+calendar.period.stage;
    for(const b of document.querySelectorAll("[data-speed]")){b.disabled=!session.running;b.setAttribute("aria-pressed",String(Number(b.dataset.speed)===calendar.speed));}
    const village=session.village??population.villages[0],total=population.villages.reduce((n,v)=>n+v.residents.length,0);
    el("population-total").textContent=total+" villagers · "+population.villages.length+" hamlet(s)";
    villagePanel.hidden=!session.running;ledger.update(village);households.update(village);
    if(village){
      el("hamlet-name").textContent=village.name;
      el("hamlet-log").textContent=village.history.slice(0,6).join("\n");
      const key=village.residents.map(p=>p.id+":"+occupation(p)+":"+p.age).join("|");
      if(peopleKey!==key){
        peopleKey=key;const list=el("people");const value=list.value;
        list.replaceChildren(new Option("Select a villager",""));
        for(const p of village.residents)list.append(new Option(fullName(p)+" · "+occupation(p),String(p.id)));
        list.value=value;
      }
    }
    el("save-game").disabled=el("export-game").disabled=!session.running;
    if(kind==="person"&&person){
      const p=person,home=population.villages.find(v=>v.residents.includes(p));
      if(!home){select(null,null);return;}
      details.textContent=fullName(p)+" · "+p.age+" years · "+occupation(p)+" · "+skill(p)+"\nMorale "+Math.round(p.morale)+" · Hunger "+p.hunger+" days\nHome: "+(BUILDINGS[p.home?.type]?.name??"Founding square / homeless");
      const trip=delivery(p.farmTask);
      if(trip)details.textContent+="\n"+tripLabel(trip);
      refreshControls("person"+p.id+"/"+home.sites.map(b=>b.id+":"+b.workerCount).join(",")+"/"+(p.work??p.school)?.id,()=>{
        const child=isChild(p),current=child?p.school:p.work;
        const choices=home.sites.filter(b=>{const d=BUILDINGS[b.type];return !b.construction&&(b===current||(child?home.pupils(b).length<d.seats:b.workerCount<d.workerCapacity));});
        actions.append(button("Family tree",()=>households.openFamily(p)),choose(child?"School":"Workplace",[["","Unassigned"],...choices.map(b=>[String(b.id),BUILDINGS[b.type].name+" #"+b.id])],String(current?.id??""),id=>{
          home.assign(p,choices.find(b=>String(b.id)===id)??null);controlKey="";update();
        }),button("Find villager",()=>{const pos=p.buildTask?.position??p.farmTask?.position;renderer.jump(...(pos?unproject(...pos):Array.isArray(p.walkPosition)?p.walkPosition:home.yard(p)?.[0]??[home.u,home.v]),3,false);}));
      });return;
    }
    if(!selected)return;
    if(kind==="building"){
      const b=selected;if(!buildings.buildings.includes(b)){select(null,null);return;}
      cutaway?.update(placement.active?null:b);
      const def=BUILDINGS[b.type],v=population.forSite(b);
      const progress=el("build-progress");
      progress.hidden=!b.construction;
      if(b.construction)progress.value=b.completion;
      const staff=v&&!b.construction&&def.workerCapacity?v.workers(b):[];
      const idle=v&&!b.construction&&def.workerCapacity&&b.workerCount<def.workerCapacity?
        v.residents.filter(p=>!isChild(p)&&!p.work&&!p.buildTask):[];
      const stage=b.construction&&(hasInterior(b.type)?milestones[buildStage(b)-1]:constructionStages(b.type)[constructionPhase(b)-1]);
      details.textContent=b.construction?Math.floor(b.completion)+"% · "+stage+"\n"+([...b.construction.crew].map(t=>fullName(t.worker)+" · "+(t.action??"Travelling")).join("\n")||waitingReason(population,b)):
        [b.npcTown?"Historic settlement":def.beds?(v?.occupants(b).length??0)+"/"+def.beds+" residents":def.seats?(v?.pupils(b).length??0)+"/"+def.seats+" pupils":def.workerCapacity?(b.workerCount??0)+"/"+def.workerCapacity+" workers":"Infrastructure",
        def.recipe||def.role==="Harbour"?productionStatus(b,buildings.productionSources(b)):b.type==="builders-workshop"?(b.workerCount?"Builders available · "+v?.workers(b).filter(p=>p.buildTask).length+" dispatched":"Assign an adult to build"):null,
        def.recipe?"Input: "+inventory(b.inventory?.input):null,def.recipe||Object.keys(b.inventory?.output??{}).length?"Output: "+inventory(b.inventory?.output):null,
        v?.workers(b)?.length?v.workers(b).map(fullName).join(", "):null].filter(Boolean).join("\n");
      refreshControls("building/"+b.id+"/"+!!b.construction+"/"+b.productionPaused+"/"+b.stallCanopy+"/"+!!b.garden+"/"+staff.map(p=>p.id).join(",")+"/"+idle.map(p=>p.id).join(","),()=>{
        if(!session.running)return;
        actions.append(button("Centre on building",()=>{
          placement.cancel();renderer.jump(...center(b),2.3,false);inspect(...center(b));
        }));
        if(!b.npcTown&&!b.construction){
          if(idle.length)actions.append(choose("Assign an idle adult",[["","Choose a worker"],...idle.map(p=>[String(p.id),fullName(p)])],"",id=>{
            const worker=idle.find(p=>String(p.id)===id);
            if(worker&&!worker.work&&!worker.buildTask&&v.sites.includes(b))v.assign(worker,b);
            controlKey="";update();
          }));
          for(const worker of staff)actions.append(button("Inspect "+fullName(worker),()=>selectPerson(worker)));
          if(def.recipe)actions.append(button(b.productionPaused?"Resume production":"Pause production",()=>{buildings.setProductionPaused(b,!b.productionPaused);controlKey="";update();}));
          if(b.type==="market-stall")actions.append(choose("Canopy",Object.entries(STALL_CANOPIES),b.stallCanopy,id=>{buildings.setStallCanopy(b,id);controlKey="";update();}));
          if(isHouse(b))actions.append(button(b.garden?"Inspect garden":"Draw garden",()=>{if(b.garden)inspect(...center(b.garden));else placement.plotFor({house:b});}));
        }
        actions.append(remove("Demolish "+def.name,()=>buildings.demolish(b)));
      });
    }else if(kind==="field"){
      const f=selected;if(!fields.fields.includes(f)){select(null,null);return;}
      el("inspect-title").textContent=f.name;
      const garden=f.pastureType===GARDEN,pasture=Boolean(f.pastureType)&&!garden;
      const g=garden?gardenStatus(f,calendar.tick,population):null;
      details.textContent=f.name+" · "+(garden?g?.phase??"Garden":pasture?PASTURE_TYPES[f.pastureType]:CROPS[f.crop]?.name)+"\n"+
        (garden?(g?.text??"Garden")+" · Harvested "+(f.harvested??0):pasture?herdSummary(f,calendar.tick)+"\nGrass "+Math.round(f.grass??0)+" · Hay "+Math.round(f.hay??0):f.stage+" · "+fieldGrowthPercent(f,calendar.tick)+"% · Fertility "+Math.round(f.fertility)+"%\n"+(CROPS[f.crop]?.label??""));
      refreshControls("field/"+f.id+"/"+f.crop+"/"+f.pastureType+"/"+(f.herd?.length??0)+"/"+!!f.produce+"/"+f.stage,()=>{
        if(!session.running)return;
        if(!f.npcTown&&!garden){
          if(pasture){
            actions.append(choose("Pasture type",Object.entries(PASTURE_TYPES),f.pastureType,id=>{if(!fields.assignPasture(f,id))alert("Move existing livestock first.");controlKey="";update();}));
            for(const [key,label] of [["supplementFeed","Supplement feed"],["autoRotate","Rotate grazing"],["allowSlaughter","Allow slaughter"]])
              actions.append(toggle(label,key==="allowSlaughter"?f[key]!==false:Boolean(f[key]),value=>{f[key]=value;}));
            const others=fields.fields.filter(other=>canTransfer(f,other));
            if(f.herd?.length&&others.length)actions.append(choose("Transfer one animal",[["","Choose pasture"],...others.map(o=>[String(o.id),o.name])],"",id=>{
              const to=others.find(o=>String(o.id)===id);if(to&&!fields.transferAnimals(f,to,1))alert("Transfer unavailable.");controlKey="";update();
            }));
          }else{
            actions.append(choose("Crop",Object.entries(CROPS).map(([id,c])=>[id,c.name]),f.crop,id=>{fields.changeCrop(f,id);controlKey="";update();}),
              toggle("Automatic fallow",Boolean(f.autoFallow),v=>{f.autoFallow=v;}),
              button("Request plowing",()=>{fields.replow(f);update();}),
              button("Redraw field",()=>placement.plotFor({editing:f})));
          }
          const rename=tag("input");rename.value=f.name;rename.maxLength=60;rename.setAttribute("aria-label","Plot name");
          rename.addEventListener("change",()=>{fields.rename(f,rename.value);update();});actions.append(rename);
        }
        actions.append(remove("Remove plot",()=>fields.demolish(f)));
      });
    }else if(kind==="road"){
      refreshControls("road/"+selected.road?.id,()=>{if(session.running)actions.append(remove("Remove road section",()=>roadManager.demolish(selected)));});
    }
  }
  for(const b of document.querySelectorAll("[data-speed]"))b.addEventListener("click",()=>{calendar.setSpeed(Number(b.dataset.speed));update();});
  el("people").addEventListener("change",()=>{const v=session.village??population.villages[0];const p=v?.residents.find(p=>String(p.id)===el("people").value);if(p)selectPerson(p);});
  function selectPerson(p){el("people").value=String(p.id);showPanel("map");select("person",p);person=p;el("inspect-title").textContent=fullName(p);el("inspect-body").textContent="Villager";update();el("inspect-title").scrollIntoView({block:"start"});}
  el("find-hamlet").addEventListener("click",()=>{const v=session.village??population.villages[0];if(v)renderer.jump(v.u,v.v,4.5,false);});
  const storage=()=>babylonStorage();
  function entry(id=slot??("game-"+Date.now()),name=session.village?.name??"Hamlet"){
    const view=renderer.getView(),[x,y]=project(view.u,view.v);
    const data=session.save({x,y,zoom:el("scene").clientHeight/(view.halfHeight*2*TILE_HEIGHT)},view);
    return {id,name,savedAt:new Date().toISOString(),summary:calendar.period.name+" "+calendar.year+" · "+population.villages.reduce((n,v)=>n+v.residents.length,0)+" villagers",data};
  }
  function say(message){el("save-status").textContent=message;}
  let slots=new Map();
  function list(){
    const input=el("save-slots");slots=new Map();input.replaceChildren(new Option("Choose saved game",""));
    for(const [prefix,entries] of [["3D",listSaves(storage())],["2D",listSaves()]]){
      for(const e of entries){const key=prefix+":"+e.id;slots.set(key,{entry:e,prefix});input.append(new Option(prefix+" · "+e.name+" · "+e.summary,key));}
    }
    el("load-game").disabled=el("delete-game").disabled=true;
  }
  function save(id,name){try{const e=entry(id,name);writeSave(e,storage());if(id!=="autosave")slot=e.id;list();say("Saved locally.");return true;}catch(e){say("Save failed: "+e.message);return false;}}
  function load(e,prefix){
    validateSave(e?.data);
    if(session.running){
      if(!window.confirm("Load this save? Unsaved changes in the current game will be lost."))return;
      sessionStorage.setItem("marches-atlas.babylon.pending",JSON.stringify({entry:e,prefix}));location.reload();return;
    }
    restore(e,prefix);
  }
  function restore(e,prefix){
    if(session.stage==="site")session.back();
    placement.cancel();renderer.setPreview(null);
    const issues=session.restore(e.data),data=e.data;
    slot=prefix==="3D"?e.id:null;
    const view=data.babylonCamera;
    if(view&&[view.u,view.v,view.halfHeight,view.bearing].every(Number.isFinite))renderer.restoreView(view);
    else{const point=data.camera&&[data.camera.x,data.camera.y].every(Number.isFinite)?unproject(data.camera.x,data.camera.y):center(session.square);
      renderer.jump(...point,Math.max(.9,Math.min(400,el("scene").clientHeight/(2*TILE_HEIGHT*(data.camera?.zoom||1)))),false);}
    onChange();say(issues.length?"Restored with issues: "+issues.join(" · "):"Game restored.");update();
  }
  el("save-game").addEventListener("click",()=>save());
  el("save-slots").addEventListener("change",()=>{const item=slots.get(el("save-slots").value);el("load-game").disabled=!item;el("delete-game").disabled=item?.prefix!=="3D";});
  el("load-game").addEventListener("click",()=>{try{const item=slots.get(el("save-slots").value);if(item)load(item.entry,item.prefix);}catch(e){say("Load failed: "+e.message);}});
  el("delete-game").addEventListener("click",()=>{const item=slots.get(el("save-slots").value);if(item?.prefix==="3D"&&confirm("Delete this local 3D save?")){deleteSave(item.entry.id,storage());if(slot===item.entry.id)slot=null;list();}});
  el("export-game").addEventListener("click",()=>{try{const e=entry(),url=URL.createObjectURL(new Blob([JSON.stringify(e,null,2)],{type:"application/json"}));const a=tag("a");a.href=url;a.download="atlas-"+e.id+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);say("Save exported.");}catch(e){say("Export failed: "+e.message);}});
  el("import-game").addEventListener("change",async event=>{try{const file=event.target.files[0];if(!file)return;if(file.size>20*1024*1024)throw new Error("Save exceeds 20 MB.");const e=JSON.parse(await file.text());load(e.data?e:{id:"import-"+Date.now(),name:"Imported hamlet",data:e},"import");}catch(e){say("Import failed: "+e.message);}finally{event.target.value="";}});
  try{list();const raw=sessionStorage.getItem("marches-atlas.babylon.pending");if(raw){sessionStorage.removeItem("marches-atlas.babylon.pending");const {entry,prefix}=JSON.parse(raw);restore(entry,prefix);}}catch(e){say("Save storage/load failed: "+e.message);}
  let lastMonth=calendar.month;
  return {select,selectPerson,update,autosave(){if(session.running&&calendar.month!==lastMonth)save("autosave","Autosave · "+(session.village?.name??"Hamlet"));lastMonth=calendar.month;}};
}
