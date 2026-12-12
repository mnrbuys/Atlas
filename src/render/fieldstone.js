import { hash } from "../math.js";
import { polygon } from "./chunk-surface.js";

const STONES = [
  [157, 151, 132], [172, 161, 138], [139, 139, 123],
  [153, 148, 128], [173, 170, 151], [145, 140, 126],
];

function color(rgb, light) {
  return "rgb(" + rgb.map(channel => Math.round(channel * light)).join(" ") + ")";
}

function clipStone(corners, [x, y], [otherX, otherY]) {
  // The bisector in wall space keeps each stone interlocked with its neighbours.
  const nx = otherX - x, ny = otherY - y;
  const mx = (x + otherX) / 2, my = (y + otherY) / 2;
  const points = [];
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i], b = corners[(i + 1) % corners.length];
    const da = (a[0] - mx) * nx + (a[1] - my) * ny;
    const db = (b[0] - mx) * nx + (b[1] - my) * ny;
    if (da <= 0) points.push(a);
    if ((da <= 0) !== (db <= 0)) {
      const t = da / (da - db);
      points.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return points;
}

function stoneCenters(width, height, rise, seed) {
  const count = Math.min(104, Math.max(8, Math.round(width * (height + rise / 2) / 1.12)));
  const sites = [];
  // Scatter varying sizes across the face, including the gable, without laying courses.
  for (let i = 0; i < count * 10 && sites.length < count; i++) {
    const x = hash(seed, i, 318) * width;
    const y = hash(seed, i, 319) * (height + rise);
    const gap = .37 + hash(seed, i, 320) * .44;
    if (y > height + rise * (1 - Math.abs(x * 2 / width - 1))) continue;
    if (sites.some(([sx, sy]) => ((sx - x) * .79) ** 2 + (sy - y) ** 2 < gap ** 2)) continue;
    sites.push([x, y]);
  }
  return sites;
}

export function paintFieldstone(context, point, height, rise, seed, light, lod) {
  if (lod >= 2) return;
  const a = point(0, 0), b = point(1, 0);
  const width = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!width) return;
  const outline = [[0, 0], [width, 0], [width, height],
    ...(rise ? [[width / 2, height + rise]] : []), [0, height]];
  const sites = stoneCenters(width, height, rise, seed);
  const project = ([x, y]) => point(x / width, y);

  for (const [index, site] of sites.entries()) {
    let corners = outline;
    for (const other of sites) {
      if (other !== site) corners = clipStone(corners, site, other);
    }
    // Let the joint width vary at each corner. Recessed joints show the wall
    // pigment beneath and give the loose stones more distinct silhouettes.
    const edge = corners.map(([x, y], i) => {
      const inset = .865 + hash(seed, index * 13 + i, 323) * .10;
      return project([site[0] + (x - site[0]) * inset, site[1] + (y - site[1]) * inset]);
    });
    const center = project(site);
    const rim = edge.flatMap((start, i) => {
      const end = edge[(i + 1) % edge.length];
      const salt = index * 13 + i;
      if (hash(seed, salt, 328) < .54 || Math.hypot(end[0] - start[0], end[1] - start[1]) < .58) return [start];
      const t = .22 + hash(seed, salt, 329) * .54;
      const bite = .09 + hash(seed, salt, 330) * .20;
      return [start, [
        (start[0] + (end[0] - start[0]) * t) * (1 - bite) + center[0] * bite,
        (start[1] + (end[1] - start[1]) * t) * (1 - bite) + center[1] * bite,
      ]];
    });
    const pigment = STONES[Math.floor(hash(seed, index, 324) * STONES.length)];
    const tone = light * (.94 + hash(seed, index, 325) * .13);
    polygon(context, rim, color(pigment, tone));
    if (lod !== 0) continue;

    // A few asymmetric facets catch the light or throw it into a chipped edge.
    for (let i = 0; i < rim.length; i++) {
      const start = rim[i], end = rim[(i + 1) % rim.length];
      const facing = (start[0] + end[0]) / 2 - center[0] + (start[1] + end[1]) / 2 - center[1];
      if (hash(seed, index * 13 + i, 326) < .48 || Math.abs(facing) < .21) continue;
      const inset = .20 + hash(seed, index * 13 + i, 327) * .30;
      const chip = [
        (start[0] + end[0]) * (1 - inset) / 2 + center[0] * inset,
        (start[1] + end[1]) * (1 - inset) / 2 + center[1] * inset,
      ];
      polygon(context, [start, end, chip], color(pigment, tone * (facing < 0 ? 1.13 : .79)));
    }
  }
}
