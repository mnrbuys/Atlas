import { hash } from '../math.js';
import { PLACEMENT_CELL_SIZE as CELL, project } from '../world/grid.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { fieldPoly, polyEdges } from '../systems/field-shape.js';

export const isPasture = type => ['pasture','cow-pasture','horse-pasture','sheep-pasture'].includes(type);
export let pastureRoadRevision = 0;
let roadOccupies = () => false;
export function setPastureRoadProbe(probe) { roadOccupies = probe; pastureRoadRevision++; }
export function pastureRoadsChanged() { pastureRoadRevision++; }

// Gates go where a road runs alongside a side of the pasture: up to three,
// longest stretch first. `edge` indexes the plot's sides in vertex order; for
// rectangles that is top, right, bottom, left as before.
export function pastureGates(field, occupied=roadOccupies) {
  const sides=polyEdges(fieldPoly(field));
  const runs=[];
  for(const [edge,{a,b,out,cells}] of sides.entries()) {
    const count=Math.max(1,cells);
    let start=-1;
    for(let i=0;i<=count;i++) {
      if(i<count) {
        const t=(i+.5)/count;
        // Step half a cell outside the side, then take the cell under that point.
        const u=a[0]+(b[0]-a[0])*t+out[0]*CELL*.72, v=a[1]+(b[1]-a[1])*t+out[1]*CELL*.72;
        if(occupied(Math.floor(u/CELL)*CELL,Math.floor(v/CELL)*CELL)) { if(start<0)start=i; continue; }
      }
      if(start<0)continue;
      runs.push({edge,t:(start+i)/(2*count),length:i-start});
      start=-1;
    }
  }
  if(runs.length) return runs.sort((a,b)=>b.length-a.length||a.edge-b.edge||a.t-b.t).slice(0,3);
  const seed=Math.imul(field.id||1,2654435761);
  // Without a road, hang one gate on the longest side.
  const longest=sides.reduce((best,side,i)=>side.cells>sides[best].cells?i:best,0);
  const edge=sides.length===4&&!field.poly?Math.floor(hash(seed,0,427)*4):longest;
  return [{edge,t:.23+.54*hash(seed,1,427)}];
}

const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const up=([x,y],z)=>[x,y-z];
function stroke(c,a,b,color,width) {
  c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=color;c.lineWidth=width;c.stroke();
}
function oval(c,[x,y],rx,ry,color) {
  c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fillStyle=color;c.fill();
}
function gate(c,a,b,lod) {
  const h=3.1;
  for(const p of [a,b]) {
    stroke(c,p,up(p,h+.45),'#493827',1.18);
    if(lod===0)stroke(c,up(p,.4),up(p,h+.38),'#a07e53',.42);
  }
  for(const z of [.85,2.7])stroke(c,up(a,z),up(b,z),'#8e6d46',.67);
  stroke(c,up(a,.85),up(b,2.7),'#6b4d33',.53);
  if(lod===0)oval(c,up(mix(a,b,.86),2.65),.28,.22,'#39362e');
}
function hedge(c,a,b,frozen,lod,seed) {
  const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
  if(length<.01)return;
  c.lineCap='butt';
  stroke(c,up(a,1.05),up(b,1.05),frozen?'#56604d':'#3e5132',2.55);
  const n=Math.max(1,Math.ceil(length/(lod===0?.85:2.4)));
  const clumps=Array.from({length:n},(_,i)=>({i,p:mix(a,b,(i+.5)/n)})).sort((a,b)=>a.p[1]-b.p[1]);
  for(const {i,p} of clumps) {
    const r=hash(seed,i,431),s=hash(seed,i,432);
    oval(c,up(p,1.25+r*.9),.67+r*.45,.73+s*.47,frozen?'#788171':r>.48?'#64764a':'#536840');
    if(lod!==0)continue;
    stroke(c,up(p,.2),[p[0]+(s-.5)*.8,p[1]-1.4],'#494331',.19);
    for(let j=0;j<7;j++) {
      const x=hash(seed,i*7+j,433),y=hash(seed,i*7+j,434);
      const q=[p[0]+(x-.5)*1.25,p[1]-.85-r*.7-y*1.35];
      oval(c,q,.19+x*.24,.13+y*.19,frozen?(y>.55?'#b0b8aa':'#899481'):(y>.65?'#95a366':y>.28?'#75884f':'#465d37'));
    }
  }
}
// `building` is in local coordinates (bounding box starting at 0,0); a shaped
// pasture also carries its local `poly`.
export function makePastureSurface(building,frozen,lod,gates) {
  const corners=fieldPoly(building).map(([u,v])=>project(u,v));
  const n=corners.length;
  // Paint far sides first so near hedges overlap them.
  const order=[...corners.keys()].sort((i,j)=>mix(corners[i],corners[(i+1)%n],.5)[1]-mix(corners[j],corners[(j+1)%n],.5)[1]);
  const surface=structureSurface(buildingBounds(building),c=>{
    // Leave the entire interior transparent: the original terrain is the floor.
    for(const i of order) {
      const a=corners[i],b=corners[(i+1)%n],length=Math.hypot(b[0]-a[0],b[1]-a[1]);
      const openings=gates.filter(g=>g.edge===i).sort((a,b)=>a.t-b.t);
      let from=0;
      for(const [j,g] of openings.entries()) {
        const previous=openings[j-1]?.t??0,next=openings[j+1]?.t??1;
        const half=Math.min(2.4/length,(g.t-previous)*.44,(next-g.t)*.44);
        const start=g.t-half,end=g.t+half;
        hedge(c,mix(a,b,from),mix(a,b,start),frozen,lod,i*23+j);
        gate(c,mix(a,b,start),mix(a,b,end),lod);
        from=end;
      }
      hedge(c,mix(a,b,from),b,frozen,lod,i*23+19);
    }
  },[3.2,.91,.55][lod]??.55);
  return {...surface,effects:{}};
}
