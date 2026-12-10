import { hash } from '../math.js';
import { PLACEMENT_CELL_SIZE as CELL, project } from '../world/grid.js';
import { buildingBounds, structureSurface } from './building-art.js';

export const isPasture = type => ['cow-pasture','horse-pasture','sheep-pasture'].includes(type);
export let pastureRoadRevision = 0;
let roadOccupies = () => false;
export function setPastureRoadProbe(probe) {
  roadOccupies = probe;
  pastureRoadRevision++;
}
export function pastureRoadsChanged() { pastureRoadRevision++; }

// A road-facing segment is a continuous run of adjacent road cells on one edge.
// Rank by run length, then edge and position, so the three-gate cap is stable.
export function pastureGates({u0,v0,u1,v1,id=0}, occupied=roadOccupies) {
  const width=Math.round((u1-u0)/CELL), height=Math.round((v1-v0)/CELL);
  const edges=[
    [width,i=>[u0+i*CELL,v0-CELL]],
    [height,i=>[u1,v0+i*CELL]],
    [width,i=>[u1-(i+1)*CELL,v1]],
    [height,i=>[u0-CELL,v1-(i+1)*CELL]],
  ];
  const runs=[];
  for(const [edge,[count,cell]] of edges.entries()) {
    let start=-1;
    for(let i=0;i<=count;i++) {
      if(i<count && occupied(...cell(i))) { if(start<0)start=i; continue; }
      if(start<0)continue;
      runs.push({edge,t:(start+i)/(2*count),length:i-start});
      start=-1;
    }
  }
  if(runs.length) return runs.sort((a,b)=>b.length-a.length||a.edge-b.edge||a.t-b.t).slice(0,3);
  const seed=Math.imul(id||1,2654435761);
  return [{edge:Math.floor(hash(seed,0,427)*4),t:.23+.54*hash(seed,1,427)}];
}

const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const up=([x,y],z)=>[x,y-z];
function polygon(c,points,color) {
  c.beginPath();points.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));c.closePath();c.fillStyle=color;c.fill();
}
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
  const n=Math.max(1,Math.ceil(length/(lod===0?1.12:2.4)));
  for(let i=0;i<n;i++) {
    const p=mix(a,b,(i+.5)/n),r=hash(seed,i,431),s=hash(seed,i,432);
    oval(c,up(p,1.3+r*.85),.76+r*.47,.82+s*.4,frozen?'#788171':r>.48?'#64764a':'#536840');
    if(lod===0)oval(c,up(p,2+r*.6),.42+s*.38,.41,frozen?'#b0b8aa':s>.45?'#849357':'#71834e');
  }
}
function animal(c,p,type,i) {
  const sheep=type==='sheep-pasture', horse=type==='horse-pasture';
  const direction=i%2?1:-1, color=sheep?'#d8ceb3':horse?'#8a6142':i%2?'#a49379':'#81624c';
  const [x,y]=p, width=sheep?1.5:2.05, height=horse?2.45:sheep?1.5:1.9;
  oval(c,[x+.45,y+.23],width+.35,.63,'#2d35224a');
  for(const dx of [-.65,.65])stroke(c,[x+dx*width,y],[x+dx*width,y-height],'#483b2d',.48);
  oval(c,[x,y-height],width,sheep?.94:.8,color);
  oval(c,[x+direction*(width+.17),y-height-(horse?.73:.12)],.56,.53,sheep?'#746956':color);
  if(horse)stroke(c,[x+direction*1.1,y-height],[x+direction*1.7,y-height-.77],color,.8);
}
export function makePastureSurface(building,frozen,lod,gates) {
  const {u1,v1,type}=building;
  const corners=[project(0,0),project(u1,0),project(u1,v1),project(0,v1)];
  const surface=structureSurface(buildingBounds(building),c=>{
    polygon(c,corners,frozen?'#929b86':'#63774b');
    c.save();c.beginPath();corners.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));c.closePath();c.clip();
    if(lod<2)for(let i=0;i<(lod===0?110:36);i++) {
      const p=project(u1*hash(i,0,449),v1*hash(i,1,449));
      oval(c,p,.7+hash(i,2,449)*1.6,.33+hash(i,3,449)*.44,frozen?'#c3c6b745':i%2?'#8a985450':'#435c3a50');
    }
    c.restore();
    function edge(i) {
      const a=corners[i],b=corners[(i+1)&3],length=Math.hypot(b[0]-a[0],b[1]-a[1]);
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
    edge(0);edge(3);
    if(lod<2) {
      const animals=Array.from({length:5},(_,i)=>({i,p:project(u1*(.19+.62*hash(i,1,447)),v1*(.19+.62*hash(i,2,447)))}));
      animals.sort((a,b)=>a.p[1]-b.p[1]).forEach(({i,p})=>animal(c,p,type,i));
    }
    edge(1);edge(2);
  },[4,2,1][lod]??1);
  return {...surface,effects:{}};
}
