import { TerrainGen } from "../TerrainGen.js";
import { loadElevation } from "../world/elevation.js";
import { loadHabitat } from "../world/habitat.js";
import { makeShoreline } from "../world/shoreline.js";
import { makeWaterways } from "../render/waterways.js";
import { makeRoadNetwork } from "../world/roads.js";
import { configureInfrastructure } from "../world/infrastructure.js";
import { makeWaterProbe } from "../world/navigable-water.js";
import { FieldManager } from "../systems/FieldManager.js";
import { BuildingManager } from "../systems/BuildingManager.js";
import { RoadManager } from "../systems/RoadManager.js";
import { foundTowns } from "../systems/village-sites.js";

import { Calendar } from "../systems/Calendar.js";
import { Villagers } from "../systems/Villagers.js";
import { makeFootpaths } from "../systems/Footpaths.js";
import { captureBaseline } from "../systems/SaveGame.js";

export async function createPreviewWorld(progress,{sandbox=false,calendar=new Calendar({month:3})}={}) {
  progress("Loading Atlas elevation and habitat data…");
  const [elevation,cover]=await Promise.all([loadElevation(),loadHabitat()]);
  // Never silently show a different geographic map.
  if(!elevation || !cover) throw new Error("Atlas elevation or habitat data could not load. Reload from a server with the original assets.");
  const pause=()=>new Promise(resolve=>setTimeout(resolve,30));
  progress("Generating original terrain and drainage…");await pause();
  const terrain=new TerrainGen(undefined,elevation,cover);
  progress("Rebuilding the road and settlement network…");await pause();
  const shoreline=makeShoreline(terrain),waterways=makeWaterways(terrain,shoreline);
  const roads=makeRoadNetwork(terrain,waterways);
  const fields=new FieldManager(terrain,calendar.tick),buildings=new BuildingManager(terrain,fields,calendar.tick),roadManager=new RoadManager();
  fields.setBuildingOverlap(rect=>buildings.overlaps(rect));
  const {roadLayer,landObstacles,landAt}=configureInfrastructure(terrain,shoreline,waterways,roads,fields,buildings,roadManager);
  buildings.setWaterProbe(makeWaterProbe(terrain,waterways));
  if(!sandbox)fields.path=makeFootpaths(buildings,roadManager,roadLayer,waterways,landAt);
  // These are the same model-side updates used by ChunkManager.
  roadManager.addEventListener("roadplaced",({detail:{prepared}})=>{
    roadLayer.add(prepared);fields.setObstacles(landObstacles);
  });
  roadManager.addEventListener("roaddemolished",({detail:section})=>{
    roadLayer.remove(section);const index=roads.indexOf(section.road);if(index>=0)roads.splice(index,1);fields.setObstacles(landObstacles);
  });
  const towns=foundTowns(buildings,roadManager,roads);
  const population=sandbox?null:new Villagers(buildings,towns);
  const baseline=captureBaseline({buildings,fields,roadManager});
  return {terrain,shoreline,waterways,fields,buildings,roadManager,towns,calendar,population,baseline};
}
