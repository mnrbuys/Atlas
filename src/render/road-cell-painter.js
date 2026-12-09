import { makeRoadPainter } from './roads.js';
import { Road, ROAD_SURFACES } from '../world/roads.js';
import { TILE_HEIGHT, PLACEMENT_CELL_SIZE } from '../world/grid.js';
import { hash } from '../math.js';

// The old centre-of-cell rasterisation left alternating empty diamonds on diagonal
// and freeform roads. Render continuous segment corridors instead of isolated cells.
// The underlying road painter still owns bridges, collision, picking and selection.
const roadWidth = surface => ROAD_SURFACES[surface].widthCells * TILE_HEIGHT * PLACEMENT_CELL_SIZE;
const bucketSize = 64;
const key = (x,y) => `${x},${y}`;
const colors = {
  [Road.STONE]: ['#77786c','#a5a697','#5b5f57'],
  [Road.GRAVEL]: ['#786047','#987657','#5b4938'],
  [Road.MUD]: ['#786047','#987657','#5b4938'],
};

export function makeCellRoadPainter(roads, waterways, landAt) {
  const base = makeRoadPainter(roads, waterways, landAt);
  const ground = new Set();
  const buckets = new Map();
  let dirty = true;
  function change(prepared, add) {
    for (const segment of prepared.segments) {
      if (add) ground.add(segment);
      else ground.delete(segment);
    }
    dirty = true;
  }
  for (const {prepared} of base.existing) change(prepared,true);
  function rebuild() {
    buckets.clear();
    for (const segment of ground) {
      const [x,y]=segment.p,[xx,yy]=segment.q;
      const radius=roadWidth(segment.surface)/2+4;
      for(let row=Math.floor((Math.min(y,yy)-radius)/bucketSize);row<=Math.floor((Math.max(y,yy)+radius)/bucketSize);row++)
        for(let col=Math.floor((Math.min(x,xx)-radius)/bucketSize);col<=Math.floor((Math.max(x,xx)+radius)/bucketSize);col++) {
          const id=key(col,row);
          if(!buckets.has(id)) buckets.set(id,new Set());
          buckets.get(id).add(segment);
        }
    }
    dirty=false;
  }
  function nearby(bounds) {
    if(dirty) rebuild();
    const [left,top,right,bottom]=bounds;
    const found=new Set();
    for(let row=Math.floor((top-12)/bucketSize);row<=Math.floor((bottom+12)/bucketSize);row++)
      for(let col=Math.floor((left-12)/bucketSize);col<=Math.floor((right+12)/bucketSize);col++)
        for(const segment of buckets.get(key(col,row))??[]) found.add(segment);
    return [...found];
  }
  function paintCorridors(ctx,segments,tier,rampsOnly=false) {
    if(!segments.length)return;
    ctx.save();
    ctx.lineCap='round';ctx.lineJoin='round';
    // Draw lower tiers first; stone remains visually dominant at intersections.
    for(const surface of [Road.MUD,Road.GRAVEL,Road.STONE]) {
      const group=segments.filter(s=>s.surface===surface && (rampsOnly ? s.ramp && s.clearance!==undefined && s.lift===undefined : !s.ramp));
      if(!group.length)continue;
      const width=roadWidth(surface);
      const [baseColor,light,dark]=colors[surface];
      // Four nested translucent strokes soften the terrain-facing edge. Because
      // segments join with round caps, bends and diagonals have no cell gaps.
      for(const [extra,alpha] of [[0,.93],[.85,.22],[1.6,.11]]) {
        ctx.beginPath();
        for(const {p,q} of group){ctx.moveTo(...p);ctx.lineTo(...q);}
        ctx.lineWidth=Math.max(.1,width+extra);
        ctx.strokeStyle=extra===0?baseColor:dark;
        ctx.globalAlpha=alpha;
        ctx.stroke();
      }
      ctx.globalAlpha=1;
      if(!tier)continue;
      for(const {p,q,seed=0,nx=0,ny=0} of group) {
        const length=Math.hypot(q[0]-p[0],q[1]-p[1]);
        const count=Math.max(1,Math.ceil(length/(tier===2?1.1:2.4)));
        for(let i=0;i<count;i++) {
          const t=(i+hash(seed,i,36))/count;
          const offset=(hash(seed,i,37)-.5)*width*.72;
          const x=p[0]+(q[0]-p[0])*t+nx*offset;
          const y=p[1]+(q[1]-p[1])*t+ny*offset;
          const r=.16+hash(seed,i,38)*.48;
          ctx.fillStyle=hash(seed,i,39)>.5?light:dark;
          ctx.globalAlpha=.65;
          ctx.beginPath();ctx.ellipse(x,y,r,r*.72,0,0,Math.PI*2);ctx.fill();
        }
      }
      ctx.globalAlpha=1;
    }
    ctx.restore();
  }
  return {...base,
    paint(ctx,bounds,crossings,tier) {
      const segments=nearby(bounds);
      if(!crossings){paintCorridors(ctx,segments,tier);return;}
      base.paint(ctx,bounds,true,tier);
      // The legacy bridge renderer uses the old tan ramp surface. Repaint only
      // its ground-level approach segments, leaving raised bridge decks intact.
      paintCorridors(ctx,segments,tier,true);
    },
    add(prepared){base.add(prepared);change(prepared,true);},
    remove(section){base.remove(section);change(section,false);},
  };
}
