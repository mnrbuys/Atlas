import { pastureGates } from "../render/pasture-art.js";
import { fieldHasCell } from "./field-shape.js";
import { fieldFences } from "./FieldFences.js";
import { mix } from "../math.js";
import { entranceSegment } from "./BuildingManager.js";
import { HARBOUR_TYPES, isHarbourStructure } from "./harbour.js";
import { PLACEMENT_CELLS_PER_TILE as GRID, project, unproject } from "../world/grid.js";
import { pointInGarden, touchesGardenFence } from "../render/garden-route-validation.js";
import { bridgeWalking } from "./bridge-walking.js";

export const WALK_SPEED = 4;
export function walkPath(path,distance,budget,speedAt){
  const end=path.length-1;
  while(budget>0&&distance<end){const cell=Math.round(distance),next=Math.min(end,cell+.5),speed=speedAt?.(path[cell])??1,cost=(next-distance)/speed;
    if(budget<cost)return {distance:distance+budget*speed,remaining:0};budget-=cost;distance=next;}
  return {distance,remaining:budget};
}
export function travel(task,days,speedAt){
  const {distance,remaining}=walkPath(task.path,task.travel,days*WALK_SPEED,speedAt);
  task.travel=distance;const i=Math.floor(task.travel),a=task.path[i],b=task.path[i+1]??a;
  task.position=a.map((x,j)=>mix(x,b[j],task.travel-i));task.left=b[0]<a[0];return days-remaining/WALK_SPEED;
}
const outdoor=new Set(["market-stall","cow-pasture","horse-pasture","sheep-pasture","fish-pond","surface-mine",...HARBOUR_TYPES]);
export const hasInterior=site=>!!site?.type&&!outdoor.has(site.type);
const deck=site=>!!site&&!site.construction&&isHarbourStructure(site.type);
const world=(a,b)=>project((a+.5)/GRID,(b+.5)/GRID);
const id=(a,b)=>a*65536+b;
const steps=[[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,1],[-1,-1],[1,-1]];

// A centreline link represents a continuous bridge surface, so it need
// not have walkable ground in the two cells beside a diagonal step.
export function route(start,end,cost,edgeAllowed=null,bridgeLink=null){
  const open=[],best=new Map(),[x,y]=end;
  function offer(a,b,g,prev){const key=id(a,b);if((best.get(key)??Infinity)<=g)return;best.set(key,g);
    const f=g+Math.hypot(x-a,y-b);let lo=0,hi=open.length;
    while(lo<hi){const mid=(lo+hi)>>1;if(open[mid].f>f)lo=mid+1;else hi=mid;}
    open.splice(lo,0,{a,b,g,f,prev});}
  offer(...start,0,null);
  while(open.length&&best.size<6000){const node=open.pop(),{a,b,g}=node;
    if(a===x&&b===y){const points=[];for(let n=node;n;n=n.prev)points.push(world(n.a,n.b));return points.reverse();}
    if(g>best.get(id(a,b)))continue;
    for(const [da,db] of steps){const u=a+da,v=b+db,weight=cost(u,v);
      if(!weight||(edgeAllowed&&!edgeAllowed(a,b,u,v)))continue;
      if(da&&db&&!bridgeLink?.(a,b,u,v)&&(!cost(u,b)||!cost(a,v)))continue;
      offer(u,v,g+weight*Math.hypot(da,db),node);}
  }
  return [];
}
export function makeFootpaths(buildings,roadManager,roads,water,landAt){
  const bankDistance=water.waterDistance??water.distance;
  const costs=new Map(),routes=new Map(),doors=new Map(),fieldRoutes=new Map(),speeds=new Map();
  let bridgeIndex, fenceIndex;
  const fields=buildings.fieldManager;
  const throughGate=(...step)=>(fenceIndex??=fieldFences(fields?.fields??[],findPath.gatesFor))(...step);
  fields?.addEventListener?.("footprintchange",clear);
  const bridges=()=>bridgeIndex??=bridgeWalking(roadManager.sections);
  function clear(){fenceIndex=bridgeIndex=undefined;speeds.clear();costs.clear();routes.clear();doors.clear();fieldRoutes.clear();findPath.revision++;}
  buildings.addEventListener("footprintchange",clear);
  buildings.addEventListener("completed",({detail})=>{if(isHarbourStructure(detail?.type))clear();});
  roadManager.addEventListener("roadplaced",clear);roadManager.addEventListener("roaddemolished",clear);
  function speed(a,b){const key=id(a,b);if(!speeds.has(key))speeds.set(key,roads.walkingSpeed?.(...world(a,b))??1);return speeds.get(key);}
  function cost(a,b){const key=id(a,b);if(!costs.has(key)){
    const [x,y]=world(a,b),site=buildings.buildingAt((a+.5)/GRID,(b+.5)/GRID);
    const blocked=deck(site)?false:site||((!landAt(x,y)||bankDistance(x,y)<.4)&&!bridges().has(a,b));
    costs.set(key,blocked?0:1.5/speed(a,b));}
    return costs.get(key);
  }
  function search(a,b,weight=cost,edge=null){
    const bridge=bridges();
    return route(a,b,weight,(x,y,u,v)=>bridge.allows(x,y,u,v)&&throughGate(x,y,u,v)&&(!edge||edge(x,y,u,v)),bridge.linked);
  }
  // The short doorstep segment is appended outside the route search.
  // Never let it drop a worker straight into an adjoining fenced plot.
  const fenced=(x,y)=>fields?.fields?.some(f=>f.pastureType!=="garden" && fieldHasCell(f,x/GRID,y/GRID));
  function door(site){if(!doors.has(site)){
    const {mid,out}=entranceSegment(site),[a,b]=mid.map((v,i)=>Math.floor(v*GRID+out[i]*.75));
    doors.set(site,[[a,b],...steps.map(([i,j])=>[a+i,b+j])].find(point=>cost(...point)&&!bridges().has(...point)&&!fenced(...point)));}
    return doors.get(site);
  }
  function visit(from,to,a,b){const path=search(a,b);if(!path.length||from===to)return path;
    if(hasInterior(from))path.unshift(project(...entranceSegment(from).mid));
    if(hasInterior(to))path.push(project(...entranceSegment(to).mid));return path;
  }
  const endpoint=site=>Array.isArray(site)?site.map(x=>Math.floor(x*GRID)):door(site);
  function findPath(from,to){
    if(Array.isArray(from)||Array.isArray(to)){
      const a=endpoint(from),b=endpoint(to);if(!a||!b||!cost(...b))return [];
      const key=(from.id??"cell"+id(...a))+"/"+(to.id??"cell"+id(...b));
      if(!fieldRoutes.has(key)){if(fieldRoutes.size>=128)fieldRoutes.delete(fieldRoutes.keys().next().value);
        fieldRoutes.set(key,visit(from,to,a,b));}return fieldRoutes.get(key);
    }
    const key=from.id+"/"+to.id;
    if(!routes.has(key)){const a=door(from),b=door(to),path=a&&b?visit(from,to,a,b):[];
      routes.set(key,path);routes.set(to.id+"/"+from.id,[...path].reverse());}
    return routes.get(key);
  }
  findPath.gatesFor=field=>pastureGates(field,undefined,({a,b,out},t)=>{
    const [u,v]=a.map((p,i)=>Math.floor((p+(b[i]-p)*t)*GRID+out[i]*.72));
    return cost(u,v) && !fields.fields.some(other=>other!==field && fieldHasCell(other,u/GRID,v/GRID));
  });
  findPath.gardenLeg=(from,to,polygon,inside)=>{
    const a=endpoint(from),b=endpoint(to);
    if(!a||!b||!cost(...b))return [];
    const point=(x,y)=>[(x+.5)/GRID,(y+.5)/GRID];
    const allowed=(x,y)=>pointInGarden(polygon,point(x,y))===inside;
    if(!allowed(...a)||!allowed(...b))return [];
    const restricted=(x,y)=>allowed(x,y)?cost(x,y):0;
    const edge=(a,b,x,y)=>!touchesGardenFence(point(a,b),point(x,y),polygon);
    const path=search(a,b,restricted,edge);
    if(!path.length)return [];
    if(hasInterior(from))path.unshift(project(...entranceSegment(from).mid));
    if(hasInterior(to))path.push(project(...entranceSegment(to).mid));
    return path;
  };
  findPath.speedAt=point=>speed(...endpoint(unproject(...point)));
  findPath.bridgeDisplay=(x,y)=>bridges().display(x,y);
  findPath.revision=0;
  findPath.repair=(path,distance,from,to)=>{
    const last=path.length-1-Number(hasInterior(to)),start=Math.max(Math.ceil(distance),Number(hasInterior(from)));
    if(start>last)return path;
    const cell=i=>endpoint(unproject(...path[i])),origin=cell(start),bridge=bridges();
    let [x,y]=cell(Math.max(Number(hasInterior(from)),Math.floor(distance)));
    for(let i=start;i<=last;i++){
      const [a,b]=cell(i);
      const blockedDoor=i===last && hasInterior(to) && fenced(a,b);
      if(blockedDoor||!cost(a,b)||!bridge.allows(x,y,a,b)||!throughGate(x,y,a,b)||(x!==a&&y!==b&&!bridge.linked(x,y,a,b)&&(!cost(x,b)||!cost(a,y)))){
        const end=endpoint(to);if(!end)return null;
        const cover=buildings.buildingAt(...unproject(...path[start]));
        const weight=cover?(u,v)=>buildings.buildingAt((u+.5)/GRID,(v+.5)/GRID)===cover?3:cost(u,v):cost;
        // If the current segment became invalid, detour from its near end.
        const restart=i===start&&start>Math.floor(distance)&&start>Number(hasInterior(from))?start-1:start;
        const detour=search(restart===start?origin:cell(restart),end,weight);if(!detour.length)return null;
        if(hasInterior(to))detour.push(path.at(-1));return path.slice(0,restart).concat(detour);
      }
      x=a;y=b;
    }
    return path;
  };
  return findPath;
}
