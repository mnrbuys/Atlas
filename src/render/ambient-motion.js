import { fieldCorners } from "../systems/FieldManager.js";
import { unproject } from "../world/grid.js";
import { path, polygon } from "./chunk-surface.js";
import { clamp, hash, mix } from "../math.js";
import { paintTuft } from "./ground-plants.js";
import { movingLeaves } from "./foliage-sprites.js";

const INTERVAL = 1000 / 30;
const TAU = Math.PI * 2;
function inBounds(x, y, [left, top, right, bottom], margin = 0) {
  return x >= left - margin && x <= right + margin && y >= top - margin && y <= bottom + margin;
}
function strokeRipple(context, x, y, dx, dy, width, alpha) {
  context.beginPath();
  context.moveTo(x - dx * width, y - dy * width);
  context.quadraticCurveTo(x + dy * .48, y - dx * .48, x + dx * width, y + dy * width);
  context.strokeStyle = "rgba(183,218,213," + alpha + ")";
  context.stroke();
}
export function makeAmbientMotion(map, chunks, shoreline) {
  const canvas = document.createElement("canvas");
  canvas.className = "ambient-motion";
  canvas.setAttribute("aria-hidden", "true");
  canvas.hidden = true;
  map.appendChild(canvas);
  const context = canvas.getContext("2d");
  let ratio = 1, lastFrame = -Infinity;
  let leaves = [], hedgeLeaves = [], grass = [], crops = [], rivers = [], coastal = [];
  // Animated vegetation is on a foreground canvas, so footprint clipping must
  // occur before drawing rather than only masking the terrain's static texture.
  const occupied = (x, y) => {
    const [u, v] = unproject(x, y);
    return Boolean(chunks.buildingManager.buildingAt(u, v) || chunks.fieldManager.fieldAt(u, v));
  };
  return {
    resize(width, height) {
      ratio = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.ceil(width * ratio);
      canvas.height = Math.ceil(height * ratio);
      lastFrame = -Infinity;
    },
    refresh(camera) {
      const bounds = camera.bounds();
      const patches = plants => plants
        .filter(({x, y, size}) => inBounds(x, y, bounds, size) && !occupied(x, y))
        .map(plant => ({plant, rank: hash(Math.floor(plant.x), Math.floor(plant.y), 197)}))
        .filter(({rank}) => rank > .61)
        .sort((a, b) => b.rank - a.rank)
        .slice(0, 160)
        .flatMap(({plant}) => movingLeaves(plant).map((patch, i) => ({
          ...patch, phase: hash(Math.floor(plant.x), Math.floor(plant.y), 204 + i) * TAU,
        })));
      leaves = patches(chunks.motionPlants());
      hedgeLeaves = patches(chunks.fieldRenderer.motionPlants());
      crops = chunks.fieldRenderer.motionCropFields().map(view => ({
        bounds: view.cropBounds,
        clusters: view.crops.filter(({x,y}) => inBounds(x,y,bounds,14)),
      })).filter(({clusters}) => clusters.length);
      grass = chunks.motionGrass().filter(({x, y, size}) => inBounds(x, y, bounds, 8)
        && !chunks.bridgeAt(x, y) && !chunks.grassCleared(x, y, size * .5)).slice(0, 750);
      rivers = [];
      for (const {points, index} of chunks.waterways.reachesIn(bounds)) {
        if (!points.some(({x, y, width}) => inBounds(x, y, bounds, width))) continue;
        const count = points[0].width > 9 ? 3 : 1;
        for (let i = 0; i < count; i++) rivers.push({points,
          phase: hash(index, i, 229), lane: (hash(index, i, 231) - .5) * 1.38,
          speed: .21 + hash(index, i, 232) * .15});
      }
      const [left, top, right, bottom] = bounds, sample = {};
      coastal = [];
      for (let j = Math.floor(top / 15); j <= Math.ceil(bottom / 15); j++)
        for (let i = Math.floor(left / 23); i <= Math.ceil(right / 23); i++) {
          const phase = hash(i, j, 247);
          if (phase < .27) continue;
          const x = (i + hash(i, j, 248)) * 23;
          const y = (j + hash(i, j, 249)) * 15;
          shoreline.sampleWorld(x, y, sample);
          if (sample.distance < -.50 || shoreline.freshwaterWorld(x, y) < -.15) coastal.push({x, y, phase});
        }
      lastFrame = -Infinity;
    },
    draw(camera, now, active) {
      if (canvas.hidden === active) canvas.hidden = !active;
      if (!active || now - lastFrame < INTERVAL) return;
      lastFrame = now;
      const seconds = now / 1000;
      const [a, b, c, d] = camera.projection;
      const [x, y] = camera.screenAt(0, 0), z = camera.zoom * ratio;
      context.resetTransform();context.clearRect(0, 0, canvas.width, canvas.height);
      context.setTransform(a * z, b * z, c * z, d * z, x * ratio, y * ratio);
      context.lineCap = "round";context.lineWidth = .41;
      for (const ripple of coastal) {
        const wave = seconds * .28 + ripple.phase, progress = wave % 1;
        strokeRipple(context, ripple.x + progress * 3, ripple.y - progress, 1, .09,
          1.3 + ripple.phase * 1.7, Math.sin(Math.PI * progress) * .18);
      }
      for (const {points, phase, lane, speed} of rivers) {
        const progress = (seconds * speed + phase) % 1;
        const position = progress * (points.length - 1), i = Math.floor(position), t = position - i;
        const a = points[i], b = points[i + 1];
        if (!b) continue;
        const nx = mix(a.nx, b.nx, t), ny = mix(a.ny, b.ny, t);
        const width = mix(a.width, b.width, t);
        const x = mix(a.x, b.x, t) + nx * width * lane;
        const y = mix(a.y, b.y, t) + ny * width * lane;
        if (chunks.bridgeAt(x, y)) continue;
        const alpha = .28 * Math.sin(Math.PI * progress) ** 2 * mix(a.bank, b.bank, t);
        strokeRipple(context, x, y, ny, -nx, clamp(width * .15, .8, 2.4), alpha);
      }
      context.globalAlpha = .91;
      for (const tuft of grass) {
        const {x, y, seed} = tuft;
        const phase = seconds * 2.7 + x * .045 + y * .023;
        const bend = Math.sin(phase) * 2.4 + Math.sin(phase * 1.6 + seed) * .6;
        paintTuft(context, tuft, Math.round(bend), true);
      }
      function paintLeaves(patches) {
        context.globalAlpha = .82;
        for (const leaf of patches) {
          if (occupied(leaf.x, leaf.y)) continue;
          const breeze = seconds * 2.3 + leaf.phase + leaf.x * .057;
          const sway = Math.sin(breeze) * (.35 + leaf.width * .15) + Math.sin(breeze * 2.1) * .14;
          context.drawImage(leaf.canvas, leaf.x + sway, leaf.y + Math.cos(breeze) * .26, leaf.width, leaf.height);
        }
        context.globalAlpha = 1;
      }
      paintLeaves(leaves);
      context.globalAlpha = 1;
      const cleared = [...chunks.fieldManager.fields, ...chunks.buildingManager.buildings];
      if (cleared.length) {
        context.globalCompositeOperation = "destination-out";
        for (const footprint of cleared) polygon(context, fieldCorners(footprint), "#fff");
        context.globalCompositeOperation = "source-over";
        for (const {bounds,clusters} of crops) {
          context.save();path(context,bounds,true);context.clip();
          for (const {x,y,stamp,scale,heightScale,alpha} of clusters) {
            const phase = seconds*2.15-x*.079-y*.053;
            const gust = .10 + Math.sin(phase)*.18 + Math.sin(phase*1.81)*.052;
            context.save();context.translate(x,y);context.transform(1,0,-gust,1,0,0);
            context.globalAlpha=alpha;
            context.drawImage(stamp,-2.25*scale,-5.22*heightScale,5.33*scale,6*heightScale);
            context.restore();
          }
          context.restore();
        }
        paintLeaves(hedgeLeaves);
      }
      chunks.structures.occludeMotion(context);
    },
  };
}
