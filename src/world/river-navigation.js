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
  {name:"Minor", width:12, depth:1.2, colour:"#66e7f0", craft:"Shallow-draught boats"},
  {name:"Navigable", width:20, depth:1.5, colour:"#1785ed", craft:"Merchant boats"},
  {name:"Major", width:40, depth:2.5, colour:"#183e99", craft:"Large barges"},
];

export function navigationClass(width,depth,grade) {
  if (!(grade<=1)) return 0;
  for(let i=3;i>0;i--) if(width>=classes[i].width && depth>=classes[i].depth) return i;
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

// Use a low envelope of the valley floor so individual high bank pixels
// don't masquerade as rapids. Compare over ten km, or to the mouth for
// shorter channels. A sustained 6 m step in one km also blocks traffic.
function grade(reach) {
  let lower=reach, km=0, rapid=false;
  while(lower.below && km<10){
    km+=lower.km;
    lower=lower.below;
    if(km<=1 && reach.bed-lower.bed>=6) rapid=true;
  }
  return rapid ? Infinity : Math.max(0,reach.bed-lower.bed)/Math.max(5,km);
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
  const nodes=new Map(), mouths=[];
  for(let i=0;i<channel.length;i++){
    if(!land[i] || (!channel[i] && !lake[i]) || flow[i]<RIVER_FLOW) continue;
    const {width,depth}=dimensions(flow[i]);
    if(!navigationClass(width,depth,0)) continue;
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
  // Flood inland from actual outlets. Disconnected components, cycles and
  // every reach above a failed check stay out of the navigable network.
  const queue=[...mouths];
  for(const node of queue){
    node.bed=node.height;
    for(let p=node,km=0;p.below && km<2;p=p.below){
      km+=p.km;
      node.bed=Math.min(node.bed,p.below.height);
    }
    // The surveyed Bristol tidal guides have a monotone routing bed.
    // Keep their DEM heights in the envelope to avoid a false step upstream.
    node.grade=terrain.riverGuides?.has(node.i)?0:grade(node);
    node.tier=Math.min(node.below?.tier??3,navigationClass(node.width,node.depth,node.grade));
    if(node.grade===Infinity){
      // The low envelope delays the detection of a sustained step. Trim
      // the plateau back to its foot so the line cannot climb the drop.
      for(let p=node.below;p && !terrain.riverGuides?.has(p.i) && p.height>=node.bed;p=p.below) p.tier=0;
    }
    if(!node.tier) continue;
    queue.push(...node.above);
  }
  // Longest usable arm determines whether a branch can sustain a full
  // five-kilometre trip of its own, excluding its parent's mileage.
  for(const node of queue.reverse()){
    if(!node.tier) continue;
    node.above=node.above.filter(p=>p.tier).sort((a,b)=>flow[b.i]-flow[a.i]);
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
    routes.push({name,km,reaches,limit:reaches.at(-1).points[0]});
  }
  nameRoutes(routes);
  addTidalApproaches(terrain,routes);
  return routes;
}
