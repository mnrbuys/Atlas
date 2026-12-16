import { hash } from '../math.js';
import { fieldCells, fieldContains } from '../systems/field-shape.js';
import { PLACEMENT_CELL_SIZE as CELL, project } from '../world/grid.js';

const KINDS=['woodpile','barrels','rack','skeps','coop','midden','fruitTree','herbs','tools'];
const centre=cell=>[cell[0]+CELL/2,cell[1]+CELL/2];
const closeToHouse=(cell,house)=>{
  const [u,v]=centre(cell);
  const dx=Math.max(house.u0-u,0,u-house.u1),dy=Math.max(house.v0-v,0,v-house.v1);
  return Math.hypot(dx,dy);
};
// Choose deliberately: domestic items near the house, trees further away,
// with at least two cells between major features. Seeded for save stability.
export function domesticLayout(garden,house,seed){
  const cells=fieldCells(garden);
  const count=cells.length<=30?1:cells.length<=55?2:3;
  const available=cells.filter(([u,v])=>!fieldContains(house,u+CELL/2,v+CELL/2));
  const ordered=available.map((cell,i)=>({cell,dist:closeToHouse(cell,house),r:hash(seed,i,921)}));
  const features=[];
  for(let i=0;i<count;i++){
    const kind=KINDS[Math.floor(hash(seed,i,922)*KINDS.length)];
    const preferFar=kind==='fruitTree'||kind==='midden';
    const candidates=ordered.filter(({cell})=>features.every(f=>Math.hypot(f.cell[0]-cell[0],f.cell[1]-cell[1])>=CELL*2.2));
    candidates.sort((a,b)=>(preferFar?b.dist-a.dist:a.dist-b.dist)+(a.r-b.r)*CELL*1.2);
    if(!candidates.length)break;
    features.push({kind,cell:candidates[0].cell});
  }
  return features;
}
const stroke=(c,a,b,col,w)=>{c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=col;c.lineWidth=w;c.stroke();};
const ellipse=(c,p,rx,ry,col)=>{c.beginPath();c.ellipse(p[0],p[1],rx,ry,0,0,Math.PI*2);c.fillStyle=col;c.fill();};
// All props remain deliberately small, subdued and weathered.
export function paintDomestic(c,kind,point,k,phase,frozen,lod,seed){
  const [x,y]=point,wood='#70583e',dark='#453827',straw='#a18b59';
  if(kind==='woodpile'){
    for(let i=0;i<6;i++){const q=[x+(i%3-1)*k*.24,y-Math.floor(i/3)*k*.16];ellipse(c,q,k*.14,k*.085,i%2?wood:'#8c7351');ellipse(c,[q[0]-k*.035,q[1]],k*.045,k*.04,'#aa9069');}
    stroke(c,[x-k*.5,y+k*.13],[x+k*.5,y+k*.13],dark,k*.07);
  }else if(kind==='barrels'){
    for(const dx of [-.23,.17]){const q=[x+dx*k,y];ellipse(c,[q[0],q[1]-k*.32],k*.17,k*.07,dark);stroke(c,[q[0]-k*.17,y],[q[0]-k*.17,y-k*.32],wood,k*.16);stroke(c,[q[0]+k*.17,y],[q[0]+k*.17,y-k*.32],wood,k*.16);ellipse(c,[q[0],q[1]-k*.32],k*.17,k*.07,straw);}
  }else if(kind==='rack'){
    for(const dx of [-.4,.4])stroke(c,[x+dx*k,y],[x+dx*k,y-k*.8],wood,k*.07);
    stroke(c,[x-k*.4,y-k*.72],[x+k*.4,y-k*.72],wood,k*.07);
    for(let i=0;i<5;i++)stroke(c,[x+(i-2)*k*.15,y-k*.7],[x+(i-2)*k*.15,y-k*.35],i%2?straw:'#8a7d55',k*.04);
  }else if(kind==='skeps'){
    for(let i=0;i<3;i++){const q=[x+(i-1)*k*.26,y-k*.2];ellipse(c,q,k*.13,k*.17,straw);stroke(c,[q[0]-k*.13,q[1]],[q[0]+k*.13,q[1]],wood,k*.025);}
    stroke(c,[x-k*.5,y],[x+k*.5,y],wood,k*.07);
  }else if(kind==='coop'){
    c.fillStyle=wood;c.fillRect(x-k*.32,y-k*.45,k*.64,k*.4);
    c.beginPath();c.moveTo(x-k*.42,y-k*.45);c.lineTo(x,y-k*.8);c.lineTo(x+k*.42,y-k*.45);c.closePath();c.fillStyle=frozen?'#c8cecb':straw;c.fill();
    if(!frozen&&lod===0)ellipse(c,[x+k*.35,y+k*.1],k*.1,k*.07,'#c5b9a1');
  }else if(kind==='midden'){
    ellipse(c,[x,y],k*.5,k*.23,frozen?'#a9b4ad':'#574735');
    for(let i=0;i<5;i++)stroke(c,[x+(i-2)*k*.13,y-k*.08],[x+(i-2)*k*.13+k*.1,y-k*.28],straw,k*.035);
  }else if(kind==='fruitTree'){
    stroke(c,[x,y],[x,y-k*1.45],wood,k*.12);
    if(phase!=='Dormant'&&!frozen){for(let i=0;i<7;i++){const a=hash(seed,i,924)*Math.PI*2,r=k*(.22+.28*hash(seed,i,925));ellipse(c,[x+Math.cos(a)*r,y-k*1.45+Math.sin(a)*r*.6],k*.34,k*.25,i%2?'#536c42':'#647a4b');}}
    else for(let i=0;i<4;i++)stroke(c,[x,y-k*(.9+i*.1)],[x+(i-1.5)*k*.3,y-k*(1.3+i*.1)],wood,k*.04);
  }else if(kind==='herbs'){
    for(let i=0;i<7;i++){const q=[x+(hash(seed,i,926)-.5)*k*.8,y+(hash(seed,i,927)-.5)*k*.35];ellipse(c,q,k*.12,k*.07,i%2?'#728466':'#647958');}
  }else{
    stroke(c,[x-k*.3,y],[x+k*.35,y-k*.7],wood,k*.06);
    stroke(c,[x+k*.1,y-k*.55],[x+k*.4,y-k*.55],'#929086',k*.09);
    ellipse(c,[x-k*.24,y],k*.18,k*.09,straw);
  }
}
