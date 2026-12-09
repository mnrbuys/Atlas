import { PLACEMENT_CELL_SIZE, project, unproject } from "../world/grid.js";
import { ROAD_SURFACES, roadTravelHours } from "../world/roads.js";
import { roadFootprintCells } from "../render/roads.js";

function shapeRoad(points, rounded) {
  const path = [points[0]];
  const pivots = [];
  for (let i=1;i<points.length-1;i++) {
    const a=points[i-1], b=points[i], c=points[i+1];
    if (!rounded) {
      path.push(b);
      pivots.push(b);
      continue;
    }
    const incoming=Math.hypot(a[0]-b[0],a[1]-b[1]);
    const outgoing=Math.hypot(c[0]-b[0],c[1]-b[1]);
    const trim=Math.min(22,incoming*.38,outgoing*.38);
    const begin=b.map((v,j)=>v+(a[j]-v)*trim/incoming);
    const end=b.map((v,j)=>v+(c[j]-v)*trim/outgoing);
    const steps=Math.max(4,2*Math.ceil(trim/2));
    for (let step=0;step<=steps;step++) {
      const t=step/steps, r=1-t;
      const point=b.map((v,j)=>begin[j]*r*r+2*v*r*t+end[j]*t*t);
      path.push(point);
      if (step===steps/2) pivots.push(point);
    }
  }
  path.push(points.at(-1));
  return {path,pivots};
}

function splitSections(road, prepared) {
  const {segments,bridges}=prepared;
  const protectedCuts=new Set();
  for (const bridge of bridges) {
    for (let cut=bridge.startIndex+1;cut<=bridge.endIndex;cut++) protectedCuts.add(cut);
  }
  const cuts=[0];
  for (const [x,y] of road.pivots) {
    let best=-1, distance=Infinity;
    for (let i=cuts.at(-1)+1;i<segments.length;i++) {
      const [px,py]=segments[i].p;
      const d=(px-x)**2+(py-y)**2;
      if (d>=distance) continue;
      best=i;
      distance=d;
      if (d<1e-12) break;
    }
    if (best>0 && !protectedCuts.has(best)) cuts.push(best);
  }
  cuts.push(segments.length);
  return cuts.slice(0,-1).flatMap((start,i)=>{
    const end=cuts[i+1];
    const members=segments.slice(start,end);
    if (!members.length) return [];
    const points=[members[0].p];
    for (let j=0;j<members.length;j++) {
      const {q,nx,ny}=members[j];
      const next=members[j+1];
      if (!next || Math.abs(nx-next.nx)+Math.abs(ny-next.ny)>1e-7) points.push(q);
    }
    const section={road,points,segments:members,bridges:bridges.filter(bridge=>bridge.first>=start && bridge.first<end)};
    for (const segment of members) segment.section=section;
    return [section];
  });
}

export class RoadManager extends EventTarget {
  placedRoads = [];
  sections = new Set();
  #site = null;

  configure(site) {
    this.#site = site;
    for (const {road,prepared} of site.existing) this.#register(road,prepared);
  }

  #register(road, prepared) {
    for (const section of splitSections(road,prepared)) this.sections.add(section);
  }

  plan(points, surface, rounded, grid = false) {
    if (!Object.hasOwn(ROAD_SURFACES,surface)) return {reason:"Choose a road surface."};
    if (!points.every(pair=>pair.length===2 && pair.every(Number.isFinite))) {
      return {reason:"Choose valid road points."};
    }
    const projected=points.map(p=>project(...p));
    if (points.length<2 || new Set(points.map(p=>p.join(","))).size!==points.length) {
      return {points:projected,reason:"Choose distinct road points."};
    }
    const axisAligned=(a,b)=>a[0]===b[0] || a[1]===b[1];
    if (grid && points.some((p,i)=>p.some(n=>!Number.isInteger(n/PLACEMENT_CELL_SIZE))
      || (i>0 && !axisAligned(points[i-1],p)))) {
      return {points:projected,reason:"Grid roads need aligned PIs. Undo freeform points or switch modes."};
    }
    const {path,pivots}=shapeRoad(projected,rounded && !grid);
    const blocked = reason => ({points:path,reason});
    const {landAt,waterways,prepare,obstacle}=this.#site;
    if ([projected[0],projected.at(-1)].some(([x,y]) => !landAt(x,y) || waterways.distance(x,y)<2.75)) {
      return blocked("Road endpoints need dry ground.");
    }
    if (projected.slice(1,-1).some(([x,y])=>!landAt(x,y) || waterways.distance(x,y)<7)) {
      return blocked("Keep PIs on dry ground clear of bridge approaches.");
    }
    const prepared=prepare({points:path,surface});
    const {segments,bridges}=prepared;
    if (grid && segments.some(({p,q})=>{
      const a=unproject(...p), b=unproject(...q);
      return Math.min(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]))>1e-7;
    })) return blocked("Keep grid-road bridges and their approaches on one axis.");
    if (bridges.some(({ramps})=>ramps.some(({run})=>run<4))) {
      return blocked("Leave room for bridge ramps on both banks.");
    }
    for (const {p,q,ramp} of segments) {
      const x=(p[0]+q[0])/2, y=(p[1]+q[1])/2;
      if (![p,q,[x,y]].every(([sx,sy])=>landAt(sx,sy))) return blocked("Roads cannot cross open water.");
      if (!ramp && waterways.distance(x,y)<0) return blocked("Choose a crossing with room for a bridge.");
    }
    const cells=[];
    for (const cell of roadFootprintCells(segments)) {
      const reason=obstacle(cell.u,cell.v,cell.size);
      if (reason) return blocked(reason);
      cells.push(cell);
    }
    return {reason:"",surface,points:prepared.points,pivots,prepared,cells};
  }

  place(points, surface, rounded, grid = false) {
    const plan=this.plan(points,surface,rounded,grid);
    if (plan.reason) return plan;
    const {prepared,pivots}=plan;
    const road={points:plan.points,pivots,surface,hours:roadTravelHours(plan.points,surface),bridges:prepared.bridges.length};
    const sections=splitSections(road,prepared);
    if (sections.length!==points.length-1) {
      return {points:plan.points,reason:"Move PIs apart and keep them clear of bridge ramps."};
    }
    for (const section of sections) this.sections.add(section);
    this.placedRoads.push(road);
    this.dispatchEvent(new CustomEvent("roadplaced",{detail:{road,prepared}}));
    return {...plan,road};
  }

  pick(x,y,radius) { return this.#site.pick(x,y,radius); }

  demolish(section) {
    if (!section || !this.sections.delete(section)) return false;
    if (!Array.from(this.sections).some(other=>other.road===section.road)) {
      this.placedRoads=this.placedRoads.filter(road=>road!==section.road);
    }
    this.dispatchEvent(new CustomEvent("roaddemolished",{detail:section}));
    return true;
  }

  startReason([u,v]) {
    const [x,y]=project(u,v);
    const {landAt,waterways,obstacle}=this.#site;
    if (!landAt(x,y) || waterways.distance(x,y)<2.75) return "Road endpoints need dry ground.";
    return obstacle(u,v,PLACEMENT_CELL_SIZE);
  }
}
