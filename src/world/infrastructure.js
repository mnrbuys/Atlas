import { makeCellRoadPainter as makeRoadPainter } from "../render/road-cell-painter.js";
import { makePlacementObstacles } from "../render/cropland.js";
import { SHORE_UNITS } from "./water-material.js";
import { PLACEMENT_CELL_SIZE, project, unproject } from "./grid.js";

// Shared road geometry and authoritative placement validation. Neither
// renderer should implement different water, road or footprint rules.
export function configureInfrastructure(terrain, shoreline, waterways, roads, fieldManager, buildingManager, roadManager) {
  const coast = {};
  // Roads can span a flowing channel, but not a lake or open coast.
  const landAt = (x,y) => {
    const index = terrain.index(...unproject(x,y).map(Math.floor));
    return Boolean(terrain.land[index] && !terrain.estuary[index] && !terrain.lake[index]
      && (terrain.coast[index] > 24 || shoreline.sampleWorld(x, y, coast).distance >= 0)
      && ((!terrain.pond[index] && terrain.lakeDistance[index] > 25) || shoreline.freshwaterWorld(x, y) >= 0));
  };
  const roadLayer = makeRoadPainter(roads, waterways, landAt);
  const landObstacles = makePlacementObstacles(terrain, waterways, roadLayer);
  roadManager.configure({prepare:roadLayer.prepare, pick:roadLayer.pick, existing:roadLayer.existing, waterways, landAt, obstacle(u,v,size) {
    const cell = {u0:u,v0:v,u1:u+size,v1:v+size};
    // Diagonal buildings block only the cells they cover, like shaped plots.
    if (buildingManager.overlaps(cell))
      return "Route around existing buildings.";
    // Shaped plots block only the cells they cover, so roads can pass a cut corner.
    if (fieldManager.overlapsRect(cell))
      return "Route around designated fields and pastures.";
    return "";
  }});
  buildingManager.setObstacles(landObstacles, ({u0, v0, u1, v1}) => {
    const edgePoints = [];
    for (let u = u0; u <= u1; u += PLACEMENT_CELL_SIZE) edgePoints.push([u, v0, 0], [u, v1, 2]);
    for (let v = v0; v <= v1; v += PLACEMENT_CELL_SIZE) edgePoints.push([u1, v, 1], [u0, v, 3]);
    const sample = {};
    let closest = null;
    for (const [u, v, edge] of edgePoints) {
      const [x, y] = project(u, v);
      waterways.sampleSurface(x, y, sample);
      const range = sample.channel ? 7 : sample.fresh ? 6 : .24 * SHORE_UNITS;
      if (sample.edge > range || (closest && sample.edge >= closest.distance)) continue;
      const kind = sample.channel ? "river" : sample.fresh ? "lake" : sample.tide > .65 ? "estuary" : "sea";
      closest = {kind, edge, distance: sample.edge};
    }
    return closest;
  });
  fieldManager.setObstacles(landObstacles);
  return { landAt, roadLayer, landObstacles };
}
