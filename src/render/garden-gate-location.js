import { PLACEMENT_CELL_SIZE as CELL } from '../world/grid.js';
import { fieldPoly, fieldContains, polyEdges } from '../systems/field-shape.js';

const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const length=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);

// The single source of truth for visible fence runs and its opening.
// Gate hints are optional: if none is usable, choose the longest exposed run.
// No dependency on pasture artwork or on the pathfinding system.
export function gardenFenceGate(garden,house,gates=[]){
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
  let opening=null;
  for(const g of gates){
    const run=runs.find(r=>r.edge===g.edge&&g.t>r.t0+.05&&g.t<r.t1-.05);
    if(run){opening={run,t:(g.t-run.t0)/(run.t1-run.t0)};break;}
  }
  if(!opening&&runs.length){
    const run=runs.reduce((best,r)=>length(r.a,r.b)>length(best.a,best.b)?r:best);
    opening={run,t:.5};
  }
  if(!opening)return {runs,opening:null,gate:null};
  const {run,t}=opening,mid=mix(run.a,run.b,t),out=edges[run.edge].out,offset=CELL*.65;
  return {runs,opening,gate:{mid,edge:run.edge,
    outside:[mid[0]+out[0]*offset,mid[1]+out[1]*offset],
    inside:[mid[0]-out[0]*offset,mid[1]-out[1]*offset]}};
}
