import { pastureGates } from "../render/pasture-art.js";
import { fieldPoly, polyEdges } from "./field-shape.js";
import { PLACEMENT_CELLS_PER_TILE as GRID } from "../world/grid.js";

// Each edge is stored once, in its positive direction. Index only steps
// near the perimeter, so route searches never scan all plots in town.
const directions = [[0,1],[1,-1],[1,0],[1,1]];
const key = (x,y,dx,dy) => (x*65536+y)*8+dx*3+dy;
export function fieldFences(fields, gatesFor=pastureGates) {
  const blocked = new Set();
  for (const field of fields) {
    if (field.pastureType === "garden") continue;
    const gates = gatesFor(field);
    for (const [edge,{a,b,cells}] of polyEdges(fieldPoly(field)).entries()) {
      const du=(b[0]-a[0])*GRID/cells, dv=(b[1]-a[1])*GRID/cells;
      const openings = new Set(gates.filter(g=>g.edge===edge).map(g=>Math.floor(g.t*cells)));
      for (let i=0;i<cells;i++) {
        const u=a[0]*GRID+i*du, v=a[1]*GRID+i*dv;
        const left=Math.min(u,u+du), top=Math.min(v,v+dv);
        for (let x=left-1;x<=left+1;x++) for (let y=top-1;y<=top+1;y++) {
          for (const [dx,dy] of directions) {
            const det=du*dy-dv*dx;
            if (!det) continue;
            // Match fieldCells' tie break where a diagonal hedge runs
            // exactly through a cell centre. A step must cross at the
            // middle of the gated segment, never at a corner.
            const px=x+.513-u, py=y+.5037-v;
            const t=(px*dy-py*dx)/det, s=(px*dv-py*du)/det;
            if (s<0 || s>1 || t<0 || t>1) continue;
            if (openings.has(i) && Math.abs(t-.5)<.04) continue;
            blocked.add(key(x,y,dx,dy));
          }
        }
      }
    }
  }
  return (x,y,u,v) => x<u || (x===u && y<v)
    ? !blocked.has(key(x,y,u-x,v-y)) : !blocked.has(key(u,v,x-u,y-v));
}
