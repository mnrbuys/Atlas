import { MAP_HEIGHT, MAP_WIDTH } from "../config.js";
import { PLACEMENT_CELL_SIZE as CELL, project, snapPlacementCell } from "../world/grid.js";

// The cell under the pointer plus four cells on each side, in world space
// for both the canvas tools and the Pixi building preview.
export function placementGrid(focus, isBlocked) {
  const [u,v] = focus.map(snapPlacementCell);
  const left = Math.max(0,u-4*CELL), right = Math.min(MAP_WIDTH,u+5*CELL);
  const top = Math.max(0,v-4*CELL), bottom = Math.min(MAP_HEIGHT,v+5*CELL);
  const lines = [], blocked = [];
  if (right <= left || bottom <= top) return {lines,blocked};
  for (let x=left; x<=right; x+=CELL) lines.push([project(x,top),project(x,bottom)]);
  for (let y=top; y<=bottom; y+=CELL) lines.push([project(left,y),project(right,y)]);
  for (let x=left; x<right; x+=CELL) for (let y=top; y<bottom; y+=CELL) {
    if (isBlocked(x,y)) blocked.push([project(x,y),project(x+CELL,y),project(x+CELL,y+CELL),project(x,y+CELL)]);
  }
  return {lines,blocked};
}

export function drawPlacementGrid(context, camera, focus, isBlocked) {
  const {lines,blocked} = placementGrid(focus,isBlocked);
  context.save();
  context.beginPath();
  for (const [a,b] of lines) {
    context.moveTo(...camera.screenAt(...a));
    context.lineTo(...camera.screenAt(...b));
  }
  context.strokeStyle="#27221360"; context.lineWidth=1.8; context.stroke();
  context.strokeStyle="#fff2bd99"; context.lineWidth=.85; context.stroke();

  context.beginPath();
  for (const quad of blocked) {
    context.moveTo(...camera.screenAt(...quad[0]));
    for (let i=1; i<quad.length; i++) context.lineTo(...camera.screenAt(...quad[i]));
    context.closePath();
  }
  context.fillStyle="#bc28257d"; context.fill();
  context.strokeStyle="#ff7569da"; context.lineWidth=1; context.stroke();
  context.restore();
}
