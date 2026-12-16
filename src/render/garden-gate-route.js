import { PLACEMENT_CELL_SIZE as CELL, project, unproject } from '../world/grid.js';
import { fieldPoly, fieldContains, polyEdges } from '../systems/field-shape.js';
import { pastureGates } from './pasture-art.js';

const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

// Use the same road-facing gate candidate and fallback as the fence painter.
// A garden has only one visible gate. Never select a segment that coincides
// with the house wall, because that section has no fence or gate.
export function gardenGate(field,house,gates=pastureGates(field)){
  const edges=polyEdges(fieldPoly(field)),runs=[];
  for(const [edge,{a,b,out,cells}] of edges.entries()){
    const count=Math.max(1,cells);let start=-1;
    for(let i=0;i<=count;i++){
      let exposed=i<count;
      if(exposed){const t=(i+.5)/count;
        const u=a[0]+(b[0]-a[0])*t+out[0]*CELL*.5;
        const v=a[1]+(b[1]-a[1])*t+out[1]*CELL*.5;
        exposed=!fieldContains(house,u,v);
      }
      if(exposed){if(start<0)start=i;continue;}
      if(start>=0)runs.push({edge,a:lerp(a,b,start/count),b:lerp(a,b,i/count),t0:start/count,t1:i/count});
      start=-1;
    }
  }
  if(!runs.length)return null;
  let selected=null;
  for(const gate of gates){const run=runs.find(r=>r.edge===gate.edge&&gate.t>r.t0+.05&&gate.t<r.t1-.05);
    if(run){selected={run,t:(gate.t-run.t0)/(run.t1-run.t0)};break;}
  }
  if(!selected){const run=runs.reduce((best,r)=>distance(r.a,r.b)>distance(best.a,best.b)?r:best);
    selected={run,t:.5};
  }
  const {run,t}=selected,edge=edges[run.edge];
  const mid=lerp(run.a,run.b,t);
  const offset=CELL*.65;
  // polyEdges.out is the same outward normal used by the fence painter.
  const outside=[mid[0]+edge.out[0]*offset,mid[1]+edge.out[1]*offset];
  const inside=[mid[0]-edge.out[0]*offset,mid[1]-edge.out[1]*offset];
  return {mid,outside,inside,edge:run.edge};
}

// Enforce the gate as the only boundary crossing, not just a suggested
// waypoint. Validate all A* route segments against the plot outline.
function crossing(a,b,poly){
  const cross=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
  for(let i=0;i<poly.length;i++){
    const c=poly[i],d=poly[(i+1)%poly.length];
    const x=cross(a,b,c),y=cross(a,b,d),z=cross(c,d,a),w=cross(c,d,b);
    if(x*y< -1e-10&&z*w< -1e-10)return true;
  }
  return false;
}
const worldPath=path=>path.map(p=>unproject(...p));
function staysOnSide(path,poly){
  const points=worldPath(path);
  return points.every((p,i)=>!i||!crossing(points[i-1],p,poly));
}

// Build three legs, each using the actual Footpaths.findPath A* graph.
// The short crossing from outside to inside is only permitted at the gate.
// Reject unreachable gates instead of allowing a walker to cut the fence.
export function gardenRoute(findPath,house,garden,spot){
  const gate=gardenGate(garden,house);
  if(!gate)return [];
  const poly=fieldPoly(garden);
  const approach=findPath(house,gate.outside);
  const interior=findPath(gate.inside,spot);
  if(approach.length<2||interior.length<1)return [];
  if(!staysOnSide(approach,poly)||!staysOnSide(interior,poly))return [];
  const through=[project(...gate.mid),project(...gate.inside)];
  return [...approach,...through,...interior.slice(1)];
}
export function gardenReturnRoute(findPath,house,garden,spot){
  const gate=gardenGate(garden,house);
  if(!gate)return [];
  const poly=fieldPoly(garden);
  const interior=findPath(spot,gate.inside);
  const departure=findPath(gate.outside,house);
  if(interior.length<1||departure.length<2)return [];
  if(!staysOnSide(interior,poly)||!staysOnSide(departure,poly))return [];
  return [...interior,project(...gate.mid),...departure];
}
