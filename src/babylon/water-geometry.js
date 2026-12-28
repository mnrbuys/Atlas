import { TERRAIN_WIDTH, TERRAIN_HEIGHT, TERRAIN_TILE_SPAN, MAP_WIDTH, MAP_HEIGHT } from "../config.js";
import { clamp, mix, hash, perlin } from "../math.js";
import { project } from "../world/grid.js";
import { heightAt, toScene, RELIEF_PER_METRE, sampleAt } from "./terrain-data.js";

// Visual-only lake levels; use one averaged surveyed level per connected
// standing-water body rather than draping water over land relief.
export function makeLakeLevels(terrain) {
  const levels=new Map(), visited=new Set(), lake=terrain.lake;
  if(!lake)return levels;
  for(let i=0;i<lake.length;i++) {
    if(!lake[i]||visited.has(i))continue;
    const queue=[i];visited.add(i);
    let sum=0;
    for(let j=0;j<queue.length;j++) {
      const k=queue[j],x=k%TERRAIN_WIDTH;
      sum+=terrain.elevation[k];
      for(const n of [x>0?k-1:-1,x<TERRAIN_WIDTH-1?k+1:-1,k-TERRAIN_WIDTH,k+TERRAIN_WIDTH]){
        if(n<0||n>=lake.length||!lake[n]||visited.has(n))continue;
        visited.add(n);queue.push(n);
      }
    }
    const level=sum/queue.length*RELIEF_PER_METRE;
    for(const k of queue)levels.set(k,level);
  }
  return levels;
}

export function makeStandingSampler(terrain,shoreline) {
  const levels=makeLakeLevels(terrain), coast={};
  const wetAt=(u,v)=>{
    if(u<0||v<0||u>MAP_WIDTH||v>MAP_HEIGHT)return {edge:-1,y:0,sea:true};
    const id=sampleAt(terrain,u,v);
    // Most terrain vertices are far from water; avoid expensive noise and
    // shore sampling there, but use Atlas's exact shore classifier near water.
    const deep=(!terrain.land[id]) && (terrain.seaDepth?.[id]??0)>35;
    if(deep)return {edge:-2,y:0,sea:true};
    if(terrain.land[id] && (terrain.coast?.[id]??100)>35 &&
      (terrain.lakeDistance?.[id]??100)>35 && !terrain.pond?.[id])
      return {edge:2,y:heightAt(terrain,u,v),sea:false};
    const [x,y]=project(u,v);
    const seaEdge=shoreline?.sampleWorld(x,y,coast).distance ?? (terrain.land[id]?1:-1);
    const lakeEdge=shoreline?.freshwaterWorld(x,y) ?? (terrain.lake?.[id]?-1:1);
    if(seaEdge<=lakeEdge)return {edge:seaEdge,y:0,sea:true,rock:coast.rock??0,marsh:coast.marsh??0,width:coast.width??.6};
    const sx=Math.floor(u/TERRAIN_TILE_SPAN),sy=Math.floor(v/TERRAIN_TILE_SPAN);
    let level=levels.get(id),best=Infinity;
    if(level===undefined)for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
      const ix=sx+dx,iy=sy+dy;if(ix<0||iy<0||ix>=TERRAIN_WIDTH||iy>=TERRAIN_HEIGHT)continue;
      const n=iy*TERRAIN_WIDTH+ix;
      const distance=Math.hypot((ix+.5)*TERRAIN_TILE_SPAN-u,(iy+.5)*TERRAIN_TILE_SPAN-v);
      if(levels.has(n)&&distance<best){best=distance;level=levels.get(n);}
    }
    return {edge:lakeEdge,y:level??heightAt(terrain,u,v),sea:false};
  };
  // Ground bed is lowered only close to standing water. The source DEM
  // stays intact and is still used by the original game and inspector.
  const ground=(u,v)=>{
    const base=heightAt(terrain,u,v),w=wetAt(u,v);
    if(w.edge<=0)return Math.min(base,w.y-.022-Math.min(.12,-w.edge*.05));
    if(w.edge<.45){
      const rise=clamp(w.edge/.45,0,1);
      const cliff=w.sea?(w.rock??0)*Math.min(1,w.edge/.09)*(1-rise):0;
      return Math.max(w.y+.008,mix(w.y+.008,base,rise+cliff)+cliff*.137);
    }
    return base;
  };
  return {wetAt,ground};
}

function cut(a,b) {
  const t=a.edge/(a.edge-b.edge);
  // Interpolate boundary in the actual terrain triangle, not independent
  // marching squares. A common shared edge yields the same intersection.
  return {u:mix(a.u,b.u,t),v:mix(a.v,b.v,t),y:a.edge<=0?a.y:b.y,edge:0,sea:a.edge<=0?a.sea:b.sea};
}

export function clipWetTriangle(triangle) {
  const out=[];
  for(let i=0;i<3;i++){
    const a=triangle[i],b=triangle[(i+1)%3],inside=a.edge<=0,next=b.edge<=0;
    if(inside)out.push(a);
    if(inside!==next)out.push(cut(a,b));
  }
  return out;
}

export function buildStandingWater(bounds,sampler,batch,shore=null) {
  if(bounds.step>2)return batch;
  const {u0,v0,u1,v1,step}=bounds;
  const nx=Math.ceil((u1-u0)/step),nz=Math.ceil((v1-v0)/step);
  const grid=[];
  for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
    const u=Math.min(u0+i*step,u1),v=Math.min(v0+j*step,v1);
    grid.push({u,v,...sampler.wetAt(u,v)});
  }
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const a=j*(nx+1)+i,b=a+nx+1;
    for(const ids of [[a,a+1,b],[b,a+1,b+1]]) {
      const triangle=ids.map(id=>grid[id]);
      if(shore&&step<=.5&&triangle.some(p=>p.sea&&p.edge>=0&&p.edge<(p.width??.6))){
        const land=clipWetTriangle(triangle.map(p=>({...p,edge:-p.edge})));
        if(land.length>=3){
          const colors=land.map(p=>{
            const t=clamp(-p.edge/.48,0,1);
            const sand=[154+t*53,134+t*48,100+t*34];
            const fade=clamp((-p.edge-.27)/.34,0,1);
            return sand.map((c,i)=>mix(mix(mix(c,[149,141,121][i],p.rock??0),[107,120,71][i],p.marsh??0),[127,139,83][i],fade));
          });
          const first=shore.colors.length;
          shore.face(land.map(p=>toScene(p.u,p.v,sampler.ground(p.u,p.v)+.004)),colors);
          // Blend into the underlying habitat texture before the outermost
          // triangles end. Keep the wet edge opaque to hide the lowered bed.
          land.forEach((p,k)=>{
            const noise=perlin(p.u*3,p.v*3,98);
            const reach=(p.width??.6)*(.87+.21*noise);
            shore.colors[first+4*k+3]=clamp((reach+p.edge)/.29,0,1);
          });
        }
        const p=triangle[0];
        if(ids[0]===a&&p.sea&&p.edge>=0&&p.edge<.19&&p.rock>.36&&hash(p.u*8,p.v*8,19)<.19){
          const seed=hash(p.u*8,p.v*8,81),r=.026+.071*seed;
          shore.canopy(p.u,p.v,sampler.ground(p.u,p.v),r,r*.85,r*(.54+.53*p.rock),[144,138,119],seed*100,7,3);
        }
      }
      const points=clipWetTriangle(triangle);
      if(points.length<3)continue;
      const wet=ids.map(id=>grid[id]).find(p=>p.edge<=0);
      // Flat sea and connected lake surfaces. At the shore, the edge is
      // fixed to the water level of the wet side, avoiding sloped water.
      const y=wet.y+.006;
      // Tint the shore shallower than the interior using the same signed
      // distance at shared vertices; this keeps the transition continuous.
      const shallow=wet.sea?[99,142,136]:[91,132,119];
      const deep=wet.sea?[46,93,107]:[58,105,105];
      const colors=points.map(p=>deep.map((c,k)=>mix(shallow[k],c,clamp(-p.edge/1.5,0,1))));
      batch.uvs??=[];
      for(const p of points)batch.uvs.push(Math.max(0,-p.edge),wet.sea?-4:-3);
      batch.face(points.map(p=>toScene(p.u,p.v,y)),colors);
    }
  }
  return batch;
}
