import { fieldPoly } from "../systems/field-shape.js";
import { places } from "../world/geography.js";
import { tileToGeo } from "../world/britain.js";
import { unproject,project } from "../world/grid.js";
import { BUILDINGS } from "../systems/BuildingManager.js";
import { createPreviewWorld } from "./bootstrap.js";
import { createBabylonRenderer } from "./renderer.js";
import { elevationAt,sampleAt } from "./terrain-data.js";
import { bindPlacementPanel } from "./placement-ui.js";
import { ROAD_SURFACES } from "../world/roads.js";
import { createGameSession } from "./game-session.js";
import {bindSurvey} from "./survey.js";
import { bindGameplayUI } from "./game-ui.js";
import { lightingModes } from "./sky.js";
import { Calendar,DAYS_PER_MONTH } from "../systems/Calendar.js";
import { Weather,CONDITIONS,makeWeatherEffects } from "../systems/Weather.js";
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
const names=Object.fromEntries(Object.entries(Biome).map(([name,id])=>[id,name.toLowerCase().replaceAll("_"," ")]));
const drawers=document.querySelectorAll("#drawers button");
function showPanel(panel){
  document.body.dataset.panel=panel;
  for(const b of drawers)b.setAttribute("aria-pressed",String(panel===b.dataset.panel));
}
for(const b of drawers)b.onclick=()=>showPanel(document.body.dataset.panel===b.dataset.panel?"":b.dataset.panel);
showPanel("build");
async function start() {
  if(!globalThis.BABYLON)throw new Error("The pinned Babylon.js library could not load. Check your network or CDN access.");
  const B=globalThis.BABYLON;
  if(!B.Engine.isSupported())throw new Error("WebGL is unavailable. The original 2D game is still available.");
  const sandbox=query.get("sandbox")==="1";
  const districtData=sandbox?null:loadSubregions();
  const calendar=new Calendar({year:Number(query.get("year")??1066),month:Number(query.get("month")??3),day:Number(query.get("day")??1),speed:Number(query.get("speed")??1)});
  const world=await createPreviewWorld(message=>status.textContent=message,{sandbox,calendar});
  const session=createGameSession(world,{sandbox});
  let mapUI=null,gameUI=null,districts=null,foundingDraft=null,foundingStep=Infinity;
  const weather=new Weather();
  const effects=sandbox?null:makeWeatherEffects(el("weather-effects"));
  const resizeWeather=()=>effects?.resize(canvas.clientWidth,canvas.clientHeight);
  window.addEventListener("resize",resizeWeather);resizeWeather();
  const {terrain,towns,buildings,fields}=world;
  status.textContent="Preparing 3D meshes…";
  await new Promise(resolve=>setTimeout(resolve,30));
  let placement=null;
  const renderer=createBabylonRenderer(B,canvas,terrain,world,({u,v,halfHeight,flat,chunks,triangles,step})=>{
    mapUI?.draw();
    const [lon,lat]=tileToGeo(u,v);
    el("position").textContent=lat.toFixed(3)+"° N · "+Math.abs(lon).toFixed(3)+"° "+(lon<0?"W":"E");
    el("view-stat").textContent=chunks+" chunks · "+Math.round(triangles/1000)+"k triangles · "+step+" tile sampling";
    el("scale").textContent=(halfHeight*2).toFixed(1)+" tiles across view height";
    el("atlas-view").setAttribute("aria-pressed",String(flat));
    el("iso-view").setAttribute("aria-pressed",String(!flat));
    el("contour-interval").textContent=contourInterval(halfHeight)+" m";
    placement?.viewChanged(step,halfHeight);foundingStep=halfHeight>9?Infinity:step;
    if(flat&&halfHeight>=MAP_HEIGHT*.55&&select.value!=="atlas") {
      select.value="atlas";
      el("inspect-title").textContent="Great Britain";
      el("inspect-body").textContent="Original Atlas geography. Choose a settlement or zoom in to inspect the terrain.";
    }
  });
  const overview=document.createElement("option");
  overview.value="atlas";overview.textContent="Great Britain — atlas overview";select.append(overview);
  const survey=document.createElement("option");survey.value="survey";survey.textContent="Current survey view";select.append(survey);
  for(const place of places) {
    const option=document.createElement("option");
    option.value=place.id;option.textContent=place.name+" — "+place.kind;select.append(option);
  }
  const placeAt=id=>{
    if(id==="atlas"){fitAtlas();return;}
    const place=places.find(p=>p.id===id);
    if(!place)return;
    const town=towns.find(t=>t.name===place.name);
    const [u,v]=town?[town.u,town.v]:unproject(place.x,place.y);
    renderer.jump(u,v,place.region?115:place.viewpoint?18:4.5,false);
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
  select.addEventListener("change",()=>{placement?.cancel();placeAt(select.value);if(session.stage==="site")syncFounding();});
  el("fit").addEventListener("click",()=>{placement?.cancel();fitAtlas();if(session.stage==="site")syncFounding();});
  el("atlas-view").addEventListener("click",()=>renderer.setFlat(true));
  el("iso-view").addEventListener("click",()=>renderer.setFlat(false));
  el("rotate").addEventListener("click",()=>renderer.turn());
  el("zoom-in").addEventListener("click",()=>renderer.zoom(.72));
  el("zoom-out").addEventListener("click",()=>renderer.zoom(1.4));
  const updateCount=()=>{
    el("world-count").textContent=towns.length+" towns · "+buildings.buildings.length+" buildings · "+fields.fields.length+" plots"+(buildings.projects.size?" · "+buildings.projects.size+" queued":"");
  };
  mapUI=bindSurvey(world,session,renderer);
  const inspect=(u,v)=>{
    showPanel("map");
    const id=sampleAt(terrain,u,v),site=buildings.buildingAt(u,v),field=fields.fieldAt(u,v);
    const [lon,lat]=tileToGeo(u,v);
    const section=site||field?null:world.roadManager.pick(...project(u,v),4);
    el("inspect-title").textContent=site?BUILDINGS[site.type]?.name??site.type:field?field.name??"Field":section?(ROAD_SURFACES[section.road.surface]?.label??"Road")+" road":names[terrain.biome[id]]??"Terrain";
    const details=site?(sandbox&&site.construction?"Construction queued · "+Math.floor(site.completion)+"% complete. ":site.npcTown?"Original settlement building. ":"Building. "):field?(sandbox?field.stage+" · ":"")+(field.pastureType?"Pasture. ":"Field. "):section?"Road section. ":"";
    if(!placement.active)renderer.setPreview(site||field?{kind:"selection",closed:true,site,points:fieldPoly(site??field)}:null);
    gameUI?.select(site?"building":field?"field":section?"road":null,site??field??section);
    el("inspect-body").textContent=details+(districts?[REALMS[realmAtPosition(...project(u,v))]?.name,districts.find(...project(u,v))?.name].filter(Boolean).join(" · ")+" · ":"")+Math.round(elevationAt(terrain,u,v))+" m elevation · tile "+u.toFixed(2)+", "+v.toFixed(2)+" · "+lat.toFixed(4)+"°, "+lon.toFixed(4)+"°";
    el("inspect-title").scrollIntoView({block:"start"});
  };
  placement=bindPlacementPanel(world,renderer,{
    sandbox,onChange:updateCount,
    onStart:()=>{showPanel("build");if(select.value==="atlas")placeAt("winchester");},
    onResult:result=>{
      if(!sandbox)syncFounding();
      if(result.kind==="undo"){
        el("inspect-title").textContent="Placement removed";
        el("inspect-body").textContent="The last session change was undone.";
      }else if(result.kind==="road"){
        gameUI?.select(null,null);
        el("inspect-title").textContent=(ROAD_SURFACES[result.site.surface]?.label??"Road")+" road";
        el("inspect-body").textContent="Road laid · "+result.site.sectionList.length+" section(s) · "+result.site.bridges+" bridge(s).";
      }else inspect((result.site.u0+result.site.u1)/2,(result.site.v0+result.site.v1)/2);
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
    el("founding-back").hidden=!active;el("founding-confirm").hidden=!active;
    el("founding-workshop").hidden=stage!=="workshop";
    el("districts").disabled=!districts||session.running;
    el("founding-confirm").disabled=!foundingDraft||!!foundingDraft.reason;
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
        el("districts").value=region.name;foundingDraft=null;renderer.setPreview(null);renderer.jump(u,v,4.5,true);surveyView(region.name,"Survey open ground for the founding square.");syncFounding();return;
      }
    }
    if(foundHover([u,v],true)||placement.pick([u,v]))showPanel("build");
    else inspect(u,v);
  });
  renderer.onHover(point=>{if(!foundHover(point))placement.hover(point);});
  renderer.onPerson(p=>gameUI?.selectPerson(p));
  renderer.onKey(event=>{if(session.stage==="site"&&event.key==="Escape"){foundingDraft=null;renderer.setPreview(null);syncFounding();return true;}return placement.key(event);});
  updateCount();el("controls").disabled=false;status.hidden=true;
  if(query.get("place")==="atlas")fitAtlas();else placeAt(query.get("place")||"winchester");
  if(query.get("place")&&!places.some(p=>p.id===query.get("place"))&&query.get("place")!=="atlas")placeAt("winchester");
  el("sandbox-note").hidden=!sandbox;
  const lighting=el("lighting"),preset=query.get("lighting");
  if(lightingModes.includes(preset))lighting.value=preset;
  if(sandbox){
    // Preview seasons on a separate calendar. The actual settlement stays paused.
    if(lighting.value==="auto")lighting.value="day";
    lighting.options[0].remove();
    const season=el("scene-season"),preview=new Calendar();
    el("season-preview").hidden=false;
    const months={spring:4,summer:7,autumn:10,winter:1};
    const selected=query.get("season");
    let previewing=Object.hasOwn(months,selected);
    season.value=String(months[previewing?selected:calendar.period.season]);
    const apply=()=>{
      if(previewing)preview.restore((Number(season.value)-.5)*DAYS_PER_MONTH,0);
      const winter=previewing&&season.value==="1";
      renderer.setEnvironment(previewing?preview:calendar,winter?{type:"snow",strength:.72}:{strength:0},lighting.value);
    };
    season.addEventListener("change",()=>{
      previewing=true;
      apply();
    });
    lighting.addEventListener("change",apply);
    apply();return;
  }
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const labelAuto=()=>lighting.options[0].textContent=reduced.matches?"Auto · daylight":"Automatic";
  labelAuto();reduced.addEventListener("change",labelAuto);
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
    session.advance(elapsed,!document.hidden&&!placement.editing&&!el("ledger").open&&!el("family").open);weather.update(calendar.tick,calendar.month);
    const view=renderer.getView(),local=weather.sample(view.u,view.v);
    const daylight=renderer.setEnvironment(calendar,local,lighting.value);
    renderer.updatePeople(calendar.tick);
    effects.draw(local,now,elapsed,calendar.speed>0&&!document.hidden&&!matchMedia("(prefers-reduced-motion: reduce)").matches);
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
  status.textContent="Unable to open the 3D preview: "+error.message;
  status.classList.add("error");
});
