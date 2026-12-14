import { makeFieldSurface as originalFieldSurface } from './cropland.js';
import { fieldCorners } from '../systems/FieldManager.js';
import { project, PLACEMENT_CELL_SIZE } from '../world/grid.js';
import { hash } from '../math.js';

// Apply detail to the already-generated field texture without changing its
// footprint, vegetation or crop growth simulation.
export function makeFieldSurface(field, frozen, soil, terrain, waterways, season, lod, growth, wind) {
  const surface = originalFieldSurface(field, frozen, soil, terrain, waterways, season, lod, growth, wind);
  if (lod !== 0 || field.stage !== 'Plowed') return surface;
  const ctx = surface.canvas.getContext('2d');
  const scaleX = surface.canvas.width / surface.width;
  const scaleY = surface.canvas.height / surface.height;
  ctx.save();
  ctx.setTransform(scaleX, 0, 0, scaleY, -scaleX * surface.left, -scaleY * surface.top);
  // Furrows run across the bounding box, so keep them inside the plot's outline.
  ctx.beginPath();
  fieldCorners(field).forEach((p, i) => i ? ctx.lineTo(...p) : ctx.moveTo(...p));
  ctx.closePath();
  ctx.clip();
  // Draw only where the soil was painted, preserving the feathered margin.
  ctx.globalCompositeOperation = 'source-atop';
  const {u0,u1,v0,v1,id} = field;
  const alongU = u1-u0 >= v1-v0;
  const start = alongU ? u0 : v0, end = alongU ? u1 : v1;
  const across = alongU ? v0 : u0, opposite = alongU ? v1 : u1;
  const point = (length,row) => alongU ? project(length,row) : project(row,length);
  // Only half a placement cell remains as a field boundary on each side.
  const margin = PLACEMENT_CELL_SIZE / 2;
  const rows = Math.max(1, Math.round((opposite-across-2*margin)*13));
  const from = start + margin, to = end - margin;
  if (from < to && opposite-across > 2*margin) {
    ctx.lineCap = 'round';
    for (let j=0;j<rows;j++) {
      const row = across + margin + (j+.5)*(opposite-across-2*margin)/rows;
      const a = point(from,row), b = point(to,row);
      ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);
      ctx.strokeStyle = '#38291eac';ctx.lineWidth = .65;ctx.stroke();
      ctx.beginPath();ctx.moveTo(a[0],a[1]-.42);ctx.lineTo(b[0],b[1]-.42);
      ctx.strokeStyle = frozen ? '#dae5ea8c' : '#ac806385';ctx.lineWidth = .35;ctx.stroke();
      const count = Math.max(2,Math.round((to-from)*18));
      for (let i=0;i<count;i++) {
        const t=(i+hash(i,j,id+981)) / count;
        const p=point(from+(to-from)*t,row);
        ctx.fillStyle=hash(i,j,id+982)>.5?'#4a30248a':'#b18b6a7b';
        ctx.fillRect(p[0],p[1],.38,.35);
      }
    }
  }
  ctx.restore();
  return surface;
}

// Both stage textures have identical bounds. Copy just the newly worked strip
// of each row, retaining the expensive soil, stalk and hedge artwork.
export function paintWork(field, before, after) {
  const {canvas,left,top,width,height} = before;
  const c = canvas.getContext("2d");
  const sx = canvas.width/width, sy = canvas.height/height;
  const cell = PLACEMENT_CELL_SIZE;
  const alongU = field.u1-field.u0 >= field.v1-field.v0;
  const painted = new Map();
  return () => {
    let changed = false;
    c.save();
    c.setTransform(sx,0,0,sy,-left*sx,-top*sy);
    c.beginPath();
    for (const row of field.rows) {
      const done = Math.floor(row.done*4)/4, prev = painted.get(row) ?? 0;
      if (done <= prev) continue;
      const [u,v] = row.cells[0], last = row.cells.at(-1);
      const reverse = last[0]<u || last[1]<v;
      const point = (d,t) => {
        const length = (reverse ? 1-d : d)*cell;
        return alongU ? project(u+length,v+t*cell) : project(u+t*cell,v+length);
      };
      // A little overlap prevents fine seams between antialiased edges.
      const start = prev > 0 ? prev-.12 : prev;
      c.moveTo(...point(start,-.04));
      c.lineTo(...point(done,-.04));
      c.lineTo(...point(done,1.04));
      c.lineTo(...point(start,1.04));
      c.closePath();
      painted.set(row,done);
      changed = true;
    }
    if (changed) {
      c.clip();
      c.resetTransform();
      c.clearRect(0,0,canvas.width,canvas.height);
      c.drawImage(after.canvas,0,0);
    }
    c.restore();
    return changed;
  };
}

export function paintHarvest(field,surface) {
  const {canvas,left,top,width,height} = surface;
  const c = canvas.getContext("2d");
  const [x,y] = project(...field.pile);
  c.save();
  c.setTransform(canvas.width/width,0,0,canvas.height/height,0,0);
  c.translate(x-left,y-top);
  const piles = Math.min(6,Math.ceil(field.produce/2));
  for (let i=0;i<piles;i++) {
    c.save();
    c.translate((i%3-1)*2.2,Math.floor(i/3)*1.4);
    c.fillStyle = "#39281399";
    c.beginPath(); c.ellipse(.6,0,2,.7,0,0,Math.PI*2); c.fill();
    c.lineCap = "round";
    for (let j=-2;j<=2;j++) {
      c.strokeStyle = ["#825627","#dfac50","#ffe098","#cc9242","#936631"][j+2];
      c.lineWidth = .64;
      c.beginPath(); c.moveTo(j*.51,0); c.lineTo(j*.25,-1.6); c.lineTo(j*.47,-3.4); c.stroke();
    }
    c.strokeStyle = "#68401f";
    c.beginPath(); c.moveTo(-.78,-1.7); c.lineTo(.78,-1.7); c.stroke();
    c.restore();
  }
  c.restore();
}
