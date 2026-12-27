import { places } from "../world/geography.js";
import { tileToGeo } from "../world/britain.js";
import { unproject,project } from "../world/grid.js";
import { BUILDINGS } from "../systems/BuildingManager.js";
import { createPreviewWorld } from "./bootstrap.js";
import { createBabylonRenderer } from "./renderer.js";
import { elevationAt,sampleAt } from "./terrain-data.js";
import { bindPlacementPanel } from "./placement-ui.js";
import { ROAD_SURFACES } from "../world/roads.js";
import { Biome,MAP_HEIGHT } from "../config.js";

const el=id=>document.getElementById(id);
const status=el("loading"),canvas=el("scene"),select=el("places");
const query=new URLSearchParams(location.search);
const names=Object.fromEntries(Object.entries(Biome).map(([name,id])=>[id,name.toLowerCase().replaceAll("_"," ")]));
async function start() {
  if(!globalThis.BABYLON)throw new Error("The pinned Babylon.js library could not load. Check your network or CDN access.");
  const B=globalThis.BABYLON;
  if(!B.Engine.isSupported())throw new Error("WebGL is unavailable. The original 2D game is still available.");
  const world=await createPreviewWorld(message=>status.textContent=message);
  const {terrain,towns,buildings,fields}=world;
  status.textContent="Preparing 3D meshes…";
  await new Promise(resolve=>setTimeout(resolve,30));
  let placement=null;
  const renderer=createBabylonRenderer(B,canvas,terrain,world,({u,v,halfHeight,flat,chunks,triangles,step})=>{
    const [lon,lat]=tileToGeo(u,v);
    el("position").textContent=lat.toFixed(3)+"° N · "+Math.abs(lon).toFixed(3)+"° "+(lon<0?"W":"E");
    el("view-stat").textContent=chunks+" chunks · "+Math.round(triangles/1000)+"k triangles · "+step+" tile sampling";
    el("scale").textContent=(halfHeight*2).toFixed(1)+" tiles across view height";
    el("atlas-view").setAttribute("aria-pressed",String(flat));
    el("iso-view").setAttribute("aria-pressed",String(!flat));
    placement?.viewChanged(step,halfHeight);
    if(flat&&halfHeight>=MAP_HEIGHT*.55&&select.value!=="atlas") {
      select.value="atlas";
      el("inspect-title").textContent="Great Britain";
      el("inspect-body").textContent="Original Atlas geography. Choose a settlement or zoom in to inspect the terrain.";
    }
  });
  const overview=document.createElement("option");
  overview.value="atlas";overview.textContent="Great Britain — atlas overview";select.append(overview);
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
    el("inspect-title").textContent=place.name;
    el("inspect-body").textContent=town?town.sites.length+" buildings in the original generated settlement. Select the terrain to inspect a site.":place.kind+" · Original Atlas terrain.";
  };
  const fitAtlas=()=>{
    renderer.fit();select.value="atlas";
    el("inspect-title").textContent="Great Britain";
    el("inspect-body").textContent="Original Atlas geography. Choose a settlement or zoom in to inspect the terrain.";
  };
  select.addEventListener("change",()=>{placement?.cancel();placeAt(select.value);});
  el("fit").addEventListener("click",()=>{placement?.cancel();fitAtlas();});
  el("atlas-view").addEventListener("click",()=>renderer.setFlat(true));
  el("iso-view").addEventListener("click",()=>renderer.setFlat(false));
  el("rotate").addEventListener("click",()=>renderer.turn());
  el("zoom-in").addEventListener("click",()=>renderer.zoom(.72));
  el("zoom-out").addEventListener("click",()=>renderer.zoom(1.4));
  const updateCount=()=>{
    el("world-count").textContent=towns.length+" towns · "+buildings.buildings.length+" buildings · "+fields.fields.length+" plots"+(buildings.projects.size?" · "+buildings.projects.size+" queued":"");
  };
  const inspect=(u,v)=>{
    const id=sampleAt(terrain,u,v),site=buildings.buildingAt(u,v),field=fields.fieldAt(u,v);
    const [lon,lat]=tileToGeo(u,v);
    const section=site||field?null:world.roadManager.pick(...project(u,v),4);
    el("inspect-title").textContent=site?BUILDINGS[site.type]?.name??site.type:field?field.name??"Field":section?(ROAD_SURFACES[section.road.surface]?.label??"Road")+" road":names[terrain.biome[id]]??"Terrain";
    const details=site?site.construction?"Construction queued · "+Math.floor(site.completion)+"% complete. ":site.npcTown?"Original settlement building. ":"Building. ":field?field.stage+" · "+(field.pastureType?"Pasture. ":"Field. "):section?"Road section. ":"";
    el("inspect-body").textContent=details+Math.round(elevationAt(terrain,u,v))+" m elevation · tile "+u.toFixed(2)+", "+v.toFixed(2)+" · "+lat.toFixed(4)+"°, "+lon.toFixed(4)+"°";
  };
  placement=bindPlacementPanel(world,renderer,{
    onChange:updateCount,
    onStart:()=>{if(select.value==="atlas")placeAt("winchester");},
    onResult:result=>{
      if(result.kind==="undo"){
        el("inspect-title").textContent="Placement removed";
        el("inspect-body").textContent="The last session change was undone.";
      }else if(result.kind==="road"){
        el("inspect-title").textContent=(ROAD_SURFACES[result.site.surface]?.label??"Road")+" road";
        el("inspect-body").textContent="Road laid · "+result.site.sectionList.length+" section(s) · "+result.site.bridges+" bridge(s).";
      }else inspect((result.site.u0+result.site.u1)/2,(result.site.v0+result.site.v1)/2);
    }
  });
  renderer.onPick((u,v)=>{if(!placement.pick([u,v]))inspect(u,v);});
  renderer.onHover(point=>placement.hover(point));
  renderer.onKey(event=>placement.key(event));
  updateCount();
  el("controls").disabled=false;status.hidden=true;
  if(query.get("place")==="atlas")fitAtlas();else placeAt(query.get("place")||"winchester");
  // Invalid URL place defaults to Winchester.
  if(query.get("place")&&!places.some(p=>p.id===query.get("place"))&&query.get("place")!=="atlas")placeAt("winchester");
}
start().catch(error=>{
  console.error(error);
  status.textContent="Unable to open the 3D preview: "+error.message;
  status.classList.add("error");
});
