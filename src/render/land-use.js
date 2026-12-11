import { Biome } from "../config.js";
import { hash, mix } from "../math.js";
import { places } from "../world/geography.js";
import { PLACEMENT_CELLS_PER_TILE, project, unproject } from "../world/grid.js";
import { polygon } from "./chunk-surface.js";
import { farmTrackOccupies, paintFarmTrack } from "./roads.js";

function nearestGridPoint(x, y) {
  return project(...unproject(x, y).map(value => Math.round(value * PLACEMENT_CELLS_PER_TILE) / PLACEMENT_CELLS_PER_TILE));
}

const plotLocations = [
  [-192, -77, 105, 48], [-96, -101, 96, 46], [15, -89, 96, 49], [110, -59, 92, 50],
  [-209, -9, 86, 47], [85, 3, 83, 42], [-198, 62, 97, 53], [-105, 78, 112, 52],
  [16, 63, 102, 48], [106, 51, 79, 45], [-176, 124, 107, 50], [-64, 125, 100, 45],
  [23, -137, 102, 53], [-155, 30, 52, 33], [66, -36, 47, 33], [45, 91, 78, 42],
];
const soils = [
  ["#6a6441", "#93865b", "#49452e"],
  ["#82764d", "#a49861", "#5b5033"],
  ["#716549", "#9a8760", "#4c412f"],
  ["#697046", "#87915b", "#4e5934"],
];

function box(points, margin = 0) {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return [Math.min(...xs) - margin, Math.min(...ys) - margin,
    Math.max(...xs) + margin, Math.max(...ys) + margin];
}

function intersects(a, b) {
  return a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
}

function triangleSide(x, y, [ax, ay], [bx, by]) {
  return (bx - ax) * (y - ay) - (by - ay) * (x - ax);
}

function within(plot, x, y) {
  if (x < plot.bounds[0] || x > plot.bounds[2] || y < plot.bounds[1] || y > plot.bounds[3]) return false;
  return plot.points.every((point, i) =>
    triangleSide(x, y, point, plot.points[(i + 1) % plot.points.length]) >= -160);
}

// `points` is the plot outline (any number of corners). Plough rows are laid
// between the a–d and b–c sides of `rowQuad`, which defaults to the outline.
export function paintRemnantField(context, field, season) {
  const {points, soil, seed, x, y} = field;
  const winter = season === "winter";
  const [background, sun, shadow] = winter ? ["#d6e1e5", "#ecf2f1", "#aebfc5"]
    : season === "summer" ? ["#a39359", "#bfab65", "#7d6c44"]
    : season === "dormant" ? ["#655548", "#81705a", "#4f473b"] : soil;
  const [a, b, c, d] = field.rowQuad ?? points;
  context.lineWidth = 3.3;
  context.lineJoin = "round";
  polygon(context, points, background, "#38472c");
  context.save();
  context.clip();
  const rows = field.rows ?? 29;
  for (let i = 0; i < rows; i++) {
    const t = field.rows ? (i+.5) / rows : (i+1) / 30;
    const row = field.rows ? i : i+1;
    const ax = mix(a[0], d[0], t);
    const ay = mix(a[1], d[1], t);
    const bx = mix(b[0], c[0], t);
    const by = mix(b[1], c[1], t);
    const curve = (hash(seed, row, 44) - .5) * 2.6;
    context.beginPath();
    context.moveTo(ax, ay);
    context.quadraticCurveTo((ax + bx) * .5, (ay + by) * .5 + curve, bx, by);
    context.strokeStyle = row % 4 ? shadow + "9b" : sun + "ac";
    context.lineWidth = .6 + hash(seed, row, 55) * .7;
    context.stroke();
  }
  const [left, top, right, bottom] = field.bounds;
  for (let iy = Math.floor(top); iy < bottom; iy += 2) {
    for (let ix = Math.floor(left); ix < right; ix += 2) {
      const h = hash(ix, iy, seed);
      if (h < .48) continue;
      context.fillStyle = h > .83 ? sun + "b3" : shadow + "74";
      context.fillRect(ix + h, iy - h, .9 + h, .65 + h * .52);
    }
  }
  context.restore();

  for (let i = 0; i < points.length; i++) {
    const [ax, ay] = points[i];
    const [bx, by] = points[(i + 1) % points.length];
    const steps = Math.ceil(Math.hypot(bx - ax, by - ay) / 3.8);
    for (let j = 0; j < steps; j++) {
      const t = j / steps;
      const chance = hash(j, i, seed);
      if (chance > .94) continue;
      const px = mix(ax, bx, t);
      const py = mix(ay, by, t);
      const size = 1 + chance * 2.5;
      context.beginPath();
      context.ellipse(px, py - size * .28, size, size * .68, chance, 0, Math.PI * 2);
      context.fillStyle = winter ? "#626d61" : chance > .5 ? "#536039" : "#3d4c2e";
      context.fill();
      context.fillStyle = winter ? chance > .48 ? "#e5edf1" : "#b8c7ca" : chance > .5 ? "#8b9160" : "#61714a";
      context.fillRect(px - size * .5, py - size * .9, size * .75, .7 + size * .22);
    }
  }
  context.fillStyle = "#695940";
  context.fillRect(x - .4, y - .3, .8, .65);
}

export function makeLandUse(terrain, waterways, roads, settlements) {
  const plots = [];
  const tracks = [];
  const clearings = [];
  const eligible = (x, y) => {
    const tile = terrain.tile(...unproject(x, y).map(Math.floor));
    return tile?.land && !tile.tidal && !tile.lake && !tile.river && tile.elevation < 205
      && tile.biome !== Biome.FEN && tile.biome !== Biome.SALT_MARSH && waterways.distance(x, y) > 4;
  };
  const open = (x, y) => eligible(x, y) && !settlements.contains(x, y, 5);
  const towns = places.filter(place => !place.region && !place.viewpoint);
  for (let town = 0; town < towns.length; town++) {
    const place = towns[town];
    const reverse = town % 2 ? -1 : 1;
    const nearby = [];
    clearings.push([place.x - reverse * 61, place.y]);
    for (const [i, [offsetX, offsetY, width, height]] of plotLocations.entries()) {
      if (town !== 0 && hash(town, i, 40) > .67) continue;
      const seed = town * 19 + i + 1;
      const centerX = place.x + offsetX * reverse + (hash(seed, 5, 45) - .5) * 10;
      const centerY = place.y + offsetY + (hash(seed, 6, 49) - .5) * 7;
      const waviness = (hash(seed, 7, 51) - .5) * .16;
      const a = width * .26;
      const b = height * (.59 + waviness);
      const rotation = (hash(seed, 14, 81) - .52) * .29;
      const cos = Math.cos(rotation);
      const sin = Math.sin(rotation);
      let plot;
      placement: for (const [dx, dy] of [[0,0], [35,0], [-35,0], [0,32], [0,-32], [-55,32], [55,32]]) {
        const x = centerX + dx, y = centerY + dy;
        if (!open(x, y)) continue;
        candidate: for (const scale of [1, .78, .61]) {
          const corners = [[-2 * a, 1.3], [a * .08, -b], [2 * a, -1 + a * waviness], [-a * .07, b]];
          const points = corners.map(([dx, dy]) => [
            x + (dx * cos - dy * sin) * scale,
            y + (dx * sin + dy * cos) * scale,
          ]);
          if (!points.every(([px, py]) => eligible(px, py) && eligible(mix(px, x, .4), mix(py, y, .4)))) continue;
          const bounds = box(points, 2);
          const [left, top, right, bottom] = box(points, 1);
          for (let py = top; py <= bottom + 4; py += 4) {
            for (let px = left; px <= right + 4; px += 4) {
              if (within({points, bounds}, px, py)
                && (!open(px, py) || roads.distance(px, py, 12) < 12)) {
                continue candidate;
              }
            }
          }
          const nearAnother = nearby.some(previous => intersects(previous.bounds, bounds)
            && (points.some(([px, py]) => within(previous, px, py))
              || previous.points.some(([px, py]) => within({points, bounds}, px, py))));
          if (nearAnother) continue;
          plot = {x, y, points, bounds, seed, soil: soils[Math.floor(hash(seed, 8, 25) * soils.length)]};
          break placement;
        }
      }
      if (!plot) continue;
      plots.push(plot);
      nearby.push(plot);
    }

    for (const [ai, bi] of [[0, 1], [1, 2], [1, 3], [2, 4], [1, 5]]) {
      const offsets = [[-155,-28],[-74,-10],[18,2],[-100,53],[63,24],[-118,-54]];
      const [ax, ay] = offsets[ai];
      const [bx, by] = offsets[bi];
      const start = nearestGridPoint(place.x + ax * reverse, place.y + ay);
      const end = nearestGridPoint(place.x + bx * reverse, place.y + by);
      const bend = nearestGridPoint(mix(start[0], end[0], .52), mix(start[1], end[1], .52) - 9);
      const samples = [];
      let valid = true;
      const steps = Math.ceil(Math.hypot(end[0]-start[0], end[1]-start[1]) / 2);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = mix(mix(start[0], bend[0], t), mix(bend[0], end[0], t), t);
        const y = mix(mix(start[1], bend[1], t), mix(bend[1], end[1], t), t);
        if (!open(x, y) || nearby.some(plot =>
          [[x,y], [x-5,y], [x+5,y], [x,y-5], [x,y+5]].some(([px,py]) => within(plot, px, py)))) {
          valid = false;
          break;
        }
        samples.push([x,y]);
      }
      if (valid) tracks.push({samples, bounds: box([start, bend, end], 7)});
    }
  }

  const fieldContains = (x, y) => plots.some(plot => within(plot, x, y));

  return {
    plots,
    fieldContains,
    trackOccupies(cell) {
      return tracks.some(({bounds, samples}) => intersects(cell.bounds, bounds) && farmTrackOccupies(cell, samples));
    },
    trackNear(x, y, radius) {
      return tracks.some(({bounds, samples}) => x >= bounds[0] - radius && x <= bounds[2] + radius
        && y >= bounds[1] - radius && y <= bounds[3] + radius
        && samples.some(([px, py]) => (x-px)**2 + (y-py)**2 < radius**2));
    },
    contains(x, y) {
      if (!clearings.some(([cx, cy]) => Math.abs(x - cx) < 220 && Math.abs(y - cy) < 155)) return false;
      return clearings.some(([cx, cy]) => ((x - cx) / 97) ** 2 + ((y - cy) / 47) ** 2 < 1)
        || fieldContains(x, y);
    },
    paint(context, bounds, tier, season, showRoads = true) {
      for (const plot of plots) {
        if (intersects(plot.bounds, bounds)) paintRemnantField(context, plot, season);
      }
      if (showRoads) for (const track of tracks) {
        if (intersects(track.bounds, bounds)) paintFarmTrack(context, track.samples, tier);
      }
    },
  };
}
