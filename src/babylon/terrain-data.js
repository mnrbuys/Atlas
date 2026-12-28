import { BIOME_PALETTES, Biome, MAP_WIDTH, MAP_HEIGHT, TERRAIN_WIDTH, TERRAIN_HEIGHT, TERRAIN_TILE_SPAN, TERRAIN_RELIEF_SCALE, MAP_SCALE } from "../config.js";
import { clamp, mix, hash, perlin } from "../math.js";

export const WORLD_METRES_PER_TILE = 111200 / (83.95690458 * MAP_SCALE);
export const RELIEF_PER_METRE = TERRAIN_RELIEF_SCALE / WORLD_METRES_PER_TILE;
export const DEEP_SEA_RGB = [38, 76, 88];
export const CHUNK_SEGMENTS = 32;
export const MAX_CHUNKS = 81;
export const toScene = (u, v, y = 0) => [u - MAP_WIDTH / 2, y, MAP_HEIGHT / 2 - v];
export const fromScene = (x, z) => [x + MAP_WIDTH / 2, MAP_HEIGHT / 2 - z];

export function sampleAt(terrain, u, v) {
  const x = clamp(Math.floor(u / TERRAIN_TILE_SPAN), 0, TERRAIN_WIDTH - 1);
  const y = clamp(Math.floor(v / TERRAIN_TILE_SPAN), 0, TERRAIN_HEIGHT - 1);
  return y * TERRAIN_WIDTH + x;
}

// Interpolate at the centres of the original DEM cells, in the original
// atlas grid. Water is at sea level, inland lakes retain surveyed relief.
// Ease the slope near DEM knots without overshooting sampled summits
// or changing the elevations reported by the inspector.
const easeSlope=t=>t+.36*t*(1-t)*(2*t-1);
export function elevationAt(terrain, u, v, soften=false) {
  const x = clamp(u / TERRAIN_TILE_SPAN - .5, 0, TERRAIN_WIDTH - 1);
  const y = clamp(v / TERRAIN_TILE_SPAN - .5, 0, TERRAIN_HEIGHT - 1);
  const a = Math.floor(x), b = Math.floor(y);
  const c = Math.min(a + 1, TERRAIN_WIDTH - 1), d = Math.min(b + 1, TERRAIN_HEIGHT - 1);
  const at = (i, j) => {
    const id = j * TERRAIN_WIDTH + i;
    return terrain.land[id] && !terrain.estuary[id] ? terrain.elevation[id] : 0;
  };
  const fx=soften?easeSlope(x-a):x-a,fy=soften?easeSlope(y-b):y-b;
  return mix(mix(at(a,b),at(c,b),fx),mix(at(a,d),at(c,d),fx),fy);
}

export const heightAt = (terrain, u, v) => elevationAt(terrain, u, v, true) * RELIEF_PER_METRE;

// Orthographic views use at most 81 meshes. All neighbours in a view share
// the same LOD, so their shared edges are sampled at exactly the same points.
export function terrainWindow(u, v, halfWidth, halfHeight, previousStep) {
  const reach = Math.hypot(halfWidth, halfHeight) * 1.45 + 4;
  let step = 2 ** Math.ceil(Math.log2(Math.max(.125, reach * 2 / (CHUNK_SEGMENTS * 6))));
  // Retain the current grid near a zoom boundary, never shrink the
  // coverage rectangle or bypass the chunk cap below.
  if(previousStep&&step===previousStep*2&&reach<=previousStep*CHUNK_SEGMENTS*3.25)step=previousStep;
  else if(step*2===previousStep&&reach>step*CHUNK_SEGMENTS*2.8)step=previousStep;
  for (;;) {
    const size = CHUNK_SEGMENTS * step;
    const minU = Math.max(0, Math.floor((u-reach)/size));
    const maxU = Math.min(Math.ceil(MAP_WIDTH/size)-1, Math.floor((u+reach)/size));
    const minV = Math.max(0, Math.floor((v-reach)/size));
    const maxV = Math.min(Math.ceil(MAP_HEIGHT/size)-1, Math.floor((v+reach)/size));
    if ((maxU-minU+1)*(maxV-minV+1) <= MAX_CHUNKS) {
      return {step,size,minU,maxU,minV,maxV,key:[step,minU,maxU,minV,maxV].join("/")};
    }
    step *= 2;
  }
}

export function chunksInWindow({step,size,minU,maxU,minV,maxV}) {
  const chunks = [];
  for (let j = minV; j <= maxV; j++) for (let i = minU; i <= maxU; i++) {
    const u0 = i*size, v0 = j*size;
    chunks.push({key: step+"/"+i+"/"+j, step,u0,v0,u1:Math.min(u0+size, MAP_WIDTH),v1:Math.min(v0+size, MAP_HEIGHT)});
  }
  return chunks;
}

export function visibleTerrainChunks(u, v, halfWidth, halfHeight) {
  return chunksInWindow(terrainWindow(u,v,halfWidth,halfHeight));
}

// One build only. Include the samples on the far side of each edge needed
// for normals. Extended ribbons and clipped map edges can fall off-grid.
export function cacheTerrainGrid({u0,v0,u1,v1,step},sample) {
  const width=Math.ceil((u1-u0)/step)+3,rows=Math.ceil((v1-v0)/step)+3;
  const values=new Array(width*rows);
  return (u,v)=>{
    const x=(u-u0)/step+1,z=(v-v0)/step+1;
    if(x<0||x>=width||z<0||z>=rows||!Number.isInteger(x)||!Number.isInteger(z))return sample(u,v);
    return values[z*width+x]??=sample(u,v);
  };
}

export function makeTerrainGeometry(terrain, bounds, height = (u,v)=>heightAt(terrain,u,v)) {
  const {u0,v0,u1,v1,step} = bounds;
  const nx = Math.ceil((u1-u0)/step), nz = Math.ceil((v1-v0)/step);
  const positions=[], indices=[], normals=[], uvs=[], colors=[];
  for (let j=0; j<=nz; j++) for (let i=0; i<=nx; i++) {
    const u=Math.min(u0+i*step,u1), v=Math.min(v0+j*step,v1);
    positions.push(...toScene(u,v,height(u,v)));
    const du=(height(u+step,v)-height(u-step,v))/(2*step);
    const dv=(height(u,v+step)-height(u,v-step))/(2*step);
    const len=Math.hypot(du,1,dv);
    normals.push(-du/len,1/len,dv/len);
    uvs.push(u/MAP_WIDTH,v/MAP_HEIGHT);
    const id=sampleAt(terrain,u,v);
    const land=terrain.land[id]&&!terrain.lake?.[id]&&!terrain.estuary?.[id];
    const tone=land?clamp(.93+perlin(u*.70,v*.70,189)*.16+perlin(u*2.9,v*2.9,193)*.07,.79,1):1;
    // Broad, world-anchored changes from damp hollows to sun-dried grass.
    const dry=land?perlin(u*.26,v*.26,131)*.19+perlin(u*1.4,v*1.4,47)*.065:0;
    colors.push(clamp(tone+dry,0,1),clamp(tone+dry*.24,0,1),clamp(tone-dry*.65,0,1),1);
    if (i<nx && j<nz) {
      const a=j*(nx+1)+i, b=a+nx+1;
      indices.push(a,b,a+1,b,b+1,a+1);
    }
  }
  return {positions,indices,normals,uvs,colors};
}

// A single atlas-resolution texture preserves small lakes/coastlines even
// when the overview mesh uses large triangles. The original biome data is
// not mutated. The close-up water ribbons are separate geometry.
// Match the triangular surface actually rendered at each LOD. Overlay
// geometry must not disappear into a coarser DEM triangle on steep slopes.
export function meshHeightAt(height,u,v,step) {
  const x=clamp(u,0,MAP_WIDTH),y=clamp(v,0,MAP_HEIGHT);
  const x0=Math.floor(x/step)*step,y0=Math.floor(y/step)*step;
  const x1=Math.min(x0+step,MAP_WIDTH),y1=Math.min(y0+step,MAP_HEIGHT);
  const a=(x-x0)/(x1-x0||1),b=(y-y0)/(y1-y0||1);
  const h10=height(x1,y0),h01=height(x0,y1);
  if(a+b<=1){
    const h00=height(x0,y0);
    return h00+(h10-h00)*a+(h01-h00)*b;
  }
  const h11=height(x1,y1);
  return h11+(h01-h11)*(1-a)+(h10-h11)*(1-b);
}

const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x);};
export function makeAtlasPixels(terrain) {
  const pixels = new Uint8Array(TERRAIN_WIDTH*TERRAIN_HEIGHT*4);
  for (let i=0; i<terrain.land.length; i++) {
    const biome=terrain.biome[i];
    const base=BIOME_PALETTES[biome]?.color ?? BIOME_PALETTES[Biome.GRASSLAND].color;
    const u=i % TERRAIN_WIDTH,v=Math.floor(i/TERRAIN_WIDTH);
    const variation=(hash(u,v,23)-.5)*9;
    const sea=!terrain.land[i] || biome<=Biome.ESTUARY;
    const lake=biome===Biome.FRESHWATER;
    // Continuous depth cues replace the hard coastal shelf contour.
    const depth=smooth((terrain.seaDepth?.[i]??500)/190);
    const nearBank=smooth(1-(terrain.coast?.[i]??100)/21);
    const relief=clamp(terrain.hillshade?.[i]??0,-.6,.6)*.62;
    for(let k=0;k<3;k++) {
      let value=base[k];
      if(sea) value=mix([102,145,137][k],DEEP_SEA_RGB[k],depth);
      else if(lake) value=mix([85,127,116][k],[47,88,98][k],smooth(-(terrain.lakeDistance?.[i]??-40)/80));
      else {
        // Neutralise the most saturated swatches and bake geographic
        // hillshade at atlas scale; close meshes add directional lighting.
        const grey=(base[0]+base[1]+base[2])/3;
        value=mix(value,grey,.12)*(1+relief)+variation;
        value=mix(value,[156,141,108][k],nearBank*.30);
      }
      pixels[i*4+k]=clamp(Math.round(value),0,255);
    }
    // Read by the weather shader only. Keep snow off lakes and open sea.
    pixels[i*4+3]=sea||lake?0:255;
  }
  return pixels;
}

// Seamless granular detail with broken mineral veins. Detail is a presentation texture,
// independent of biome IDs, terrain queries, and the construction lattice.
export function makeDetailPixels(size=128) {
  const pixels=new Uint8Array(size*size*4);
  const smoothNoise=(x,y,period,salt)=>{
    const u=x/size*period,v=y/size*period;
    const a=Math.floor(u),b=Math.floor(v),fx=smooth(u-a),fy=smooth(v-b);
    const h=(i,j)=>hash((i+period)%period,(j+period)%period,salt);
    return mix(mix(h(a,b),h(a+1,b),fx),mix(h(a,b+1),h(a+1,b+1),fx),fy);
  };
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const seam=Math.abs(smoothNoise(x,y,5,4)-.5);
    const mineral=(1-smooth(seam/.075))*smoothNoise(x,y,16,44);
    const tone=clamp(Math.round(131-23*mineral+(smoothNoise(x,y,8,7)-.5)*48
      +(smoothNoise(x,y,31,17)-.5)*30+(hash(x,y,91)-.5)*20),0,255);
    const i=(y*size+x)*4;
    pixels[i]=tone;pixels[i+1]=pixels[i+2]=pixels[i+3]=128;
  }
  return pixels;
}
