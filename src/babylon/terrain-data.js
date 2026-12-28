import { Biome, MAP_WIDTH, MAP_HEIGHT, TERRAIN_WIDTH, TERRAIN_HEIGHT, TERRAIN_TILE_SPAN, TERRAIN_RELIEF_SCALE, MAP_SCALE } from "../config.js";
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
    const tone=land?clamp(.97+perlin(u*.70,v*.70,189)*.06,.91,1):1;
    // Broad, world-anchored changes from damp hollows to sun-dried grass.
    const dry=land?perlin(u*.26,v*.26,131)*.074:0;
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
// Diffuse colours for lit surfaces. The classic map keeps its cartographic palette.
const groundColour={
  [Biome.SALT_MARSH]:[112,119,83], [Biome.MARSH]:[86,104,67],
  [Biome.FEN]:[98,116,75], [Biome.GRASSLAND]:[106,128,76],
  [Biome.HAY_MEADOW]:[142,145,87], [Biome.OAK_WOODLAND]:[81,100,61],
  [Biome.BEECH_WOODLAND]:[90,105,65], [Biome.ROYAL_FOREST]:[71,88,57],
  [Biome.CHALK_DOWNS]:[141,149,98], [Biome.GORSE_HEATH]:[122,117,68],
  [Biome.HEATHER_MOOR]:[116,102,80], [Biome.BLANKET_BOG]:[95,89,65],
  [Biome.MOUNTAIN]:[118,116,100], [Biome.CRAG]:[110,109,103],
  [Biome.LIMESTONE_PAVEMENT]:[147,145,127], [Biome.PINEWOOD]:[62,81,60],
  [Biome.UPLAND_BIRCH]:[93,104,66], [Biome.MONTANE_GRASS]:[129,126,82],
  [Biome.WET_WOODLAND]:[73,91,60]
};
export function makeAtlasPixels(terrain) {
  const pixels = new Uint8Array(TERRAIN_WIDTH*TERRAIN_HEIGHT*4);
  for (let i=0; i<terrain.land.length; i++) {
    const biome=terrain.biome[i];
    const base=groundColour[biome] ?? groundColour[Biome.GRASSLAND];
    const u=i % TERRAIN_WIDTH,v=Math.floor(i/TERRAIN_WIDTH);
    const variation=(hash(u,v,23)-.5)*9;
    const sea=!terrain.land[i] || biome<=Biome.ESTUARY;
    const lake=biome===Biome.FRESHWATER;
    // Continuous depth cues replace the hard coastal shelf contour.
    const depth=smooth((terrain.seaDepth?.[i]??500)/190);
    const nearBank=smooth(1-(terrain.coast?.[i]??100)/21);
    const relief=clamp(terrain.hillshade?.[i]??0,-.6,.6)*.15;
    const wet=smooth(((terrain.moisture?.[i]??.5)-.35)/.45);
    const waterDistance=Math.min(terrain.streamDistance?.[i]??100,terrain.lakeDistance?.[i]??100);
    const damp=wet*.15+smooth(1-waterDistance/45)*.13;
    for(let k=0;k<3;k++) {
      let value=base[k];
      if(sea) value=mix([102,145,137][k],DEEP_SEA_RGB[k],depth);
      else if(lake) value=mix([85,127,116][k],[47,88,98][k],smooth(-(terrain.lakeDistance?.[i]??-40)/80));
      else {
        // The sun supplies directional shading. Keep only a little relief
        // in the baked colour for distant views where the mesh is coarse.
        value=mix(value,[56,80,59][k],damp)*(1+relief)+variation;
        value=mix(value,[156,141,108][k],nearBank*.30);
      }
      pixels[i*4+k]=clamp(Math.round(value),0,255);
    }
    // Read by the weather shader only. Keep snow off lakes and open sea.
    pixels[i*4+3]=sea||lake?0:255;
  }
  return pixels;
}

// One repeating material shared by the entire landscape. The channels
// store grass fibres, ground cover, jointed stone and soil grit respectively.
export const DETAIL_SIZE=512;
export function makeDetailPixels(size=DETAIL_SIZE) {
  const pixels=new Uint8Array(size*size*4);
  const noise=(x,y,n,salt)=>{
    const u=x*n,v=y*n,a=Math.floor(u),b=Math.floor(v);
    const fx=smooth(u-a),fy=smooth(v-b);
    const h=(i,j)=>hash((i+n)%n,(j+n)%n,salt);
    return mix(mix(h(a,b),h(a+1,b),fx),mix(h(a,b+1),h(a+1,b+1),fx),fy)-.5;
  };
  // Distance to a cell boundary gives recessed joints between rock faces.
  const stone=(x,y)=>{
    const a=Math.floor(x),b=Math.floor(y);
    let first=9,second=9,face=0;
    for(let j=b-1;j<=b+1;j++)for(let i=a-1;i<=a+1;i++){
      const u=(i+13)%13,v=(j+19)%19;
      const dx=x-i-.2-.6*hash(u,v,83),dy=y-j-.2-.6*hash(u,v,84);
      const d=dx*dx+dy*dy;
      if(d<first){second=first;first=d;face=hash(u,v,85);}
      else if(d<second)second=d;
    }
    return 55*(face-.5)-86*(1-smooth((second-first)*8));
  };
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/size,v=y/size,i=4*(y*size+x);
    const grain=hash(x,y,91)-.5;
    const small=noise(u,v,93,46),mid=noise(u,v,41,17);
    const warp=noise(u,v,9,8)*.066+mid*.012+small*.005;
    const broad=noise(u+warp,v-warp,5,4);
    const cover=broad*.52+noise(u,v,13,44)*.29+mid*.19+small*.12;
    pixels[i]=Math.round(128+grain*96+small*60+mid*60);
    // G and A also pass through Babylon's neutral detail normal decoder.
    pixels[i+1]=clamp(Math.round(128+cover*221),40,215);
    pixels[i+2]=clamp(Math.round(143+stone((u+warp)*13,(v-warp)*19)+mid*61+small*41+grain*54),0,255);
    pixels[i+3]=clamp(Math.round(128+grain*119+small*68+mid*39),40,215);
  }
  // Short, tapered fibres with wrapped endpoints so no tile edge is visible.
  for(let j=0;j<size*size/7;j++){
    const x=hash(j,1)*size,y=hash(j,2)*size;
    const angle=hash(j,3)*Math.PI,length=2+hash(j,4)*5;
    const tone=(hash(j,5)-.5)*160;
    for(let k=0;k<length;k++){
      const u=Math.floor(size+x+k*Math.cos(angle))%size,v=Math.floor(y+k*Math.sin(angle))%size;
      const i=4*(v*size+u);
      pixels[i]=clamp(Math.round(pixels[i]+tone*(1-k/length)),0,255);
    }
  }
  return pixels;
}
