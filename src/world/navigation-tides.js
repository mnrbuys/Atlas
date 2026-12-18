import { TERRAIN_WIDTH as W } from "../config.js";
import { geoToTerrain } from "./britain.js";
import { projectTerrain } from "./grid.js";

// Where a tidal channel becomes sea in the land mask, follow connected
// water to a seaward chart position. The approach cannot qualify a river
// or count towards its minimum length. Distances in the picker are inland.
const approaches = [
  ["Humber", .11, 53.575, "River Trent", "Ouse (Yorkshire)"],
  ["Thames estuary", .70, 51.498, "River Thames"],
  ["Severn estuary", -2.67, 51.607, "River Severn"],
  ["Firth of Tay", -3.11, 56.408, "River Tay", "River Earn"],
  ["Firth of Clyde", -4.69, 55.96, "River Clyde"],
  ["Firth of Forth", -3.62, 56.04, "River Forth"],
  ["Mersey estuary", -3.00, 53.415, "River Mersey"],
];

// Work back from the seaward end so converging routes share a fairway.
// seaDepth measures distance from land in tenths of a cell, not metres.
// Penalise the banks and match the Thames survey’s eight-neighbour water mask.
// Prefer open water to touching corners where either route exists.
export function tidalPaths({land,seaDepth}, goal, outlets) {
  const cells=[goal,...outlets];
  if(cells.some(i=>land[i]!==0))return new Map();
  const xs=cells.map(i=>i%W), ys=cells.map(i=>Math.floor(i/W));
  const left=Math.max(0,Math.min(...xs)-24), right=Math.min(W-1,Math.max(...xs)+24);
  const top=Math.max(0,Math.min(...ys)-24), bottom=Math.min(land.length/W-1,Math.max(...ys)+24);
  const cost=new Map([[goal,0]]), next=new Map(), queue=[goal], pending=new Set(queue);
  for(const i of queue){
    pending.delete(i);
    const x=i%W,y=Math.floor(i/W);
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
      if(x+dx<left || x+dx>right || y+dy<top || y+dy>bottom)continue;
      const j=i+dx+dy*W;
      if(i===j || land[j])continue;
      const corner=land[i+dx] && land[i+dy*W] ? 30 : 0;
      const score=cost.get(i)+corner+(dx && dy?1.414:1)*(1+30/(seaDepth?.[j]||10));
      if(score>=(cost.get(j)??Infinity))continue;
      cost.set(j,score);
      next.set(j,i);
      if(!pending.has(j)){ queue.push(j); pending.add(j); }
    }
  }
  return next;
}

export function addTidalApproaches(terrain,routes) {
  for(const [estuary,lon,lat,...names] of approaches){
    const rivers=routes.filter(r=>names.includes(r.name) && !r.reaches[0].below);
    if(!rivers.length)continue;
    const [x,y]=geoToTerrain(lon,lat).map(Math.floor);
    const outlets=rivers.map(r=>terrain.downstream[r.reaches[0].i]);
    const next=tidalPaths(terrain,x+y*W,outlets);
    for(const [index,route] of rivers.entries()){
      const outlet=outlets[index];
      if(!next.has(outlet))continue;
      const {width,depth,tier,points}=route.reaches[0];
      const path=[points.at(-1)];
      for(let i=outlet;i!==undefined;i=next.get(i)){
        const [x,y]=projectTerrain(i%W+.5,Math.floor(i/W)+.5);
        path.push({x,y});
      }
      route.approach={estuary,width,depth,tier,points:path};
    }
  }
}
