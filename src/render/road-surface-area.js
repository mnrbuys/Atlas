import { mix } from '../math.js';
import { PLACEMENT_CELL_SIZE, project } from '../world/grid.js';
import { Road } from '../world/roads.js';
import { roadSurfacePattern } from './road-material.js';
import { roadFootprintCells } from './roads.js';

const key=(u,v)=>`${u},${v}`;
const directions=[[0,-1],[1,0],[0,1],[-1,0]];
const cellsBySegment=new WeakMap();

function occupiedCells(segments){
  const covered=new Map();
  for(const segment of segments){
    let cells=cellsBySegment.get(segment);
    if(!cells){cells=[...roadFootprintCells([segment])];cellsBySegment.set(segment,cells);}
    for(const cell of cells)covered.set(key(cell.u,cell.v),cell);
  }
  return covered;
}

function diagonalVerges(areas,covered){
  const step=PLACEMENT_CELL_SIZE,notches=new Map(),bevels=new Map();
  for(const {u,v} of areas.values())for(const [du,dv] of directions){
    const x=u+du*step,y=v+dv*step,id=key(x,y);
    if(covered.has(id)||notches.has(id))continue;
    const sides=directions.filter(([a,b])=>covered.has(key(x+a*step,y+b*step)));
    let notch=null;
    if(sides.length===2){
      const dx=sides[0][0]+sides[1][0],dy=sides[0][1]+sides[1][1];
      if(dx&&dy&&sides.every(([a,b])=>areas.has(key(x+a*step,y+b*step)))
        &&areas.has(key(x+dx*step,y+dy*step)))notch={x,y,dx,dy};
    }
    notches.set(id,notch);
  }
  // A repeated, same-facing notch is a diagonal verge. Bridge the two
  // exposed tips on each step, leaving isolated corners and grass lanes.
  for(const [id,notch] of notches){
    if(!notch)continue;
    const {x,y,dx,dy}=notch;
    const continues=[-1,1].some(sign=>{
      const next=notches.get(key(x+dx*step*sign,y-dy*step*sign));
      return next?.dx===dx&&next.dy===dy;
    });
    if(!continues)continue;
    const u=x+Math.max(0,dx)*step,v=y+Math.max(0,dy)*step;
    const tip=project(u,v),a=project(u-dx*step,v),b=project(u,v-dy*step);
    bevels.set(id,dx*dy>0?[tip,a,b]:[tip,b,a]);
  }
  return bevels;
}

const midpoint=(a,b)=>[mix(a[0],b[0],.5),mix(a[1],b[1],.5)];
function triangle(path,a,b,c){
  path.moveTo(...a);path.lineTo(...b);path.lineTo(...c);path.closePath();
}

export function paintRoadSurfaceAreas(ctx,segments,surface,tier,baseColor){
  const covered=occupiedCells(segments),areas=new Map(),step=PLACEMENT_CELL_SIZE;
  // An edge-connected 2 × 2 road patch is wide enough to use a common bed.
  // Do not fill empty cells inside a road loop or across a grass median.
  for(const [id,cell] of covered){
    const {u,v}=cell;
    const right=key(u+step,v),lower=key(u,v+step),diagonal=key(u+step,v+step);
    if(!covered.has(right)||!covered.has(lower)||!covered.has(diagonal))continue;
    for(const member of [id,right,lower,diagonal])areas.set(member,covered.get(member));
  }
  if(!areas.size)return;
  const bevels=diagonalVerges(areas,covered);
  const area=new Path2D(),verge=new Path2D(),tips=new Map();
  const edge=(a,b)=>{verge.moveTo(...a);verge.lineTo(...b);};
  // Balance each filled notch with cuts at the adjoining convex tips. This
  // runs the verge through the middle of the steps and preserves lane width.
  for(const [tip,a,b] of bevels.values()){
    const left=midpoint(tip,a),right=midpoint(tip,b);
    triangle(area,tip,left,right);
    edge(left,right);
    for(const [point,mid] of [[a,left],[b,right]]){
      const id=key(...point);
      const shared=tips.get(id)??{point,mids:[]};
      shared.mids.push(mid);
      tips.set(id,shared);
    }
  }
  for(const {point,mids} of tips.values()){
    if(mids.length!==2)continue;
    const [a,b]=mids;
    const positive=(a[0]-point[0])*(b[1]-point[1])>(a[1]-point[1])*(b[0]-point[0]);
    triangle(area,point,...(positive?[b,a]:[a,b]));
    edge(a,b);
  }
  for(const {u,v,corners} of areas.values()){
    area.moveTo(...corners[0]);
    for(let i=1;i<4;i++)area.lineTo(...corners[i]);
    area.closePath();
    for(const [i,[du,dv]] of directions.entries()){
      const neighbour=key(u+du*step,v+dv*step);
      if(covered.has(neighbour))continue;
      const a=corners[i],b=corners[(i+1)%4],bevel=bevels.get(neighbour);
      if(!bevel){edge(a,b);continue;}
      const tip=key(...a)===key(...bevel[0])?b:a;
      if(tips.get(key(...tip)).mids.length===1)edge(tip,midpoint(a,b));
    }
  }
  ctx.save();
  ctx.strokeStyle=baseColor;
  ctx.globalAlpha=.42;ctx.lineWidth=1.2;ctx.stroke(verge);ctx.globalAlpha=1;
  ctx.fillStyle=tier===2?roadSurfacePattern(ctx,surface):baseColor;
  ctx.fill(area);
  ctx.restore();
}
