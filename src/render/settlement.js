import { hash, mix } from "../math.js";
import { path, polygon } from "./chunk-surface.js";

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
