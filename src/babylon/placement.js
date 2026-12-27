// Renderer-independent adapters to the original placement managers.
// Candidates are disposable UI data; only commitPlacement changes the model.
import { BUILDINGS, buildingFootprint, buildingCells } from "../systems/BuildingManager.js";
import { GARDEN } from "../systems/Gardens.js";
import { PASTURE_TYPES } from "../systems/FieldManager.js";
import { fieldCells, fieldPoly, shapeFromPoly, constrain, joinPath } from "../systems/field-shape.js";
import { PLACEMENT_CELL_SIZE as CELL, snapPlacementCell, snapPlacementCenter, snapGridRun, unproject } from "../world/grid.js";
import { Road } from "../world/roads.js";

export const MAX_PLACEMENT_STEP=.5;
const same=(a,b)=>a&&b&&a[0]===b[0]&&a[1]===b[1];
export function orientation(heading) {
  heading=((heading%8)+8)%8;
  return {rotation:heading&1?((heading+1)>>1)&3:heading>>1,diagonal:Boolean(heading&1)};
}
export function buildingCandidate(manager,type,point,heading=0,appearance=null) {
  if(!point||!BUILDINGS[type])return null;
  const {rotation,diagonal}=orientation(heading);
  const size=buildingFootprint(type,0,0,rotation,diagonal);
  const u=snapPlacementCell(point[0]-size.u1/2+CELL/2);
  const v=snapPlacementCell(point[1]-size.v1/2+CELL/2);
  const result=manager.validate(type,u,v,rotation,diagonal);
  const site={...result.rect,type,rotation,diagonal,waterEdge:result.waterEdge,...appearance};
  return {kind:"building",type,u,v,rotation,diagonal,appearance,site,...result,shape:result.rect,
    cells:result.rect?buildingCells(result.rect):[],points:result.rect?fieldPoly(result.rect):[]};
}

export function roadPoint(point,points,grid) {
  if(!point)return null;
  if(!grid)return point;
  return points.length?snapGridRun(points.at(-1),point):point.map(snapPlacementCenter);
}
export function roadCandidate(manager,points,{surface=Road.GRAVEL,grid=true,rounded=false}={}) {
  if(!points.length)return null;
  const startReason=manager.startReason(points[0]);
  if(points.length===1)return {kind:"road",reason:startReason||"Choose a second road point.",points,ready:false,incomplete:!startReason};
  // A local interactive route, not the regional road generator. Keep long
  // routes responsive when multiple points are added while panning.
  let length=0;
  for(let i=1;i<points.length;i++)length+=Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]);
  if(length>64||points.length>64)return {kind:"road",points,reason:"Build longer roads in sections of up to 64 tiles / points."};
  const opts={surface,grid,rounded:!grid&&rounded};
  const plan=manager.plan(points,surface,opts.rounded,grid);
  return {kind:"road",reason:plan.reason,source:points.map(p=>[...p]),options:opts,plan,
    points:plan.points?.map(p=>unproject(...p))??points,ready:!plan.reason,
    cells:plan.cells?.map(({u,v,size})=>[u,v,size])??[]};
}
export const fieldPoint=point=>point?.map(x=>Math.round(x/CELL)*CELL)??null;
export function nextFieldPoint(point,vertices,mode) {
  const p=fieldPoint(point);
  if(!p||mode==="rectangle"||!vertices.length)return p;
  if(vertices.length>=3&&same(p,vertices[0]))return p;
  return constrain(vertices.at(-1),p);
}
export function plotCandidate(manager,vertices,mode="rectangle",pastureType=null,context={}) {
  if(!vertices.length)return null;
  let poly;
  if(mode==="rectangle"&&vertices.length>=2){
    const [a,b]=vertices;
    const x0=Math.min(a[0],b[0]),x1=Math.max(a[0],b[0]),y0=Math.min(a[1],b[1]),y1=Math.max(a[1],b[1]);
    poly=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
  }else if(mode==="polygon"&&vertices.length>=3){
    const ring=vertices.map(p=>[...p]);
    if(same(ring[0],ring.at(-1)))ring.pop();
    poly=[...ring,...joinPath(ring.at(-1),ring[0])];
  }
  if(!poly)return {kind:"plot",reason:mode==="rectangle"?"Choose the opposite corner.":"Mark at least three corners.",points:vertices,ready:false,incomplete:true};
  const shape=shapeFromPoly(poly);
  const reason=manager.validate(shape,pastureType,context.editing??null,undefined,context.house??null);
  const manageable=shape.u1-shape.u0<=10&&shape.v1-shape.v0<=10;
  return {kind:"plot",reason,shape,pastureType,...context,points:fieldPoly(shape),closed:true,ready:!reason,
    cells:manageable?fieldCells(shape):[]};
}
export function commitPlacement(world,candidate) {
  if(!candidate||candidate.reason)return {reason:candidate?.reason||"Choose a site first."};
  if(candidate.kind==="building"){
    const {type,u,v,rotation,diagonal,appearance}=candidate;
    const check=world.buildings.validate(type,u,v,rotation,diagonal);
    if(check.reason)return {reason:check.reason};
    const site=world.buildings.place(type,u,v,rotation,appearance,diagonal);
    return site?{kind:"building",site,reason:""}:{reason:"The site is no longer available."};
  }
  if(candidate.kind==="plot"){
    const {shape,pastureType}=candidate;
    if(!shape||(pastureType!==null&&pastureType!==GARDEN&&!Object.hasOwn(PASTURE_TYPES,pastureType)))return {reason:"Choose a valid plot and type."};
    const reason=world.fields.validate(shape,pastureType,candidate.editing??null,undefined,candidate.house??null);
    if(reason)return {reason};
    const site=candidate.editing?(world.fields.amend(candidate.editing,shape)?candidate.editing:null):world.fields.create(shape,pastureType,undefined,candidate.house??null);
    return site?{kind:"plot",site,reason:""}:{reason:"The plot is no longer available."};
  }
  if(candidate.kind==="road"&&candidate.source?.length>=2){
    const {surface,rounded,grid}=candidate.options;
    const result=world.roadManager.place(candidate.source,surface,rounded,grid);
    return result.reason?{reason:result.reason}:{kind:"road",site:result.road,reason:""};
  }
  return {reason:"Complete the placement first."};
}
export function undoPlacement(world,entry) {
  if(!entry)return false;
  const {kind,site}=entry;
  // Only objects returned by this session's commits enter the undo stack.
  // Never select or remove a generated NPC building, plot or historic road.
  if(kind==="building"&&world.buildings.buildings.includes(site)){world.buildings.demolish(site);return true;}
  if(kind==="plot"&&world.fields.fields.includes(site)){world.fields.demolish(site);return true;}
  if(kind==="road"){
    let removed=false;
    for(const section of site.sectionList??[])removed=world.roadManager.demolish(section)||removed;
    return removed;
  }
  return false;
}
export function boundsForPoints(points) {
  if(!points?.length)return null;
  let u0=Infinity,v0=Infinity,u1=-Infinity,v1=-Infinity;
  for(const [u,v] of points){u0=Math.min(u0,u);v0=Math.min(v0,v);u1=Math.max(u1,u);v1=Math.max(v1,v);}
  return {u0,v0,u1,v1};
}
export function affectedChunk(chunk,bounds,padding=1.5) {
  return !bounds||(chunk.u1+padding>=bounds.u0&&chunk.u0-padding<=bounds.u1&&chunk.v1+padding>=bounds.v0&&chunk.v0-padding<=bounds.v1);
}
