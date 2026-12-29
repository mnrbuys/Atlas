import {bindSurvey} from "./survey.js";
import { bindAmbience } from "./ambience.js";
import { bindPanels,mapShortcuts } from "./interface.js";
import { northAngle } from "./map-gesture.js";
import { fieldPoly } from "../systems/field-shape.js";
import { places as atlasPlaces } from "../world/geography.js";
import { tileToGeo } from "../world/britain.js";
import { unproject,project } from "../world/grid.js";
import { BUILDINGS } from "../systems/BuildingManager.js";
import { createPreviewWorld } from "./bootstrap.js";
import { createBabylonRenderer } from "./renderer.js";
import { elevationAt,sampleAt } from "./terrain-data.js";
import { bindPlacementPanel } from "./placement-ui.js";
import { ROAD_SURFACES } from "../world/roads.js";
import { createGameSession } from "./game-session.js";
import { bindGameplayUI } from "./game-ui.js";
import { Calendar,MONTHS } from "../systems/Calendar.js";
import { LIGHTS } from "./lighting.js";
import { Weather,CONDITIONS } from "../systems/Weather.js";
import { contourInterval } from "./map-overlays.js";
import { surveyRivers,classes } from "../world/river-navigation.js";
import { riverNameAnchors } from "../world/river-names.js";
import { buildRealmMap,realmBorders,REALMS,realmAtPosition } from "../world/realms.js";
import { loadSubregions,buildSubregions } from "../world/subregions.js";
import { squareCentre } from "../systems/hamlet.js";
import { Biome,MAP_HEIGHT } from "../config.js";

const el=id=>document.getElementById(id);
const status=el("loading"),canvas=el("scene"),select=el("places");
const query=new URLSearchParams(location.search);
// Close-up bookmarks use the game camera and surveyed terrain. Keep the
// existing regional views and the 2D place catalogue unchanged.
const places=atlasPlaces.concat([
  ["woodland-edge","Avon woodland","Forest margins",1773.8,5415.84,12],
  ["hay-meadow","Hay meadow","Wildflowers",1399,4701,.82],
  ["river-fork","River junction","Tributary",2699.03,3993.36,4.2],
  ["lake-inlet","Lake inlet","Freshwater",1107,4851,1.4],
  ["tidal-inlet","Tidal inlet","Estuary",2641,1981,2.12],
  ["river-mouth","River mouth","Open coast",2453,6023,1.95],
  ["dorset-shore","Dorset shore","Breaking surf",1714.08,5978.88,1.7],
  ["avon-bend","Avon bend","Wooded banks",1773.8,5415.84,1.9],
  ["avon-water","Avon Gorge","River surface",1774.005,5424.93,1.17],
  ["highland-stream","Highland stream","Fast water",1894.99,1838.28,1.12],
  ["dorset-wood","Dorset woodland","Tree canopy",1710,5974,.85]
].map(([id,name,kind,u,v,span])=>{
  const [x,y]=project(u,v);
  return {id,name,kind,x,y,span};
}));
const names=Object.fromEntries(Object.entries(Biome).map(([name,id])=>[id,name.toLowerCase().replaceAll("_"," ")]));
const sandbox=query.get("sandbox")==="1";
document.body.classList.toggle("sandbox",sandbox);
const panels=bindPanels(sandbox);
const showPanel=panels.show;
const guide=el("guide");
el("help").onclick=()=>guide.showModal();
let noticeTimer;
function notify(message){
  clearTimeout(noticeTimer);
  const notice=el("notice");notice.textContent=message;notice.hidden=false;
  noticeTimer=setTimeout(()=>notice.hidden=true,3200);
}
async function start() {
  if(!globalThis.BABYLON)throw new Error("The pinned Babylon.js library could not load. Check your network or CDN access.");
  const B=globalThis.BABYLON;
  if(!B.Engine.isSupported())throw new Error("WebGL is unavailable. Enable hardware acceleration or open Atlas in a browser with WebGL support.");
  const districtData=sandbox?null:loadSubregions();
  const calendar=new Calendar({year:Number(query.get("year")??1066),month:Number(query.get("month")??3),day:Number(query.get("day")??1),speed:Number(query.get("speed")??1)});
  const world=await createPreviewWorld(message=>status.textContent=message,{sandbox,calendar});
  const session=createGameSession(world,{sandbox});
  let mapUI=null,gameUI=null,districts=null,foundingDraft=null,foundingStep=Infinity;
  const weather=new Weather();
  const lighting=el("sunlight");
  for(const [id,label] of Object.entries(LIGHTS))lighting.append(new Option(label,id));
  const preset=query.get("light")??query.get("lighting");
  if(preset==="day")lighting.value="daylight";
  else if(Object.hasOwn(LIGHTS,preset))lighting.value=preset;
  else lighting.value=sandbox?"daylight":"auto";
  const {terrain,towns,buildings,fields}=world;
  status.textContent="Preparing 3D meshes…";
  await new Promise(resolve=>setTimeout(resolve,30));
  let placement=null;
  const setText=(id,value)=>{
    const node=el(id);
    if(node.textContent!==value)node.textContent=value;
  };
  // Opt-in and visible on narrow screens where the mesh statistics hide.
  let onPerformance;
  if(query.get("perf")==="1"){
    const meter=document.createElement("span");meter.id="performance";
    el("position").after(meter);
    onPerformance=({fps,worstMs,pending,idle})=>{
      meter.textContent=idle?"Idle":fps+" FPS · "+worstMs+" ms max CPU · "+pending+" queued";
    };
  }
  let lastBearing,lastProjection;
  const renderer=createBabylonRenderer(B,canvas,terrain,world,({u,v,halfHeight,flat,bearing,chunks,triangles,step})=>{
    if(lastBearing!==bearing||lastProjection!==flat){
      el("needle").style.transform="rotate("+northAngle(flat,bearing)+"rad)";
      const projection=flat?"Switch to isometric":"Switch to top-down";
      el("projection").title=projection+" (V)";
      el("projection").setAttribute("aria-label",projection);
      lastBearing=bearing;lastProjection=flat;
    }
    const [lon,lat]=tileToGeo(u,v);
    setText("position",lat.toFixed(3)+"° N · "+Math.abs(lon).toFixed(3)+"° "+(lon<0?"W":"E"));
    setText("view-stat",chunks+" chunks · "+Math.round(triangles/1000)+"k triangles · "+step+" tile sampling");
    setText("scale",(halfHeight*2).toFixed(1)+" tiles across view height");
    if(el("atlas-view").getAttribute("aria-pressed")!==String(flat)){
      el("atlas-view").setAttribute("aria-pressed",String(flat));
      el("iso-view").setAttribute("aria-pressed",String(!flat));
    }
    setText("contour-interval",contourInterval(halfHeight)+" m");
    mapUI?.draw();
    placement?.viewChanged(step,halfHeight);
    const nextStep=halfHeight>9?Infinity:step;
    if(session.stage==="site"&&nextStep!==foundingStep){
      el("founding-confirm").disabled=nextStep>.5||!foundingDraft||!!foundingDraft.reason;
      if(nextStep>.5)el("founding-status").textContent="Zoom in to the construction grid.";
      else el("founding-status").textContent=foundingDraft?.reason||(foundingDraft?"Square selected. Confirm to welcome the settlers.":"Choose open, dry ground for the square.");
    }
    foundingStep=nextStep;
    if(select.value==="atlas"&&halfHeight<MAP_HEIGHT*.55)select.value="survey";
    if(flat&&halfHeight>=MAP_HEIGHT*.55&&select.value!=="atlas") {
      select.value="atlas";
      el("inspect-title").textContent="Great Britain";
      el("inspect-body").textContent="Original Atlas geography. Choose a settlement or zoom in to inspect the terrain.";
    }
  },{onPerformance,ambience:bindAmbience(el("ambience"),el("ambience-volume"),world)});
  mapUI=bindSurvey(world,session,renderer);
  const detail=el("visual-detail"),detailKey="marches-atlas.babylon.detail";
  try{
    const saved=localStorage.getItem(detailKey);
    if([...detail.options].some(o=>o.value===saved))detail.value=saved;
  }catch{} // Storage may be disabled in a private browser.
  renderer.setDetail(detail.value);
  detail.addEventListener("change",()=>{
    renderer.setDetail(detail.value);
    try{localStorage.setItem(detailKey,detail.value);}catch{}
  });
  const nature=el("show-nature");
  renderer.showNature(nature.checked);
  nature.addEventListener("change",()=>renderer.showNature(nature.checked));
  const overview=document.createElement("option");
  overview.value="atlas";overview.textContent="Great Britain — atlas overview";select.append(overview);
  const survey=document.createElement("option");survey.value="survey";survey.textContent="Current survey view";select.append(survey);
  for(const place of places) {
    const option=document.createElement("option");
    option.value=place.id;option.textContent=place.name+" — "+place.kind;select.append(option);
  }
  let previousView=null;
  function remember(place=select.value){
    previousView={camera:renderer.getView(),place};
    el("return-view").disabled=false;
  }
  el("return-view").onclick=()=>{
    if(!previousView)return;
    const back=previousView;
    remember();placement.cancel();renderer.restoreView(back.camera);
    surveyView("Previous view","Select a site to inspect it.");
    select.value=back.place;
    if(session.stage==="site"){foundingDraft=null;syncFounding();}
    canvas.focus();
  };
  const placeAt=id=>{
    if(id==="atlas"){fitAtlas();return;}
    const place=places.find(p=>p.id===id);
    if(!place)return;
    const town=towns.find(t=>t.name===place.name);
    const [u,v]=town?[town.u,town.v]:unproject(place.x,place.y);
    renderer.jump(u,v,place.span??(place.region?115:place.viewpoint?18:4.5),false);
    select.value=place.id;
    gameUI?.select(null,null);
    el("inspect-title").textContent=place.name;
    el("inspect-body").textContent=town?town.sites.length+" buildings in the original generated settlement. Select the terrain to inspect a site.":place.kind+" · Original Atlas terrain.";
  };
  const fitAtlas=()=>{
    renderer.fit();select.value="atlas";gameUI?.select(null,null);
    el("inspect-title").textContent="Great Britain";
    el("inspect-body").textContent="Original Atlas geography. Choose a settlement or zoom in to inspect the terrain.";
  };
  select.addEventListener("change",()=>{
    if(select.value==="survey")return;
    remember("survey");
    placement.cancel();placeAt(select.value);if(session.stage==="site"){foundingDraft=null;syncFounding();}
  });
  el("fit").addEventListener("click",()=>{remember();placement.cancel();fitAtlas();if(session.stage==="site"){foundingDraft=null;syncFounding();}});
  el("atlas-view").addEventListener("click",()=>renderer.setFlat(true));
  el("iso-view").addEventListener("click",()=>renderer.setFlat(false));
  el("camera-tools").disabled=false;
  el("rotate").onclick=()=>renderer.turn();
  el("rotate-left").onclick=()=>renderer.turn(-1);
  el("north").onclick=()=>renderer.north();
  el("projection").onclick=()=>renderer.setFlat(!renderer.getView().flat);
  el("home").onclick=()=>{
    remember();el("find-hamlet").click();
    select.value="survey";
  };
  el("camera-tools").addEventListener("click",()=>canvas.focus({preventScroll:true}));
  el("zoom-in").addEventListener("click",()=>renderer.zoom(.72));
  el("zoom-out").addEventListener("click",()=>renderer.zoom(1/.72));
  const updateCount=()=>{
    el("world-count").textContent=towns.length+" towns · "+buildings.buildings.length+" buildings · "+fields.fields.length+" plots"+(buildings.projects.size?" · "+buildings.projects.size+" queued":"");
  };
  const inspect=(u,v,open=true)=>{
    if(open)showPanel("map");
    const id=sampleAt(terrain,u,v),site=buildings.buildingAt(u,v),field=fields.fieldAt(u,v);
    const [lon,lat]=tileToGeo(u,v);
    const section=site||field?null:world.roadManager.pick(...project(u,v),4);
    el("inspect-title").textContent=site?BUILDINGS[site.type]?.name??site.type:field?field.name??"Field":section?(ROAD_SURFACES[section.road.surface]?.label??"Road")+" road":names[terrain.biome[id]]??"Terrain";
    const details=site?(sandbox&&site.construction?"Construction queued · "+Math.floor(site.completion)+"% complete. ":site.npcTown?"Original settlement building. ":"Building. "):field?(sandbox?field.stage+" · ":"")+(field.pastureType?"Pasture. ":"Field. "):section?"Road section. ":"";
    if(!placement.active)renderer.setPreview(site||field?{kind:"selection",closed:true,site,points:fieldPoly(site??field)}:null);
    gameUI?.select(site?"building":field?"field":section?"road":null,site??field??section);
    el("inspect-body").textContent=details+(districts?[REALMS[realmAtPosition(...project(u,v))]?.name,districts.find(...project(u,v))?.name].filter(Boolean).join(" · ")+" · ":"")+Math.round(elevationAt(terrain,u,v))+" m elevation · tile "+u.toFixed(2)+", "+v.toFixed(2)+" · "+lat.toFixed(4)+"°, "+lon.toFixed(4)+"°";
    if(open)panels.reveal("inspect-title");
  };
  placement=bindPlacementPanel(world,renderer,{
    sandbox,onChange:updateCount,
    onStart:()=>{
      showPanel("build");
      if(select.value==="atlas"){
        if(session.village)el("home").click();
        else placeAt("winchester");
      }
      panels.reveal("placement-controls");
    },
    onResult:result=>{
      if(!sandbox)syncFounding();
      const message=result.kind==="building"?BUILDINGS[result.site.type].name+(result.site.construction?" queued":" built")
        :result.kind==="road"?"Road laid":result.kind==="undo"?"Last placement removed":"Plot assigned";
      notify(message);
      if(result.kind==="undo"){
        el("inspect-title").textContent="Placement removed";
        el("inspect-body").textContent="The last session change was undone.";
      }else if(result.kind==="road"){
        gameUI?.select(null,null);
        el("inspect-title").textContent=(ROAD_SURFACES[result.site.surface]?.label??"Road")+" road";
        el("inspect-body").textContent="Road laid · "+result.site.sectionList.length+" section(s) · "+result.site.bridges+" bridge(s).";
      }else inspect((result.site.u0+result.site.u1)/2,(result.site.v0+result.site.v1)/2,!placement.active);
    }
  });
  function surveyView(title,details){
    if(!placement.active)renderer.setPreview(null);
    select.value="survey";gameUI?.select(null,null);
    el("inspect-title").textContent=title;el("inspect-body").textContent=details;
  }
  function syncFounding(){
    updateCount();
    if(sandbox)return;
    const stage=session.stage,active=stage==="site";
    el("founding-panel").hidden=stage==="done";
    el("home").hidden=!session.running;
    el("placement-controls").hidden=stage==="district"||stage==="site";
    const stageIndex=["district","site","workshop","done"].indexOf(stage);
    Array.from(el("steps").children).forEach((node,index)=>{
      node.classList.toggle("complete",index<stageIndex);
      if(index===stageIndex)node.setAttribute("aria-current","step");
      else node.removeAttribute("aria-current");
    });
    el("founding-back").hidden=!active;el("founding-confirm").hidden=!active;
    el("founding-workshop").hidden=stage!=="workshop";
    el("districts").disabled=!districts||session.running;
    el("founding-confirm").disabled=foundingStep>.5||!foundingDraft||!!foundingDraft.reason;
    if(stage==="district"){
      el("founding-title").textContent="Choose a historic district";
      el("founding-status").textContent=districts?"Choose a district here or click one on the zoomed-out atlas, then survey open land for your first hamlet.":"Preparing Atlas's original historic districts…";
      placement.setAvailable(false);renderer.setPlacementActive(false);
    }else if(active){
      el("founding-title").textContent="Found a hamlet in "+session.district.name;
      el("founding-status").textContent=foundingDraft?.reason||"Choose open, dry ground for the 4 × 4 gravel square.";
      placement.setAvailable(false);renderer.setPlacementActive(true);
      canvas.classList.add("placing");
    }else if(stage==="workshop"){
      el("founding-title").textContent=session.village?.name??"Your hamlet";
      el("founding-status").textContent="Eight settlers have arrived. Raise the free Builders’ Workshop within three tiles of the gravel square.";
      placement.grantWorkshop(session.grantCheck,session.grant);
    }else if(stage==="done")placement.setAvailable(true);
    el("inspect-tool").disabled=active;
    gameUI?.update();
  }
  function foundHover(point,lock=false){
    if(session.stage!=="site")return false;
    if(foundingStep>.5){el("founding-status").textContent="Zoom in to the construction grid.";return true;}
    if(!point){if(!foundingDraft)renderer.setPreview(null);return true;}
    const draft=session.candidate(point);
    if(lock){foundingDraft=draft;el("founding-confirm").disabled=!!draft.reason;}
    if(!foundingDraft||lock)renderer.setPreview(draft);
    el("founding-status").textContent=(foundingDraft??draft).reason||(foundingDraft?"Gravel square selected. Confirm to welcome the settlers.":"Good ground. Click to select the gravel square.");
    return true;
  }
  renderer.onPick((u,v)=>{
    if(session.stage==="district"&&districts&&renderer.getView().halfHeight>40){
      const region=districts.find(...project(u,v));
      if(region&&session.selectDistrict(region.name)){
        el("districts").value=region.name;foundingDraft=null;renderer.setPreview(null);renderer.jump(u,v,4.5,true);surveyView(region.name,"Survey open ground for the founding square.");syncFounding();showPanel("build");panels.reveal("founding-panel");return;
      }
    }
    if(foundHover([u,v],true)||placement.pick([u,v])){
      showPanel("build");
      const target=el("draft-measure").hidden?"decision":"draft-measure";
      panels.reveal(session.stage==="site"?"founding-status":target);
    }
    else inspect(u,v);
  });
  renderer.onHover(point=>{if(!foundHover(point))placement.hover(point);});
  renderer.onPerson(p=>gameUI?.selectPerson(p));
  const shortcut=mapShortcuts({calendar,session,click:id=>{
    const button=el(id);if(!button.hidden)button.click();
    if(!guide.open)canvas.focus({preventScroll:true});
  },close:panels.close,refresh:()=>gameUI?.update()});
  renderer.onKey(event=>{
    if(session.stage==="site"&&event.key==="Escape"&&foundingDraft){
      foundingDraft=null;renderer.setPreview(null);syncFounding();return true;
    }
    return placement.key(event)||shortcut(event);
  });
  updateCount();el("controls").disabled=false;status.hidden=true;
  canvas.focus({preventScroll:true});
  if(query.get("place")==="atlas")fitAtlas();else placeAt(query.get("place")||"winchester");
  if(query.get("place")&&!places.some(p=>p.id===query.get("place"))&&query.get("place")!=="atlas")placeAt("winchester");
  el("sandbox-note").hidden=!sandbox;
  if(sandbox){
    // Inspect every combination without mutating the settlement clock.
    if(lighting.value==="auto")lighting.value="daylight";
    lighting.querySelector('[value="auto"]').remove();
    const month=el("preview-month"),sky=el("preview-sky");
    el("weather-preview").hidden=false;el("season-note").hidden=true;
    for(const [i,m] of MONTHS.entries())month.append(new Option(m.name,String(i+1)));
    month.value=String(calendar.month);
    for(const [id,c] of Object.entries(CONDITIONS))sky.append(new Option(c.label,id));
    if(Object.hasOwn(CONDITIONS,query.get("weather")))sky.value=query.get("weather");
    const season=el("scene-season");
    const months={spring:4,summer:7,autumn:10,winter:1};
    function applySeason(){
      month.value=season.value;
      sky.value=month.value==="1"?"snow":"clear";
    }
    if(Object.hasOwn(months,query.get("season"))){
      season.value=String(months[query.get("season")]);
      applySeason();
      if(Object.hasOwn(CONDITIONS,query.get("weather")))sky.value=query.get("weather");
    }
    season.addEventListener("change",()=>{applySeason();preview();});
    const preview=()=>{
      season.value=String(1+3*Math.floor((Number(month.value)-1)/3));
      setText("region-name","Sandbox · "+MONTHS[Number(month.value)-1].name);
      const strength=sky.value==="clear"?0:sky.value==="shower"?.65:1;
      renderer.setEnvironment({month:Number(month.value),monthProgress:calendar.monthProgress,tick:calendar.tick},
        {type:sky.value,strength},lighting.value,true);
    };
    for(const control of [month,sky,lighting])control.addEventListener("change",preview);
    preview();
    // Historic market traffic runs on a separate preview clock. The
    // sandbox never advances production, calendar, saves or household data.
    let previous=performance.now(),previewDay=0;
    function animateTown(now){
      if(!document.hidden&&!guide.open){
        previewDay+=Math.min(.12,Math.max(0,(now-previous)/1000))/3;
        renderer.updatePeople(previewDay);
      }
      previous=now;
      requestAnimationFrame(animateTown);
    }
    requestAnimationFrame(animateTown);
    return;
  }
  for(const id of ["clock","founding-panel","save-panel","population-total","weather-label","district-overlay-label","contour-label","navigation-label"])el(id).hidden=false;
  syncFounding();
  gameUI=bindGameplayUI(world,session,renderer,placement,{inspect,showPanel,onChange:()=>{surveyView(session.village?.name??"Loaded game","Restored Atlas settlement.");syncFounding();renderer.refreshSimulation();}});
  el("districts").addEventListener("change",()=>{
    const name=el("districts").value;if(!session.selectDistrict(name))return;
    foundingDraft=null;renderer.setPreview(null);renderer.jump(...unproject(...session.district.point),4.5,true);surveyView(session.district.name,"Survey open ground for the founding square.");syncFounding();
  });
  el("founding-back").addEventListener("click",()=>{session.back();foundingDraft=null;renderer.setPreview(null);el("districts").value="";fitAtlas();syncFounding();});
  el("founding-confirm").addEventListener("click",()=>{
    const result=session.found(foundingDraft);if(result.reason){el("founding-status").textContent=result.reason;return;}
    foundingDraft=null;renderer.setPreview(null);renderer.jump(...squareCentre(session.square),4.5,true);surveyView(session.village.name,"Founding square · eight settlers");syncFounding();
  });
  el("founding-workshop").addEventListener("click",()=>placement.grantWorkshop(session.grantCheck,session.grant));
  el("district-overlay").addEventListener("change",()=>renderer.showDistricts(el("district-overlay").checked));
  el("contour-overlay").addEventListener("change",()=>renderer.showContours(el("contour-overlay").checked));
  let routes=null,loadingRoutes=false;
  const showRiver=()=>{
    const route=routes?.[Number(el("navigation-river").value)];if(!route)return;
    el("navigation-summary").textContent=route.name+" · "+route.km.toFixed(1)+" km charted";
    el("navigation-limits").replaceChildren();
    for(const tier of [1,2,3]){
      const limit=route.limits[tier],button=document.createElement("button");
      button.textContent=classes[tier].name+" · "+(limit?limit.km.toFixed(1)+" km":"—");button.disabled=!limit;button.title=classes[tier].craft;button.style.setProperty("--class-colour",classes[tier].colour);
      if(limit)button.addEventListener("click",()=>{renderer.jump(...unproject(limit.point.x,limit.point.y),20,true);surveyView(route.name,classes[tier].craft+" · upstream limit");});
      el("navigation-limits").append(button);
    }
  };
  el("navigation-river").addEventListener("change",showRiver);
  el("navigation-overlay").addEventListener("change",()=>{
    const enabled=el("navigation-overlay").checked;
    el("navigation-options").hidden=!enabled;renderer.showNavigation(enabled);
    if(!enabled||routes||loadingRoutes)return;
    loadingRoutes=true;el("navigation-summary").textContent="Surveying original navigability data…";
    setTimeout(()=>{try{
      routes=surveyRivers(terrain,world.waterways,riverNameAnchors(terrain,world.waterways,world.shoreline)).routes.sort((a,b)=>a.name.localeCompare(b.name));
      renderer.setNavigation(routes);el("navigation-river").replaceChildren();
      for(const [index,route] of routes.entries())el("navigation-river").append(new Option(route.name,index));
      showRiver();
    }catch(error){console.warn(error);el("navigation-summary").textContent="Navigation survey failed. Toggle off and on to retry.";}
    finally{loadingRoutes=false;}},50);
  });
  // Historic territories are the original vector survey and terrain-refined boundaries.
  setTimeout(async()=>{
    try {
      buildRealmMap(terrain,world.waterways,world.shoreline);
      districts=await buildSubregions(await districtData,terrain,world.waterways,world.shoreline);
      if(!districts.labels.length)throw new Error("No historic districts returned.");
      session.districts(districts);renderer.setDistricts([...realmBorders,...districts.borders]);el("district-overlay").disabled=false;
      const input=el("districts");input.replaceChildren(new Option("Choose a district",""));
      for(const d of [...districts.labels].sort((a,b)=>a.name.localeCompare(b.name)))input.append(new Option(d.name+" — "+d.kind,d.name));
      // Do not restart the grant tool if the player is already placing it.
      if(!session.running)syncFounding();
    }catch(error){console.warn(error);el("founding-status").textContent="Historic districts could not load. Reload to retry, or load an existing game.";}
  },100);
  let last=performance.now(),lastUpdate=0;
  function frame(now){
    const elapsed=Math.min((now-last)/1000,1);last=now;
    // Like the original, hidden tabs and the pre-founding screen do not advance.
    const visible=!document.hidden&&!placement.editing&&!el("ledger").open&&!guide.open&&!el("family").open;
    session.advance(elapsed,visible);
    weather.update(calendar.tick,calendar.month);
    const view=renderer.getView(),local=weather.sample(view.u,view.v);
    const daylight=renderer.setEnvironment(calendar,local,lighting.value,visible&&calendar.speed>0);
    renderer.updatePeople(calendar.tick);
    if(now-lastUpdate>=300){
      lastUpdate=now;renderer.refreshSimulation();updateCount();gameUI.update();mapUI.refresh();gameUI.autosave();
      el("weather-label").textContent=CONDITIONS[local.type].label+" · "+calendar.period.stage+" · "+daylight;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
start().catch(error=>{
  console.error(error);
  status.textContent="Unable to open Marches Atlas: "+error.message;
  status.classList.add("error");
});
