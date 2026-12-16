import { hash } from '../math.js';
import { PLACEMENT_CELL_SIZE as CELL, project } from '../world/grid.js';
import { structureSurface } from './building-art.js';
import { fieldCells, fieldPoly, polyEdges } from '../systems/field-shape.js';
import { gardenRows, edgeDistance, insidePolygon } from './garden-geometry.js';
import { paintGardenMargin, paintWeatheredFence, paintWeatheredGate } from './garden-fence-terrain.js';
import { domesticLayout, paintDomestic } from './garden-domestic.js';
import { gardenFenceGate } from './garden-gate-location.js';

const SOIL={Planting:'#5d4532',Growing:'#58422f',Harvest:'#56412f',Dormant:'#5a4636'};
const CROPS=['worts','leeks','onions','beans','peas','herbs'];
const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const unit=()=>{const a=project(0,0),b=project(CELL,0);return Math.hypot(b[0]-a[0],b[1]-a[1]);};
const stroke=(c,a,b,col,w)=>{c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=col;c.lineWidth=w;c.stroke();};
const oval=(c,p,rx,ry,col)=>{c.beginPath();c.ellipse(p[0],p[1],Math.max(.01,rx),Math.max(.01,ry),0,0,Math.PI*2);c.fillStyle=col;c.fill();};
const fill=(c,pts,col)=>{c.beginPath();pts.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));c.closePath();c.fillStyle=col;c.fill();};
export function gardenLayout(garden,house,seed){
  const features=domesticLayout(garden,house,seed);
  return {...gardenRows(garden,features.map(f=>f.cell)),features};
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

// Soft, overlapping colour patches stay visible when the plot is zoomed out.
function smudge(c,[x,y],rx,ry,colour){
  c.save();c.translate(x,y);c.scale(rx,ry);
  const g=c.createRadialGradient(0,0,0,0,0,1);
  g.addColorStop(0,colour);g.addColorStop(1,colour.slice(0,7)+'00');
  c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
}
function paintWorkedSoil(c,garden,k,lod,seed){
  for(const [i,[u,v]] of fieldCells(garden).entries()){
    const r=hash(seed,i,971),s=hash(seed,i,972);
    const p=project(u+CELL*(.2+.6*r),v+CELL*(.2+.6*s));
    if(r>.37)smudge(c,p,k*(.7+s*.95),k*(.32+s*.34),r>.68?'#362a2052':'#a48b6140');
    if(lod===0&&s>.48){
      oval(c,p,k*(.035+r*.05),k*.027,'#3b2d2460');
      oval(c,[p[0]-.025*k,p[1]-.02*k],k*.026,k*.012,'#aa8c6255');
    }
  }
}
function paintBrokenVerge(c,polygon,gate,k,lod,seed){
  for(const [e,{a,b,out,cells}] of polyEdges(polygon).entries()){
    const n=Math.max(1,cells);
    for(let i=0;i<n;i++){
      const r=hash(seed,e*997+Math.floor(i/2),973);
      if(r<.55)continue;
      const q=mix(a,b,(i+.2+.55*hash(seed,e*997+i,974))/n);
      if(gate&&Math.hypot(q[0]-gate.mid[0],q[1]-gate.mid[1])<CELL*.85)continue;
      const p=project(q[0]-out[0]*CELL*.18,q[1]-out[1]*CELL*.18);
      smudge(c,p,k*(.48+r*.32),k*.25,'#68774b99');
      if(lod===0)for(let j=-1;j<=1;j++){
        const x=p[0]+j*k*.075,y=p[1]+Math.abs(j)*k*.015;
        stroke(c,[x,y],[x+j*k*.04,y-k*(.065+r*.055)],'#78845288',k*.019);
      }
    }
  }
}
function wornTrack(c,polygon,gate,k,seed){
  if(!gate)return [];
  const d=[(gate.inside[0]-gate.mid[0])/(CELL*.65),(gate.inside[1]-gate.mid[1])/(CELL*.65)];
  const patches=[];
  // Short and tapered. Stop at the first edge on a narrow or concave plot.
  for(let i=0;i<10;i++){
    const t=i/10,r=hash(seed,i,975),bend=(hash(seed,1,976)-.5)*CELL*.65*t*t;
    const q=[gate.mid[0]+d[0]*CELL*(.07+i*.23)-d[1]*bend,gate.mid[1]+d[1]*CELL*(.07+i*.23)+d[0]*bend];
    if(!insidePolygon(polygon,...q))break;
    if(i>2&&r<.23)continue;
    const radius=CELL*(.34-.18*t)*(.8+r*.3);
    patches.push({q,radius});
    const alpha=Math.round(94*(1-t)*(.7+.3*r)).toString(16).padStart(2,'0');
    smudge(c,project(...q),k*(radius/CELL)*1.6,k*(radius/CELL)*.82,'#a78e64'+alpha);
  }
  return patches;
}
function paintBeds(c,layout,garden,gate,phase,frozen,lod,seed){
  const k=unit(),outline=layout.polygon.map(p=>project(...p));
  c.save();c.beginPath();outline.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));c.closePath();c.clip();
  fill(c,outline,frozen?'#d3dadb':SOIL[phase]);
  const across=layout.across;
  // Leave the winter treatment alone. In other seasons, broken furrows
  // suggest the existing diagonal rows without painting full-length bands.
  for(const run of layout.rows){
    const points=run.points,first=points[0],last=points.at(-1);
    if(frozen){
      const w=CELL*(.19+.075*hash(seed,run.index,951));
      fill(c,[[first[0]+across[0]*w,first[1]+across[1]*w],[last[0]+across[0]*w,last[1]+across[1]*w],
        [last[0]-across[0]*w,last[1]-across[1]*w],[first[0]-across[0]*w,first[1]-across[1]*w]].map(p=>project(...p)),'#c6cdce');
    }else{
      for(let j=0;j+1<points.length;j+=3){
        const r=hash(seed,run.index*997+j,977);
        if(r<.35)continue;
        const a=points[j],b=mix(a,points[Math.min(j+2,points.length-1)],.5+r*.4);
        stroke(c,project(...a),project(...b),'#30241c55',k*(lod===0?.035:.055));
      }
    }
  }
  let track=[];
  if(!frozen){
    paintWorkedSoil(c,garden,k,lod,seed);
    paintBrokenVerge(c,layout.polygon,gate,k,lod,seed);
    track=wornTrack(c,layout.polygon,gate,k,seed);
  }
  for(const [index,run] of layout.rows.entries()){
    const points=run.points,crop=CROPS[Math.floor(hash(seed,run.index*37+Math.floor(index/3),903)*CROPS.length)];
    if(frozen&&run.index%7===5)continue;
    for(let j=1;j<points.length-1;j++){
      const p=points[j],r=hash(seed,index*127+j,914);
      if(r<.10||(phase==='Harvest'&&r<.19&&crop!=='beans'&&crop!=='peas'))continue;
      if(edgeDistance(layout.polygon,...p)<layout.margin+CELL*.04)continue;
      if(track.some(({q,radius})=>Math.hypot(p[0]-q[0],p[1]-q[1])<radius))continue;
      if(lod<2)plant(c,crop,project(...p),k,phase,frozen,lod,r);
      else if(!frozen&&phase!=='Dormant'&&j%3===1)oval(c,project(...p),k*.11,k*.05,'#5d765077');
    }
  }
  if(!frozen)for(const {cell} of layout.features){
    const u=cell[0]+CELL/2,v=cell[1]+CELL/2,p=project(u,v);
    oval(c,p,k*.36,k*.17,'#706c4c');
    if(lod===0)for(let i=0;i<5;i++){
      const q=[p[0]+(hash(seed,i+u*100,961)-.5)*k*.6,p[1]+(hash(seed,i+v*100,962)-.5)*k*.2];
      oval(c,q,k*.025,k*.012,'#596a46');
    }
  }
  if(frozen)paintGardenMargin(c,garden,{frozen,lod,seed});
  c.restore();
}
export function makeGardenArt(garden,house,{frozen,lod,phase,gates=[],seed=1}){
  const k=unit(),layout=gardenLayout(garden,house,seed),res=[3.2,.91,.55][lod]??.55;
  const {runs,opening,gate}=gardenFenceGate(garden,house,gates);
  const corners=fieldPoly(garden).map(p=>project(...p)),xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]);
  const ground=structureSurface([Math.min(...xs)-2,Math.min(...ys)-k,Math.max(...xs)+2,Math.max(...ys)+2],c=>paintBeds(c,layout,garden,gate,phase,frozen,lod,seed),res);
  const pieces=[];
  if(lod<2)for(const {kind,cell} of layout.features){
    const p=project(cell[0]+CELL/2,cell[1]+CELL/2),kf=k*.52;
    const height=kind==='fruitTree'?kf*3.4:kf*1.8;
    const surface=structureSurface([p[0]-kf*2,p[1]-height,p[0]+kf*2,p[1]+kf*.8],
      c=>paintDomestic(c,kind,p,kf,phase,frozen,lod,seed+cell[0]*31+cell[1]*17),res);
    const at=[cell[0]+CELL/2,cell[1]+CELL/2];pieces.push({surface,a:at,b:at});
  }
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
