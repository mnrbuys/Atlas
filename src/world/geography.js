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
  {id: "canterbury", name: "Canterbury", kind: "Kent", icon: "tower", lon: 1.079, lat: 51.281},
  {id: "bristol", name: "Bristol", kind: "Avon", icon: "house", lon: -2.587, lat: 51.454},
  {id: "york", name: "York", kind: "Vale of York", icon: "castle", lon: -1.082, lat: 53.964},
  {id: "ely", name: "Ely", kind: "Fenland", icon: "tower", lon: .262, lat: 52.399},
  {id: "edinburgh", name: "Edinburgh", kind: "Firth of Forth", icon: "castle", lon: -3.189, lat: 55.944},
  {id: "inverness", name: "Inverness", kind: "Highlands", icon: "house", lon: -4.224, lat: 57.464},
  {id: "woodland-valley", name: "Woodland Valley", kind: "River viewpoint", icon: "map", viewpoint: true, tile: [306.5, 629.5]},
  {id: "southampton-water", legacyId: "tidal-harbour", name: "Southampton Water", kind: "Tidal coast", icon: "map", viewpoint: true, tile: [271.65, 743.0], zoom: 3.1},
  {id: "dorset-coast", name: "Dorset Coast", kind: "Beaches and rock shelves", icon: "map", viewpoint: true, tile: [214.8, 747.8], zoom: 2.85},
  {id: "highland-crags", name: "Highland Crags", kind: "Rocky uplands", icon: "map", viewpoint: true, tile: [234.5, 227.5], zoom: 4.4},
  {id: "highlands", name: "Scottish Highlands", kind: "Mountain country", icon: "map", region: true, lon: -4.971, lat: 57.008},
  {id: "wales", name: "Wales", kind: "Western uplands", icon: "map", region: true, lon: -3.904, lat: 52.547},
  {id: "wessex", name: "Wessex", kind: "Southern lowlands", icon: "map", region: true, lon: -3.15, lat: 50.94},
].map(location);

export const features = [
  { name: "North Atlantic", lon: -9.9, lat: 56.6, style: "feature water" },
  { name: "North Sea", lon: 1.2, lat: 55.3, style: "feature water" },
  { name: "Irish Sea", lon: -5.33, lat: 53.71, style: "feature water" },
  { name: "English Channel", lon: -.96, lat: 49.77, style: "feature water" },
].map(location);
