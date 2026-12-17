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
export function pastureGates(field, occupied=roadOccupies, accessible=null) {
  const sides=polyEdges(fieldPoly(field));
  // Centre the visible opening on a crossing the walking grid can use.
  const align=({edge,t,...rest})=>{
    const n=sides[edge].cells;
    return {edge,t:(Math.floor(t*n)+.5)/n,...rest};
  };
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
  if(runs.length) return runs.sort((a,b)=>b.length-a.length||a.edge-b.edge||a.t-b.t).slice(0,3).map(align);
  const seed=Math.imul(field.id||1,2654435761);
  // Without a road, hang one gate on the longest side.
  const longest=sides.reduce((best,side,i)=>side.cells>sides[best].cells?i:best,0);
  const edge=sides.length===4&&!field.poly?Math.floor(hash(seed,0,427)*4):longest;
  const preferred=align({edge,t:.23+.54*hash(seed,1,427)});
  if (accessible && !accessible(sides[edge],preferred.t)) {
    // A neighbouring plot or building may have sealed this side.
    for (let j=0;j<sides.length;j++) {
      const index=(edge+j)%sides.length, side=sides[index];
      for (let i=0;i<side.cells;i++) {
        const t=(i+.5)/side.cells;
        if (accessible(side,t)) return [{edge:index,t}];
      }
    }
  }
  return [preferred];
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
// Far views: a dark band with a row of rounded clumps.
function simpleHedge(c,a,b,frozen,lod,seed,length) {
  stroke(c,up(a,1.05),up(b,1.05),frozen?'#56604d':'#3e5132',2.55);
  const n=Math.max(1,Math.ceil(length/2.4));
  const clumps=Array.from({length:n},(_,i)=>({i,p:mix(a,b,(i+.5)/n)})).sort((a,b)=>a.p[1]-b.p[1]);
  for(const {i,p} of clumps) {
    const r=hash(seed,i,431),s=hash(seed,i,432);
    oval(c,up(p,1.25+r*.9),.67+r*.45,.73+s*.47,frozen?'#788171':r>.48?'#64764a':'#536840');
  }
}
// Close view: a laid hedge on a low earth bank. Each clump is built from a
// shaded underside, a sunlit upper lobe and a highlight, then speckled with
// leaves that lighten towards the top; stems show at the base, twigs poke
// out of the crown, and the odd clump carries hawthorn blossom or haws. In
// winter the leaves go grey-green and snow sits on the crowns.
const LEAF=['#2f4327','#3d5530','#4d673a','#5f7a45','#73904f','#8da45e'];
const LEAF_FROST=['#4c5746','#5a6655','#687463','#778272','#879180','#98a191'];
function detailedHedge(c,a,b,frozen,seed,length) {
  const leaf=frozen?LEAF_FROST:LEAF;
  // Ground shadow and the earth bank the hedge is planted on.
  stroke(c,[a[0]+.55,a[1]+.32],[b[0]+.55,b[1]+.32],'#1c271c3a',2.4);
  stroke(c,up(a,.18),up(b,.18),frozen?'#8d8f86':'#5b4b34',1.05);
  stroke(c,up(a,.42),up(b,.42),frozen?'#a9ada4':'#6e5b3f',.5);
  // Dense dark core so no gaps show between clumps.
  stroke(c,up(a,1.2),up(b,1.2),frozen?'#4d5749':'#2e4026',2.35);
  const n=Math.max(2,Math.ceil(length/.55));
  const clumps=Array.from({length:n},(_,i)=>({i,p:mix(a,b,(i+.5)/n)})).sort((x,y)=>x.p[1]-y.p[1]);
  for(const {i,p} of clumps) {
    const r=hash(seed,i,431),s=hash(seed,i,432),h=1.05+r*.85;
    // Stems between the bank and the foliage.
    for(const dx of [-.28,.22])stroke(c,up([p[0]+dx,p[1]],.35),up([p[0]+dx*.6+(s-.5)*.3,p[1]],h-.2),'#3e3424',.14);
    // Shaded underside, sunlit upper lobe, highlight.
    oval(c,up(p,h),.72+r*.32,.72+s*.32,leaf[1]);
    oval(c,[p[0]-.16,p[1]-h-.2],.58+r*.26,.58+s*.24,leaf[2]);
    oval(c,[p[0]-.3,p[1]-h-.42],.32+r*.14,.28+s*.12,leaf[3]);
    // Leaf speckle, lighter towards the crown.
    for(let j=0;j<14;j++) {
      const x=hash(seed,i*14+j,433),y=hash(seed,i*14+j,434);
      const q=[p[0]+(x-.5)*1.5,p[1]-h+.55-y*1.45];
      const tone=Math.min(5,Math.floor(y*4.2+hash(seed,i*14+j,435)*1.6));
      oval(c,q,.1+x*.11,.08+y*.08,leaf[tone]);
    }
    // Twigs breaking the crown line.
    if(hash(seed,i,436)>.45){const t=up(p,h+.55);stroke(c,t,[t[0]+(s-.5)*.7,t[1]-.55-r*.3],'#4b4433',.08);}
    if(frozen) {
      oval(c,[p[0]-.12,p[1]-h-.62],.52+r*.2,.2,'#eef2f3');
    } else if(hash(seed,i,437)>.82) {
      // Hawthorn blossom or haws on the odd clump.
      const col=hash(seed,i,438)>.5?'#efe9d8':'#8f2b22';
      for(let j=0;j<4;j++)oval(c,[p[0]+(hash(seed,i*4+j,439)-.5)*1.1,p[1]-h-.1-hash(seed,i*4+j,440)*.7],.09,.08,col);
    }
  }
}
function hedge(c,a,b,frozen,lod,seed) {
  const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
  if(length<.01)return;
  c.lineCap='butt';
  if(lod===0)detailedHedge(c,a,b,frozen,seed,length);
  else simpleHedge(c,a,b,frozen,lod,seed,length);
}
// Hedge broken into short pieces so each can be depth-sorted against the
// buildings around it (one sprite for a whole ring cannot be both in front of
// and behind things). Returns [{surface,a,b}] where a and b are the piece's
// ends in the same local map coordinates as `building`. Piece boundaries are
// moved out of gateways so no gate is ever cut in two.
export function makeHedgePieces(building,frozen,lod,gates) {
  const poly=fieldPoly(building),n=poly.length,pieces=[];
  const step=[.5,1,2][lod]??2;
  for(let i=0;i<n;i++) {
    const ua=poly[i],ub=poly[(i+1)%n],a=project(...ua),b=project(...ub);
    const tiles=Math.hypot(ub[0]-ua[0],ub[1]-ua[1]),length=Math.hypot(b[0]-a[0],b[1]-a[1]);
    if(tiles<1e-6)continue;
    // Gate spans on this side, as fractions of its length.
    const openings=gates.filter(g=>g.edge===i).sort((x,y)=>x.t-y.t).map((g,j,all)=>{
      const previous=all[j-1]?.t??0,next=all[j+1]?.t??1;
      const half=Math.min(2.4/length,(g.t-previous)*.44,(next-g.t)*.44);
      return [g.t-half,g.t+half];
    });
    // Edge-on runs have no horizontal span to interpolate across.
    const spacing=a[0]===b[0] ? CELL*Math.SQRT2 : step;
    const count=Math.max(1,Math.round(tiles/spacing)),cuts=[0];
    for(let k=1;k<count;k++){let t=k/count;for(const [s,e] of openings)if(t>s&&t<e)t=e;if(t>cuts.at(-1)+1e-6&&t<1-1e-6)cuts.push(t);}
    cuts.push(1);
    for(let k=0;k<cuts.length-1;k++) {
      const c0=cuts[k],c1=cuts[k+1],pa=mix(a,b,c0),pb=mix(a,b,c1);
      const bounds=[Math.min(pa[0],pb[0])-3,Math.min(pa[1],pb[1])-6,Math.max(pa[0],pb[0])+3.5,Math.max(pa[1],pb[1])+2.5];
      const surface=structureSurface(bounds,c=>{
        c.lineCap='butt';
        let from=c0;
        for(const [j,[s,e]] of openings.entries()) {
          if(e<=c0||s>=c1)continue;
          if(s>from)hedge(c,mix(a,b,from),mix(a,b,s),frozen,lod,i*97+k*7+j);
          gate(c,mix(a,b,Math.max(s,c0)),mix(a,b,Math.min(e,c1)),lod);
          from=e;
        }
        if(from<c1)hedge(c,mix(a,b,from),mix(a,b,c1),frozen,lod,i*97+k*7+5);
      },[3.2,.91,.55][lod]??.55);
      pieces.push({surface,a:mix(ua,ub,c0),b:mix(ua,ub,c1)});
    }
  }
  return pieces;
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
