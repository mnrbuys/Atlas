import { TERRAIN_WIDTH, TERRAIN_HEIGHT, TERRAIN_TILE_SPAN, MAP_WIDTH, MAP_HEIGHT } from "../config.js";
import { clamp, mix, perlin, hash, fade } from "../math.js";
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
    const shore=shoreline?.sampleWorld(x,y,coast);
    const seaEdge=shore?.distance ?? (terrain.land[id]?1:-1);
    const lakeEdge=shoreline?.freshwaterWorld(x,y) ?? (terrain.lake?.[id]?-1:1);
    if(seaEdge<=lakeEdge)return {edge:seaEdge,y:0,sea:true,
      rock:shore?.rock??0,marsh:shore?.marsh??0,tide:shore?.tide??0,width:shore?.width??.6};
    const sx=Math.floor(u/TERRAIN_TILE_SPAN),sy=Math.floor(v/TERRAIN_TILE_SPAN);
    let level=levels.get(id),best=Infinity;
    if(level===undefined)for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
      const ix=sx+dx,iy=sy+dy;if(ix<0||iy<0||ix>=TERRAIN_WIDTH||iy>=TERRAIN_HEIGHT)continue;
      const n=iy*TERRAIN_WIDTH+ix;
      if(!levels.has(n))continue;
      const distance=Math.hypot((ix+.5)*TERRAIN_TILE_SPAN-u,(iy+.5)*TERRAIN_TILE_SPAN-v);
      if(distance<best){best=distance;level=levels.get(n);}
    }
    return {edge:lakeEdge,y:level??heightAt(terrain,u,v),sea:false};
  };
  // Ground bed is lowered only close to standing water. The source DEM
  // stays intact and is still used by the original game and inspector.
  const ground=(u,v,w=wetAt(u,v))=>{
    const base=heightAt(terrain,u,v);
    if(w.edge<=0)return Math.min(base,w.y-.022-Math.min(.12,-w.edge*.05));
    if(w.edge<.45){
      const d=clamp(w.edge/.45,0,1);
      const rise=d*d*(3-2*d);
      const cliff=w.sea?(w.rock??0)*Math.min(1,w.edge/.115)*(1-rise):0;
      return Math.max(w.y+.008,mix(w.y+.008,base,rise+cliff)+cliff*(.164+.062*perlin(u*2,v*2,503)));
    }
    return base;
  };
  return {wetAt,ground};
}

function cut(a,b) {
  const t=a.edge/(a.edge-b.edge);
  // Interpolate boundary in the actual terrain triangle, not independent
  // marching squares. A common shared edge yields the same intersection.
  const wet=a.edge<=0?a:b;
  return {u:mix(a.u,b.u,t),v:mix(a.v,b.v,t),y:wet.y,edge:0,sea:wet.sea,
    mouth:mix(a.mouth??0,b.mouth??0,t),width:mix(a.width??.6,b.width??.6,t),rock:mix(a.rock??0,b.rock??0,t),marsh:mix(a.marsh??0,b.marsh??0,t),tide:mix(a.tide??0,b.tide??0,t)};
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

// One water material for all meshes. Rivers use (downstream cycles, lateral
// coordinate - 2); basins use (distance offshore, breaking-wave exposure).
export function waterFace(batch,points,colors,uv,flow=[0,0]) {
  batch.face(points,colors);
  batch.uvs??=[];
  batch.uvs2??=[];
  const perVertex=Array.isArray(flow[0]);
  for(let i=0;i<uv.length;i++){
    // Strength of the channel current or basin shoreline, independent of opacity.
    if(colors[i]?.length===4)batch.colors[batch.colors.length-4*(uv.length-i)+3]=colors[i][3];
    batch.uvs.push(...uv[i]);
    batch.uvs2.push(...(perVertex?flow[i]:flow));
  }
}

// Modulate the existing terrain texture at matching vertices so the wet
// line follows the water without another mesh, z-fighting or picking layer.
function tintBeach(colors,index,p) {
  const {edge,sea,rock=0,marsh=0,width=.44,u,v}=p;
  if(edge<-.16||edge>=width)return;
  const grain=perlin(u*5.2,v*5.2,312);
  const fade=clamp((width-edge)/(.42*width),0,1);
  const wet=clamp(1-Math.abs(edge)/(.14+marsh*.13),0,1);
  const sand=[1.46,1.14,.88],stone=[.92,.83,.81],mud=[.83,.88,.6];
  for(let k=0;k<3;k++){
    const tint=sea?mix(mix(sand[k],stone[k],rock),mud[k],marsh):[1.1,.96,.76][k];
    colors[index*4+k]*=mix(1,tint*(1-.41*wet+grain*.22),fade);
  }
}

export function waterColor({edge,sea,rock=0,marsh=0,tide=0}){
  const shallow=sea?[114,162,146]:[99,137,113];
  const deep=sea?[41,83,100]:[49,95,101];
  const silt=Math.max(marsh,tide*.75);
  return deep.map((c,k)=>{
    const bed=mix(mix(shallow[k],[76,121,127][k],rock),[128,137,97][k],silt);
    return mix(bed,c,clamp(-edge/(sea?1.85:1.25),0,1));
  });
}

// Stacked, tilted facets keep rocky shelves irregular at street zoom.
function ledge(batch,p,y,r,seed){
  const ring=[];
  for(let j=0;j<7;j++){
    const angle=j*Math.PI*2/7+seed*4;
    const reach=r*(.74+hash(j,13,seed*100)*.69);
    ring.push([Math.cos(angle)*reach,Math.sin(angle)*reach*.76]);
  }
  let lower=ring.map(([x,z])=>toScene(p.u+x,p.v+z,y-r*.84));
  const height=r*(.38+.86*seed);
  for(let k=0;k<3;k++){
    const upper=ring.map(([x,z],j)=>{
      const scale=1.09-k*.23+hash(j,k,seed*100)*.16;
      return toScene(p.u+x*scale+r*k*.08,p.v+z*scale,
        y+height*(k*.41-.12)+x*.23+r*.14*hash(j,27,seed*100));
    });
    const color=[[87,85,75],[129,121,105],[157,149,131]][k];
    for(let j=0;j<7;j++){
      const n=(j+1)%7;
      batch.face([lower[j],lower[n],upper[n],upper[j]],color);
    }
    if(k===2)batch.face(upper,color);
    lower=upper;
  }
}

export function buildStandingWater(bounds,sampler,batch,terrainColors=null,shore=null) {
  if(bounds.step>2)return batch;
  const {u0,v0,u1,v1,step}=bounds;
  const nx=Math.ceil((u1-u0)/step),nz=Math.ceil((v1-v0)/step);
  const grid=[];
  let anyWet=false;
  for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
    const u=Math.min(u0+i*step,u1),v=Math.min(v0+j*step,v1);
    const p={u,v,...sampler.wetAt(u,v)};
    // A river opening interrupts the beach, rock ledges and breaking waves.
    // Keep this mask on the same grid as the clipped standing-water mesh.
    if(sampler.channelDistance&&Math.abs(p.edge)<.85){
      const d=sampler.channelDistance(...project(u,v));
      p.mouth=fade(clamp((9-d)/14,0,1))*(1-fade(clamp((Math.abs(p.edge)-.28)/.57,0,1)));
    }
    if(terrainColors&&step<=.5)tintBeach(terrainColors,grid.length,p);
    grid.push(p);
    if(p.edge<=0)anyWet=true;
  }
  if(!anyWet)return batch;
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const a=j*(nx+1)+i,b=a+nx+1;
    if(!shore&&grid[a].edge>0&&grid[a+1].edge>0&&grid[b].edge>0&&grid[b+1].edge>0)continue;
    for(const ids of [[a,a+1,b],[b,a+1,b+1]]) {
      const triangle=ids.map(id=>grid[id]);
      if(shore&&step<=.5&&triangle.some(p=>p.sea&&p.edge>=0&&p.edge<(p.width??.6))){
        const land=clipWetTriangle(triangle.map(p=>({...p,edge:-p.edge})));
        if(land.length>=3){
          const colors=land.map(p=>{
            const t=clamp(-p.edge/.48,0,1);
            const strand=perlin(p.u*6,p.v*6,75)*21+Math.sin(t*16)*4;
            const sand=[144+t*77+strand,124+t*72+strand,96+t*57+strand];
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
            shore.colors[first+4*k+3]=clamp((reach+p.edge)/.29,0,1)*(1-(p.mouth??0));
          });
        }
        const p=triangle[0];
        if(ids[0]===a&&!(p.mouth>0)&&p.sea&&p.edge>=0&&p.edge<.31&&p.rock>.36&&hash(p.u*8,p.v*8,19)<.065+.28*p.rock){
          const seed=hash(p.u*8,p.v*8,81),r=.026+.071*seed;
          const y=sampler.ground(p.u,p.v);
          if(p.rock>.55)ledge(shore,p,y,r,seed);
          else shore.canopy(p.u,p.v,y,r,r*.85,r*(.54+.53*p.rock),[144,138,119],seed*100,7,3);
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
      const uv=points.map(p=>[-p.edge,p.sea?(1-(p.marsh??0))*(1-(p.tide??0))*(1-(p.mouth??0)):0]);
      waterFace(batch,points.map(p=>toScene(p.u,p.v,y)),points.map(p=>[...waterColor(p),1-(p.mouth??0)]),uv,[0,wet.sea?-4:-3]);
    }
  }
  return batch;
}
