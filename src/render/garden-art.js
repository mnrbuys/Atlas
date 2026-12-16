import { hash } from '../math.js';
import { PLACEMENT_CELL_SIZE as CELL, project } from '../world/grid.js';
import { structureSurface } from './building-art.js';
import { fieldPoly, polyEdges } from '../systems/field-shape.js';
import { gardenRows, edgeDistance, insidePolygon } from './garden-geometry.js';
import { paintGardenMargin, paintWeatheredFence, paintWeatheredGate } from './garden-fence-terrain.js';
import { domesticLayout, paintDomestic } from './garden-domestic.js';

const SOIL={Planting:'#5d4532',Growing:'#58422f',Harvest:'#56412f',Dormant:'#5a4636'};
const CROPS=['worts','leeks','onions','beans','peas','herbs'];
const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const unit=()=>{const a=project(0,0),b=project(CELL,0);return Math.hypot(b[0]-a[0],b[1]-a[1]);};
const stroke=(c,a,b,col,w)=>{c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=col;c.lineWidth=w;c.stroke();};
const oval=(c,p,rx,ry,col)=>{c.beginPath();c.ellipse(p[0],p[1],Math.max(.01,rx),Math.max(.01,ry),0,0,Math.PI*2);c.fillStyle=col;c.fill();};
const fill=(c,pts,col)=>{c.beginPath();pts.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));c.closePath();c.fillStyle=col;c.fill();};

export function gardenLayout(garden,house,seed){
  const features=domesticLayout(garden,house,seed);
  const rows=gardenRows(garden,features.map(f=>f.cell));
  return {...rows,features};
}
function plant(c,crop,[x,y],k,phase,frozen,lod,r){
  if(phase==='Dormant'&&crop!=='worts'&&crop!=='leeks')return;
  const grow=phase==='Planting'?.35:phase==='Growing'?.75:phase==='Dormant'?.6:1;
  x+=(r-.5)*k*.035;y+=(hash(r*71,3,917)-.5)*k*.02;
  const w=Math.max(.015,.018*k);
  if(phase==='Planting'){oval(c,[x,y],k*.026,k*.017,'#7f9853');return;}
  switch(crop){
    case 'worts':{const s=k*.07*grow;oval(c,[x,y],s*1.15,s*.7,frozen?'#91a197':'#567057');oval(c,[x-s*.25,y-s*.3],s*.75,s*.5,frozen?'#c9d3d3':'#6f8b67');break;}
    case 'leeks':{const h=k*.19*grow;stroke(c,[x,y],[x-h*.2,y-h],frozen?'#9aa99a':'#668353',w);stroke(c,[x,y],[x+h*.25,y-h*.8],frozen?'#b7c3b7':'#83a068',w);break;}
    case 'onions':{const h=k*.11*grow;if(phase==='Harvest')oval(c,[x,y],k*.022,k*.016,'#b29466');stroke(c,[x,y],[x-h*.3,y-h],'#7a945c',w);stroke(c,[x,y],[x+h*.3,y-h*.9],'#8da66b',w);break;}
    case 'beans':case 'peas':{const h=k*.3*grow;if(r>.5)stroke(c,[x,y],[x,y-h],'#6b5640',w*.8);const green=crop==='beans'?['#4b6542','#5f7a4d']:['#5b7449','#6f8857'];oval(c,[x,y-h*.3],k*.045,k*.06*grow,green[0]);oval(c,[x+k*.012,y-h*.62],k*.034,k*.045*grow,green[1]);break;}
    default:{const s=k*.065*grow;oval(c,[x,y],s,s*.6,r>.5?'#758560':'#86936d');if(lod===0&&r>.82)oval(c,[x,y-s*.5],k*.012,k*.01,'#c9a33a');}
  }
}
function paintBeds(c,layout,garden,phase,frozen,lod,seed){
  const k=unit(),outline=layout.polygon.map(p=>project(...p));
  c.save();c.beginPath();outline.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));c.closePath();c.clip();
  fill(c,outline,frozen?'#d3dadb':'#7b6c4f');
  const across=layout.across;
  // A compact household garden has a narrow main route and smaller gaps
  // between irregular growing sections. No new walkability rules are added.
  const houseFacing=layout.features[0]?.cell;
  for(const [index,run] of layout.rows.entries()){
    const points=run.points,first=points[0],last=points.at(-1);
    const variation=hash(seed,run.index,951),width=CELL*(.19+.075*variation);
    const corners=[[first[0]+across[0]*width,first[1]+across[1]*width],
      [last[0]+across[0]*width,last[1]+across[1]*width],
      [last[0]-across[0]*width,last[1]-across[1]*width],
      [first[0]-across[0]*width,first[1]-across[1]*width]];
    const crop=CROPS[Math.floor(hash(seed,run.index*37+Math.floor(index/3),903)*CROPS.length)];
    // Every few strips are left as trodden access routes. Otherwise the
    // bed remains a continuous polygon clipped to the actual plot.
    const path=run.index%7===5;
    fill(c,corners.map(p=>project(...p)),frozen?'#c6cdce':path?'#8a7858':SOIL[phase]);
    if(path)continue;
    if(lod===0&&!frozen)stroke(c,project(...first),project(...last),'#46342566',k*.018);
    if(lod===2){if(!frozen&&phase!=='Dormant')stroke(c,project(...first),project(...last),'#5d7650aa',k*.09);continue;}
    for(let j=1;j<points.length-1;j++){
      const p=points[j],r=hash(seed,index*127+j,914);
      if(r<.10||(phase==='Harvest'&&r<.19&&crop!=='beans'&&crop!=='peas'))continue;
      if(edgeDistance(layout.polygon,...p)<layout.margin+CELL*.04)continue;
      plant(c,crop,project(...p),k,phase,frozen,lod,r);
    }
  }
  // Unworked domestic clearings stay near their props rather than forming
  // conspicuous square green pads on the growing beds.
  if(!frozen)for(const {cell} of layout.features){
    const u=cell[0]+CELL/2,v=cell[1]+CELL/2,p=project(u,v);
    oval(c,p,k*.36,k*.17,'#706c4c');
    if(lod===0)for(let i=0;i<5;i++){
      const q=[p[0]+(hash(seed,i+u*100,961)-.5)*k*.6,p[1]+(hash(seed,i+v*100,962)-.5)*k*.2];
      oval(c,q,k*.025,k*.012,'#596a46');
    }
  }
  paintGardenMargin(c,garden,{frozen,lod,seed});
  c.restore();
}
function fenceRuns(garden,house){
  const runs=[];
  for(const [edge,{a,b,out,cells}] of polyEdges(fieldPoly(garden)).entries()){
    const n=Math.max(1,cells);let start=-1;
    for(let i=0;i<=n;i++){
      let open=i<n;
      if(open){const t=(i+.5)/n,u=a[0]+(b[0]-a[0])*t+out[0]*CELL*.5,v=a[1]+(b[1]-a[1])*t+out[1]*CELL*.5;
        open=!(u>=house.u0&&u<house.u1&&v>=house.v0&&v<house.v1);}
      if(open){if(start<0)start=i;continue;}
      if(start>=0)runs.push({edge,a:mix(a,b,start/n),b:mix(a,b,i/n),t0:start/n,t1:i/n});
      start=-1;
    }
  }
  return runs;
}
export function makeGardenArt(garden,house,{frozen,lod,phase,gates=[],seed=1}){
  const k=unit(),layout=gardenLayout(garden,house,seed),res=[3.2,.91,.55][lod]??.55;
  const corners=fieldPoly(garden).map(p=>project(...p)),xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]);
  const ground=structureSurface([Math.min(...xs)-2,Math.min(...ys)-k,Math.max(...xs)+2,Math.max(...ys)+2],c=>paintBeds(c,layout,garden,phase,frozen,lod,seed),res);
  const pieces=[];
  if(lod<2)for(const {kind,cell} of layout.features){
    const p=project(cell[0]+CELL/2,cell[1]+CELL/2),kf=k*.52;
    const height=kind==='fruitTree'?kf*3.4:kf*1.8;
    const surface=structureSurface([p[0]-kf*2,p[1]-height,p[0]+kf*2,p[1]+kf*.8],
      c=>paintDomestic(c,kind,p,kf,phase,frozen,lod,seed+cell[0]*31+cell[1]*17),res);
    const at=[cell[0]+CELL/2,cell[1]+CELL/2];pieces.push({surface,a:at,b:at});
  }
  const runs=fenceRuns(garden,house);let opening=null;
  for(const g of gates){const run=runs.find(r=>r.edge===g.edge&&g.t>r.t0+.05&&g.t<r.t1-.05);if(run){opening={run,t:(g.t-run.t0)/(run.t1-run.t0)};break;}}
  if(!opening&&runs.length){const run=runs.reduce((best,r)=>Math.hypot(r.b[0]-r.a[0],r.b[1]-r.a[1])>Math.hypot(best.b[0]-best.a[0],best.b[1]-best.a[1])?r:best);opening={run,t:.5};}
  for(const [n,run] of runs.entries()){
    const tiles=Math.hypot(run.b[0]-run.a[0],run.b[1]-run.a[1]),count=Math.max(1,Math.round(tiles/(CELL*3)));
    for(let j=0;j<count;j++){
      const ua=mix(run.a,run.b,j/count),ub=mix(run.a,run.b,(j+1)/count),pa=project(...ua),pb=project(...ub);let gap=null;
      if(opening?.run===run){const half=Math.min(.45,CELL*.45/Math.max(tiles,1e-6)),s=(opening.t-half)*count-j,e=(opening.t+half)*count-j;if(e>0&&s<1)gap=[Math.max(0,s),Math.min(1,e)];}
      const pieceSeed=seed*13+n*101+j,bounds=[Math.min(pa[0],pb[0])-k*.4,Math.min(pa[1],pb[1])-k*.7,Math.max(pa[0],pb[0])+k*.4,Math.max(pa[1],pb[1])+k*.3];
      const surface=structureSurface(bounds,c=>{
        if(!gap){paintWeatheredFence(c,pa,pb,{frozen,lod,k,seed:pieceSeed});return;}
        if(gap[0]>0)paintWeatheredFence(c,pa,mix(pa,pb,gap[0]),{frozen,lod,k,seed:pieceSeed});
        paintWeatheredGate(c,mix(pa,pb,gap[0]),mix(pa,pb,gap[1]),{frozen,k});
        if(gap[1]<1)paintWeatheredFence(c,mix(pa,pb,gap[1]),pb,{frozen,lod,k,seed:pieceSeed+7});
      },res);
      pieces.push({surface,a:ua,b:ub});
    }
  }
  return {ground,pieces};
}
