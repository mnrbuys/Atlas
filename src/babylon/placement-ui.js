import {thumbnail} from "./illustrations.js";
import { PLACEMENT_CELL_SIZE as CELL } from "../world/grid.js";
import { BUILD_CATEGORIES,BUILDINGS,placementHint } from "../systems/BuildingManager.js";
import { WORKSHOP } from "../systems/Construction.js";
import { GARDEN } from "../systems/Gardens.js";
import { ROAD_SURFACES } from "../world/roads.js";
import { randomStallAppearance } from "../world/market-stall.js";
import { buildingCandidate,roadPoint,roadCandidate,nextFieldPoint,plotCandidate,commitPlacement,undoPlacement,MAX_PLACEMENT_STEP } from "./placement.js";

export function measureDraft(draft){
  const points=draft.points??[];
  if(draft.kind==="building")return draft.cells.length+" cells · Gold arrow marks access";
  if(draft.kind==="plot")return draft.shape&&!draft.cells.length?"Empty or oversized plot":draft.shape?draft.cells.length+" cells · "+(draft.cells.length*CELL*CELL).toFixed(2)+" sq tiles":points.length+" corners";
  let length=0;
  for(let i=1;i<points.length;i++)length+=Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]);
  const count=draft.plan?.prepared?.bridges?.length??0;
  return length.toFixed(2)+" tiles · "+(draft.source??points).length+" points"+(count?" · "+count+" bridge"+(count===1?"":"s"):"");
}

export function bindPlacementPanel(world,renderer,{onChange=()=>{},onStart=()=>{},onResult=()=>{},sandbox=true}={}) {
  const el=id=>document.getElementById(id);
  const selector=el("build-type"),category=el("build-category"),surface=el("road-surface");
  const confirm=el("placement-confirm"),reset=el("placement-reset"),status=el("placement-status");
  const history=[];
  const undo=el("point-back"),redo=el("point-forward"),finish=el("point-lock"),measure=el("draft-measure");
  let fixed=false,removed=[];
  let available=true,grant=null,context={};
  let mode="inspect",heading=0,appearance=null,vertices=[],cursor=null,locked=null,step=Infinity,candidate=null,committable=null,lastKey="",lastHoverAt=0;
  const option=(parent,value,text)=>{const item=document.createElement("option");item.value=value;item.textContent=text;parent.append(item);};
  for(const entry of BUILD_CATEGORIES)option(category,entry.id,entry.name);
  for(const [value,entry] of Object.entries(ROAD_SURFACES))option(surface,value,entry.label);
  surface.value="2";
  const options=()=>({surface:Number(surface.value),grid:el("road-layout").value==="grid",rounded:el("road-layout").value==="rounded"});
  const shapeMode=()=>el("plot-shape").value,pasture=()=>context.house?GARDEN:context.editing?null:el("plot-type").value||null;
  const same=(a,b)=>Boolean(a&&b&&a[0]===b[0]&&a[1]===b[1]);
  const active=()=>mode!=="inspect";
  function message(text,state="idle"){
    if(status.textContent!==text)status.textContent=text;
    if(status.dataset.state!==state)status.dataset.state=state;
  }
  const search=el("build-search"),matches=el("matches");
  function clearSearch(){search.value="";matches.replaceChildren();matches.hidden=true;}
  search.addEventListener("input",()=>{
    const q=search.value.trim().toLowerCase();
    matches.replaceChildren();matches.hidden=!q||!!grant;
    if(matches.hidden)return;
    for(const b of Object.values(BUILDINGS)){
      if(b.appearance==="pasture"||![b.name,...Object.keys(b.recipe?.outputs??{})].some(name=>name.toLowerCase().includes(q)))continue;
      const item=document.createElement("button");
      item.type="button";item.textContent=b.name;
      item.addEventListener("click",()=>{
        if(grant)return;
        category.value=b.category;populate();selector.value=b.id;newBuilding();selector.focus();
      });
      item.prepend(thumbnail(b.id));matches.append(item);
    }
    if(!matches.childElementCount)matches.textContent="No buildings found.";
  });
  function updateSpec(){
    const entry=BUILDINGS[selector.value];if(!entry)return;
    for(const tile of el("plates").children)tile.setAttribute("aria-pressed",String(tile.value===entry.id));
    const goods=items=>Object.entries(items).map(([name,n])=>n+" "+name).join(" + ");
    const recipe=entry.recipe;
    el("building-facts").textContent=[
      entry.beds?entry.beds+" beds":entry.seats?entry.seats+" school places":entry.workerCapacity?"Workers · "+entry.workerCapacity:entry.role,
      recipe?[goods(recipe.inputs),goods(recipe.outputs)].filter(Boolean).join(" → "):null,
      ["Storage","Logistics"].includes(entry.role)?"Capacity · "+entry.capacity:null
    ].filter(Boolean).join("\n");
    el("build-spec").textContent=entry.width+" × "+entry.height+" cells · "+placementHint(entry.id);
    el("build-heading").textContent=heading*45+"°";
  }
  function resetDraft(){fixed=false;removed=[];measure.hidden=true;el("draft-actions").hidden=true;vertices=[];cursor=null;locked=null;candidate=null;committable=null;lastKey="";renderer.setPreview(null);reset.disabled=true;confirm.disabled=true;}
  function newBuilding(){
    clearSearch();heading=0;appearance=selector.value==="market-stall"?randomStallAppearance():null;
    resetDraft();updateSpec();refresh(true);
  }
  function populate(){
    selector.replaceChildren();
    for(const entry of Object.values(BUILDINGS))if(entry.category===category.value&&entry.appearance!=="pasture")option(selector,entry.id,entry.name);
    const grid=el("plates");grid.replaceChildren();
    for(const option of selector.options){
      const tile=document.createElement("button");
      tile.type="button";tile.value=option.value;tile.append(thumbnail(option.value),option.textContent);
      tile.onclick=()=>{if(!grant){selector.value=tile.value;newBuilding();}};
      grid.append(tile);
    }
    newBuilding();
  }
  function updateHistory(){
    el("placement-count").textContent=history.length?history.length+" session change"+(history.length===1?"":"s"):"No session changes";
    el("placement-undo").disabled=!sandbox||!history.length;
    onChange();
  }
  function setMode(next){
    if(next==="inspect"&&!grant){context={};el("plot-type").disabled=false;}
    if(next!=="inspect"&&(!available&&!grant||grant&&next!=="building"))return;
    mode=next;resetDraft();
    el("tool-title").textContent=({building:grant?"Free workshop":"Choose a building",road:"Lay a road",plot:"Draw a plot",inspect:"Develop the land"})[mode];
    el("tool-hint").hidden=active()||Boolean(grant);
    document.getElementById("scene").classList.toggle("placing",active());
    renderer.setPlacementActive(active());
    for(const button of document.querySelectorAll(".tool-tabs button"))button.setAttribute("aria-pressed",String(button.dataset.mode===mode));
    el("placement-draft").hidden=!active();
    el("plot-context").hidden=!(mode==="plot"&&(context.house||context.editing));
    el("plot-context").textContent=context.house?"Draw the house garden":context.editing?"Redraw "+context.editing.name:"";
    for(const id of ["building","road","plot"])el(id+"-options").hidden=id!==mode;
    confirm.textContent=mode==="building"?(grant?"Raise workshop":"Queue build"):mode==="road"?"Lay road":"Assign plot";
    if(active()){
      onStart();renderer.focusPlacement();
      document.getElementById("scene").focus({preventScroll:true});
    }
    refresh(true);
  }
  function checkedBuilding(point){const draft=buildingCandidate(world.buildings,selector.value,point,heading,appearance);if(draft&&grant)draft.reason=grant.check(draft);return draft;}
  function validDraft(){
    if(mode==="building"&&locked)return checkedBuilding(locked);
    if(mode==="road"&&vertices.length>=2)return roadCandidate(world.roadManager,vertices,options());
    if(mode==="plot"&&(shapeMode()==="rectangle"?vertices.length===2:vertices.length>=3))return plotCandidate(world.fields,vertices,shapeMode(),pasture(),context);
    return null;
  }
  function refresh(force=false){
    if(!active())return;
    const drawing=mode!=="building";
    el("draft-actions").hidden=!drawing;
    undo.disabled=!vertices.length;redo.disabled=!removed.length;
    finish.hidden=mode==="plot"&&shapeMode()==="rectangle";
    finish.disabled=vertices.length<(mode==="plot"?3:2);
    finish.textContent=fixed?"Extend":mode==="plot"?"Close":"Finish";
    if(step>MAX_PLACEMENT_STEP){
      measure.hidden=true;
      message("Zoom in to the construction grid.");renderer.setPreview(null);confirm.disabled=true;return;
    }
    const key=JSON.stringify([mode,selector.value,heading,locked,cursor,vertices,options(),shapeMode(),pasture()]);
    if(!force&&key===lastKey)return;
    lastKey=key;
    committable=validDraft();
    if(mode==="building"){
      const focus=locked??cursor;
      candidate=focus?checkedBuilding(focus):null;
      if(candidate)candidate.focus=focus;
    }else if(mode==="road"){
      const p=roadPoint(cursor,vertices,options().grid);
      const points=p&&!same(p,vertices.at(-1))?[...vertices,p]:vertices;
      candidate=roadCandidate(world.roadManager,points,options());
      if(candidate){candidate.anchors=vertices;candidate.focus=p??vertices.at(-1);}
    }else{
      const p=nextFieldPoint(cursor,vertices,shapeMode());
      let points=vertices;
      if(shapeMode()==="rectangle"&&vertices.length===2)points=vertices;
      else if(p&&!same(p,vertices.at(-1)))points=[...vertices,p];
      candidate=plotCandidate(world.fields,points,shapeMode(),pasture(),context);
      if(candidate){candidate.anchors=vertices;candidate.focus=p??vertices.at(-1);}
    }
    const pinned=committable??candidate;
    measure.hidden=!pinned;
    if(pinned){
      const label=mode==="building"?(locked?"Selected":"Preview"):committable?"Selected":"Preview";
      measure.textContent=label+" · "+measureDraft(pinned);
    }
    if(committable&&drawing&&cursor&&!fixed){
      // Only pinned points can be confirmed. A pale guide shows the proposed next leg.
      renderer.setPreview({...committable,anchors:vertices,focus:cursor,guide:[vertices.at(-1),cursor]});
      candidate=committable;
    }else renderer.setPreview(candidate);
    confirm.disabled=!committable||Boolean(committable.reason);
    reset.disabled=!vertices.length&&!locked;
    if(fixed&&!candidate?.reason){
      message(mode==="road"?"Route fixed. Lay the road or extend it.":"Boundary closed. Assign the plot or extend it.","valid");
    }else if(candidate?.reason){
      // A partial route/outline is instructional, not an invalid placement.
      const partial=candidate.incomplete;
      message(candidate.reason,partial?"idle":"invalid");
    }else if(mode==="building")message(locked?(grant?"Site selected · raise the founding workshop.":"Site selected · ready to queue construction."):"Clear site · select the footprint.",candidate?"valid":"idle");
    else if(mode==="road")message(vertices.length>=2?"Only selected points will be built. Click to extend or finish the route.":"Click the first and next road points.",candidate?"valid":"idle");
    else message(vertices.length>=2?(shapeMode()==="rectangle"?"Outline selected · assign the plot.":"Outline selected · assign the plot or add corners."):"Click the first and next corners.",candidate?"valid":"idle");
    if(!candidate)message(mode==="building"?"Select a site on the map.":mode==="road"?"Click the first road point.":"Click the first plot corner.");
  }
  function hover(point){
    if(!active()||fixed)return;
    // Quantize building/grid/plot hover according to the original lattice;
    // road free alignments retain their actual clicked floating coordinates.
    if(mode==="building"&&locked)return;
    if(mode==="road"&&point&&!options().grid){
      const now=performance.now();if(now-lastHoverAt<65)return;lastHoverAt=now;
    }
    if(mode==="plot"&&shapeMode()==="rectangle"&&vertices.length===2)return;
    if(mode==="building"&&point)point=[...point];
    else if(mode==="road"&&point&&options().grid)point=roadPoint(point,vertices,true);
    else if(mode==="plot"&&point)point=nextFieldPoint(point,vertices,shapeMode());
    if(same(point,cursor)||!point&&!cursor)return;
    cursor=point;refresh();
  }
  function pick(point){
    if(!active())return false;
    if(step>MAX_PLACEMENT_STEP){refresh(true);return true;}
    if(fixed)return true;
    if(mode==="building"){locked=point;cursor=null;}
    else if(mode==="road"){
      const next=roadPoint(point,vertices,options().grid);
      if(same(next,vertices.at(-1)))return true;
      const reason=world.roadManager.startReason(next);
      if(reason){message(reason,"invalid");return true;}
      removed=[];vertices.push(next);cursor=null;
    }else{
      if(shapeMode()==="rectangle"&&vertices.length===2){vertices=[];removed=[];}
      const next=nextFieldPoint(point,vertices,shapeMode());
      if(same(next,vertices.at(-1)))return true;
      // Clicking the first vertex closes a polygon without duplicating it.
      if(vertices.length>=3&&same(next,vertices[0]))fixed=true;
      else{removed=[];vertices.push(next);}
      cursor=null;
    }
    refresh(true);return true;
  }
  function commit(){
    if(!active()||step>MAX_PLACEMENT_STEP)return;
    const draft=validDraft();if(!draft||draft.reason){refresh(true);return;}
    const result=grant?grant.commit(draft):commitPlacement(world,draft);
    if(result.reason){message(result.reason,"invalid");refresh();return;}
    const wasGrant=Boolean(grant);if(sandbox&&!wasGrant)history.push(result);
    if(wasGrant){grant=null;setAvailable(true);setMode("inspect");}else if(context.house||context.editing){context={};el("plot-type").disabled=false;setMode("inspect");}
    resetDraft();updateHistory();onResult(result);
    // Keep the current tool available for repeated placement.
    message(result.kind==="building"?"Construction queued · 0% complete.":result.kind==="road"?"Road laid.":"Plot assigned · "+result.site.stage,"done");
  }
  function turn(){
    const entry=BUILDINGS[selector.value];
    heading=(heading+(entry.squareOnly?2:1))%8;updateSpec();refresh(true);
  }
  function removePoint(){
    if(mode==="building")locked=null;
    else if(vertices.length)removed.push(vertices.pop());
    fixed=false;
    cursor=null;refresh(true);
  }
  function restorePoint(){
    if(!removed.length)return;
    fixed=false;vertices.push(removed.pop());cursor=null;refresh(true);
  }
  undo.onclick=removePoint;redo.onclick=restorePoint;
  finish.onclick=()=>{fixed=!fixed;cursor=null;refresh(true);};
  function key(event){
    if(!active())return false;
    if(event.key==="Escape"){setMode("inspect");return true;}
    if(event.key==="Backspace"){event.shiftKey?restorePoint():removePoint();return true;}
    if(event.key==="Enter"){if(!event.repeat)commit();return true;}
    if(mode==="building"&&event.key.toLowerCase()==="q"){if(!event.repeat)turn();return true;}
    return false;
  }
  for(const button of document.querySelectorAll(".tool-tabs button"))button.addEventListener("click",()=>{if(grant&&button.dataset.mode==="building"){setMode("building");return;}context={};el("plot-type").disabled=false;setMode(button.dataset.mode);});
  category.addEventListener("change",populate);selector.addEventListener("change",newBuilding);
  el("build-turn").addEventListener("click",turn);
  surface.addEventListener("change",()=>refresh(true));
  el("road-layout").addEventListener("change",()=>{resetDraft();refresh(true);});
  el("plot-type").addEventListener("change",()=>refresh(true));
  el("plot-shape").addEventListener("change",()=>{resetDraft();refresh(true);});
  confirm.addEventListener("click",commit);
  reset.addEventListener("click",()=>{resetDraft();refresh(true);});
  el("placement-cancel").addEventListener("click",()=>setMode("inspect"));
  el("placement-undo").addEventListener("click",()=>{
    const entry=history.at(-1);if(!entry||!undoPlacement(world,entry))return;
    history.pop();resetDraft();updateHistory();refresh(true);
    if(active())message("Last session placement removed.","done");
    onResult({kind:"undo",site:entry.site});
  });
  document.getElementById("scene").addEventListener("contextmenu",e=>{if(active()){e.preventDefault();removePoint();}});
  document.addEventListener("keydown",event=>{
    if(event.target.id==="scene"||el("ledger").open)return;
    if(event.key==="Escape"&&search.value){event.preventDefault();clearSearch();return;}
    if(event.key==="Escape"&&active()){event.preventDefault();setMode("inspect");}
  });
  function setAvailable(value){
    available=value;
    for(const button of document.querySelectorAll(".tool-tabs button"))button.disabled=button.dataset.mode!=="inspect"&&(!value&&!(grant&&button.dataset.mode==="building"));
    el("plates").hidden=el("catalog").hidden=category.disabled=selector.disabled=Boolean(grant);
    if(!value&&!grant)setMode("inspect");
  }
  populate();updateHistory();el("placement-controls").disabled=false;el("tools").disabled=false;
  el("session-summary").hidden=!sandbox;
  return {get active(){return active();},get editing(){return mode==="plot"&&Boolean(context.editing);},pick,hover,key,setAvailable,grantWorkshop(check,commit){
    context={};grant={check,commit};category.value=BUILDINGS[WORKSHOP].category;populate();selector.value=WORKSHOP;newBuilding();setAvailable(false);setMode("building");
  },plotFor(next){if(!available)return;context=next;el("plot-type").disabled=true;setMode("plot");},
  cancel:()=>{context={};el("plot-type").disabled=false;setMode("inspect");},viewChanged(nextStep,halfHeight){
    const old=step;step=halfHeight>9?Infinity:nextStep;
    if(old!==step&&active())refresh(true);
  }};
}
