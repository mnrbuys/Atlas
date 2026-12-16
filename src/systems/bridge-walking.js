import { project, unproject, PLACEMENT_CELLS_PER_TILE as GRID } from '../world/grid.js';

const lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const cell=p=>unproject(...p).map(v=>Math.floor(v*GRID));
const key=(a,b)=>`${a},${b}`;
const cellKey=p=>key(...cell(p));
const center=(a,b)=>project((a+.5)/GRID,(b+.5)/GRID);
const step=Math.max(Math.hypot(...project(1/GRID,0)),Math.hypot(...project(0,1/GRID)));
const height=(rise,t)=>rise*(1-t*t*(3-2*t));

export function bridgeWalking(sections){
  const cells=new Map(),edges=new Set(),profiles=new Map();
  const edgeKey=(a,b)=>`${a}/${b}`;
  for(const section of sections??[])for(const {start,end,ramps,rise} of section.bridges??[]){
    if(!ramps?.every(r=>r.samples.length>=2))continue;
    const ramp=r=>r.samples.map(({point,run})=>({point,rise,t:run/r.run}));
    const samples=[...ramp(ramps[0]).reverse(),...ramp(ramps[1])];
    const sequence=[];
    for(let i=1;i<samples.length;i++){
      const a=samples[i-1],b=samples[i];
      const dx=b.point[0]-a.point[0],dy=b.point[1]-a.point[1];
      if(!dx&&!dy)continue;
      // Traverse every grid boundary along the centreline. Simultaneous
      // crossings produce a single diagonal, not an artificial side entry.
      const u=unproject(...a.point).map(v=>v*GRID),v=unproject(...b.point).map(v=>v*GRID);
      const cuts=[0,1];
      for(let j=0;j<2;j++)for(let k=Math.floor(Math.min(u[j],v[j]))+1;k<Math.max(u[j],v[j]);k++){
        const t=(k-u[j])/(v[j]-u[j]);if(t>1e-9&&t<1-1e-9)cuts.push(t);
      }
      cuts.sort((x,y)=>x-y);
      for(let j=1;j<cuts.length;j++){
        if(cuts[j]-cuts[j-1]<1e-9)continue;
        const p=lerp(a.point,b.point,(cuts[j]+cuts[j-1])/2),id=cellKey(p);
        if(sequence.at(-1)!==id)sequence.push(id);
      }
      // Index the profile near the path, not over the entire map.
      const pad=step*1.5;
      const corners=[[Math.min(a.point[0],b.point[0])-pad,Math.min(a.point[1],b.point[1])-pad],
        [Math.max(a.point[0],b.point[0])+pad,Math.max(a.point[1],b.point[1])+pad]];
      const [lo,hi]=corners;
      const box=[lo,[lo[0],hi[1]],hi,[hi[0],lo[1]]].map(cell);
      for(let x=Math.min(...box.map(p=>p[0]));x<=Math.max(...box.map(p=>p[0]));x++)
        for(let y=Math.min(...box.map(p=>p[1]));y<=Math.max(...box.map(p=>p[1]));y++){
          const id=key(x,y);if(!profiles.has(id))profiles.set(id,[]);profiles.get(id).push({a,b,dx,dy});
        }
    }
    if(sequence.length<3)continue;
    for(const [i,id] of sequence.entries()){
      const foot=i===0||i===sequence.length-1;
      cells.set(id,(cells.get(id)??true)&&foot);
      if(i){const prev=sequence[i-1];edges.add(edgeKey(prev,id));edges.add(edgeKey(id,prev));}
    }
  }
  return {
    has:(a,b)=>cells.has(key(a,b)),
    linked:(a,b,c,d)=>edges.has(edgeKey(key(a,b),key(c,d))),
    allows(a,b,c,d){
      const p=key(a,b),q=key(c,d),from=cells.get(p),to=cells.get(q);
      if(p===q)return true;
      if(from!==undefined&&to!==undefined)return edges.has(edgeKey(p,q));
      return from!==false&&to!==false;
    },
    display(x,y){
      const id=cellKey([x,y]);
      if(!cells.has(id))return [x,y];
      let best=Infinity,hit=null;
      for(const {a,b,dx,dy} of profiles.get(id)??[]){
        const t=Math.max(0,Math.min(1,((x-a.point[0])*dx+(y-a.point[1])*dy)/(dx*dx+dy*dy)));
        const p=lerp(a.point,b.point,t),dist=(x-p[0])**2+(y-p[1])**2;
        if(dist<best){best=dist;hit={p,z:height(a.rise,a.t+(b.t-a.t)*t)};}
      }
      if(!hit)return [x,y];
      // Keep the ground approach continuous; centre the walker by the deck.
      const w=Math.min(1,hit.z/.75);
      return [x+(hit.p[0]-x)*w,y+(hit.p[1]-y)*w-hit.z];
    },
  };
}
