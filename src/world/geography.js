import { MAP_SCALE } from "../config.js";
import { geoToTile } from "./britain.js";
import { project } from "./grid.js";

function location({ lon, lat, tile, ...details }) {
  const [x, y] = project(...(tile ? tile.map(value => value * MAP_SCALE) : geoToTile(lon, lat)));
  return { ...details, x, y };
}

export const places = [
  {id: "winchester", name: "Winchester", kind: "Wessex", icon: "castle", lon: -1.31, lat: 51.062},
  {id: "london", name: "London", kind: "Thames", icon: "castle", lon: -.126, lat: 51.53},
  {id: "thames-mouth", name: "Lower Thames", kind: "Tidal estuary", icon: "map", viewpoint: true, lon: .368, lat: 51.462, zoom: .56},
  {id: "canterbury", name: "Canterbury", kind: "Kent", icon: "tower", lon: 1.079, lat: 51.281},
  {id: "bristol", name: "Bristol", kind: "Avon", icon: "house", lon: -2.587, lat: 51.454},
  {id: "bristol-avon", name: "Avon Gorge", kind: "Bristol to the Severn", icon: "map", viewpoint: true, lon: -2.645, lat: 51.476, zoom: .78},
  {id: "severn-estuary", name: "Severn Estuary", kind: "Bristol Channel", icon: "map", viewpoint: true, lon: -2.535, lat: 51.693, zoom: .36},
  {id: "york", name: "York", kind: "Vale of York", icon: "castle", lon: -1.082, lat: 53.964},
  {id: "ely", name: "Ely", kind: "Fenland", icon: "tower", lon: .262, lat: 52.399},
  {id: "edinburgh", name: "Edinburgh", kind: "Firth of Forth", icon: "castle", lon: -3.189, lat: 55.944},
  {id: "inverness", name: "Inverness", kind: "Highlands", icon: "house", lon: -4.224, lat: 57.464},
  {id: "woodland-valley", name: "Woodland Valley", kind: "River viewpoint", icon: "map", viewpoint: true, tile: [308.02, 631.14]},
  {id: "southampton-water", legacyId: "tidal-harbour", name: "Southampton Water", kind: "Tidal coast", icon: "map", viewpoint: true, tile: [272.26, 742.86], zoom: 3.1},
  {id: "dorset-coast", name: "Dorset Coast", kind: "Beaches and rock shelves", icon: "map", viewpoint: true, tile: [214.26, 747.36], zoom: 2.85},
  {id: "highland-crags", name: "Highland Crags", kind: "Rocky uplands", icon: "map", viewpoint: true, tile: [234.5, 227.5], zoom: 4.4},
  {id: "highlands", name: "Scottish Highlands", kind: "Mountain country", icon: "map", region: true, lon: -4.971, lat: 57.008},
  {id: "wales", name: "Wales", kind: "Western uplands", icon: "map", region: true, lon: -3.904, lat: 52.547},
  {id: "loch-lomond", name: "Loch Lomond", kind: "Freshwater loch", icon: "map", viewpoint: true, lon: -4.585, lat: 56.09, zoom: .52},
  {id: "windermere", name: "Windermere", kind: "Lakeland valleys", icon: "map", viewpoint: true, lon: -2.945, lat: 54.344, zoom: .72},
  {id: "fenland", name: "The Fens", kind: "Lowland fen", icon: "map", viewpoint: true, lon: .23, lat: 52.52, zoom: .57},
  {id: "speyside", name: "Speyside", kind: "Pinewoods and burns", icon: "map", viewpoint: true, lon: -3.78, lat: 57.19, zoom: .58},
  {id: "flow-country", name: "Flow Country", kind: "Blanket bog and pools", icon: "map", viewpoint: true, lon: -3.91, lat: 58.40, zoom: .55},
  {id: "dartmoor", name: "Dartmoor", kind: "Heather moor and peat", icon: "map", viewpoint: true, lon: -3.98, lat: 50.57, zoom: .56},
  {id: "welsh-march", name: "Welsh March", kind: "1066 frontier", icon: "map", viewpoint: true, zoom: .065, lon: -3.06, lat: 52.60},
  {id: "wessex", name: "Wessex", kind: "Southern lowlands", icon: "map", region: true, lon: -3.15, lat: 50.94},
].map(location);

export const features = [
  { name: "North Atlantic", lon: -9.9, lat: 56.6, style: "feature water" },
  { name: "North Sea", lon: 1.2, lat: 55.3, style: "feature water" },
  { name: "Irish Sea", lon: -5.33, lat: 53.71, style: "feature water" },
  { name: "English Channel", lon: -.96, lat: 49.77, style: "feature water" },
].map(location);
