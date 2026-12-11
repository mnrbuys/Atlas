import { Biome } from "../config.js";
import { hash, mix } from "../math.js";
import { places } from "../world/geography.js";
import { unproject } from "../world/grid.js";
import { path, polygon } from "./chunk-surface.js";

const townSites = [
  [-23, -27, 18], [-47, -42, 18], [-75, -56, 15], [-31, 14, 15],
  [-63, 18, 15], [-92, 4, 21], [-118, 22, 12], [-114, -14, 14],
  [-35, 46, 18], [-61, 60, 13], [-94, 47, 14], [-122, 62, 16],
  [-144, 37, 13], [-152, 0, 12], [8, -38, 17], [-5, 24, 13],
];

const structures = places.filter(place => !place.region && !place.viewpoint).flatMap((place, town) =>
  townSites.slice(0, town === 0 ? 16 : 10).map(([dx, dy, size], index) => ({
    x: place.x + (town % 2 === 0 ? dx : -dx),
    y: place.y + dy,
    size,
    tower: index === 3,
    brick: index % 4,
  }))
).sort((a, b) => a.y - b.y);

const point = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)];

export function roofTiles(context, face, thatched, seed, shaded) {
  const [left, right, ridgeRight, ridgeLeft] = face;
  context.save();
  path(context, face, true);
  context.clip();
  const [towardX, towardY] = point(left, ridgeLeft, .5);
  const rows = Math.max(4, Math.floor(Math.hypot(ridgeLeft[0] - left[0], ridgeLeft[1] - left[1]) / 1.19));
  const columns = Math.ceil(Math.hypot(right[0] - left[0], right[1] - left[1]) / (thatched ? 1.45 : 2.2));
  for (let y = 0; y < rows; y++) {
    const p = y / rows;
    const q = (y + .90) / rows;
    const a = point(left, ridgeLeft, p);
    const b = point(right, ridgeRight, p);
    const c = point(right, ridgeRight, q);
    const d = point(left, ridgeLeft, q);
    if (thatched) {
      context.lineWidth = .34;
      for (let x = 0; x < columns; x++) {
        const u = (x + hash(seed + y, x, 75) * .74) / columns;
        context.strokeStyle = hash(seed + x, y, 76) > .52 ? "#d8bd7d88" : "#62503b93";
        path(context, [point(a, b, u), point(d, c, u - .016)]);
        context.stroke();
      }
    } else {
      for (let x = -1; x <= columns; x++) {
        const u = (x + (y % 2) * .48) / columns;
        const v = u + .88 / columns;
        const light = hash(seed + x, y, 41);
        polygon(context, [point(a, b, u), point(a, b, v), point(d, c, v), point(d, c, u)],
          light > (shaded ? .72 : .63) ? "#dfb98a39" : light > .29 ? "#392f2624" : "#2c27233d");
      }
    }
    const sheen = y === rows - 2 ? "#debf886c" : "#26241c59";
    context.lineWidth = y === rows - 2 ? .51 : .30;
    context.strokeStyle = sheen;
    path(context, [a, b]);
    context.stroke();
  }
  if (thatched) {
    context.fillStyle = "#d5ba8159";
    context.fillRect(towardX, towardY, 2.6, .63);
  }
  context.restore();
}

export function timberWall(context, upperA, upperB, lowerA, lowerB, plaster, front) {
  context.lineWidth = .76;
  context.strokeStyle = plaster ? "#514033" : "#51402d99";
  path(context, [upperA, upperB, lowerB, lowerA, upperA]);
  context.stroke();
  const beam = [
    point(upperA, lowerA, .49), point(upperB, lowerB, .49),
  ];
  if (plaster) {
    context.lineWidth = .59;
    path(context, beam);
    context.stroke();
  }
  const width = Math.hypot(upperB[0] - upperA[0], upperB[1] - upperA[1]);
  const pieces = Math.max(3, Math.ceil(width / 4.0));
  for (let i = 1; i < pieces; i++) {
    const t = i / pieces;
    const a = point(upperA, upperB, t);
    const b = point(lowerA, lowerB, t);
    context.lineWidth = plaster ? .62 : .35;
    path(context, [a, b]);
    context.stroke();
    if (plaster && i % 2 === 0) {
      const d = point(lowerA, lowerB, (i - .88) / pieces);
      context.lineWidth = .43;
      path(context, [point(a, b, .54), d]);
      context.stroke();
    }
  }
  for (const [t, isDoor] of front ? [[.20, false], [.53, true], [.81, false]] : [[.57,false]]) {
    const top = point(upperA, upperB, t);
    const bottom = point(lowerA, lowerB, t);
    const [x, y] = point(top, bottom, isDoor ? .42 : .40);
    const h = isDoor ? bottom[1] - y : Math.min(2.45, (bottom[1] - top[1]) * .35);
    const w = isDoor ? 1.8 : 1.43;
    context.fillStyle = "#39372c";
    context.fillRect(x - w * .50, y, w, h);
    context.fillStyle = isDoor ? "#967c59" : "#a0987b";
    context.fillRect(x - w * .55, y + h - .26, w * 1.12, .36);
    if (!isDoor) {
      context.fillStyle = "#78664b";
      context.fillRect(x - w * .65, y, .33, h);
      context.fillRect(x + w * .39, y, .33, h);
    }
  }
}

export function snowRoof(context, eaveA, eaveB, ridgeA, ridgeB, shade, seed) {
  const points = Array.from({length: 8}, (_, i) => {
    const t = i / 7;
    return point(point(eaveA, eaveB, t), point(ridgeA, ridgeB, t), hash(seed, i, 24) * .18);
  });
  polygon(context, [...points, ridgeB, ridgeA], shade ? "#c2d1d9" : "#e5edf1");
  for (let i = 0; i < 25; i++) {
    const t = hash(seed, i, 25);
    const [x,y] = point(point(eaveA, eaveB, t), point(ridgeA, ridgeB, t), .19 + hash(seed, i, 26) * .72);
    context.fillStyle = i % 3 === 0 ? "#a8b8c061" : "#f6fafabc";
    context.fillRect(x, y, .4 + t * 1.02, .29 + t * .34);
  }
}

export function drawHouse(context, site, tier, season) {
  const {x, y, size, tower, brick} = site;
  const fine = tier === 2;
  const wall = size * (tower ? 1.17 : .51);
  const roof = size * (tower ? .59 : .52);
  const floor = [[x, y - size * .53], [x + size, y - size * .04],
    [x + size * .08, y + size * .58], [x - size, y + size * .08]];
  const eaves = floor.map(([px, py]) => [px, py - wall]);
  const [back, right, front, left] = eaves;
  const crestA = [mix(back[0], left[0], .5), mix(back[1], left[1], .5) - roof];
  const crestB = [mix(right[0], front[0], .5), mix(right[1], front[1], .5) - roof];
  // Cast shadow in every season; the snow texture fully covers summer in deep winter.
  context.beginPath();
  context.ellipse(x + size * .84, y + size * .23, size * 1.30, size * .44, -.16, 0, 2 * Math.PI);
  context.fillStyle = "#1b261c77";
  context.fill();
  context.lineWidth = fine ? .52 : 1;
  polygon(context, [left, front, floor[2], floor[3]], tower ? "#afab92" : "#c4b596", "#554835");
  polygon(context, [front, right, floor[1], floor[2]], tower ? "#747664" : "#8e7d5f", "#554835");
  if (fine) {
    timberWall(context, left, front, floor[3], floor[2], brick !== 3 && !tower, true);
    timberWall(context, front, right, floor[2], floor[1], brick !== 3, false);
  }
  const colors = [["#70564a", "#483c33"], ["#9c8051", "#6d583a"], ["#675b4e", "#49453b"], ["#876b50", "#5d4c36"]];
  const [upper, lower] = tower ? ["#59615a", "#384942"] : colors[brick];
  polygon(context, [left, front, crestB, crestA], upper, "#514333");
  polygon(context, [back, crestA, crestB, right], lower, "#514333");
  polygon(context, [front, right, crestB], tower ? "#777764" : "#b39266", "#514333");
  if (fine) {
    roofTiles(context, [left, front, crestB, crestA], brick === 1 || brick === 3, Math.round(x + y * 2), false);
    roofTiles(context, [back, right, crestB, crestA], brick === 1 || brick === 3, Math.round(x - y * 3), true);
    context.lineWidth = .61;
    context.strokeStyle = "#bea382a5";
    path(context, [crestA, crestB]);
    context.stroke();
  } else {
    context.lineWidth = .65;
    for (const t of [.15, .28, .42, .57, .72, .88]) {
      path(context, [[mix(crestA[0], left[0], t), mix(crestA[1], left[1], t)],
        [mix(crestB[0], front[0], t), mix(crestB[1], front[1], t)]]);
      context.strokeStyle = "#ebcf9f46";
      context.stroke();
    }
    context.lineWidth = .65;
    context.strokeStyle = "#51453291";
    for (const t of [.12, .34, .56, .78]) {
      const ax = mix(left[0], front[0], t);
      const ay = mix(left[1], front[1], t);
      path(context, [[ax, ay], [ax, ay + wall * .96]]);
      context.stroke();
    }
  }
  if (season === "winter") {
    snowRoof(context, left, front, crestA, crestB, false, Math.floor(x+y));
    snowRoof(context, back, right, crestA, crestB, true, Math.floor(x-y));
    context.lineWidth = fine ? .86 : 1.08;
    context.strokeStyle = "#f1f6f7";
    path(context, [crestA, crestB]);
    context.stroke();
  }
  if (brick < 2 && size >= 16) {
    const [cx, cy] = crestA;
    polygon(context, [[cx+4,cy+3],[cx+4,cy-2],[cx+7,cy-3],[cx+9,cy-1],[cx+9,cy+5]],
      "#787262", "#514738");
  }
  if (fine) return;
  context.fillStyle = "#42392d";
  context.fillRect(x - size * .29, y + size * .14 - wall * .55, Math.max(2, size * .15), wall * .6);
  context.fillRect(x + size * .37, y + size * .24 - wall * .67, 2.1, Math.max(2, wall * .23));
}

export function makeSettlements(terrain, waterways, roads) {
  const sites = [];
  function contains(x, y, padding = 0) {
    return sites.some(site => Math.abs(x - site.x) < site.size + padding
      && y > site.y - site.size * (site.tower ? 1.92 : 1.25) - padding
      && y < site.y + site.size * .60 + padding);
  }

  for (const source of structures) {
    const {size, tower} = source;
    for (const [dx, dy] of [[0,0], [18,0], [-18,0], [0,22], [0,-22], [32,12], [-32,12], [0,36]]) {
      const x = source.x + dx, y = source.y + dy;
      const top = y - size * (tower ? 1.92 : 1.25), bottom = y + size * .60;
      let clear = true;
      for (let row = top; row <= bottom + 3 && clear; row += 5) {
        for (let col = x - size; col <= x + size + 3; col += 5) {
          const tile = terrain.tile(...unproject(col, row).map(Math.floor));
          if (!tile?.land || tile.tidal || tile.lake || tile.biome === Biome.SALT_MARSH
            || contains(col, row, 3) || roads.distance(col, row, 8) < 8
            || waterways.distance(col, row) < 3.5) {
            clear = false;
            break;
          }
        }
      }
      if (!clear) continue;
      sites.push({...source, x, y});
      break;
    }
  }
  sites.sort((a, b) => a.y - b.y);
  const footprints = sites.map(({x,y,size,tower}) => {
    const top = y-size*(tower ? 1.92 : 1.29), bottom = y+size*.60;
    return [[x-size,top],[x+size,top],[x+size,bottom],[x-size,bottom]];
  });
  return {contains, footprints, sites};
}
