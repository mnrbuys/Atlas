import { BIOME_PALETTES, Biome, MAP_WIDTH, MAP_HEIGHT, TERRAIN_WIDTH, TERRAIN_HEIGHT, TERRAIN_TILE_SPAN, TERRAIN_RELIEF_SCALE, MAP_SCALE } from "../config.js";
import { clamp, mix, hash } from "../math.js";

export const WORLD_METRES_PER_TILE = 111200 / (83.95690458 * MAP_SCALE);
export const RELIEF_PER_METRE = TERRAIN_RELIEF_SCALE / WORLD_METRES_PER_TILE;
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
export function elevationAt(terrain, u, v) {
  const x = clamp(u / TERRAIN_TILE_SPAN - .5, 0, TERRAIN_WIDTH - 1);
  const y = clamp(v / TERRAIN_TILE_SPAN - .5, 0, TERRAIN_HEIGHT - 1);
  const a = Math.floor(x), b = Math.floor(y);
  const c = Math.min(a + 1, TERRAIN_WIDTH - 1), d = Math.min(b + 1, TERRAIN_HEIGHT - 1);
  const at = (i, j) => {
    const id = j * TERRAIN_WIDTH + i;
    return terrain.land[id] && !terrain.estuary[id] ? terrain.elevation[id] : 0;
  };
  return mix(mix(at(a,b), at(c,b), x-a), mix(at(a,d), at(c,d), x-a), y-b);
}

export const heightAt = (terrain, u, v) => elevationAt(terrain, u, v) * RELIEF_PER_METRE;

// Orthographic views use at most 81 meshes. All neighbours in a view share
// the same LOD, so their shared edges are sampled at exactly the same points.
export function visibleTerrainChunks(u, v, halfWidth, halfHeight) {
  const reach = Math.hypot(halfWidth, halfHeight) * 1.45 + 4;
  let step = 2 ** Math.ceil(Math.log2(Math.max(.125, reach * 2 / (CHUNK_SEGMENTS * 6))));
  for (;;) {
    const size = CHUNK_SEGMENTS * step;
    const minU = Math.max(0, Math.floor((u-reach)/size));
    const maxU = Math.min(Math.ceil(MAP_WIDTH/size)-1, Math.floor((u+reach)/size));
    const minV = Math.max(0, Math.floor((v-reach)/size));
    const maxV = Math.min(Math.ceil(MAP_HEIGHT/size)-1, Math.floor((v+reach)/size));
    if ((maxU-minU+1)*(maxV-minV+1) <= MAX_CHUNKS) {
      const chunks = [];
      for (let j = minV; j <= maxV; j++) for (let i = minU; i <= maxU; i++) {
        const u0 = i*size, v0 = j*size;
        chunks.push({key: step+"/"+i+"/"+j, step,u0,v0,u1:Math.min(u0+size, MAP_WIDTH),v1:Math.min(v0+size, MAP_HEIGHT)});
      }
      return chunks;
    }
    step *= 2;
  }
}

export function makeTerrainGeometry(terrain, bounds) {
  const {u0,v0,u1,v1,step} = bounds;
  const nx = Math.ceil((u1-u0)/step), nz = Math.ceil((v1-v0)/step);
  const positions=[], indices=[], normals=[], uvs=[];
  for (let j=0; j<=nz; j++) for (let i=0; i<=nx; i++) {
    const u=Math.min(u0+i*step,u1), v=Math.min(v0+j*step,v1);
    positions.push(...toScene(u,v,heightAt(terrain,u,v)));
    const du=(heightAt(terrain,u+step,v)-heightAt(terrain,u-step,v))/(2*step);
    const dv=(heightAt(terrain,u,v+step)-heightAt(terrain,u,v-step))/(2*step);
    const len=Math.hypot(du,1,dv);
    normals.push(-du/len,1/len,dv/len);
    uvs.push(u/MAP_WIDTH,v/MAP_HEIGHT);
    if (i<nx && j<nz) {
      const a=j*(nx+1)+i, b=a+nx+1;
      indices.push(a,a+1,b,b,a+1,b+1);
    }
  }
  return {positions,indices,normals,uvs};
}

// A single atlas-resolution texture preserves small lakes/coastlines even
// when the overview mesh uses large triangles. The original biome data is
// not mutated. The close-up water ribbons are separate geometry.
export function makeAtlasPixels(terrain) {
  const pixels = new Uint8Array(TERRAIN_WIDTH*TERRAIN_HEIGHT*4);
  for (let i=0; i<terrain.land.length; i++) {
    const biome=terrain.biome[i];
    const color=BIOME_PALETTES[biome]?.color ?? BIOME_PALETTES[Biome.GRASSLAND].color;
    const water=biome <= Biome.ESTUARY || biome===Biome.FRESHWATER;
    const variation = water ? 0 : (hash(i % TERRAIN_WIDTH,Math.floor(i/TERRAIN_WIDTH),23)-.5)*10;
    for(let k=0;k<3;k++) pixels[i*4+k]=clamp(Math.round(color[k]+variation),0,255);
    pixels[i*4+3]=255;
  }
  return pixels;
}
