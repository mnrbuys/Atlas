import { TERRAIN_HEIGHT, TERRAIN_RELIEF_SCALE, TERRAIN_WIDTH } from "../config.js";
import { mix } from "../math.js";
import { projectTerrain, unprojectTerrain } from "../world/grid.js";

const CORNERS = [[0,0], [1,0], [1,1], [0,1]];
const CONTOUR_INTERVALS = [
  [.12, 80],
  [.60, 40],
  [1.20, 20],
  [2.20, 10],
  [3.75, 5],
  [Infinity, 2],
];

function crossings(context, u, v, step, heights, level) {
  const hits = [];
  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4;
    if ((heights[i] < level) === (heights[next] < level)) continue;
    const t = (level - heights[i]) / (heights[next] - heights[i]);
    hits.push(projectTerrain(u + .5 + mix(CORNERS[i][0], CORNERS[next][0], t) * step,
      v + .5 + mix(CORNERS[i][1], CORNERS[next][1], t) * step));
  }
  if (hits.length === 4 && ((heights[0] < level) !== (heights.reduce((sum, value) => sum + value, 0) < 4 * level))) {
    hits.push(hits.shift());
  }
  for (let i = 0; i < hits.length; i += 2) {
    context.moveTo(...hits[i]);
    context.lineTo(...hits[i+1]);
  }
}

export function makeContours(map, terrain, control, spacingLabel) {
  const canvas = document.createElement("canvas");
  canvas.className = "terrain-contours";
  canvas.setAttribute("aria-hidden", "true");
  canvas.hidden = !control.checked;
  spacingLabel.hidden = !control.checked;
  map.appendChild(canvas);
  const context = canvas.getContext("2d");
  let ratio = 1;
  let frame = -Infinity;
  let dirty = true;

  control.addEventListener("change", () => {
    dirty = true;
    canvas.hidden = !control.checked;
    spacingLabel.hidden = !control.checked;
  });

  return {
    resize(width, height) {
      ratio = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.ceil(width * ratio);
      canvas.height = Math.ceil(height * ratio);
      dirty = true;
    },
    draw(camera, now, moved) {
      if (!control.checked) return;
      dirty ||= moved;
      if (!dirty || now - frame < 48) return;
      dirty = false;
      frame = now;

      const z = camera.zoom;
      const step = z < .05 ? 9 : z < .12 ? 5 : z < .27 ? 3 : z < .72 ? 2 : 1;
      const [, interval] = CONTOUR_INTERVALS.find(([limit]) => z < limit);
      const dense = interval <= 5;
      const indexEvery = dense ? 5 : 4;
      spacingLabel.textContent = " · " + interval / TERRAIN_RELIEF_SCALE + " m";
      const [left, top, right, bottom] = camera.bounds();
      const [minU] = unprojectTerrain(left, top), [maxU] = unprojectTerrain(right, bottom);
      const [, minV] = unprojectTerrain(right, top), [, maxV] = unprojectTerrain(left, bottom);
      const firstU = Math.max(0, Math.floor((minU - 1) / step) * step);
      const firstV = Math.max(0, Math.floor((minV - 1) / step) * step);
      const lastU = Math.min(TERRAIN_WIDTH - step, maxU + step);
      const lastV = Math.min(TERRAIN_HEIGHT - step, maxV + step);
      const [a,b,c,d] = camera.projection;
      const [x,y] = camera.screenAt(0,0);
      context.resetTransform();
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.setTransform(a*z*ratio,b*z*ratio,c*z*ratio,d*z*ratio,x*ratio,y*ratio);

      for (const major of [false, true]) {
        context.beginPath();
        for (let v = firstV; v < lastV; v += step) {
          for (let u = firstU; u < lastU; u += step) {
            const i = u + v * TERRAIN_WIDTH;
            const j = i + step * TERRAIN_WIDTH;
            const ids = [i,i+step,j+step,j];
            if (!ids.every(index => terrain.land[index] && !terrain.lake[index])) continue;
            // Trace the expanded relief at the same game-unit interval.
            // The label above converts the spacing back to survey metres.
            const heights = ids.map(index => terrain.elevation[index] * TERRAIN_RELIEF_SCALE);
            const low = Math.ceil(Math.min(...heights) / interval);
            const high = Math.floor(Math.max(...heights) / interval);
            for (let index = Math.max(1,low); index <= high; index++) {
              if ((index % indexEvery === 0) !== major) continue;
              crossings(context, u, v, step, heights, index * interval);
            }
          }
        }
        context.lineWidth = (major ? 2.5 : dense ? 1.15 : 1.7) / z;
        context.strokeStyle = !major && dense ? "#11191580" : "#111915ab";
        context.stroke();
        context.lineWidth = (major ? 1.25 : dense ? .55 : .70) / z;
        context.strokeStyle = major ? "#e9d8a8ec" : dense ? "#e9d8a898" : "#e9d8a8af";
        context.stroke();
      }
    },
  };
}
