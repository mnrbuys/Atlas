import { project } from "./grid.js";
import { SHORE_UNITS } from "./water-material.js";
import { DEPTH } from "../systems/harbour.js";

// Depth classes are inferred from the rendered waterline. A single terrain
// tile can include dry bank, shallow water and a navigable channel.
export function makeWaterProbe(terrain, waterways) {
  const sample = {};
  return (u, v) => {
    const index = terrain.index(Math.floor(u), Math.floor(v));
    if (index < 0) return DEPTH.UNUSABLE;
    const [x, y] = project(u, v);
    waterways.sampleSurface(x, y, sample);
    if (sample.edge >= 0) return DEPTH.LAND;
    if (sample.channel) return terrain.channel[index] ? DEPTH.MEDIUM : DEPTH.SHALLOW;
    if (sample.fresh) return DEPTH.SHALLOW;
    const offshore = -sample.edge / SHORE_UNITS;
    if (offshore < .35) return DEPTH.SHALLOW;
    if (offshore < 1.2 || sample.tide > .65 || terrain.estuary[index]) return DEPTH.MEDIUM;
    return DEPTH.DEEP;
  };
}
