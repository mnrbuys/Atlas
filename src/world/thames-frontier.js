import { tidalCentre } from "./tidal-frontier.js";
import { TERRAIN_WIDTH } from "../config.js";
import { geoToTerrain } from "./britain.js";
import { projectTerrain, unprojectTerrain } from "./grid.js";

// The lower Thames enters tidal water near Woolwich. These guide points keep
// the search in the main channel, including south of the Canvey Island creeks.
// Below Canvey the points sit midway between the Essex and Kent shores
// (Southend and Grain, Shoeburyness and Sheerness), where the estuary is wider
// than the cross-channel search and the guide itself sets the line.
const TIDAL_GUIDE = [
  [.050, 51.508], [.065, 51.502], [.115, 51.512], [.140, 51.512], [.165, 51.507],
  [.190, 51.485], [.214, 51.485], [.265, 51.461], [.309, 51.466], [.339, 51.463],
  [.365, 51.451], [.392, 51.449], [.433, 51.470], [.467, 51.496], [.615, 51.492],
  [.730, 51.490], [.844, 51.485],
];

function channelSeed(waterways, lon, lat) {
  const [x, y] = projectTerrain(...geoToTerrain(lon, lat));
  const reaches = [...waterways.reachesIn([x - 220, y - 220, x + 220, y + 220])];
  const distance = ({points}) => Math.min(...points.map(p => Math.hypot(p.x - x, p.y - y)));
  return reaches.filter(reach => !reach.stream).sort((a, b) => distance(a) - distance(b))[0];
}

function traceChannel(terrain, waterways, seed, upstreamLimit) {
  const upstream = [];
  for (let index = waterways.mainUpstream(seed.index); upstream.length < upstreamLimit; index = waterways.mainUpstream(index)) {
    const points = waterways.centerline(index);
    if (!points || upstream.includes(index)) break;
    upstream.push(index);
  }
  const downstream = [];
  const visited = new Set();
  for (let index = seed.index; downstream.length < 900 && index >= 0 && !visited.has(index); index = terrain.downstream[index]) {
    const points = waterways.centerline(index);
    // The main drainage route continues through freshwater even where its
    // channel ribbon is suppressed in favour of the lake surface.
    if (!points && !terrain.lake[index]) break;
    visited.add(index);
    downstream.push(index);
  }
  const channel = [];
  const route = [...upstream.reverse(), ...downstream];
  for (const [i, index] of route.entries()) {
    const points = waterways.centerline(index);
    if (points) {
      channel.push(...(waterways.centerline(route[i + 1]) ? points.slice(0, -1) : points));
    } else {
      const [x, y] = projectTerrain(index % TERRAIN_WIDTH + .5, Math.floor(index / TERRAIN_WIDTH) + .5);
      channel.push({x, y});
    }
  }
  const [jx, jy] = projectTerrain(...geoToTerrain(-.19, 51.49));
  let split = 0;
  for (let i = 1; i < channel.length; i++) {
    if (Math.hypot(channel[i].x - jx, channel[i].y - jy) < Math.hypot(channel[split].x - jx, channel[split].y - jy)) split = i;
  }
  if (split < 2 || split >= channel.length - 2 || Math.hypot(channel[split].x - jx, channel[split].y - jy) > 420) return null;
  const path = channel.map(({x, y}) => unprojectTerrain(x, y));
  return {west: path.slice(0, split + 1), east: path.slice(split)};
}

export function traceThamesFrontier(terrain, waterways, shoreline) {
  if (!waterways?.reachesIn) return null;
  const upperSeed = channelSeed(waterways, -1.361, 51.730);
  const upper = upperSeed && traceChannel(terrain, waterways, upperSeed, 24);
  const londonSeed = upper ? null : channelSeed(waterways, -.295, 51.468);
  const channel = upper || (londonSeed && traceChannel(terrain, waterways, londonSeed, 110));
  return channel ? {...channel, upper: Boolean(upper), tide: tidalCentre(shoreline, TIDAL_GUIDE)} : null;
}
