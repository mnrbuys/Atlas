import { PLACEMENT_CELL_SIZE, gridSideAllowed, project, unproject } from "../world/grid.js";
import { ROAD_SURFACES, roadTravelHours } from "../world/roads.js";
import { roadFootprintCells } from "../render/roads.js";

function shapeRoad(points, rounded) {
  const path = [points[0]];
  const pivots = [];
  for (let i=1;i<points.length-1;i++) {
    const a=points[i-1], b=points[i], c=points[i+1];
    if (!rounded) { path.push(b); pivots.push(b); continue; }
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
  for (const bridge of bridges) for (let cut=bridge.startIndex+1;cut<=bridge.endIndex;cut++) protectedCuts.add(cut);
  const cuts=[0];
  for (const [x,y] of road.pivots) {
    let best=-1, distance=Infinity;
    for (let i=cuts.at(-1)+1;i<segments.length;i++) {
      const [px,py]=segments[i].p;
      const d=(px-x)**2+(py-y)**2;
      if (d>=distance) continue;
      best=i; distance=d;
      if (d<1e-12) break;
    }
    if (best>0 && !protectedCuts.has(best)) cuts.push(best);
  }
  cuts.push(segments.length);
  return cuts.slice(0,-1).flatMap((start,i)=>{
    const end=cuts[i+1], members=segments.slice(start,end);
    if (!members.length) return [];
    const points=[members[0].p];
    for (let j=0;j<members.length;j++) {
      const {q,nx,ny}=members[j], next=members[j+1];
      if (!next || Math.abs(nx-next.nx)+Math.abs(ny-next.ny)>1e-7) points.push(q);
    }
    const section={road,points,segments:members,bridges:bridges.filter(bridge=>bridge.first>=start && bridge.first<end)};
    for (const segment of members) segment.section=section;
    return [section];
  });
}

function cross(a,b,c,d) {
  const r=[b[0]-a[0],b[1]-a[1]], s=[d[0]-c[0],d[1]-c[1]];
  const determinant=r[0]*s[1]-r[1]*s[0];
  if (Math.abs(determinant)<1e-8) return null;
  const q=[c[0]-a[0],c[1]-a[1]];
  const t=(q[0]*s[1]-q[1]*s[0])/determinant;
  const u=(q[0]*r[1]-q[1]*r[0])/determinant;
  if (t<=1e-5 || t>=1-1e-5 || u<0 || u>1) return null;
  return {t,point:[a[0]+t*r[0],a[1]+t*r[1]]};
}

export class RoadManager extends EventTarget {
  placedRoads = [];
  sections = new Set();
  #site = null;

  configure(site) {
    this.#site = site;
    for (const {road,prepared} of site.existing) this.#register(road,prepared);
  }
  #register(road,prepared) { for (const section of splitSections(road,prepared)) this.sections.add(section); }

  // Insert an intersection PI in the new alignment wherever it crosses an existing section.
  #intersections(points) {
    const output=[points[0]], pivots=[];
    for (let i=1;i<points.length;i++) {
      const a=points[i-1],b=points[i], hits=[];
      for (const section of this.sections) {
        for (let j=1;j<section.points.length;j++) {
          const hit=cross(a,b,section.points[j-1],section.points[j]);
          if (hit) hits.push(hit);
        }
      }
      hits.sort((a,b)=>a.t-b.t);
      for (const hit of hits) {
        if (Math.hypot(...hit.point.map((v,k)=>v-output.at(-1)[k]))<.05 ||
          Math.hypot(...hit.point.map((v,k)=>v-b[k]))<.05) continue;
        if (hits.some(other=>other!==hit && other.t<hit.t && Math.abs(other.t-hit.t)<1e-4)) continue;
        output.push(hit.point); pivots.push(hit.point);
      }
      output.push(b);
    }
    return {points:output,pivots};
  }

  plan(points, surface, rounded, grid = false) {
    if (!Object.hasOwn(ROAD_SURFACES,surface)) return {reason:"Choose a road surface."};
    if (!points.every(pair=>pair.length===2 && pair.every(Number.isFinite))) return {reason:"Choose valid road points."};
    const projected=points.map(p=>project(...p));
    if (points.length<2 || new Set(points.map(p=>p.join(","))).size!==points.length)
      return {points:projected,reason:"Choose distinct road points."};
    const centered=n=>Math.abs((n/PLACEMENT_CELL_SIZE)%1-.5)<1e-7;
    if (grid && points.some((p,i)=>p.some(n=>!centered(n)) || (i>0 && !gridSideAllowed(points[i-1],p))))
      return {points:projected,reason:"Grid roads need cell-centred PIs along an axis or at 45°."};
    const shaped=shapeRoad(projected,rounded && !grid);
    const intersections=this.#intersections(shaped.path);
    const path=intersections.points, pivots=[...shaped.pivots,...intersections.pivots];
    pivots.sort((a,b)=>path.findIndex(p=>p===a)-path.findIndex(p=>p===b));
    const blocked=reason=>({points:path,reason});
    const {landAt,waterways,prepare,obstacle}=this.#site;
    const bankDistance = waterways.waterDistance ?? waterways.distance;
    if ([projected[0],projected.at(-1)].some(([x,y])=>!landAt(x,y)||bankDistance(x,y)<2.75))
      return blocked("Road endpoints need dry ground.");
    if (projected.slice(1,-1).some(([x,y])=>!landAt(x,y)||bankDistance(x,y)<7))
      return blocked("Keep PIs on dry ground clear of bridge approaches.");
    const prepared=prepare({points:path,surface});
    const {segments,bridges}=prepared;
    if (grid && segments.some(({p,q})=>!gridSideAllowed(unproject(...p),unproject(...q),1e-7)))
      return blocked("Keep grid-road bridges and their approaches straight along a grid direction.");
    if (bridges.some(({start, end}) => {
      const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
      const steps = Math.max(2, Math.ceil(length / 7));
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const x = start[0] + (end[0] - start[0]) * t, y = start[1] + (end[1] - start[1]) * t;
        if (!landAt(x, y) || waterways.freshwaterDistance?.(x, y) < 0) return true;
      }
      return false;
    })) return blocked("Route around lakes and coastal water.");
    if (bridges.some(({ramps})=>ramps.some(({run})=>run<4))) return blocked("Leave room for bridge ramps on both banks.");
    for (const {p,q,ramp} of segments) {
      const x=(p[0]+q[0])/2,y=(p[1]+q[1])/2;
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

  place(points,surface,rounded,grid=false) {
    const plan=this.plan(points,surface,rounded,grid);
    if (plan.reason) return plan;
    const {prepared,pivots}=plan;
    const road={points:plan.points,pivots,surface,hours:roadTravelHours(plan.points,surface),bridges:prepared.bridges.length,
      // The player's own input, so a saved game can lay the same road again.
      source:{points:points.map(p=>[...p]),rounded:Boolean(rounded),grid:Boolean(grid)}};
    const sections=splitSections(road,prepared);
    if (!sections.length) return {points:plan.points,reason:"No road segments to place."};
    road.sectionList=sections;
    for (const section of sections) this.sections.add(section);
    this.placedRoads.push(road);
    this.dispatchEvent(new CustomEvent("roadplaced",{detail:{road,prepared}}));
    return {...plan,road};
  }
  pick(x,y,radius) { return this.#site.pick(x,y,radius); }
  demolish(section) {
    if (!section || !this.sections.delete(section)) return false;
    if (!Array.from(this.sections).some(other=>other.road===section.road))
      this.placedRoads=this.placedRoads.filter(road=>road!==section.road);
    this.dispatchEvent(new CustomEvent("roaddemolished",{detail:section}));
    return true;
  }
  cellReason(u,v) {
    const half = PLACEMENT_CELL_SIZE / 2;
    return this.startReason([u+half,v+half]);
  }
  startReason([u,v]) {
    const [x,y]=project(u,v);
    const {landAt,waterways,obstacle}=this.#site;
    const bankDistance = waterways.waterDistance ?? waterways.distance;
    if (!landAt(x,y)||bankDistance(x,y)<2.75) return "Road endpoints need dry ground.";
    return obstacle(u-PLACEMENT_CELL_SIZE/2,v-PLACEMENT_CELL_SIZE/2,PLACEMENT_CELL_SIZE);
  }
}
