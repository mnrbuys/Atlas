import { collectWaterMotion, drawWaterMotion } from "./water-motion.js";
import { fieldCorners } from "../systems/FieldManager.js";
import { unproject } from "../world/grid.js";
import { path, polygon } from "./chunk-surface.js";
import { hash } from "../math.js";
import { paintTuft } from "./ground-plants.js";
import { movingLeaves } from "./foliage-sprites.js";

const INTERVAL = 1000 / 30;
const TAU = Math.PI * 2;
function inBounds(x, y, [left, top, right, bottom], margin = 0) {
  return x >= left - margin && x <= right + margin && y >= top - margin && y <= bottom + margin;
}
export function makeAmbientMotion(map, chunks) {
  const canvas = document.createElement("canvas");
  canvas.className = "ambient-motion";
  canvas.setAttribute("aria-hidden", "true");
  canvas.hidden = true;
  map.appendChild(canvas);
  const context = canvas.getContext("2d");
  let exposedRocks, still = false, foam = [];
  let ratio = 1, lastFrame = -Infinity;
  let leaves = [], hedgeLeaves = [], grass = [], crops = [], water = [];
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
    refresh(camera, active, tier) {
      const bounds = camera.bounds();
      foam = tier === 2 ? chunks.rapids.prepareFoam(bounds, chunks.bridgeAt) : [];
      if (!active && !foam.length) return;
      lastFrame = -Infinity;
      water = active ? collectWaterMotion(bounds, chunks.waterways, chunks.bridgeAt) : [];
      const stones = chunks.rapids.addMotion(water, bounds, chunks.bridgeAt);
      exposedRocks = stones.length ? new Path2D() : null;
      for (const outline of stones) {
        exposedRocks.moveTo(...outline[0]);
        for (let i = 1; i < outline.length; i++) exposedRocks.lineTo(...outline[i]);
        exposedRocks.closePath();
      }
      // The terrain enters LOD 0 before the vegetation animation starts.
      if (!active) {
        leaves = hedgeLeaves = grass = crops = [];
        return;
      }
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
    },
    draw(camera, now, active, weather) {
      const show = !document.hidden && (active || foam.length > 0);
      if (canvas.hidden === show) canvas.hidden = !show;
      if (!show || now - lastFrame < INTERVAL) return;
      if (still && camera.reducedMotion && lastFrame !== -Infinity) return;
      still = camera.reducedMotion;
      lastFrame = now;
      const seconds = now / 1000;
      const [a, b, c, d] = camera.projection;
      const [x, y] = camera.screenAt(0, 0), z = camera.zoom * ratio;
      context.resetTransform();context.clearRect(0, 0, canvas.width, canvas.height);
      context.setTransform(a * z, b * z, c * z, d * z, x * ratio, y * ratio);
      context.lineCap = "round";
      for (const draw of foam) draw(context, still ? 0 : seconds);
      if (!still) drawWaterMotion(context, water, seconds, weather);
      // The moving water is on a foreground canvas. Reveal the actual
      // rock faces beneath it, including rocks in neighbouring wakes.
      if (exposedRocks) {
        context.globalCompositeOperation = "destination-out";
        context.fillStyle = "#fff";
        context.fill(exposedRocks);
        context.globalCompositeOperation = "source-over";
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
