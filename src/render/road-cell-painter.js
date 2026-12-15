import { makeRoadPainter, roadPlacementCell } from './roads.js';
import { Road, ROAD_SURFACES } from '../world/roads.js';
import { TILE_HEIGHT, PLACEMENT_CELL_SIZE, unproject } from '../world/grid.js';
import { hash } from '../math.js';
import { setPastureRoadProbe, pastureRoadsChanged } from './pasture-art.js';
import { paintCloseRoadDetail } from './road-detail.js';
import { paintRoadSurfaceAreas } from './road-surface-area.js';
import { paintRaggedEdges, paintRoadWear, roadCoreFraction } from './road-wear.js';

const cellWidth = TILE_HEIGHT * PLACEMENT_CELL_SIZE;
const roadWidth = surface => ROAD_SURFACES[surface].widthCells * cellWidth;
const bucketSize = 64;
const key = (x,y) => `${x},${y}`;
const colors = {
  [Road.STONE]: ['#77786c','#a5a697','#5b5f57'],
  [Road.GRAVEL]: ['#786047','#987657','#5b4938'],
  [Road.MUD]: ['#786047','#987657','#5b4938'],
};
export function makeCellRoadPainter(roads, waterways, landAt) {
  const base=makeRoadPainter(roads,waterways,landAt);
  setPastureRoadProbe((u,v)=>base.occupies(roadPlacementCell(u,v,PLACEMENT_CELL_SIZE)));
  const ground=new Set(), buckets=new Map(), roadCells=new Map();
  let dirty=true;
  function change(prepared,add){
    for(const segment of prepared.segments){if(add)ground.add(segment);else ground.delete(segment);}
    dirty=true;roadCells.clear();
  }
  for(const {prepared} of base.existing)change(prepared,true);
  // Is the placement cell under this screen point part of any road? Edges
  // facing another road stay full width so the two read as one surface.
  function roadAt(x,y){
    const [u,v]=unproject(x,y);
    const cu=Math.floor(u/PLACEMENT_CELL_SIZE),cv=Math.floor(v/PLACEMENT_CELL_SIZE),id=key(cu,cv);
    let found=roadCells.get(id);
    if(found===undefined){
      found=base.occupies(roadPlacementCell(cu*PLACEMENT_CELL_SIZE,cv*PLACEMENT_CELL_SIZE,PLACEMENT_CELL_SIZE));
      roadCells.set(id,found);
    }
    return found;
  }
  function rebuild(){
    buckets.clear();
    for(const segment of ground){
      const [x,y]=segment.p,[xx,yy]=segment.q;
      const radius=roadWidth(segment.surface)/2+4;
      for(let row=Math.floor((Math.min(y,yy)-radius)/bucketSize);row<=Math.floor((Math.max(y,yy)+radius)/bucketSize);row++)
        for(let col=Math.floor((Math.min(x,xx)-radius)/bucketSize);col<=Math.floor((Math.max(x,xx)+radius)/bucketSize);col++){
          const id=key(col,row);
          if(!buckets.has(id))buckets.set(id,new Set());
          buckets.get(id).add(segment);
        }
    }
    dirty=false;
  }
  function nearby(bounds){
    if(dirty)rebuild();
    const [left,top,right,bottom]=bounds,found=new Set();
    for(let row=Math.floor((top-12)/bucketSize);row<=Math.floor((bottom+12)/bucketSize);row++)
      for(let col=Math.floor((left-12)/bucketSize);col<=Math.floor((right+12)/bucketSize);col++)
        for(const segment of buckets.get(key(col,row))??[])found.add(segment);
    return [...found].filter(({p,q})=>Math.max(p[0],q[0])>=left-12&&Math.min(p[0],q[0])<=right+12
      &&Math.max(p[1],q[1])>=top-12&&Math.min(p[1],q[1])<=bottom+12);
  }
  function paintCorridors(ctx,segments,tier){
    if(!segments.length)return;
    ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
    for(const surface of [Road.MUD,Road.GRAVEL,Road.STONE]){
      const group=segments.filter(s=>s.surface===surface && !s.ramp);
      if(!group.length)continue;
      const width=roadWidth(surface),[baseColor,light,dark]=colors[surface];
      const line=()=>{ctx.beginPath();for(const {p,q} of group){ctx.moveTo(...p);ctx.lineTo(...q);}};
      // Faint feather, then a solid core with an irregular verge on top.
      line();ctx.lineWidth=width+.6;ctx.strokeStyle=dark;ctx.globalAlpha=.07;ctx.stroke();
      line();ctx.lineWidth=Math.max(.1,width*roadCoreFraction(surface));ctx.strokeStyle=baseColor;
      ctx.globalAlpha=.93;ctx.stroke();
      paintRaggedEdges(ctx,group,surface,width,baseColor,tier,roadAt,cellWidth*.55);
      ctx.globalAlpha=1;
      if(tier===2)paintCloseRoadDetail(ctx,group,surface,width);
      if(tier===1)for(const {p,q,seed=0,nx=0,ny=0} of group){
        const length=Math.hypot(q[0]-p[0],q[1]-p[1]);
        const count=Math.max(1,Math.ceil(length/2.4));
        for(let i=0;i<count;i++){
          const t=(i+hash(seed,i,36))/count;
          const offset=(hash(seed,i,37)-.5)*width*.62;
          const x=p[0]+(q[0]-p[0])*t+nx*offset,y=p[1]+(q[1]-p[1])*t+ny*offset;
          const r=.16+hash(seed,i,38)*.48;
          ctx.fillStyle=hash(seed,i,39)>.5?light:dark;ctx.globalAlpha=.65;
          ctx.beginPath();ctx.ellipse(x,y,r,r*.72,0,0,Math.PI*2);ctx.fill();
        }
      }
      ctx.globalAlpha=1;
      paintRoadWear(ctx,group,surface,width,tier);
      paintRoadSurfaceAreas(ctx,group,surface,tier,baseColor);
    }
    ctx.restore();
  }
  return {...base,
    paint(ctx,bounds,crossings,tier){
      if(!crossings){paintCorridors(ctx,nearby(bounds),tier);return;}
      base.paint(ctx,bounds,true,tier);
    },
    add(prepared){base.add(prepared);change(prepared,true);pastureRoadsChanged();},
    remove(section){base.remove(section);change(section,false);pastureRoadsChanged();},
  };
}
