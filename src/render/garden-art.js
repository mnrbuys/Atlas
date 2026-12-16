import { hash } from '../math.js';
import { PLACEMENT_CELL_SIZE as CELL, project } from '../world/grid.js';
import { structureSurface } from './building-art.js';
import { fieldCells, fieldContains, fieldPoly, polyEdges } from '../systems/field-shape.js';
import { gardenRows, gardenAxes, insidePolygon, edgeDistance } from './garden-geometry.js';

// The growing geometry is independent of the placement-cell lattice. Rows
// follow the longest plot edge, including diagonal edges; the boundary is
// clipped exactly and a narrow strip remains uncultivated beside the fence.
const SOIL = {Planting:'#5d4532',Growing:'#58422f',Harvest:'#56412f',Dormant:'#5a4636'};
const PATH = '#7b6c4f', CROPS = ['worts','leeks','onions','beans','peas','herbs'];
const FEATURES = ['tree','skeps','coop','sty','midden','butt','tree'];
const FEATURE_SCALE = .58, FENCE_HEIGHT = .4;
const mix = (a,b,t) => [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const up = ([x,y],z) => [x,y-z];
function stroke(c,a,b,color,width){c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=color;c.lineWidth=width;c.stroke();}
function oval(c,[x,y],rx,ry,color){c.beginPath();c.ellipse(x,y,Math.max(.01,rx),Math.max(.01,ry),0,0,Math.PI*2);c.fillStyle=color;c.fill();}
function poly(c,points,color){c.beginPath();points.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));c.closePath();c.fillStyle=color;c.fill();}
const centre=(u,v)=>project(u+CELL/2,v+CELL/2);
const unit=()=>{const a=project(0,0),b=project(CELL,0);return Math.hypot(b[0]-a[0],b[1]-a[1]);};
function adjacentToHouse(house,u,v){return [[-1,0],[1,0],[0,-1],[0,1]].some(([du,dv])=>fieldContains(house,u+(du+.5)*CELL,v+(dv+.5)*CELL));}

export function gardenLayout(garden,house,seed){
  const cells=fieldCells(garden),count=cells.length<12?1:cells.length<30?2:cells.length<80?3:4;
  const free=cells.filter(([u,v])=>!adjacentToHouse(house,u,v));
  const candidates=(free.length?free:cells).map((cell,i)=>({cell,r:hash(seed,i,901)})).sort((a,b)=>a.r-b.r);
  const features=[],taken=new Set();
  const kinds=[...FEATURES].sort((a,b)=>hash(seed,a.length*7+a.charCodeAt(0),902)-hash(seed,b.length*7+b.charCodeAt(0),902));
  for(const {cell} of candidates){
    if(features.length>=Math.min(count,cells.length-2))break;
    if(features.some(f=>Math.abs(f.cell[0]-cell[0])<CELL*2.5&&Math.abs(f.cell[1]-cell[1])<CELL*2.5))continue;
    const kind=kinds.find(k=>!features.some(f=>f.kind===k))??'midden';
    features.push({kind,cell});taken.add(cell.join(','));
  }
  const reserved=features.map(f=>f.cell);
  const geometry=gardenRows(garden,reserved);
  return {features,taken,...geometry};
}

function plant(c,crop,[x,y],k,phase,frozen,lod,r){
  if(phase==='Dormant'&&crop!=='worts'&&crop!=='leeks')return;
  const grow=phase==='Planting'?.35:phase==='Growing'?.75:phase==='Dormant'?.6:1;
  x+=(r-.5)*k*.04;y+=(hash(r*71,3,917)-.5)*k*.02;
  const w=Math.max(.02*k,.016);
  if(phase==='Planting'){oval(c,[x,y],k*.03,k*.018,'#7f9853');return;}
  switch(crop){
    case 'worts':{const s=k*.075*grow;oval(c,[x,y],s*1.15,s*.7,frozen?'#91a197':'#567057');oval(c,[x-s*.25,y-s*.3],s*.75,s*.5,frozen?'#c9d3d3':'#6f8b67');if(lod===0)oval(c,[x-s*.4,y-s*.45],s*.3,s*.2,frozen?'#eef3f4':'#8ba380');break;}
    case 'leeks':{const h=k*.19*grow;stroke(c,[x,y],[x-h*.2,y-h],frozen?'#9aa99a':'#668353',w*1.3);stroke(c,[x,y],[x+h*.25,y-h*.8],frozen?'#b7c3b7':'#83a068',w*1.3);break;}
    case 'onions':{const h=k*.11*grow;if(phase==='Harvest')oval(c,[x,y],k*.022,k*.016,'#b29466');stroke(c,[x,y],[x-h*.3,y-h],'#7a945c',w);stroke(c,[x,y],[x+h*.3,y-h*.9],'#8da66b',w);break;}
    case 'beans':case 'peas':{const h=k*.3*grow;if(r>.5)stroke(c,[x,y],[x,y-h],'#6b5640',w*.8);const green=crop==='beans'?['#4b6542','#5f7a4d']:['#5b7449','#6f8857'];oval(c,[x,y-h*.3],k*.045,k*.06*grow,green[0]);oval(c,[x+k*.012,y-h*.62],k*.034,k*.045*grow,green[1]);break;}
    default:{const s=k*.065*grow;oval(c,[x,y],s,s*.6,r>.5?'#758560':'#86936d');if(lod===0&&phase!=='Dormant'&&r>.82)oval(c,[x,y-s*.5],k*.012,k*.01,r>.9?'#c9a33a':'#8e78a6');}
  }
}

function paintBeds(c,layout,garden,phase,frozen,lod,seed){
  const k=unit(),outline=layout.polygon.map(p=>project(...p));
  c.save();c.beginPath();outline.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));c.closePath();c.clip();
  poly(c,outline,frozen?'#d3dadb':PATH);
  // An even, narrow uncultivated margin follows every boundary, including
  // diagonal edges. Each run is a continuous strip rather than square cells.
  for(const [index,run] of layout.rows.entries()){
    const points=run.points,first=points[0],last=points.at(-1),across=layout.across;
    const width=CELL*.26;
    const corners=[[first[0]+across[0]*width,first[1]+across[1]*width],
      [last[0]+across[0]*width,last[1]+across[1]*width],
      [last[0]-across[0]*width,last[1]-across[1]*width],
      [first[0]-across[0]*width,first[1]-across[1]*width]];
    // Clip each strip to an inset polygon by limiting its edge points.
    // Avoid protrusions at acute corners and feature cells.
    poly(c,corners.map(p=>project(...p)),frozen?'#c6cdce':SOIL[phase]);
    if(lod===0&&!frozen)stroke(c,project(...first),project(...last),'#46342566',k*.025);
    if(lod===2){if(!frozen&&phase!=='Dormant')stroke(c,project(...first),project(...last),'#5d7650aa',k*.1);continue;}
    const crop=CROPS[Math.floor(hash(seed,run.index*37+Math.floor(index/3),903)*CROPS.length)];
    for(let j=0;j<points.length;j++){
      const r=hash(seed,index*127+j,914);
      if(r<.08||(phase==='Harvest'&&r<.15&&crop!=='beans'&&crop!=='peas'))continue;
      const p=points[j];
      // Crop geometry remains inside the margin, not merely the plot mask.
      if(edgeDistance(layout.polygon,...p)<layout.margin+CELL*.04)continue;
      plant(c,crop,project(...p),k,phase,frozen,lod,r);
    }
  }
  // Feature clearings are rougher and do not acquire planted rows.
  if(!frozen)for(const key of layout.taken){const [u,v]=key.split(',').map(Number);
    const square=[[u,v],[u+CELL,v],[u+CELL,v+CELL],[u,v+CELL]];
    poly(c,square.map(p=>project(...p)),'#66704a');
  }
  c.restore();
}

// Domestic details are kept separate from the bed geometry and retain the
// same seeded feature types, approximate sizes and seasonal appearances.
function tree(c,p,k,phase,frozen,lod,seed){
  const h=k*2.3,crown=up(p,h);stroke(c,p,up(p,h*.8),'#5a4430',k*.2);
  if(phase==='Dormant'||frozen){for(let i=0;i<6;i++){const a=-Math.PI/2+(i-2.5)*.45,b=up(p,h*(.6+(i%2)*.15));stroke(c,b,[b[0]+Math.cos(a)*k*1.1,b[1]+Math.sin(a)*k*1.1],'#5f4b38',k*.07);}return;}
  const tones=['#3b5432','#4a6539','#58733f','#677f48'];
  for(let i=0;i<(lod===0?11:6);i++){const a=hash(seed,i,923)*Math.PI*2,d=Math.sqrt(hash(seed,i,924))*k*.6;
    oval(c,[crown[0]+Math.cos(a)*d,crown[1]+Math.sin(a)*d*.8],k*(.38+hash(seed,i,925)*.18),k*(.32+hash(seed,i,926)*.14),tones[i%4]);}
  if(lod===0&&(phase==='Planting'||phase==='Harvest'))for(let i=0;i<9;i++)oval(c,[crown[0]+(hash(seed,i,921)-.5)*k*1.6,crown[1]+(hash(seed,i,922)-.5)*k*1.2],k*.07,k*.06,phase==='Harvest'?'#a8402c':'#ead9d6');
}
function skeps(c,p,k,phase,frozen){const a=[p[0]-k*.8,p[1]],b=[p[0]+k*.8,p[1]-k*.1];for(const q of [a,b])stroke(c,q,up(q,k*.45),'#4e3c2a',k*.1);stroke(c,up(a,k*.45),up(b,k*.45),'#7a6040',k*.16);for(const t of [.2,.55,.9]){const q=up(mix(a,b,t),k*.5);poly(c,[[q[0]-k*.28,q[1]],[q[0]-k*.26,q[1]-k*.35],[q[0],q[1]-k*.55],[q[0]+k*.26,q[1]-k*.35],[q[0]+k*.28,q[1]]],frozen?'#e0e4e2':'#b89a5c');}}
function coop(c,p,k,phase,frozen,lod,seed){const w=k*.6,h=k*.55;poly(c,[[p[0]-w,p[1]],[p[0]-w,p[1]-h],[p[0]+w,p[1]-h-k*.1],[p[0]+w,p[1]-k*.1]],'#6f5a40');poly(c,[[p[0]-w*1.15,p[1]-h],[p[0],p[1]-h-k*.55],[p[0]+w*1.15,p[1]-h-k*.1]],frozen?'#e5ebee':'#a68b55');if(!frozen&&lod===0)for(let i=0;i<3;i++)oval(c,[p[0]+(hash(seed,i,931)-.2)*k*1.6,p[1]+hash(seed,i,932)*k*.5+k*.1],k*.14,k*.1,i===1?'#7f5a3a':'#ddd5c2');}
function sty(c,p,k,phase,frozen,lod){const w=k*.85,corners=[[p[0]-w,p[1]],[p[0],p[1]-w*.5],[p[0]+w,p[1]],[p[0],p[1]+w*.5]];poly(c,corners,frozen?'#d6dcdc':'#5f4934');poly(c,[[p[0]-k*.45,p[1]-w*.5],[p[0],p[1]-w*.5-k*.5],[p[0]+k*.45,p[1]-w*.5]],frozen?'#e5ebee':'#9c8550');if(!frozen&&lod===0)oval(c,[p[0]+k*.1,p[1]],k*.32,k*.18,'#c99a8e');for(let i=1;i<4;i++)stroke(c,up(corners[i],k*.3),up(corners[(i+1)%4],k*.3),'#75603f',k*.12);}
function midden(c,p,k,phase,frozen){poly(c,[[p[0]-k*.7,p[1]],[p[0]-k*.3,p[1]-k*.4],[p[0]+k*.2,p[1]-k*.48],[p[0]+k*.7,p[1]-k*.1],[p[0]+k*.5,p[1]+k*.12]],frozen?'#dfe5e6':'#4a3828');stroke(c,[p[0]+k*.5,p[1]],[p[0]+k*.2,p[1]-k],'#6b5236',k*.06);}
function butt(c,p,k,phase,frozen){const w=k*.3,h=k*.7;poly(c,[[p[0]-w,p[1]],[p[0]-w,p[1]-h],[p[0]+w,p[1]-h],[p[0]+w,p[1]]],'#6f5337');for(const t of [.25,.75])stroke(c,[p[0]-w,p[1]-h*t],[p[0]+w,p[1]-h*t],'#3b3126',k*.06);oval(c,[p[0],p[1]-h],w,w*.42,frozen?'#e6edf0':'#566e72');}
const PAINT={tree,skeps,coop,sty,midden,butt};
const featureHeight=(kind,k)=>kind==='tree'?k*3.6:kind==='skeps'?k*1.4:k*1.6;

function fence(c,a,b,frozen,lod,k,seed){const length=Math.hypot(b[0]-a[0],b[1]-a[1]);if(length<.01)return;
  const h=k*FENCE_HEIGHT;c.lineCap='butt';stroke(c,[a[0]+k*.1,a[1]+k*.06],[b[0]+k*.1,b[1]+k*.06],'#1c271c2e',k*.12);
  if(lod===0){stroke(c,up(a,h*.74),up(b,h*.74),'#5e4a33',k*.03);const pales=Math.max(2,Math.round(length/(k*.1)));
    for(let i=0;i<=pales;i++){const r=hash(seed,i,942),q=mix(a,b,i/pales),top=h*(.86+r*.12);
      stroke(c,q,[q[0]+(hash(seed,i,943)-.5)*k*.025,q[1]-top],frozen?'#8a8577':r>.66?'#8a7454':r>.33?'#7a6649':'#6b583f',k*.032);}
    stroke(c,up(a,h*.32),up(b,h*.32),'#6b5639',k*.028);
  }else for(const z of [.32,.74])stroke(c,up(a,h*z),up(b,h*z),'#6a5538',k*.05);
  const posts=Math.max(1,Math.round(length/(k*(lod===0?.75:1))));
  for(let i=0;i<=posts;i++){const q=mix(a,b,i/posts);stroke(c,q,up(q,h*1.1),'#47372a',k*(lod===0?.05:.07));}
  if(frozen)stroke(c,up(a,h*.95),up(b,h*.95),'#eef3f4',k*.035);
}
function gate(c,a,b,frozen,k){const h=k*FENCE_HEIGHT;for(const p of [a,b])stroke(c,p,up(p,h*1.2),'#3f3123',k*.06);for(const z of [.25,.55,.85])stroke(c,up(a,h*z),up(b,h*z),'#8a6e4a',k*.03);stroke(c,up(a,h*.25),up(b,h*.85),'#74593a',k*.025);}
function fenceRuns(garden,house){const runs=[];for(const [edge,{a,b,out,cells}] of polyEdges(fieldPoly(garden)).entries()){
  const n=Math.max(1,cells);let start=-1;
  for(let i=0;i<=n;i++){let open=i<n;if(open){const t=(i+.5)/n,u=a[0]+(b[0]-a[0])*t+out[0]*CELL*.5,v=a[1]+(b[1]-a[1])*t+out[1]*CELL*.5;open=!fieldContains(house,u,v);}
    if(open){if(start<0)start=i;continue;}if(start>=0)runs.push({edge,a:mix(a,b,start/n),b:mix(a,b,i/n),t0:start/n,t1:i/n});start=-1;
  }}return runs;}

export function makeGardenArt(garden,house,{frozen,lod,phase,gates=[],seed=1}){
  const k=unit(),layout=gardenLayout(garden,house,seed),res=[3.2,.91,.55][lod]??.55;
  const corners=fieldPoly(garden).map(p=>project(...p)),xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]);
  const ground=structureSurface([Math.min(...xs)-2,Math.min(...ys)-k,Math.max(...xs)+2,Math.max(...ys)+2],c=>paintBeds(c,layout,garden,phase,frozen,lod,seed),res);
  const pieces=[];
  if(lod<2)for(const {kind,cell} of layout.features){const p=centre(...cell),kf=k*FEATURE_SCALE,height=featureHeight(kind,kf);
    const surface=structureSurface([p[0]-kf*2,p[1]-height,p[0]+kf*2,p[1]+kf*.8],c=>PAINT[kind](c,p,kf,phase,frozen,lod,seed+cell[0]*31+cell[1]*17),res);
    const at=[cell[0]+CELL/2,cell[1]+CELL/2];pieces.push({surface,a:at,b:at});}
  const runs=fenceRuns(garden,house);let opening=null;
  for(const g of gates){const run=runs.find(r=>r.edge===g.edge&&g.t>r.t0+.05&&g.t<r.t1-.05);if(run){opening={run,t:(g.t-run.t0)/(run.t1-run.t0)};break;}}
  if(!opening&&runs.length){const run=runs.reduce((best,r)=>Math.hypot(r.b[0]-r.a[0],r.b[1]-r.a[1])>Math.hypot(best.b[0]-best.a[0],best.b[1]-best.a[1])?r:best);opening={run,t:.5};}
  for(const [n,run] of runs.entries()){const tiles=Math.hypot(run.b[0]-run.a[0],run.b[1]-run.a[1]),count=Math.max(1,Math.round(tiles/(CELL*3)));
    for(let j=0;j<count;j++){const ua=mix(run.a,run.b,j/count),ub=mix(run.a,run.b,(j+1)/count),pa=project(...ua),pb=project(...ub);let gap=null;
      if(opening?.run===run){const half=Math.min(.45,CELL*.45/Math.max(tiles,1e-6)),s=(opening.t-half)*count-j,e=(opening.t+half)*count-j;if(e>0&&s<1)gap=[Math.max(0,s),Math.min(1,e)];}
      const pieceSeed=seed*13+n*101+j,bounds=[Math.min(pa[0],pb[0])-k*.4,Math.min(pa[1],pb[1])-k*.7,Math.max(pa[0],pb[0])+k*.4,Math.max(pa[1],pb[1])+k*.3];
      const surface=structureSurface(bounds,c=>{if(!gap){fence(c,pa,pb,frozen,lod,k,pieceSeed);return;}
        if(gap[0]>0)fence(c,pa,mix(pa,pb,gap[0]),frozen,lod,k,pieceSeed);gate(c,mix(pa,pb,gap[0]),mix(pa,pb,gap[1]),frozen,k);
        if(gap[1]<1)fence(c,mix(pa,pb,gap[1]),pb,frozen,lod,k,pieceSeed+7);},res);
      pieces.push({surface,a:ua,b:ub});}}
  return {ground,pieces};
}
