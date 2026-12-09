import { makeRoadPainter, roadFootprintCells } from './roads.js';
import { Road } from '../world/roads.js';
import { PLACEMENT_CELL_SIZE, project } from '../world/grid.js';

// One visible road tier per cell. A higher tier replaces a lower one without widening the footprint.
export function makeCellRoadPainter(roads, waterways, landAt) {
  const base = makeRoadPainter(roads, waterways, landAt);
  const entries = new Set(base.existing.map(item => item.prepared));
  const size = PLACEMENT_CELL_SIZE;
  const key = (u,v) => `${Math.round(u/size)},${Math.round(v/size)}`;
  const cellMap = new Map(), buckets = new Map();
  const bucketSize = 64;
  const random = (x,y,n=0) => {
    let z = Math.imul(x+8191,374761393) ^ Math.imul(y+31,668265263) ^ Math.imul(n+7,1442695041);
    z = Math.imul(z^(z>>>13),1274126177);
    return ((z^(z>>>16))>>>0)/4294967296;
  };
  function rebuild() {
    cellMap.clear();buckets.clear();
    for (const prepared of entries) for (const segment of prepared.segments) {
      if (segment.ramp || segment.clearance !== undefined) continue;
      for (const cell of roadFootprintCells([segment])) {
        const id=key(cell.u,cell.v), old=cellMap.get(id);
        if (!old || segment.surface<old.surface) cellMap.set(id,{u:cell.u,v:cell.v,surface:segment.surface});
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
  function paintCell(ctx,cell,tier) {
    const {u,v,surface}=cell;
    const corners=[project(u,v),project(u+size,v),project(u+size,v+size),project(u,v+size)];
    const x=Math.round(u/size),y=Math.round(v/size);
    const cx=corners.reduce((a,p)=>a+p[0],0)/4,cy=corners.reduce((a,p)=>a+p[1],0)/4;
    const minX=Math.min(...corners.map(p=>p[0])),maxX=Math.max(...corners.map(p=>p[0]));
    const minY=Math.min(...corners.map(p=>p[1])),maxY=Math.max(...corners.map(p=>p[1]));
    const halfX=(maxX-minX)/2,halfY=(maxY-minY)/2;
    ctx.save();
    ctx.beginPath();ctx.moveTo(...corners[0]);for(const p of corners.slice(1))ctx.lineTo(...p);
    ctx.closePath();ctx.clip();
    // A clipped translucent base leaves a terrain fringe inside the cell boundary.
    const gradient=ctx.createRadialGradient(cx,cy,Math.min(halfX,halfY)*.12,cx,cy,Math.max(halfX,halfY)*1.08);
    if (surface===Road.STONE) {
      gradient.addColorStop(0,'rgba(142,140,128,.97)');
      gradient.addColorStop(.68,'rgba(137,135,124,.91)');
      gradient.addColorStop(1,'rgba(137,135,124,.13)');
    } else {
      // Gravel inherits the old muddy-track palette and non-directional texture.
      gradient.addColorStop(0,'rgba(120,96,71,.94)');
      gradient.addColorStop(.68,'rgba(107,84,61,.85)');
      gradient.addColorStop(1,'rgba(107,84,61,.10)');
    }
    ctx.fillStyle=gradient;ctx.fillRect(minX,minY,maxX-minX,maxY-minY);
    if (tier) {
      if (surface===Road.STONE) {
        // Irregular cobbles with mortar gaps, independent of travel direction.
        const rows=tier===2?5:3,cols=tier===2?7:4;
        for(let row=0;row<rows;row++)for(let col=0;col<cols;col++) {
          const jitterX=(random(x+col,y+row,1)-.5)*.3;
          const jitterY=(random(x+col,y+row,2)-.5)*.3;
          const px=minX+(col+.5+jitterX)*(maxX-minX)/cols;
          const py=minY+(row+.5+jitterY)*(maxY-minY)/rows;
          const nx=(px-cx)/Math.max(halfX,.01),ny=(py-cy)/Math.max(halfY,.01);
          const fade=Math.max(0,1-Math.pow(Math.max(Math.abs(nx),Math.abs(ny)),3));
          ctx.globalAlpha=.65*fade;
          ctx.beginPath();ctx.ellipse(px,py,(maxX-minX)/cols*.36,(maxY-minY)/rows*.34,random(x+col,y+row,3)*.5,0,Math.PI*2);
          ctx.fillStyle=random(x+col,y+row,4)>.5?'#c3bfae':'#777b75';ctx.fill();
          ctx.strokeStyle='#555a54';ctx.lineWidth=.2;ctx.stroke();
        }
      } else {
        for(let i=0;i<(tier===2?22:9);i++) {
          const px=minX+random(x,y,i*3)*(maxX-minX);
          const py=minY+random(x,y,i*3+1)*(maxY-minY);
          const fade=Math.max(0,1-Math.pow(Math.max(Math.abs((px-cx)/Math.max(halfX,.01)),Math.abs((py-cy)/Math.max(halfY,.01))),3));
          ctx.globalAlpha=.7*fade;
          const r=.15+random(x,y,i*3+2)*.42;
          ctx.beginPath();ctx.ellipse(px,py,r,r*.8,0,0,Math.PI*2);
          ctx.fillStyle=i%3?'#5b4938':'#987657';ctx.fill();
        }
      }
    }
    ctx.restore();
  }
  function paint(context,bounds,crossings,tier) {
    if(crossings){base.paint(context,bounds,true,tier);return;}
    const [left,top,right,bottom]=bounds;
    for(let y=Math.floor((top-12)/bucketSize);y<=Math.floor((bottom+12)/bucketSize);y++)
      for(let x=Math.floor((left-12)/bucketSize);x<=Math.floor((right+12)/bucketSize);x++)
        for(const cell of buckets.get(`${x},${y}`)??[])paintCell(context,cell,tier);
  }
  return {...base,paint,
    add(prepared){base.add(prepared);entries.add(prepared);rebuild();},
    remove(section){
      base.remove(section);
      const removed=new Set(section.segments);
      for(const prepared of [...entries]){
        const remaining=prepared.segments.filter(s=>!removed.has(s));
        if(remaining.length===prepared.segments.length)continue;
        entries.delete(prepared);
        if(remaining.length)entries.add({segments:remaining});
      }
      rebuild();
    },
  };
}
