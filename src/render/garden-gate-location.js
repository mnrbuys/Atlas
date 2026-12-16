import { PLACEMENT_CELL_SIZE as CELL } from '../world/grid.js';
import { fieldPoly, fieldContains, polyEdges } from '../systems/field-shape.js';

const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const length=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);

// The single source of truth for visible fence runs and gate location.
// Select the midpoint of the longest exposed run. Caller-specific gate
// hints are intentionally ignored: the renderer receives road hints but
// villagers do not, so using them would create different openings.
// A future road-aware gate should store its selection on the garden itself.
export function gardenFenceGate(garden,house){
  if(!garden||!house)return {runs:[],opening:null,gate:null};
  const edges=polyEdges(fieldPoly(garden)),runs=[];
  for(const [edge,{a,b,out,cells}] of edges.entries()){
    const n=Math.max(1,cells);let start=-1;
    for(let i=0;i<=n;i++){
      let exposed=i<n;
      if(exposed){
        const t=(i+.5)/n;
        const u=a[0]+(b[0]-a[0])*t+out[0]*CELL*.5;
        const v=a[1]+(b[1]-a[1])*t+out[1]*CELL*.5;
        exposed=!fieldContains(house,u,v);
      }
      if(exposed){if(start<0)start=i;continue;}
      if(start>=0)runs.push({edge,a:mix(a,b,start/n),b:mix(a,b,i/n),t0:start/n,t1:i/n});
      start=-1;
    }
  }
  if(!runs.length)return {runs,opening:null,gate:null};
  const run=runs.reduce((best,r)=>length(r.a,r.b)>length(best.a,best.b)?r:best);
  const opening={run,t:.5},mid=mix(run.a,run.b,.5),out=edges[run.edge].out,offset=CELL*.65;
  return {runs,opening,gate:{mid,edge:run.edge,
    outside:[mid[0]+out[0]*offset,mid[1]+out[1]*offset],
    inside:[mid[0]-out[0]*offset,mid[1]-out[1]*offset]}};
}
