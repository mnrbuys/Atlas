import { hash } from '../math.js';
import { project } from '../world/grid.js';
import { buildingBounds, structureSurface } from './building-art.js';

const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const lift=([x,y],z)=>[x,y-z];
const shade=(hex,k)=>'#'+hex.slice(1).match(/../g).map(s=>Math.min(255,Math.round(parseInt(s,16)*k)).toString(16).padStart(2,'0')).join('');
function polygon(c,points,color){c.beginPath();points.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));c.closePath();c.fillStyle=color;c.fill();}
function line(c,a,b,color,width){c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=color;c.lineWidth=width;c.stroke();}
function oval(c,[x,y],rx,ry,color){c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fillStyle=color;c.fill();}
const fronts=[1,2];
const ENTRY_HEIGHT=6.2;

function opening(c,p,t,w,z,h,kind,stone,light,lod){
  const arch=(width,base,height)=>[[t-width,base],[t+width,base],[t+width,base+height*.66],[t+width*.62,base+height*.88],[t,base+height],[t-width*.62,base+height*.88],[t-width,base+height*.66]].map(([u,v])=>p(u,v));
  polygon(c,arch(w*1.25,z,h+.38),shade(stone?'#c5b69a':'#967655',light));
  polygon(c,arch(w,z,h),kind==='door'?'#503a2b':'#302d2a');
  if(kind==='door'){
    if(lod<2){for(const s of [-.54,0,.54])line(c,p(t+s*w,z+.2),p(t+s*w,z+h*.72),'#79563a',.20);line(c,p(t-w*.8,z+h*.35),p(t+w*.8,z+h*.35),'#342d26',.28);}
    if(lod===0)oval(c,p(t+w*.48,z+h*.42),.15,.12,'#b29a6e');
  }else if(kind==='bell'){
    for(const y of [.22,.39,.56])line(c,p(t-w*.83,z+h*y),p(t+w*.83,z+h*y),shade('#806b51',light),.25);
  }else if(lod<2){
    polygon(c,[p(t-w*.73,z+.22),p(t+w*.73,z+.22),p(t+w*.73,z+h*.64),p(t,z+h*.86),p(t-w*.73,z+h*.64)],stone?'#52616a':'#596362');
    line(c,p(t,z+.22),p(t,z+h*.81),'#a2967a',.20);
    if(lod===0)line(c,p(t-w*.7,z+h*.43),p(t+w*.7,z+h*.43),'#9a8d75',.18);
  }
  if(kind!=='door')line(c,p(t-w*1.32,z-.10),p(t+w*1.32,z-.10),shade(stone?'#b4a58c':'#89684b',light),.28);
}

function wallIvy(c,p,h,openings,seed,frozen,light,lod){
  const rect=(l,r,b,t)=>{c.moveTo(...p(l,b));c.lineTo(...p(r,b));c.lineTo(...p(r,t));c.lineTo(...p(l,t));c.closePath();};
  c.save();
  c.beginPath();rect(.015,.985,0,h);c.clip();
  // Intersect one exclusion mask per opening so overlapping clearances never cancel out.
  for(const [t,w,z,height] of openings){
    const margin=w*1.32+.025;
    c.beginPath();rect(-1,2,-1,h+1);rect(t-margin,t+margin,Math.max(-.8,z-.36),z+height+.65);c.clip('evenodd');
  }
  const stem=hash(seed,0,91)<.5?.14:.86;
  const height=Math.min(h-.55,3.8+hash(seed,1,91)*h*.55);
  const phase=hash(seed,2,91)*Math.PI*2;
  const at=t=>p(stem+Math.sin(phase+t*7)*.055+t*(.5-stem)*.12,.28+height*t);
  const n=lod===0?18:lod===1?11:7;
  const foliage=frozen?['#465c46','#667a58','#87977a']:['#324b32','#4b663c','#6c844d'];
  let previous=p(stem,.04);
  for(let i=0;i<n;i++){
    const t=i/(n-1),q=at(t);
    line(c,previous,q,shade(foliage[0],light),.36);
    oval(c,q,(.42+hash(seed,i,92)*.26)*(1-t*.32),.34,shade(foliage[0],light));
    for(let j=0;j<(lod===0?5:3);j++){
      const k=i*5+j,a=hash(seed,k,93)*Math.PI*2,r=hash(seed,k,94);
      const leaf=[q[0]+Math.cos(a)*r*.69,q[1]+Math.sin(a)*r*.42];
      oval(c,leaf,(.16+r*.15)*(1-t*.24),.12+r*.08,shade(foliage[1+(j%2)],light));
    }
    previous=q;
  }
  c.restore();
}

function roofFace(c,a,b,d,e,color,frozen,lod,seed){
  const p=(s,t)=>mix(mix(a,b,s),mix(e,d,s),t);
  polygon(c,[a,b,d,e],frozen?shade('#dbe5e7',color):shade('#65594d',color));
  const rows=lod===0?10:lod===1?6:3;
  for(let j=0;j<rows;j++){
    const t=j/rows,next=(j+1)/rows;
    if(!frozen&&lod<2){
      const n=lod===0?9:5;
      for(let k=0;k<n;k++){
        const l=Math.max(0,(k-(j%2)*.38)/n),r=Math.min(1,(k+1-(j%2)*.38)/n);
        polygon(c,[p(l,t),p(r,t),p(r,next),p(l,next)],shade('#695d50',color*(.89+hash(seed,j*19+k,52)*.22)));
        if(k>0)line(c,p(l,t),p(l,next),'#342e2870',.18);
      }
    }
    line(c,p(0,t),p(1,t),frozen?'#7b89854a':'#332d267a',lod===2?.22:.29);
  }
  line(c,a,b,frozen?'#aab9ba':'#3e342c',.48);
}

function plant(c,p,tree,seed,frozen,lod){
  if(tree){
    const h=10+hash(seed,0,60)*3,w=1.65+hash(seed,1,60)*.55;
    line(c,p,lift(p,h*.75),'#574333',.42);
    const tiers=lod===0?8:lod===1?5:3;
    for(let i=0;i<tiers;i++){
      const t=i/(tiers-1),[x,y]=lift(p,h*(.17+.69*t)),r=w*(1-.83*t);
      const tip=[x+(hash(seed,i,61)-.5)*.24,y-h*(.23-.09*t)],l=[x-r,y],m=[x+.09,y+.42],b=[x+r*.86,y+.12];
      polygon(c,[tip,l,m,b],frozen?'#4b635b':'#304c3b');polygon(c,[tip,l,m],frozen?'#85998c':'#527356');
      if(lod===0)line(c,[x-r*.76,y-.05],[x-.12,y-.34],frozen?'#c7d2c8':'#77946c',.19);
    }
  }else{
    const r=.82+hash(seed,0,62)*.4,colors=['#cf8eaa','#d9b364','#ac8abd','#ded0a5'];
    const bloom=colors[Math.floor(hash(seed,1,62)*colors.length)];
    oval(c,lift(p,.46),r,r*.62,frozen?'#788477':'#526947');
    for(let i=0;i<(lod===0?15:7);i++){
      const a=hash(seed,i,63)*Math.PI*2,d=Math.sqrt(hash(seed,i,64));
      const q=[p[0]+Math.cos(a)*d*r*.87,p[1]-.58+Math.sin(a)*d*r*.52];
      oval(c,q,.25,.19,frozen?'#aeb9aa':i%3?'#718953':'#8c9d64');
      if(!frozen&&i%3)oval(c,lift(q,.07),.13,.10,bloom);
    }
  }
}

export function makeChurchSurface(building,frozen,lod=0,seed=0){
  const stone=building.type==='stone-church',turn=(building.rotation??0)&3;
  const u=building.u1-building.u0,v=building.v1-building.v0;
  const point=(s,t)=>{const [x,y]=[[s,t],[1-t,s],[1-s,1-t],[t,1-s]][turn];return project(x*u,y*v);};
  const bounds=buildingBounds(building);
  const towerHeight=stone?15.6:14.2,spireHeight=stone?12.4:11.4;
  const tip=lift(point(.5,.205),towerHeight+spireHeight+2.3);
  bounds[1]=Math.min(bounds[1],tip[1]-1);
  const surface=structureSurface(bounds,c=>{
    const [x,y]=point(.52,.51),span=Math.abs(project(u,0)[0]-project(0,v)[0]);
    c.save();c.translate(x+3,y+1.6);c.scale(Math.max(1,span*.57),Math.max(1,span*.21));
    const shadow=c.createRadialGradient(0,0,.13,0,0,1);shadow.addColorStop(0,'#1c261d76');shadow.addColorStop(.57,'#1c261d42');shadow.addColorStop(1,'#1c261d00');c.fillStyle=shadow;c.fillRect(-1,-1,2,2);c.restore();
    for(const t of [.018,.044,.070])oval(c,point(.5,t),1.25,.48,frozen?'#80745f83':'#82604783');
    const side=hash(seed,0,65)<.5;
    const plants=[{p:point(side?.10:.90,.25+hash(seed,1,65)*.06),tree:true,seed:seed+11}];
    if(hash(seed,2,65)>.40)plants.push({p:point(side?.91:.09,.83+hash(seed,3,65)*.06),tree:true,seed:seed+23});
    if(lod<2)for(const [i,[s,t]] of [[.13,.12],[.87,.13],[.10,.66],[.90,.69],[.20,.95],[.81,.94]].entries())if(i<2||hash(seed,i,66)>.38)plants.push({p:point(s,t),tree:false,seed:seed+40+i});
    for(const {p,tree} of plants)oval(c,[p[0]+.5,p[1]+.12],tree?1.7:1.0,tree?.58:.35,'#20291f55');
    const parts=[{kind:'tower',l:.28,r:.72,a:.075,b:.335,h:towerHeight,rise:spireHeight},{kind:'nave',l:.17,r:.83,a:.33,b:.74,h:8.2,rise:4.7},{kind:'chancel',l:.26,r:.74,a:.735,b:.94,h:6.5,rise:3.5}];
    const scene=[...parts.map(part=>({y:point(.5,(part.a+part.b)/2)[1],part})),...plants.map(plant=>({y:plant.p[1],plant}))].sort((a,b)=>a.y-b.y);
    for(const item of scene){
      if(item.plant){const {p,tree,seed}=item.plant;plant(c,p,tree,seed,frozen,lod);continue;}
      const {kind,l,r,a,b,h,rise}=item.part,tower=kind==='tower';
      const g=[point(l,a),point(r,a),point(r,b),point(l,b)],e=g.map(p=>lift(p,h));
      const ridge=[lift(mix(e[0],e[1],.5),rise),lift(mix(e[3],e[2],.5),rise)];
      for(let i=0;i<4;i++){
        const face=(i+turn)&3,j=(i+1)&3;
        if(!fronts.includes(face))continue;
        const light=face===2?1.08:.79,p=(t,z)=>lift(mix(g[i],g[j],t),z);
        const panel=(l,r,b,t,color)=>polygon(c,[p(l,b),p(r,b),p(r,t),p(l,t)],color);
        const gable=!tower&&(i===0||i===2);
        panel(0,1,0,h,shade(stone?'#a39782':'#9b7955',light));
        if(gable)polygon(c,[e[i],e[j],ridge[i===0?0:1]],shade(stone?'#a39782':'#9b7955',light));
        panel(0,1,0,.65,shade(stone?'#817663':'#71634f',light));
        if(stone){
          const rows=Math.ceil(h/(lod===0?1.05:lod===1?1.6:2.6)),n=tower?4:6;
          for(let row=0;row<rows;row++){
            const z=.65+(h-.65)*row/rows,next=.65+(h-.65)*(row+1)/rows;
            if(lod<2)for(let k=0;k<=n;k++){
              const left=Math.max(0,(k-(row%2)*.48)/n),right=Math.min(1,(k+1-(row%2)*.48)/n);
              if(right<=left)continue;
              panel(left,right,z,next,shade('#a39782',light*(.88+hash(seed+i,row*17+k,69)*.22)));
              if(left>0)line(c,p(left,z),p(left,next),'#574c3e80',.18);
            }
            line(c,p(0,z),p(1,z),'#5f554789',.20);
          }
          for(const t of [.045,.955])line(c,p(t,.64),p(t,h),shade('#c3b59b',light),.48);
        }else{
          for(let z=1.1;z<h;z+=lod===2?1.35:.72){line(c,p(0,z),p(1,z),'#503923a0',.22);if(lod===0)line(c,p(.04,z+.19),p(.96,z+.19),'#c5a07966',.15);}
          for(const t of [.045,.955])line(c,p(t,.65),p(t,h+(gable?rise*.09:0)),shade('#5e442f',light),.54);
          if(gable)line(c,p(.5,h),p(.5,h+rise),shade('#634731',light),.40);
        }
        const openings=[];
        if(tower){
          panel(0,1,h-.52,h,shade(stone?'#c1b196':'#674a35',light));
          for(const t of [.32,.68])openings.push([t,.09,h-4.1,2.9,'bell']);
          if(i===0)openings.push([.5,.21,0,ENTRY_HEIGHT,'door']);
        }else if(i===1||i===3){
          for(const t of kind==='nave'?[.29,.71]:[.5])openings.push([t,kind==='nave'?.09:.14,2.4,3.2,'window']);
        }else if(kind==='chancel'&&i===2)openings.push([.5,.15,2.15,3.45,'window']);
        const ivySeed=seed+({tower:101,nave:211,chancel:307}[kind])+i*17;
        if(hash(ivySeed,0,90)<.57)wallIvy(c,p,h,openings,ivySeed,frozen,light,lod);
        for(const [t,w,z,height,style] of openings)opening(c,p,t,w,z,height,style,stone,light,lod);
        if(tower&&i===0)line(c,p(.24,.07),p(.76,.07),'#a7977c',.35);
      }
      if(tower){
        const rim=e.map(p=>mix(mix(e[0],e[2],.5),p,1.08)),peak=lift(point(.5,(a+b)/2),h+rise);
        for(const i of [0,1,2,3].sort((i,j)=>mix(rim[i],rim[(i+1)&3],.5)[1]-mix(rim[j],rim[(j+1)&3],.5)[1])){
          const j=(i+1)&3,k=mix(rim[i],rim[j],.5)[0]<peak[0]?1.12:.76;
          roofFace(c,rim[i],rim[j],peak,peak,k,frozen,lod,seed+i+71);
          line(c,rim[i],peak,frozen?'#aab8b7':'#4b4036',.24);
        }
        line(c,peak,lift(peak,2.3),'#4a4035',.36);
        line(c,[peak[0]-.67,peak[1]-1.56],[peak[0]+.67,peak[1]-1.56],'#4a4035',.34);
      }else{
        const faces=[[e[0],e[3],ridge[1],ridge[0]],[e[1],e[2],ridge[1],ridge[0]]];
        faces.sort((a,b)=>mix(a[0],a[1],.5)[1]-mix(b[0],b[1],.5)[1]);
        for(const [i,f] of faces.entries())roofFace(c,...f,mix(f[0],f[1],.5)[0]<mix(ridge[0],ridge[1],.5)[0]?1.10:.79,frozen,lod,seed+i+(kind==='nave'?80:90));
        line(c,...ridge,frozen?'#e7eeee':'#9b856d',.36);
      }
    }
  },[4,2,1][lod]??1);
  return {...surface,effects:{}};
}
