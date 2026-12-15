import { clamp, hash, mix } from "../math.js";
import { path } from "./chunk-surface.js";

const COLORS = {
  oak: ["#263721", "#425a32", "#6c8446", "#a2ac68"],
  beech: ["#2c3c23", "#4e6334", "#748b49", "#a8b570"],
  birch: ["#2c4228", "#40633a", "#68894c", "#a2af70"],
  pine: ["#203934", "#335848", "#54765a", "#83977b"],
  willow: ["#343f25", "#53633a", "#829254", "#acb578"],
  alder: ["#223a2b", "#3c5841", "#638451", "#9cab6b"],
  rowan: ["#35452b", "#536938", "#788e4e", "#aab677"],
  hazel: ["#324223", "#506537", "#7b8f52", "#a8b573"],
  hawthorn: ["#323c27", "#52613a", "#75854d", "#a0ad77"],
  juniper: ["#273c32", "#48604d", "#68846e", "#93a88a"],
  bilberry: ["#313d31", "#4b6743", "#719055", "#97a969"],
  bogMyrtle: ["#384036", "#59674c", "#7e8b5f", "#a7aa74"],
  scrub: ["#273721", "#435e32", "#6d824d", "#97ab71"],
  bramble: ["#203721", "#3c5930", "#648354", "#91a66d"],
  gorse: ["#324121", "#586638", "#778843", "#a7ab64"],
  heather: ["#3c3540", "#635360", "#8c687e", "#b58b9b"],
};

const AUTUMN = [
  ["#4d442a", "#775d32", "#9a793d", "#b5a165"],
  ["#453726", "#765536", "#9b6c40", "#b28a55"],
  ["#422f25", "#704331", "#92573c", "#ad7951"],
];
const FROST = ["#4c5e50", "#87988a", "#bac7bb", "#e5edf1"];

// Step 3 redraw: crowns sit higher so more trunk shows, broadleaf crowns are
// lopsided with notches, and every crown is shaded darker underneath.
const TREE_SHAPES = {
  oak: { bark: "#837158", trunk: 6.2, forks: [[24,49],[59,39],[77,47]], center: [48, 42, 22, .81], spread: [27, 16], lobes: 13 },
  beech: { bark: "#9a9580", trunk: 4.9, forks: [[34,40],[60,37]], center: [48, 32, 19, 1.2], spread: [16, 24], lobes: 12 },
  birch: { bark: "#c6c4ad", trunk: 3.8, forks: [[29,47],[57,28],[63,56]], center: [46, 31, 13, 1.08], spread: [22, 23], lobes: 11 },
  pine: { bark: "#998164", trunk: 4.2, forks: [[29,40],[68,37],[66,52]], center: [52, 29, 19, .79], spread: [20, 19], lobes: 11 },
  willow: { bark: "#7b7650", trunk: 5.6, forks: [[24,50],[68,46],[41,32]], center: [48, 43, 21, .9], spread: [25, 18], lobes: 14 },
  alder: {bark: "#716758", trunk: 4.6, forks: [[31,42],[61,44],[47,26]], center: [49,36,17,1.18], spread: [18,22], lobes: 11},
  rowan: {bark: "#a2987d", trunk: 3.9, forks: [[30,54],[66,45],[49,25]], center: [49,41,13,1.02], spread: [23,18], lobes: 11, buds: ["#9e4e3c","#c66d48"]},
};

const SHRUB_SHAPES = {
  hazel: {center: [48,53,23,.92], spread: [24,16], lobes: 11},
  hawthorn: {center: [48,53,25,.79], spread: [24,14], lobes: 14, buds: ["#aaaa82","#ddd7ad"]},
  juniper: {center: [49,53,18,1.22], spread: [18,18], lobes: 12, buds: ["#677885","#849a9b"]},
  bilberry: {center: [48,66,21,.62], spread: [23,10], lobes: 10, buds: ["#626884","#858b97"]},
  bogMyrtle: {center: [48,65,20,.70], spread: [25,9], lobes: 11, buds: ["#aa905f","#c9ac7d"]},
  scrub: {center: [48, 57, 27, .73], spread: [25, 13], lobes: 12},
  bramble: {center: [48, 60, 27, .71], spread: [26, 11], lobes: 12, buds: ["#7d4369", "#b1af7d"]},
  gorse: {center: [48, 55, 27, .76], spread: [23, 14], lobes: 12, buds: ["#d9ac42", "#f2ca64"]},
  heather: {center: [48, 60, 25, .66], spread: [22, 11], lobes: 12, buds: ["#a3758e", "#d3a3ad"]},
};

const EVERGREEN = new Set(["pine", "gorse", "juniper", "heather"]);
const CACHE = new Map();
const SPRITE_WIDTH = 96;
const SPRITE_HEIGHT = 104;
const ROOT_Y = 93;

function lobe(context, x, y, radius, stretch, seed, colors, detail) {
  const [shadow, mid, sun, fleck] = colors;
  const gradient = context.createRadialGradient(x - radius * .40, y - radius * .45, radius * .035,
    x, y + radius * .12, radius * 1.13);
  gradient.addColorStop(0, sun);
  gradient.addColorStop(.44, sun);
  gradient.addColorStop(.74, mid);
  gradient.addColorStop(1, shadow);
  const points = [];
  for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI / 6;
    const size = radius * (.80 + hash(seed, i, 77) * .38);
    points.push([x + Math.cos(angle) * size, y + Math.sin(angle) * size * stretch]);
  }
  context.beginPath();
  for (let i = 0; i < points.length; i++) {
    const [px, py] = points[i];
    const [nx, ny] = points[(i + 1) % points.length];
    const mx = (px + nx) * .5;
    const my = (py + ny) * .5;
    if (i === 0) context.moveTo(mx, my);
    else context.quadraticCurveTo(px, py, mx, my);
  }
  context.quadraticCurveTo(...points[0], (points[0][0] + points[1][0]) * .5,
    (points[0][1] + points[1][1]) * .5);
  context.closePath();
  context.fillStyle = gradient;
  context.fill();

  for (let i = 0; i < (detail ? 155 : 62); i++) {
    const angle = hash(seed, i, 124) * Math.PI * 2;
    const spread = Math.sqrt(hash(seed, i, 125)) * radius * .78;
    const dx = Math.cos(angle) * spread;
    const dy = Math.sin(angle) * spread * stretch;
    const light = hash(seed, i, 126);
    const sunlit = light > .47 && dx * .67 + dy < radius * .28;
    context.fillStyle = sunlit ? (light > .74 ? fleck : sun) : shadow;
    context.globalAlpha = .19 + light * .52;
    const size = (detail ? .39 : .72) + light * 1.64;
    if (detail && i % 4 !== 0) {
      context.beginPath();
      context.ellipse(x + dx, y + dy, size, size * (.35 + light * .26), angle - .47, 0, Math.PI * 2);
      context.fill();
    } else {
      context.fillRect(x + dx, y + dy, size, .54 + light);
    }
  }
  context.globalAlpha = 1;
}

function trunkJoint(species, variant) {
  const lean = (hash(variant, 5, 26) - .5) * 6;
  return [48 + lean, species === "oak" ? 68 : 59];
}

function paintTrunk(context, species, shape, variant, detail) {
  const root = [48, ROOT_Y];
  const joint = trunkJoint(species, variant);
  const tip = [shape.center[0], shape.center[1]];
  const t = shape.trunk;
  context.lineCap = "round";
  // Root flare so the trunk meets the ground rather than standing on it.
  context.fillStyle = "#302e25";
  path(context, [[root[0] - t * 1.15, root[1] + .6], [root[0] - t * .42, root[1] - 7],
    [root[0] + t * .42, root[1] - 7], [root[0] + t * 1.2, root[1] + .6], [root[0], root[1] + 1.4]]);
  context.fill();
  context.strokeStyle = "#302e25";
  context.lineWidth = t;
  path(context, [root, joint, tip]);
  context.stroke();
  for (const [x, y] of shape.forks) {
    const fork = [mix(joint[0], x, .42), mix(joint[1], y, .61)];
    context.lineWidth = .90 + t * .32;
    path(context, [joint, fork, [x, y]]);
    context.stroke();
    if (detail) {
      context.lineWidth = .63;
      context.strokeStyle = shape.bark;
      path(context, [[joint[0] - .76, joint[1]], [fork[0] - 1, fork[1]], [x - .74, y + .8]]);
      context.stroke();
      context.strokeStyle = "#302e25";
    }
  }
  // Sunlit left flank of the bole.
  context.strokeStyle = shape.bark;
  context.lineWidth = t * (species === "birch" ? .68 : .40);
  path(context, [[root[0] - t * .2, root[1] - 1], [joint[0] - t * .16, joint[1]], [tip[0] - .57, tip[1]]]);
  context.stroke();
  if (!detail) return;
  for (let j = 0; j < 14; j++) {
    const s = j / 14;
    const x = mix(root[0], joint[0], s) - t * .24;
    const y = mix(root[1] - 1, joint[1], s);
    context.fillStyle = species === "birch" ? "#5d6259" : "#4e3d2c9d";
    context.fillRect(x, y, t * (.13 + hash(variant, j, 6) * .30), .56);
  }
}

// Limbs seen through gaps low in the crown.
function paintVisibleLimbs(context, species, shape, variant) {
  const joint = trunkJoint(species, variant);
  context.save();
  context.lineCap = "round";
  context.globalAlpha = .62;
  context.strokeStyle = "#302e25";
  shape.forks.forEach(([x, y], i) => {
    if (hash(variant, i, 705) < .35) return;
    const fork = [mix(joint[0], x, .42), mix(joint[1], y, .61)];
    context.lineWidth = .7 + shape.trunk * .22;
    path(context, [fork, [mix(fork[0], x, .55), mix(fork[1], y, .55)]]);
    context.stroke();
  });
  context.restore();
}

function drawWillowTwigs(context, seed, colors) {
  context.lineCap = "round";
  for (let i = 0; i < 14; i++) {
    const x = 23 + i * 3.75;
    const height = 7 + hash(seed, i, 420) * 10;
    const y = 49 + Math.sin(i / 13 * Math.PI) * 6;
    const dx = (hash(seed, i, 421) - .5) * 7;
    context.strokeStyle = i % 3 ? colors[1] : colors[2];
    context.lineWidth = .63 + hash(seed, i, 422) * .58;
    context.beginPath();
    context.moveTo(x, y);
    context.quadraticCurveTo(x + dx, y + height * .43, x + dx * .81, y + height);
    context.stroke();
  }
}

function paintBareBranches(context, shape, variant, snow, detail) {
  const [cx, cy,, stretch] = shape.center;
  const count = detail ? 21 : 12;
  for (let i = 0; i < count; i++) {
    const seed = hash(variant, i, 651);
    const x = cx + (seed - .5) * shape.spread[0] * 3.0;
    const y = cy + (hash(variant, i, 652) - .57) * (shape.spread[1] * 1.5 + 29 * stretch);
    const branch = shape.forks?.[i % shape.forks.length] ?? [cx, ROOT_Y - 19];
    const junction = [mix(branch[0], x, .61), mix(branch[1], y, .68)];
    const tip = [x, y];
    const fork = [mix(junction[0], x, .46) + (hash(variant, i, 653) - .5) * 18, y + 4];
    context.lineWidth = .55 + seed * 1.07;
    context.strokeStyle = seed > .66 ? "#786d5e" : "#463d33";
    path(context, [branch, junction, tip]);
    context.stroke();
    context.lineWidth *= .65;
    path(context, [junction, fork]);
    context.stroke();
    if (snow && (i % 3 === 0 || seed > .81)) {
      context.strokeStyle = "#e5edf1cf";
      context.lineWidth = .75 + seed * .70;
      path(context, [[junction[0],junction[1] - .6], [x, y - .45]]);
      context.stroke();
    }
  }
}

const withAlpha = (rgb, alpha) => rgb.replace(")", " / " + alpha + ")");

// Darken the underside and add a few deep pockets, applied to the crown only.
function shadeCrown(context, shape, tones, variant, tree, detail) {
  const [cx, cy, radius, stretch] = shape.center;
  const [sx, sy] = shape.spread;
  context.globalCompositeOperation = "source-atop";
  const top = cy - sy * .15, bottom = cy + sy + radius * stretch * .9;
  const under = context.createLinearGradient(0, top, 0, bottom);
  under.addColorStop(0, withAlpha(tones[0], 0));
  under.addColorStop(.55, withAlpha(tones[0], tree ? .32 : .22));
  under.addColorStop(1, withAlpha(tones[0], tree ? .7 : .5));
  context.fillStyle = under;
  context.fillRect(0, top, SPRITE_WIDTH, SPRITE_HEIGHT - top);
  // Shade falls away from the light on the right-hand side as well.
  const side = context.createLinearGradient(cx - sx * .2, 0, cx + sx + radius * .8, 0);
  side.addColorStop(0, withAlpha(tones[0], 0));
  side.addColorStop(1, withAlpha(tones[0], .28));
  context.fillStyle = side;
  context.fillRect(cx - sx * .2, 0, SPRITE_WIDTH, SPRITE_HEIGHT);
  if (tree) {
    for (let i = 0; i < (detail ? 6 : 3); i++) {
      const px = cx + (hash(variant, i, 711) - .5) * sx * 1.5;
      const py = cy + (hash(variant, i, 712) - .3) * sy * 1.2;
      const r = radius * (.22 + hash(variant, i, 713) * .22);
      const pocket = context.createRadialGradient(px, py, 0, px, py, r);
      pocket.addColorStop(0, withAlpha(tones[0], .55));
      pocket.addColorStop(1, withAlpha(tones[0], 0));
      context.fillStyle = pocket;
      context.fillRect(px - r, py - r, r * 2, r * 2);
    }
  }
  context.globalCompositeOperation = "source-over";
}

function makeSprite(species, variant, detail, season) {
  const resolution = detail ? 2 : 1;
  const makeCanvas = () => {
    const canvas = document.createElement("canvas");
    canvas.width = SPRITE_WIDTH * resolution;
    canvas.height = SPRITE_HEIGHT * resolution;
    const context = canvas.getContext("2d");
    context.scale(resolution, resolution);
    return [canvas, context];
  };
  const [canvas, context] = makeCanvas();
  const frozen = season === "winter";
  const autumn = season === "autumn" && !EVERGREEN.has(species);
  const tone = autumn ? mix(-24, 10, variant / 16) : mix(-28, 23, variant / 16);
  const palette = autumn ? AUTUMN[Math.floor(hash(variant, species.length, 654) * AUTUMN.length)]
    : frozen && EVERGREEN.has(species) ? FROST : COLORS[species];
  const tones = palette.map(hex => {
    const rgb = [1, 3, 5].map(offset => clamp(Number.parseInt(hex.slice(offset, offset + 2), 16) + tone, 0, 255));
    return "rgb(" + rgb.map(Math.round).join(" ") + ")";
  });
  const tree = TREE_SHAPES[species];
  const shape = tree ?? SHRUB_SHAPES[species];
  if (tree) paintTrunk(context, species, shape, variant, detail);
  else {
    context.strokeStyle = "#554936";
    context.lineWidth = detail ? 1.14 : 1.50;
    for (const x of [21, 33, 63, 73]) {
      path(context, [[48, ROOT_Y], [mix(48, x, .64), 74], [x, 55]]);
      context.stroke();
    }
  }

  if ((frozen || season === "dormant") && !EVERGREEN.has(species)) {
    paintBareBranches(context, shape, variant, frozen, detail);
    return canvas;
  }
  const [crownCanvas, crown] = makeCanvas();
  const [cx, cy, radius, stretch] = shape.center;
  const [sx, sy] = shape.spread;
  // Per-tree asymmetry: the crown leans to one side and reaches further there.
  const uneven = tree && species !== "pine";
  const shift = uneven ? (hash(variant, species.length, 701) - .5) * sx * .3 : 0;
  const heavy = hash(variant, 7, 702) * Math.PI * 2;
  lobe(crown, cx + shift * .5, cy + 4, radius * (uneven ? .9 : 1), stretch, variant * 17, tones, detail);
  const lobes = [];
  for (let i = 0; i < shape.lobes; i++) {
    // Notches: a few lobes left out so the outline is not a smooth blob.
    if (uneven && hash(variant, i, 703) < .15) continue;
    const theta = i / shape.lobes * Math.PI * 2 + hash(variant, i, 73) * .48;
    const reach = (.43 + hash(variant, i, 95) * .55) * (uneven ? 1 + Math.cos(theta - heavy) * .16 : 1);
    let width = radius * (species === "birch" ? .49 : .34) + hash(variant, i, 329) * 6.9;
    if (uneven) width *= .8 + hash(variant, i, 704) * .42;
    const vertical = .64 + hash(variant, i, 328) * .32;
    const x = clamp(cx + shift + Math.cos(theta) * reach * sx, 3 + width, SPRITE_WIDTH - 3 - width);
    const y = Math.max(2 + width * vertical, cy + Math.sin(theta) * reach * sy);
    lobes.push([x, y, width, vertical, variant * 53 + i]);
  }
  if (species === "pine") {
    lobes.push([29, 46, 14, .54, variant + 503], [64, 47, 15, .53, variant + 504], [53, 16, 10, .80, variant + 505]);
  }
  lobes.sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  for (const [x, y, r, vertical, seed] of lobes) {
    lobe(crown, x, y, r, vertical, seed, tones, detail);
    if (!frozen) continue;
    for (let j = 0; j < (detail ? 19 : 8); j++) {
      const spread = hash(seed, j, 655);
      crown.fillStyle = spread > .61 ? "#e5edf1e0" : "#c4d4d6da";
      crown.fillRect(x + (spread - .5) * r * 1.55, y - r * .34 - hash(seed,j,656) * r * .28,
        .8 + spread * 2.9, .55 + spread * 1.25);
    }
  }
  shadeCrown(crown, shape, tones, variant, Boolean(tree), detail);
  context.drawImage(crownCanvas, 0, 0, SPRITE_WIDTH, SPRITE_HEIGHT);
  if (tree && detail && species !== "pine") paintVisibleLimbs(context, species, shape, variant);

  if (species === "willow") drawWillowTwigs(context, variant, tones);
  if (shape.buds) {
    for (let i = 0; i < (detail ? 93 : 36); i++) {
      const theta = hash(variant, i, 507) * Math.PI * 2;
      const reach = Math.sqrt(hash(variant, i, 509));
      const x = cx + Math.cos(theta) * reach * (sx + 8);
      const y = cy + Math.sin(theta) * reach * (sy + 6);
      const seed = hash(variant, i, 511);
      context.fillStyle = shape.buds[seed > .62 ? 1 : 0];
      const width = species === "bramble" ? 1.4 + seed : 1.0 + seed * 1.4;
      context.fillRect(x, y, width, .69 + seed);
    }
  }
  return canvas;
}

function foliageSprite(species, variant, detail, season) {
  const style = season === "autumn" || season === "dormant" || season === "winter" ? season : "";
  const key = species + "-" + variant + "-" + detail + "-" + style;
  const cached = CACHE.get(key);
  const sprite = cached ?? makeSprite(species, variant, detail, style);
  if (cached) CACHE.delete(key);
  CACHE.set(key, sprite);
  if (CACHE.size > 450) CACHE.delete(CACHE.keys().next().value);
  return sprite;
}

export function paintFoliage(context, {x, y, size, species, variant, season}, detail) {
  const scale = size / SPRITE_WIDTH;
  context.drawImage(foliageSprite(species, variant, detail, season), x - size * .50, y - scale * ROOT_Y,
    size, scale * SPRITE_HEIGHT);
}

const LEAF_PATCHES = new Map();

export function movingLeaves({x, y, size, species, variant, season}) {
  if ((season === "winter" || season === "dormant") && !EVERGREEN.has(species)) return [];
  const key = species + "-" + variant + "-" + (season ?? "");
  if (!LEAF_PATCHES.has(key)) {
    const sprite = foliageSprite(species, variant, true, season);
    const [cx, cy, radius] = (TREE_SHAPES[species] ?? SHRUB_SHAPES[species]).center;
    const patches = [-.31, .26].map((side, i) => {
      const px = cx + radius * side - 8;
      const py = cy - radius * (i === 0 ? .31 : .03) - 7;
      const canvas = document.createElement("canvas");
      canvas.width = 32;
      canvas.height = 28;
      const ink = canvas.getContext("2d");
      ink.drawImage(sprite, px * 2, py * 2, 32, 28, 0, 0, 32, 28);
      ink.globalCompositeOperation = "destination-in";
      const mask = ink.createRadialGradient(16, 14, 2, 16, 14, 14);
      mask.addColorStop(0, "#fff");
      mask.addColorStop(.55, "#fff");
      mask.addColorStop(1, "#fff0");
      ink.fillStyle = mask;
      ink.fillRect(0, 0, 32, 28);
      return {canvas, px, py};
    });
    LEAF_PATCHES.set(key, patches);
  }
  const scale = size / SPRITE_WIDTH;
  return LEAF_PATCHES.get(key).map(({canvas, px, py}) => ({
    canvas, x: x - size * .5 + px * scale, y: y + (py - ROOT_Y) * scale,
    width: 16 * scale, height: 14 * scale,
  }));
}
