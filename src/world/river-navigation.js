import { nameRoutes, nearestChannel } from "./navigation-names.js";
import { addTidalApproaches } from "./navigation-tides.js";
import { MAP_SCALE, TERRAIN_WIDTH, TERRAIN_TILE_SPAN } from "../config.js";
import { project, unproject } from "./grid.js";
import { NAVIGABLE_FLOW, RIVER_FLOW } from "./drainage.js";

// Atlas uses an approximately equidistant grid at 55° N (see britain.js).
// Distances follow the river in map coordinates, never screen pixels.
const KM = 111.2 / (83.95690458 * MAP_SCALE);
export const classes = [
  null,
  {name:"Minor", width:12, depth:1.2, maxGrade:1, colour:"#66e7f0", craft:"Shallow-draught boats"},
  {name:"Navigable", width:20, depth:1.5, maxGrade:.8, colour:"#1785ed", craft:"Merchant boats"},
  {name:"Major", width:40, depth:2.5, maxGrade:.65, colour:"#183e99", craft:"Large barges"},
];

// A downstream bottleneck limits the largest boat that can get here.
// Test every smaller vessel, including on side branches and steeper reaches.
export function navigationClass(width, depth, grade, downstreamTier = 3) {
  for (let tier = downstreamTier; tier > 0; tier--) {
    const boat = classes[tier];
    if (width >= boat.width && depth >= boat.depth && grade <= boat.maxGrade) return tier;
  }
  return 0;
}

// The visual ribbon is exaggerated for visibility. Use hydraulic geometry
// scaled to the game's merchant-boat runoff threshold instead of pixel width.
export function dimensions(flow) {
  const ratio=flow/NAVIGABLE_FLOW;
  return {width:20*Math.sqrt(ratio),depth:1.5*ratio**.32};
}

function length(points) {
  let km=0;
  for(let i=1;i<points.length;i++){
    const a=points[i-1], b=points[i];
    km+=KM*Math.hypot(...unproject(b.x-a.x,b.y-a.y));
  }
  return km;
}

function lakePoint(i) {
  const [x,y]=project((i%TERRAIN_WIDTH+.5)*TERRAIN_TILE_SPAN,(Math.floor(i/TERRAIN_WIDTH)+.5)*TERRAIN_TILE_SPAN);
  return {x,y};
}

// Use the valley floor over the last kilometre to suppress bank pixels.
// Require two kilometres of high ground to confirm a sudden step. Mark the
// foot before classifying any routes so a later branch cannot undo a stop.
function profile(node, guides) {
  node.floor = node.bed = node.height;
  let lower = node, km = 0;
  while (lower.below && km < 10) {
    const previousKm = km;
    km += lower.km;
    lower = lower.below;
    if (km <= 1) node.floor = Math.min(node.floor, lower.height);
    if (previousKm < 2) node.bed = Math.min(node.bed, lower.height);
  }
  // Mapped Bristol tidal courses already have a monotone routing bed.
  node.tidal = guides?.has(node.i);
  node.slope = node.tidal ? 0 : Math.max(0, node.floor - lower.floor) / Math.max(5, km);
  if (node.tidal) return;
  for (let p = node, distance = 0; p.below; p = p.below) {
    distance += p.km;
    if (distance > 1) break;
    if (node.bed - p.below.bed < 6) continue;
    let foot = node;
    while (foot.below && !foot.below.tidal && foot.below.height >= node.bed) foot = foot.below;
    foot.rapid = true;
    break;
  }
}

// Smooth the slope by channel distance, up to two km either side. Stop
// looking upstream at forks so a steep tributary cannot close the main stem.
function meanSlope(node) {
  if (node.tidal) return 0;
  let total = 0, distance = 0;
  for (const upstream of [true, false]) {
    let remaining = 2;
    let p = upstream ? node : node.below;
    while (p && remaining > 0) {
      const span = Math.min(p.km, remaining);
      total += p.slope * span;
      distance += span;
      remaining -= span;
      if (upstream && p.above.length !== 1) break;
      p = upstream ? p.above[0] : p.below;
    }
  }
  return total / distance;
}

// Approximate pre-improvement limits. Snap to the nearest mapped channel
// within one kilometre. A missing channel must never create a new route.
function historicalLimits(nodes) {
  for(const [place,lon,lat] of [["Trent Bridge, Nottingham",-1.134,52.938],["St Ives",-.076,52.324]]){
    const nearest=nearestChannel(nodes,lon,lat);
    if(nearest)nearest.barrier=place;
  }
}

export function navigationRoutes(terrain,waterways,rivers=[]) {
  const {channel,flow,downstream,land,lake,elevation}=terrain;
  const names=new Map();
  for(const river of rivers)for(const section of river.sections)names.set(section.points,river.name);
  const nodes=new Map(), mouths=[], undersized=new Set();
  for(let i=0;i<channel.length;i++){
    if(!land[i] || (!channel[i] && !lake[i])) continue;
    if(flow[i]<RIVER_FLOW){
      if(channel[i] && channel[downstream[i]]===2)undersized.add(downstream[i]);
      continue;
    }
    const {width,depth}=dimensions(flow[i]);
    if(!navigationClass(width,depth,0)){
      undersized.add(downstream[i]);
      continue;
    }
    const next=downstream[i];
    if(next<0 || next>=land.length)continue;
    let points=waterways.centerline(i);
    if(!points && lake[i] && lake[next]) points=[lakePoint(i),lakePoint(next)];
    if(!points)continue;
    const km=length(points);
    if(!(km>0))continue;
    nodes.set(i,{i,points,width,depth,km,above:[],name:names.get(points),
      height:elevation[i]});
  }
  historicalLimits(nodes);
  for(const node of nodes.values()){
    const next=downstream[node.i];
    if(!land[next]) mouths.push(node);
    else {
      node.below=nodes.get(next);
      if(node.below && !node.below.barrier)node.below.above.push(node);
    }
  }
  // Visit only reaches connected to the sea, downstream before upstream.
  const queue = [...mouths];
  for (const node of queue) {
    profile(node, terrain.riverGuides);
    queue.push(...node.above);
  }
  for (const node of queue) {
    node.grade = meanSlope(node);
    node.tier = node.rapid ? 0 : navigationClass(
      node.width, node.depth, node.grade, node.below?.tier ?? 3
    );
  }
  // Longest usable arm determines whether a branch can sustain a full
  // five-kilometre trip of its own, excluding its parent's mileage.
  for(const node of queue.reverse()){
    if(!node.tier) continue;
    node.above.sort((a,b)=>flow[b.i]-flow[a.i]);
    const next=node.above[0];
    node.above=node.above.filter(p=>p.tier);
    if(!node.above.length) {
      if(node.barrier) node.stop="Historical limit · "+node.barrier;
      else if(next?.rapid) node.stop="Estimated rapids";
      else if(next) node.stop="Gradient exceeds 1 m/km";
      else if(undersized.has(node.i)) node.stop="Channel too shallow or narrow";
      else node.stop="Mapped channel ends";
    }
    node.span=node.km+Math.max(0,...node.above.map(p=>p.span));
  }
  const routes=[], starts=mouths.filter(p=>p.tier && p.span>=5);
  for(const start of starts){
    let node=start, km=0;
    const reaches=[],votes=new Map();
    while(node){
      km+=node.km;
      reaches.push(node);
      if(node.name)votes.set(node.name,(votes.get(node.name)??0)+node.km);
      const eligible=node.above.filter(p=>km+p.span>=5);
      const main=eligible.filter(p=>node.name && p.name===node.name).sort((a,b)=>b.span-a.span)[0] ?? eligible[0];
      for(const arm of node.above)if(arm!==main && arm.span>=5)starts.push(arm);
      node=main;
    }
    const name=[...votes].sort((a,b)=>b[1]-a[1])[0]?.[0];
    routes.push({name,km,reaches,limit:reaches.at(-1).points[0],limits:boatLimits(reaches)});
  }
  nameRoutes(routes);
  addTidalApproaches(terrain,routes);
  return routes;
}

// Distances are cumulative from the mouth or confluence. A class that
// cannot enter the route has no limit, even if the river widens later.
export function boatLimits(reaches) {
  const limits = [];
  let km = 0;
  for (const reach of reaches) {
    km += reach.km;
    for (let tier = 1; tier <= reach.tier; tier++) {
      limits[tier] = {km, point:reach.points[0], reach};
    }
  }
  return limits;
}
