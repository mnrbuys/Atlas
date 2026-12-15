import { project } from "./grid.js";
import { DEPTH } from "../systems/harbour.js";

// Lightweight navigability survey for harbour placement and, later, ship
// routing. It reuses the same terrain, shoreline and waterway queries that
// placement obstacles already use, and only answers "which depth class is
// this point?" — there is no bathymetry in the map data, so depth is inferred:
//   · open sea and coastal water deepen with distance from the shoreline,
//     estuaries are capped at medium depth;
//   · river channels are shallow, except on the wide channel tiles of the
//     major rivers, which count as medium;
//   · lakes and ponds are shallow.
// Thresholds are tuned to the placement-obstacle distances in cropland.js and
// are expected to need adjustment after in-game testing.
export function makeWaterProbe(terrain, shoreline, waterways) {
  const coast = {};
  return (u, v) => {
    const index = terrain.index(Math.floor(u), Math.floor(v));
    if (index < 0) return DEPTH.UNUSABLE;
    const [x, y] = project(u, v);
    if (!terrain.land[index] && !terrain.estuary[index]) return DEPTH.DEEP;
    if (terrain.coast[index] < 44 || terrain.estuary[index]) {
      shoreline.sampleWorld(x, y, coast);
      if (coast.distance < .09) {
        const out = Math.max(0, -coast.distance);
        const tidal = coast.tide > .65 || terrain.estuary[index];
        const depth = out < .35 ? DEPTH.SHALLOW : out < 1.2 ? DEPTH.MEDIUM : DEPTH.DEEP;
        return tidal ? Math.min(depth, DEPTH.MEDIUM) : depth;
      }
    }
    if (terrain.streamDistance?.[index] < 55 && waterways.channelDistance(x, y) < 2)
      return terrain.channel[index] ? DEPTH.MEDIUM : DEPTH.SHALLOW;
    if ((terrain.pond?.[index] || terrain.lakeDistance?.[index] < 25 || terrain.lake?.[index])
      && waterways.freshwaterDistance(x, y) < 2) return DEPTH.SHALLOW;
    return terrain.land[index] ? DEPTH.LAND : DEPTH.SHALLOW;
  };
}
