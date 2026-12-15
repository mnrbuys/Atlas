import { PLACEMENT_CELL_SIZE as CELL, snapPlacementCell } from "../world/grid.js";

// The founding square: a 4 × 4 cell gravel yard where the first settlers
// gather before anyone has a roof over their head.
export const SQUARE_CELLS = 4;
export const FOUNDING_SETTLERS = 8;
// The free Builders' Workshop must stand close to the square.
export const WORKSHOP_REACH = 3;

// Square centred on a map position, snapped to the construction grid.
export function squareAt(u, v, cells = SQUARE_CELLS) {
  const span = cells * CELL;
  const u0 = snapPlacementCell(u - span / 2 + CELL / 2);
  const v0 = snapPlacementCell(v - span / 2 + CELL / 2);
  return {u0, v0, u1: u0 + span, v1: v0 + span};
}

export const squareCentre = ({u0, v0, u1, v1}) => [(u0 + u1) / 2, (v0 + v1) / 2];

// One gravel road snaking along every row of cells. Grid roads are one
// cell wide, so adjacent passes close up into a solid gravel surface that
// covers exactly the square's cells.
export function squarePath({u0, v0}, cells = SQUARE_CELLS) {
  const at = i => (i + .5) * CELL;
  const points = [];
  for (let row = 0; row < cells; row++) {
    const west = [u0 + at(0), v0 + at(row)], east = [u0 + at(cells - 1), v0 + at(row)];
    points.push(...(row % 2 ? [east, west] : [west, east]));
  }
  return points;
}

// Distance in map tiles from the square to the nearest edge of a footprint.
export function reachFromSquare(square, rect) {
  const du = Math.max(0, rect.u0 - square.u1, square.u0 - rect.u1);
  const dv = Math.max(0, rect.v0 - square.v1, square.v0 - rect.v1);
  return Math.hypot(du, dv);
}
