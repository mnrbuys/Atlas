import { makeRoadPainter, roadFootprintCells } from './roads.js';
import { Road } from '../world/roads.js';
import { PLACEMENT_CELL_SIZE, project } from '../world/grid.js';
import { hash } from '../math.js';

// The geometry remains in the existing road painter for bridges, picking and obstacles.
// The visible ground surface is resolved independently, one winning tier per cell.
export function makeCellRoadPainter(roads, waterways, landAt) {
  const base = makeRoadPainter(roads, waterways, landAt);
  const entries = new Map();
  const size = PLACEMENT_CELL_SIZE;
  const key = (u, v) => `${Math.round(u / size)},${Math.round(v / size)}`;
  const cellMap = new Map();
  function rebuild() {
    cellMap.clear();
    for (const prepared of entries.values()) {
      for (const segment of prepared.segments) {
        if (segment.ramp || segment.clearance !== undefined) continue;
        for (const cell of roadFootprintCells([segment])) {
          const id = key(cell.u, cell.v);
          const previous = cellMap.get(id);
          if (!previous || segment.surface > previous.surface ? false : false) { /* ranking below */ }
          // Road enum is STONE=1, GRAVEL=2, MUD=3; lower number is higher tier.
          if (!previous || segment.surface < previous.surface) cellMap.set(id, {u:cell.u,v:cell.v,surface:segment.surface});
        }
      }
    }
  }
  for (const item of base.existing) entries.set(item.prepared, item.prepared);
  rebuild();
  function paintCell(context, cell, tier) {
    const {u,v,surface} = cell;
    const corners = [project(u,v),project(u+size,v),project(u+size,v+size),project(u,v+size)];
    const colors = surface === Road.STONE ? ['#a8a696','#7d8279','#c2bda9']
      : surface === Road.GRAVEL ? ['#988567','#76634c','#c0a987']
      : ['#786047','#5b4938','#987657'];
    context.beginPath();
    context.moveTo(...corners[0]);
    for (const p of corners.slice(1)) context.lineTo(...p);
    context.closePath();
    context.fillStyle = colors[0];
    context.fill();
    if (!tier) return;
    context.save(); context.clip();
    const x = Math.round(u / size), y = Math.round(v / size);
    const [left,top,right,bottom] = [Math.min(...corners.map(p=>p[0])),Math.min(...corners.map(p=>p[1])),Math.max(...corners.map(p=>p[0])),Math.max(...corners.map(p=>p[1]))];
    const dots = tier === 2 ? 18 : 7;
    for (let i=0;i<dots;i++) {
      const px=left+(right-left)*hash(x*157+y*31,i,14);
      const py=top+(bottom-top)*hash(x*89+y*173,i,15);
      const radius=.18+hash(x+y,i,16)*.48;
      context.fillStyle=colors[hash(x*7+y,i,17)>.55?1:2];
      context.beginPath();context.ellipse(px,py,radius,radius*.7,0,0,Math.PI*2);context.fill();
    }
    context.restore();
  }
  function paint(context,bounds,crossings,tier) {
    if (crossings) { base.paint(context,bounds,true,tier); return; }
    const [left,top,right,bottom] = bounds;
    for (const cell of cellMap.values()) {
      const [x,y]=project(cell.u+size/2,cell.v+size/2);
      if (x<left-12||x>right+12||y<top-12||y>bottom+12) continue;
      paintCell(context,cell,tier);
    }
  }
  return {...base, paint,
    add(prepared) {base.add(prepared);entries.set(prepared,prepared);rebuild();},
    remove(section) {
      base.remove(section);
      // Demolition can remove a single section from a multi-section road.
      for (const [id,prepared] of entries) {
        if (prepared === section) {entries.delete(id);continue;}
        if (section.segments && prepared.segments) {
          const removed = new Set(section.segments);
          const remaining = prepared.segments.filter(s=>!removed.has(s));
          if (remaining.length !== prepared.segments.length) {
            entries.delete(id);
            if (remaining.length) entries.set({segments:remaining},{segments:remaining});
          }
        }
      }
      rebuild();
    },
  };
}
