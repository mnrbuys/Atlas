import { makeRoadPainter, roadFootprintCells } from './roads.js';
import { Road } from '../world/roads.js';
import { PLACEMENT_CELL_SIZE, project } from '../world/grid.js';
import { hash } from '../math.js';

// The original painter still manages bridges, collision checks and selection.
// On dry ground, each placement cell displays only its highest road tier.
export function makeCellRoadPainter(roads, waterways, landAt) {
  const base = makeRoadPainter(roads, waterways, landAt);
  const entries = new Set(base.existing.map(item => item.prepared));
  const size = PLACEMENT_CELL_SIZE;
  const key = (u, v) => `${Math.round(u / size)},${Math.round(v / size)}`;
  const cellMap = new Map();
  const buckets = new Map();
  const bucketSize = 64;
  function rebuild() {
    cellMap.clear(); buckets.clear();
    for (const prepared of entries) {
      for (const segment of prepared.segments) {
        if (segment.ramp || segment.clearance !== undefined) continue;
        for (const cell of roadFootprintCells([segment])) {
          const id = key(cell.u, cell.v);
          const previous = cellMap.get(id);
          // Road enum: STONE=1, GRAVEL=2, MUD=3. Lower is higher priority.
          if (!previous || segment.surface < previous.surface)
            cellMap.set(id, {u:cell.u,v:cell.v,surface:segment.surface});
        }
      }
    }
    for (const cell of cellMap.values()) {
      const [x,y]=project(cell.u+size/2,cell.v+size/2);
      const id=`${Math.floor(x/bucketSize)},${Math.floor(y/bucketSize)}`;
      if (!buckets.has(id)) buckets.set(id,[]);
      buckets.get(id).push(cell);
    }
  }
  rebuild();
  function paintCell(context, cell, tier) {
    const {u,v,surface} = cell;
    const corners = [project(u,v),project(u+size,v),project(u+size,v+size),project(u,v+size)];
    const colors = surface === Road.STONE ? ['#a8a696','#7d8279','#c2bda9']
      : surface === Road.GRAVEL ? ['#988567','#76634c','#c0a987']
      : ['#786047','#5b4938','#987657'];
    context.beginPath();context.moveTo(...corners[0]);
    for (const p of corners.slice(1)) context.lineTo(...p);
    context.closePath();context.fillStyle=colors[0];context.fill();
    if (!tier) return;
    context.save();context.clip();
    const x=Math.round(u/size),y=Math.round(v/size);
    const left=Math.min(...corners.map(p=>p[0])),top=Math.min(...corners.map(p=>p[1]));
    const right=Math.max(...corners.map(p=>p[0])),bottom=Math.max(...corners.map(p=>p[1]));
    for (let i=0;i<(tier===2?18:7);i++) {
      const px=left+(right-left)*hash(x*157+y*31,i,14);
      const py=top+(bottom-top)*hash(x*89+y*173,i,15);
      const radius=.18+hash(x+y,i,16)*.48;
      context.fillStyle=colors[hash(x*7+y,i,17)>.55?1:2];
      context.beginPath();context.ellipse(px,py,radius,radius*.7,0,0,Math.PI*2);context.fill();
    }
    context.restore();
  }
  function paint(context,bounds,crossings,tier) {
    if (crossings) {base.paint(context,bounds,true,tier);return;}
    const [left,top,right,bottom]=bounds;
    const seen=new Set();
    for (let y=Math.floor((top-12)/bucketSize);y<=Math.floor((bottom+12)/bucketSize);y++)
      for (let x=Math.floor((left-12)/bucketSize);x<=Math.floor((right+12)/bucketSize);x++) {
        for (const cell of buckets.get(`${x},${y}`)??[]) {
          if (seen.has(cell)) continue;
          seen.add(cell);paintCell(context,cell,tier);
        }
      }
  }
  return {...base,paint,
    add(prepared) {base.add(prepared);entries.add(prepared);rebuild();},
    remove(section) {
      base.remove(section);
      const removed=new Set(section.segments);
      for (const prepared of [...entries]) {
        const remaining=prepared.segments.filter(s=>!removed.has(s));
        if (remaining.length===prepared.segments.length) continue;
        entries.delete(prepared);
        if (remaining.length) entries.add({segments:remaining});
      }
      rebuild();
    },
  };
}
