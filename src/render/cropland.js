import { castShadow, shrubSpecies, treeSpecies } from "./vegetation.js";
import { paintRemnantField } from "./land-use.js";
import { roadPlacementCell } from "./roads.js";
import { clamp, hash, mix, perlin } from "../math.js";
import { fieldCorners } from "../systems/FieldManager.js";
import { edgeDistance, fieldContains, fieldPoly, polyEdges } from "../systems/field-shape.js";
import { PLACEMENT_CELL_SIZE, TILE_HEIGHT, project, unproject } from "../world/grid.js";
import { path, polygon } from "./chunk-surface.js";
const CROP_COLORS = {
  wheat: ["#778a47", "#b7a15f"], rye: ["#6d8756", "#ab9663"],
  barley: ["#82944e", "#c0a362"], flax: ["#7b935f", "#9c9bb9"],
};

function line(context, a, b, width, color) {
  path(context,[a,b]);
  context.lineWidth=width;
  context.strokeStyle=color;
  context.stroke();
}

// Hedgerow shrubs and the odd tree along every side, set just inside the plot.
function paintHedgerowShadows(context, field, terrain, waterways, season) {
  const plants = [];
  const shortSide = Math.min(field.u1-field.u0,field.v1-field.v0);
  const scale = clamp(shortSide+.15,.4,1);
  for (const [edge,{a:ua,b:ub,out}] of polyEdges(fieldPoly(field)).entries()) {
    const a=project(...ua), b=project(...ub);
    const [dx,dy]=project(-out[0],-out[1]);
    const count=Math.max(1,Math.round(Math.hypot(b[0]-a[0],b[1]-a[1])/7.4));
    const seed=field.id*13+edge;
    for (let i=0;i<count;i++) {
      const variety=hash(i,seed,421);
      if (variety<.12 && count>2) continue;
      const t=(i+.24+hash(i,seed,422)*.52)/count;
      const inset=Math.min(shortSide*.26,.07+hash(i,seed,423)*.06);
      const x=mix(a[0],b[0],t)+dx*inset, y=mix(a[1],b[1],t)+dy*inset;
      const cell=unproject(x,y).map(Math.floor);
      const index=terrain.index(...cell);
      const biome=terrain.biomeAt(...cell);
      const banks=waterways.distance(x,y);
      const shrub=shortSide<1 || count<4 || hash(i,seed,424)<.87;
      const species=shrub ? shrubSpecies(biome,banks,variety)
        : treeSpecies(biome,terrain.elevation[index],banks,.3,variety);
      const size=scale*(shrub ? 6.7+variety*5.2 : 13+variety*7);
      const variant=Math.floor(clamp(.28+hash(i,seed,425)*.48+terrain.hillshade[index],0,.99)*17);
      plants.push({x,y,species,size,variant,shrub,season});
    }
  }
  plants.sort((a,b)=>a.y-b.y || a.x-b.x);
  for (const plant of plants) castShadow(context,plant,true);
  return plants;
}

// Soft, ragged soil margin measured from the nearest side of the plot.
function featherSoil(context, field, left, top, width, height) {
  const mask = document.createElement("canvas");
  mask.width = width;
  mask.height = height;
  const ink = mask.getContext("2d");
  const image = ink.createImageData(width, height);
  const poly = fieldPoly(field);
  const { u0, v0, u1, v1 } = field;
  const fringe = Math.min(.17, (u1 - u0) * .29, (v1 - v0) * .29);
  for (let py = 0; py < height; py++) {
    const y = top + py + .5;
    for (let px = 0; px < width; px++) {
      const x = left + px + .5;
      const [u, v] = unproject(x, y);
      if (!fieldContains(field, u, v)) continue;
      const distance = edgeDistance(poly, u, v);
      const irregularity = distance < fringe * 1.05
        ? .54 + perlin(x / 6, y / 5, 147) * .40 + (hash(x, y, 426) - .5) * .34 : 0;
      const alpha = clamp(distance / fringe * 1.75 - irregularity, 0, 1);
      image.data[(py * width + px) * 4 + 3] = alpha * alpha * (3 - 2 * alpha) * 255;
    }
  }
  ink.putImageData(image, 0, 0);
  context.globalCompositeOperation = "destination-in";
  context.drawImage(mask, left, top);
  context.globalCompositeOperation = "source-over";
}

const cropStamps = new Map();

function stalkCluster(crop, stage, variant) {
  const key = [crop,stage,variant].join("/");
  if (!cropStamps.has(key)) {
    const stamp = document.createElement("canvas");
    stamp.width = 24;
    stamp.height = 27;
    const context = stamp.getContext("2d");
    context.scale(4.5,4.5);
    const colors = CROP_COLORS[crop];
    const ripe = stage === "Ripe", stubble = stage === "Stubble";
    const full = ripe || stage === "Growing";
    const stems = full ? 7 : 4;
    for (let i=0;i<stems;i++) {
      const seed = hash(i,variant,233);
      const x=.58+i*3.66/(stems-1), y=5.1+seed*.66;
      const height = stubble ? .77+seed*.5 : stage==="Sown" ? .92+seed*.7 : (ripe ? 3.95 : 2.75)+seed*.85;
      const bend = (seed-.48)*1.1;
      line(context,[x,y],[x+bend,y-height],.47,stubble ? "#bea477" : colors[ripe ? 1 : 0]);
      line(context,[x+.12,y-.64],[x+bend+.10,y-height+.35],.16,"#ccbb7ba0");
      if (ripe) {
        const flax = crop === "flax";
        context.fillStyle = flax ? (i%2 ? "#8b9cde" : "#aba6df") : (i%2 ? "#efcf7e" : "#d7b86a");
        for (let floret=0;floret<3;floret++) {
          const side=floret%2 ? -.29 : .14;
          context.fillRect(x+bend+side,y-height+floret*(flax ? .15 : .32),flax ? .56 : .34,.31);
        }
      } else if (!stubble) {
        const side = i%2 ? -1 : 1;
        polygon(context,[[x,y-height*.33],[x+side*.86,y-height*.68],
          [x+side*.52,y-height*.41]],full ? "#879e57" : "#98ad66");
      }
    }
    cropStamps.set(key,stamp);
  }
  return cropStamps.get(key);
}

function cropRows(context, field, frozen, growth, wind) {
  const {u0,v0,u1,v1,id,stage,crop} = field;
  const runsAlongU = u1-u0 >= v1-v0;
  const [start,end,across,opposite] = runsAlongU ? [u0,u1,v0,v1] : [v0,v1,u0,u1];
  const point = (length,row) => runsAlongU ? project(length,row) : project(row,length);
  const inset = Math.min(.10,(end-start)*.20);
  const rows = Math.max(1,Math.round((opposite-across)*6));
  const slots = Math.max(2,Math.round((end-start)*13));
  const ridgeWidth = Math.min(2.5,(opposite-across)*TILE_HEIGHT/(rows*1.5));
  for (let j=0;j<rows;j++) {
    const offset = mix(across,opposite,(j+.5)/rows);
    const a=point(start+inset,offset), b=point(end-inset,offset);
    line(context,a,b,ridgeWidth,"#38291e91");
    line(context,[a[0],a[1]+.62],[b[0],b[1]+.62],.43,"#251f1a7e");
    line(context,[a[0],a[1]-.84],[b[0],b[1]-.84],.80,frozen ? "#dae5eab8"
      : stage==="Stubble" ? "#c6a678ad" : "#ac806391");
    for (let i=1;i<slots;i++) {
      const n=hash(i,j,id+94);
      const [x,y]=point(mix(start,end,(i+n*.42)/slots),offset+(n-.5)*.048);
      context.fillStyle=frozen && n>.50 ? "#e3e9eac2" : n>.54 ? "#bb956ea2" : "#3428228d";
      context.fillRect(x,y,.61+n*.83,.73);
      if (n>.45) {
        const lumpY=y+(n-.47)*1.75;
        polygon(context,[[x-.85,lumpY],[x-.17,lumpY-.44],[x+.54,lumpY-.26],[x+.25,lumpY+.34]],
          frozen ? "#cdd9db9b" : "#4530239b");
        line(context,[x-.72,lumpY-.07],[x-.18,lumpY-.34],.25,frozen ? "#e7eeefa7" : "#c39b7289");
      }
    }
  }

  if (!CROP_COLORS[crop] || stage === "Plowed") return [];
  const full = stage === "Growing" || stage === "Ripe";
  const stubble = stage === "Stubble";
  const alongInset = Math.min(.16,(end-start)*.25);
  const rowInset = Math.min(.16,(opposite-across)*.25);
  const plantedRows = Math.max(1,Math.round((opposite-across-2*rowInset)*(full ? 11 : stubble ? 8 : 9)));
  const perRow = Math.max(1,Math.round((end-start-2*alongInset)*(full ? 22 : stubble ? 16 : 19)));
  const poly = fieldPoly(field), shaped = Boolean(field.poly);
  const clusters = [];
  for (let j=0;j<plantedRows;j++) {
    for (let i=0;i<perRow;i++) {
      const n=hash(i,j,id+231);
      if (n < (full ? .035 : .13)) continue;
      const row=(j+.29+hash(i,j,id+232)*.42)/plantedRows;
      const along=(i+.22+hash(i,j,id+233)*.56)/perRow;
      const length=mix(start+alongInset,end-alongInset,along), offset=mix(across+rowInset,opposite-rowInset,row);
      if (shaped) {
        // Keep crops off the field margin, including along diagonal sides.
        const [u,v]=runsAlongU ? [length,offset] : [offset,length];
        if (!fieldContains(field,u,v) || edgeDistance(poly,u,v) < Math.min(alongInset,rowInset)) continue;
      }
      const [x,y]=point(length,offset);
      clusters.push({x,y,n});
    }
  }
  clusters.sort((a,b)=>a.y-b.y);
  const moving = [];
  const matureHeight = {wheat:2, rye:2.22, barley:1.81, flax:1.6}[crop];
  const stretch = stage === "Stubble" ? 1 : mix(.95,matureHeight,growth);
  const stride = Math.max(7,Math.ceil(clusters.length/80));
  const alpha = frozen ? .76 : 1;
  context.globalAlpha=alpha;
  for (const [index,{x,y,n}] of clusters.entries()) {
    const stamp=stalkCluster(crop,stage,Math.floor(n*8));
    const scale=.87+n*.26;
    const heightScale=scale*stretch*.5;
    if (wind && !stubble && index%stride===0) {
      moving.push({x,y,stamp,scale,heightScale,alpha});
    } else {
      context.drawImage(stamp,x-2.25*scale,y-5.22*heightScale,5.33*scale,6*heightScale);
    }
  }
  context.globalAlpha=1;
  return moving;
}

export function makeFieldSurface(field, frozen, soil, terrain, waterways, season, lod, growth, wind) {
  const points=fieldCorners(field);
  const xs=points.map(point=>point[0]),ys=points.map(point=>point[1]);
  const left=Math.floor(Math.min(...xs))-14, top=Math.floor(Math.min(...ys))-25;
  const width=Math.ceil(Math.max(...xs))-left+19, height=Math.ceil(Math.max(...ys))-top+7;
  const canvas=document.createElement("canvas");
  const resolution = [3.2,.91,.55][lod];
  canvas.width=Math.ceil(width*resolution);
  canvas.height=Math.ceil(height*resolution);
  const context=canvas.getContext("2d");
  const sx=canvas.width/width, sy=canvas.height/height;
  context.setTransform(sx,0,0,sy,-sx*left,-sy*top);
  if (lod !== 0) {
    // Plough rows follow the plot's longer axis; the outline follows its shape.
    const {u0,v0,u1,v1}=field;
    const box=[project(u0,v0),project(u1,v0),project(u1,v1),project(u0,v1)];
    const alongU=u1-u0>=v1-v0;
    const rowQuad=alongU ? box : [box[1],box[2],box[3],box[0]];
    const across=alongU ? v1-v0 : u1-u0;
    const [x,y]=project((u0+u1)/2,(v0+v1)/2);
    paintRemnantField(context,{points,rowQuad,soil,seed:field.id,x,y,
      bounds:[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)],
      rows:Math.max(1,Math.round(across*4.8))},frozen ? "winter" : undefined);
    return {canvas,left,top,width,height,plants:[],crops:[]};
  }
  polygon(context,points,soil[0]);
  context.save();
  path(context,points,true);
  context.clip();
  const crops = cropRows(context,field,frozen,growth,wind);
  context.restore();
  featherSoil(context,field,left,top,width,height);
  const plants = paintHedgerowShadows(context,field,terrain,waterways,season);
  return {canvas,left,top,width,height,plants,crops};
}

function footprint(points) {
  const poly = points.map(point => unproject(...point));
  const u = poly.map(point => point[0]), v = poly.map(point => point[1]);
  return {poly, u0:Math.min(...u),v0:Math.min(...v),u1:Math.max(...u),v1:Math.max(...v)};
}

function cellOverlaps({poly,u0,v0,u1,v1},u,v,size) {
  const east = u + size, south = v + size;
  if (u1<=u || u0>=east || v1<=v || v0>=south) return false;
  const cell = [[u,v],[east,v],[east,south],[u,south]];
  return poly.every(([x,y],i)=>{
    const [xx,yy]=poly[(i+1)%poly.length];
    const dx=yy-y,dy=x-xx;
    const a=poly.map(([px,py])=>px*dx+py*dy);
    const b=cell.map(([px,py])=>px*dx+py*dy);
    return Math.max(...a)>Math.min(...b) && Math.max(...b)>Math.min(...a);
  });
}

export function makeSiteObstacle(landUse, settlements) {
  const houses=settlements.footprints.map(footprint);
  const plots=landUse.plots.map(plot=>footprint(plot.points));
  return (u,v,size) => {
    if (houses.some(poly=>cellOverlaps(poly,u,v,size))) return "That area overlaps a building.";
    if (plots.some(poly=>cellOverlaps(poly,u,v,size))) return "That area overlaps an existing farm plot.";
    return "";
  };
}

export function makePlacementObstacles(terrain, shoreline, waterways, roads, landUse, sites) {
  const coast={};
  return (u,v,index,size = PLACEMENT_CELL_SIZE)=>{
    const obstacle = sites(u,v,size);
    if (obstacle) return obstacle;
    const cell = roadPlacementCell(u,v,size);
    if (roads.occupies(cell) || landUse.trackOccupies(cell)) return "Leave roads and tracks clear.";
    const samples = [0, size * .5, size];
    for(const sy of samples){
      for(const sx of samples){
        const [x,y]=project(u+sx,v+sy);
        if(terrain.coast[index]<44){
          shoreline.sampleWorld(x,y,coast);
          if(coast.distance<.09) return "That area reaches coastal water.";
        }
        if((terrain.pond?.[index] || terrain.lakeDistance?.[index]<25) && waterways.freshwaterDistance(x,y)<2) return "That area reaches standing water.";
        if(terrain.streamDistance[index]<55 && waterways.channelDistance(x,y)<2) return "That area crosses a river.";
      }
    }
    return "";
  };
}
