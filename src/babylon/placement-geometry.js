import { entranceSegment } from "../systems/BuildingManager.js";
import { PLACEMENT_CELL_SIZE as CELL,unproject } from "../world/grid.js";
import { placementGrid } from "../render/placement-grid.js";
import { Batch,joinedRibbon } from "./geometry.js";
import { buildArchitecture } from "./architecture.js";
import { toScene } from "./terrain-data.js";

const VALID=[161,222,126], INVALID=[243,113,101], GUIDE=[220,211,161], ANCHOR=[244,218,156];
function cell(batch,height,u,v,size,color,offset=.029) {
  batch.face([[u,v],[u+size,v],[u+size,v+size],[u,v+size]].map(([x,z])=>toScene(x,z,height(x,z)+offset)),color);
}
function line(batch,height,points,width,color,offset=.04) {
  if(points.length<2)return;
  const sampled=[points[0]];
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],n=Math.max(1,Math.min(512,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.12)));
    for(let j=1;j<=n;j++)sampled.push([a[0]+(b[0]-a[0])*j/n,a[1]+(b[1]-a[1])*j/n]);
  }
  // Avoid zero-length strips at duplicate points.
  const unique=sampled.filter((p,i)=>!i||p[0]!==sampled[i-1][0]||p[1]!==sampled[i-1][1]);
  if(unique.length>1)joinedRibbon(batch,height,unique,width,color,offset);
}
export function placementGeometry(candidate,height,step) {
  const fill=new Batch(), edges=new Batch(), ghost=new Batch();
  if(!candidate)return {fill,edges,ghost};
  const color=candidate.kind==="selection"?ANCHOR:candidate.incomplete?GUIDE:candidate.reason?INVALID:VALID;
  for(const [u,v,size=CELL] of candidate.cells??[])cell(fill,height,u,v,size,color);
  const points=candidate.points??[],closed=candidate.kind==="building"||candidate.closed;
  if(points.length>=2)line(edges,height,closed?[...points,points[0]]:points,candidate.kind==="road"?.022:.012,color);
  if(candidate.kind==="road"&&!candidate.cells?.length&&points.length>=2)line(fill,height,points,CELL*.45,color,.03);
  if(candidate.guide)line(edges,height,candidate.guide,.009,GUIDE,.049);
  for(const [u,v] of candidate.anchors??[])cell(edges,height,u-.023,v-.023,.046,ANCHOR,.051);
  if(candidate.focus){
    // A modest construction grid helps align the exact 1/8-tile snap
    // without asking the managers to revalidate hundreds of unrelated cells.
    const guide=placementGrid(candidate.focus,()=>false);
    for(const pair of guide.lines)line(edges,height,pair.map(p=>unproject(...p)),.0027,GUIDE,.023);
  }
  if(candidate.site&&candidate.kind!=="plot"){
    const door=entranceSegment(candidate.site);
    if(door){
      const {mid:[u,v],out:[x,z]}=door;
      const at=(forward,side)=>[u+x*forward-z*side,v+z*forward+x*side];
      line(edges,height,[at(.20,0),at(.025,0)],.013,ANCHOR,.063);
      line(edges,height,[at(.105,-.064),at(.025,0),at(.105,.064)],.015,ANCHOR,.064);
    }
  }
  if(candidate.kind==="building"&&candidate.site&&candidate.shape){
    buildArchitecture(ghost,candidate.site,height,step);
    // Blueprint is a translucent coloured 3D silhouette; the manager
    // status, not the mesh, is authoritative.
    for(let i=0;i<ghost.colors.length;i+=4){ghost.colors[i]=color[0]/255;ghost.colors[i+1]=color[1]/255;ghost.colors[i+2]=color[2]/255;}
  }
  return {fill,edges,ghost};
}
