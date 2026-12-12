import { makeRoadPainter, roadPlacementCell } from './roads.js';
import { Road, ROAD_SURFACES } from '../world/roads.js';
import { TILE_HEIGHT, PLACEMENT_CELL_SIZE } from '../world/grid.js';
import { hash } from '../math.js';
import { setPastureRoadProbe, pastureRoadsChanged } from './pasture-art.js';
import { paintCloseRoadDetail } from './road-detail.js';
import { paintRoadSurfaceAreas } from './road-surface-area.js';

const roadWidth = surface => ROAD_SURFACES[surface].widthCells * TILE_HEIGHT * PLACEMENT_CELL_SIZE;
const bucketSize = 64;
const key = (x,y) => `${x},${y}`;
const colors = {
  [Road.STONE]: ['#77786c','#a5a697','#5b5f57'],
  [Road.GRAVEL]: ['#786047','#987657','#5b4938'],
  [Road.MUD]: ['#786047','#987657','#5b4938'],
};
const lerp=(a,b,t)=>a+(b-a)*t;

// Ramp samples are ordered from bridge deck to road. Both materials extend
// exactly to the last sample, where the regular ground road begins.
function paintDeckRamp(ctx, ramp, bridge, tier) {
  const {samples,run}=ramp;
  if(!run || samples.length<2)return;
  const stone=ROAD_SURFACES[bridge.surface].bridge==='stone';
  const halfDeck=ROAD_SURFACES[bridge.surface].deckCells*roadWidth(bridge.surface)/2;
  const halfRoad=roadWidth(bridge.surface)/2;
  const [sx,sy]=bridge.start,[ex,ey]=bridge.end;
  const bridgeLength=Math.hypot(ex-sx,ey-sy)||1;
  const face=ex>=sx?1:-1;
  const normal=[-(ey-sy)/bridgeLength*face,(ex-sx)/bridgeLength*face];
  const frames=samples.map(({point,run:d},i)=>{
    const prev=samples[Math.max(0,i-1)].point;
    const next=samples[Math.min(samples.length-1,i+1)].point;
    const dx=next[0]-prev[0],dy=next[1]-prev[1];
    const length=Math.hypot(dx,dy)||1;
    const sign=(-dy*normal[0]+dx*normal[1])>=0?1:-1;
    const n=[-dy/length*sign,dx/length*sign];
    const t=d/run;
    const half=lerp(halfDeck,halfRoad,t);
    const elevation=bridge.rise*(1-t*t*(3-2*t));
    return {point,n,half,elevation,run:d};
  });
  frames[0].n=normal;
  function at(distance,side) {
    const d=Math.max(0,Math.min(run,distance));
    let i=1;
    while(i<frames.length-1 && frames[i].run<d)i++;
    const a=frames[i-1],b=frames[i];
    const t=(d-a.run)/Math.max(1e-8,b.run-a.run);
    const p=[lerp(a.point[0],b.point[0],t),lerp(a.point[1],b.point[1],t)];
    const nx=lerp(a.n[0],b.n[0],t),ny=lerp(a.n[1],b.n[1],t);
    const half=lerp(a.half,b.half,t);
    return [p[0]+nx*half*side,p[1]+ny*half*side-lerp(a.elevation,b.elevation,t)];
  }
  ctx.save();ctx.lineJoin='round';ctx.lineCap='butt';
  ctx.beginPath();
  for(const frame of frames){const p=at(frame.run,-1);if(frame===frames[0])ctx.moveTo(...p);else ctx.lineTo(...p);}
  for(const frame of [...frames].reverse())ctx.lineTo(...at(frame.run,1));
  ctx.closePath();ctx.fillStyle=stone?'#929486':'#a28459';ctx.fill();
  // Decking follows the full curved ramp, including its tapered landward end.
  if(tier>0){
    const step=stone?1.65:1.48;
    for(let d=step;d<run;d+=step){
      ctx.beginPath();ctx.moveTo(...at(d,-.96));ctx.lineTo(...at(d,.96));
      ctx.lineWidth=stone?.24:.44;
      ctx.strokeStyle=stone?'#555b53':'#634d36';ctx.stroke();
      if(stone){
        ctx.beginPath();ctx.moveTo(...at(d-step*.5,0));ctx.lineTo(...at(d+step*.5,0));
        ctx.lineWidth=.2;ctx.strokeStyle='#c4c0ad';ctx.stroke();
      }else if(tier===2){
        ctx.beginPath();ctx.moveTo(...at(d+.4,-.84));ctx.lineTo(...at(d+.4,.84));
        ctx.lineWidth=.28;ctx.strokeStyle='#c6a77a';ctx.stroke();
      }
    }
  }
  for(const side of [-1,1]){
    ctx.beginPath();for(const frame of frames){const p=at(frame.run,side);if(frame===frames[0])ctx.moveTo(...p);else ctx.lineTo(...p);}
    ctx.lineWidth=.48;ctx.strokeStyle=stone?'#66685c':'#654931';ctx.stroke();
  }
  ctx.restore();
}

export function makeCellRoadPainter(roads, waterways, landAt) {
  const base=makeRoadPainter(roads,waterways,landAt);
  setPastureRoadProbe((u,v)=>base.occupies(roadPlacementCell(u,v,PLACEMENT_CELL_SIZE)));
  const ground=new Set(), bridges=new Set(), buckets=new Map();
  let dirty=true;
  function change(prepared,add){
    for(const segment of prepared.segments){if(add)ground.add(segment);else ground.delete(segment);}
    for(const bridge of prepared.bridges??[]){if(add)bridges.add(bridge);else bridges.delete(bridge);}
    dirty=true;
  }
  for(const {prepared} of base.existing)change(prepared,true);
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
      for(const [extra,alpha] of [[0,.93],[.85,.22],[1.6,.11]]){
        ctx.beginPath();for(const {p,q} of group){ctx.moveTo(...p);ctx.lineTo(...q);}
        ctx.lineWidth=Math.max(.1,width+extra);ctx.strokeStyle=extra===0?baseColor:dark;
        ctx.globalAlpha=alpha;ctx.stroke();
      }
      ctx.globalAlpha=1;
      if(tier===2)paintCloseRoadDetail(ctx,group,surface,width);
      if(tier===1)for(const {p,q,seed=0,nx=0,ny=0} of group){
        const length=Math.hypot(q[0]-p[0],q[1]-p[1]);
        const count=Math.max(1,Math.ceil(length/2.4));
        for(let i=0;i<count;i++){
          const t=(i+hash(seed,i,36))/count;
          const offset=(hash(seed,i,37)-.5)*width*.72;
          const x=p[0]+(q[0]-p[0])*t+nx*offset,y=p[1]+(q[1]-p[1])*t+ny*offset;
          const r=.16+hash(seed,i,38)*.48;
          ctx.fillStyle=hash(seed,i,39)>.5?light:dark;ctx.globalAlpha=.65;
          ctx.beginPath();ctx.ellipse(x,y,r,r*.72,0,0,Math.PI*2);ctx.fill();
        }
      }
      ctx.globalAlpha=1;
      paintRoadSurfaceAreas(ctx,group,surface,tier,baseColor);
    }
    ctx.restore();
  }
  return {...base,
    paint(ctx,bounds,crossings,tier){
      if(!crossings){paintCorridors(ctx,nearby(bounds),tier);return;}
      base.paint(ctx,bounds,true,tier);
      const [left,top,right,bottom]=bounds;
      for(const bridge of bridges){
        const points=[bridge.start,bridge.end,...bridge.ramps.flatMap(r=>r.samples.map(s=>s.point))];
        if(!points.length || Math.max(...points.map(p=>p[0]))<left-28 || Math.min(...points.map(p=>p[0]))>right+28 ||
          Math.max(...points.map(p=>p[1]))<top-28 || Math.min(...points.map(p=>p[1]))>bottom+28)continue;
        for(const ramp of bridge.ramps)paintDeckRamp(ctx,ramp,bridge,tier);
      }
    },
    add(prepared){base.add(prepared);change(prepared,true);pastureRoadsChanged();},
    remove(section){base.remove(section);change(section,false);pastureRoadsChanged();},
  };
}
