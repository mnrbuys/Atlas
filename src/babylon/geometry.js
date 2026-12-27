import { MAP_WIDTH, MAP_HEIGHT, TERRAIN_WIDTH, TERRAIN_TILE_SPAN, TILE_HEIGHT, WOODLAND_BIOMES } from "../config.js";
import { hash, mix } from "../math.js";
import { riverHalfWidth } from "../world/channel-width.js";
import { unproject, PLACEMENT_CELL_SIZE } from "../world/grid.js";
import { fieldCells } from "../systems/field-shape.js";
import { BUILDINGS } from "../systems/BuildingManager.js";
import { toScene, heightAt, sampleAt } from "./terrain-data.js";

const rgba = color => [...color.map(c=>c/255),1];
const inside = (bounds,u,v)=>u>=bounds.u0 && u<bounds.u1 && v>=bounds.v0 && v<bounds.v1;
const center = site => [(site.u0+site.u1)/2,(site.v0+site.v1)/2];

export class Batch {
  positions=[]; indices=[]; colors=[];
  face(points,color) {
    const n=this.positions.length/3;
    for(const p of points) { this.positions.push(...p); this.colors.push(...rgba(color)); }
    for(let i=1;i<points.length-1;i++) this.indices.push(n,n+i,n+i+1);
  }
  box(u,v,y,w,d,h,col,angle=0) {
    const at=(x,z,dy)=>toScene(u+x*Math.cos(angle)-z*Math.sin(angle),v+x*Math.sin(angle)+z*Math.cos(angle),y+dy);
    const a=at(-w/2,-d/2,0),b=at(w/2,-d/2,0),c=at(w/2,d/2,0),e=at(-w/2,d/2,0);
    const A=at(-w/2,-d/2,h),B=at(w/2,-d/2,h),C=at(w/2,d/2,h),E=at(-w/2,d/2,h);
    this.face([a,b,B,A],col);this.face([b,c,C,B],col);this.face([c,e,E,C],col);this.face([e,a,A,E],col);
    this.face([A,B,C,E],col);
  }
  roof(u,v,y,w,d,h,col,angle=0) {
    const at=(x,z,dy)=>toScene(u+x*Math.cos(angle)-z*Math.sin(angle),v+x*Math.sin(angle)+z*Math.cos(angle),y+dy);
    const a=at(-w/2,-d/2,0),b=at(w/2,-d/2,0),c=at(w/2,d/2,0),e=at(-w/2,d/2,0);
    const p=at(0,-d/2,h),q=at(0,d/2,h);
    this.face([a,p,q,e],col);this.face([b,c,q,p],col);this.face([a,b,p],[166,151,119]);this.face([e,q,c],[166,151,119]);
  }
  cone(u,v,y,r,h,col,segments=7) {
    const top=toScene(u,v,y+h);
    for(let i=0;i<segments;i++) {
      const a=i*2*Math.PI/segments,b=(i+1)*2*Math.PI/segments;
      this.face([toScene(u+Math.cos(a)*r,v+Math.sin(a)*r,y),top,toScene(u+Math.cos(b)*r,v+Math.sin(b)*r,y)],col);
    }
  }
}

// Ribbons follow the original channel curves and road centre lines. They
// drape over the DEM; hydraulic beds and bridge deck profiles are later work.
function ribbon(batch, terrain, points, halfWidth, color, offset) {
  for(let i=1;i<points.length;i++) {
    const a=points[i-1],b=points[i],du=b[0]-a[0],dv=b[1]-a[1],dist=Math.hypot(du,dv);
    if(dist<1e-8) continue;
    const steps=Math.max(1,Math.ceil(dist/.28));
    const nx=-dv/dist*halfWidth,ny=du/dist*halfWidth;
    const at=(t,sign)=> {
      const u=mix(a[0],b[0],t)+nx*sign,v=mix(a[1],b[1],t)+ny*sign;
      return toScene(u,v,heightAt(terrain,u,v)+offset);
    };
    for(let j=0;j<steps;j++) batch.face([at(j/steps,-1),at((j+1)/steps,-1),at((j+1)/steps,1),at(j/steps,1)],color);
  }
}
function curvePoints(curve) {
  return Array.from({length:9},(_,i)=>{
    const t=i/8,r=1-t;
    return [0,1].map(k=>r**3*curve[0][k]+3*r*r*t*curve[1][k]+3*r*t*t*curve[2][k]+t**3*curve[3][k]);
  });
}

export function buildRivers(terrain,bounds) {
  const batch=new Batch();
  if(bounds.step>2) return batch;
  const a=Math.ceil(bounds.u0/TERRAIN_TILE_SPAN-.5), b=Math.ceil(bounds.v0/TERRAIN_TILE_SPAN-.5);
  const c=Math.min(TERRAIN_WIDTH,Math.ceil(bounds.u1/TERRAIN_TILE_SPAN-.5));
  const d=Math.min(MAP_HEIGHT/TERRAIN_TILE_SPAN,Math.ceil(bounds.v1/TERRAIN_TILE_SPAN-.5));
  for(let v=Math.max(0,b);v<d;v++) for(let u=Math.max(0,a);u<c;u++) {
    const i=v*TERRAIN_WIDTH+u;
    if(!terrain.channel[i] || terrain.downstream[i]<0 || (terrain.lake[i]&&terrain.lake[terrain.downstream[i]])) continue;
    const curve=terrain.channelCurve(i);
    const half=Math.max(.027,riverHalfWidth(terrain.flow[i])*TERRAIN_TILE_SPAN/TILE_HEIGHT);
    ribbon(batch,terrain,curvePoints(curve),half,[72,125,129],.008);
  }
  return batch;
}

export function buildDetails(terrain,bounds,world) {
  const batch=new Batch();
  if(bounds.step>.5) return batch;
  const {buildings,fields,roadManager}=world;
  for(const site of buildings.buildings) {
    const [u,v]=center(site);
    if(!inside(bounds,u,v)) continue;
    const def=BUILDINGS[site.type], stone=site.type.includes("stone"), y=heightAt(terrain,u,v);
    const w=site.diagonal?site.modelU:site.u1-site.u0,d=site.diagonal?site.modelV:site.v1-site.v0;
    const angle=site.diagonal?-Math.PI/4:0, h=Math.min(w,d)*.48;
    batch.box(u,v,y,w*.85,d*.85,h,stone?[153,154,144]:[201,181,144],angle);
    batch.roof(u,v,y+h,w*.94,d*.94,h*.68,stone?[100,98,88]:[111,82,55],angle);
    if(def?.architecture==="church") batch.box(u,v,y+h*.95,w*.32,d*.27,h*.92,[155,147,129],angle);
  }
  for(const field of fields.fields) {
    const [u,v]=center(field);
    if(!inside(bounds,u,v)) continue;
    for(const [x,z] of fieldCells(field)) {
      const s=PLACEMENT_CELL_SIZE;
      batch.face([[x,z],[x+s,z],[x+s,z+s],[x,z+s]].map(([a,b])=>toScene(a,b,heightAt(terrain,a,b)+.005)),
        field.pastureType?[132,151,92]:[156,132,79]);
    }
  }
  // Assign each segment to the chunk containing its midpoint.
  for(const segment of world.roadSegments) {
    const {a,b,color}=segment;
    if(!inside(bounds,(a[0]+b[0])/2,(a[1]+b[1])/2)) continue;
    ribbon(batch,terrain,[a,b],PLACEMENT_CELL_SIZE*.5,color,.009);
  }
  // Deterministic woodland: 3D silhouettes, generated only in detailed chunks.
  const stride=.45;
  for(let j=Math.ceil(bounds.v0/stride);j*stride<bounds.v1;j++) for(let i=Math.ceil(bounds.u0/stride);i*stride<bounds.u1;i++) {
    const u=(i+hash(i,j,1)*.8)*stride,v=(j+hash(i,j,2)*.8)*stride;
    if(!inside(bounds,u,v) || u<0 || v<0 || u>=MAP_WIDTH || v>=MAP_HEIGHT) continue;
    const id=sampleAt(terrain,u,v);
    if(!WOODLAND_BIOMES.has(terrain.biome[id]) || terrain.channel[id] || hash(i,j,3)<.32) continue;
    if(buildings.buildingAt(u,v)||fields.fieldAt(u,v)||world.nearRoad(u,v)) continue;
    const y=heightAt(terrain,u,v), h=.08+hash(i,j,4)*.09;
    batch.box(u,v,y,.022,.022,h*.65,[102,76,49]);
    batch.cone(u,v,y+h*.3,h*.5,h,[70,106,57]);
    batch.cone(u,v,y+h*.65,h*.36,h*.7,[91,124,65]);
  }
  return batch;
}

export function snapshotRoads(roadManager) {
  const roadSegments=[];
  const buckets = new Map();
  // Cut long segments into smaller pieces so chunk ownership never leaves a
  // long road invisible when its centre happens to lie outside the camera.
  for(const section of roadManager.sections) for(let i=1;i<section.points.length;i++) {
    const a=unproject(...section.points[i-1]), b=unproject(...section.points[i]);
    const steps=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/1.0));
    const color=section.road.surface===1?[157,153,138]:[159,133,96];
    for(let j=0;j<steps;j++) {
      const point=t=>[mix(a[0],b[0],t),mix(a[1],b[1],t)];
      const p=point(j/steps),q=point((j+1)/steps);
      const segment={a:p,b:q,color};
      roadSegments.push(segment);
      const key=(Math.floor((p[0]+q[0])/2))+","+(Math.floor((p[1]+q[1])/2));
      if(!buckets.has(key)) buckets.set(key,[]);
      buckets.get(key).push(segment);
    }
  }
  const nearRoad=(u,v)=>{
    for(let y=Math.floor(v)-1;y<=Math.floor(v)+1;y++) for(let x=Math.floor(u)-1;x<=Math.floor(u)+1;x++) {
      for(const {a,b} of buckets.get(x+","+y)??[]) {
        const dx=b[0]-a[0],dy=b[1]-a[1],len=dx*dx+dy*dy;
        const t=len?Math.max(0,Math.min(1,((u-a[0])*dx+(v-a[1])*dy)/len)):0;
        if(Math.hypot(u-a[0]-t*dx,v-a[1]-t*dy)<.12) return true;
      }
    }
    return false;
  };
  return {roadSegments,nearRoad};
}
