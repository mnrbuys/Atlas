import { BUILDINGS } from "./BuildingManager.js";
import { places } from "../world/geography.js";
import { PLACEMENT_CELLS_PER_TILE as GRID, unproject } from "../world/grid.js";

// Keep decorative town sites intact. New households use ordinary, removable
// buildings subject to exactly the same placement tests as player construction.
const layout = [
  ["hovel-3x3", 0, 0], ["hovel-2x3-stone", 7, 0], ["hovel-2x2", -6, 0],
  ["hunters-lodge", -7, 8], ["market-stall", 1, 8],
  ["small-storehouse", 7, 8], ["timber-church", 14, 2], ["builders-workshop", 14, 10],
];
function* offsets() {
  yield [0, 0];
  for (let r = 2; r <= 56; r += 2) {
    for (let i = -r; i < r; i += 2) {
      yield [i, -r]; yield [r, i]; yield [-i, r]; yield [-r, -i];
    }
  }
}

export function foundTowns(manager) {
  const towns = [];
  for (const place of places.filter(p => !p.region && !p.viewpoint)) {
    let [u,v] = unproject(place.x + 36, place.y + 45).map(n => Math.round(n * GRID));
    const sites = [];
    for (const [type, dx, dy] of layout) {
      const {width,height} = BUILDINGS[type];
      for (const [i,j] of offsets()) {
        const a = u + dx + i, b = v + dy + j;
        // Leave at least a two-cell lane around each building.
        if (sites.some(s => a < s.u1*GRID+2 && a+width+2 > s.u0*GRID &&
          b < s.v1*GRID+2 && b+height+2 > s.v0*GRID)) continue;
        const site = manager.create(type, a/GRID, b/GRID);
        if (!site) continue;
        if (!sites.length) { u = a; v = b; }
        if (type === "small-storehouse") site.inventory.output.Bread = 6;
        sites.push(site);
        break;
      }
    }
    if (sites.length) towns.push({name:place.name, sites});
  }
  manager.select(null);
  return towns;
}
