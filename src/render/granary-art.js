import { hash } from '../math.js';
import { project } from '../world/grid.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { snowRoof } from './settlement.js';
import { thatchGrain, wallGrain } from './farm-materials.js';

const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const up=([x,y],z)=>[x,y-z];
function poly(c,p,color){c.beginPath();p.forEach((q,i)=>i?c.lineTo(...q):c.moveTo(...q));c.closePath();c.fillStyle=color;c.fill();}
function line(c,a,b,color,width){c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=color;c.lineWidth=width;c.stroke();}
function oval(c,[x,y],rx,ry,color){c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fillStyle=color;c.fill();}
function box(c,g,base,top,colors){
  const b=g.map(p=>up(p,base)),e=g.map(p=>up(p,top));
  for(const [k,[i,j]] of [[1,2],[2,3]].entries())poly(c,[b[i],b[j],e[j],e[i]],colors[k]);
  poly(c,e,colors[2]);
}
function diamond([x,y],w,d){return [[x,y-d],[x+w,y],[x,y+d],[x-w,y]];}
function supplies(c,[x,y],kind,seed,lod){
  if(kind===0){
    const wide=hash(seed,0,77)>.48;
    const tiers=wide?[4,3,2]:[3,2,1];
    oval(c,[x+.55,y+.24],wide?5.0:4.15,1.15,'#222b2055');
    for(const [tier,count] of tiers.entries())for(let i=0;i<count;i++){
      const n=tier*4+i,r=hash(seed,n,78),s=hash(seed,n,79);
      const p=[x+(i-(count-1)*.5)*2.12+(r-.5)*.37,y-tier*1.35+(s-.5)*.37];
      oval(c,up(p,.73),1.39+r*.19,1.02+s*.13,r>.5?'#b49a70':'#9a8059');
      oval(c,up(p,1.48),.39,.24,'#c5ab7d');
      if(lod===0)line(c,up(p,1.25),[p[0]+.34,p[1]-1.21],'#66523b',.24);
    }
  }else if(kind===1){
    oval(c,[x+.55,y+.24],4.65,1.55,'#222b2055');
    const crate=(p,base,size)=>{
      const g=diamond(p,size,size*.53);
      box(c,g,base,base+size*1.12,['#715136','#8c6742','#a68354']);
      if(lod===0)for(const [a,b] of [[g[1],g[2]],[g[2],g[3]]]){
        line(c,up(a,base+size*.43),up(b,base+size*.43),'#5c412c',.26);
        line(c,up(a,base+.14),up(b,base+size*.98),'#b08b5b',.31);
      }
    };
    const stacks=[
      {p:[x+.05,y-1.28],size:1.75,count:2},
      {p:[x-2.15,y-.25],size:1.88,count:hash(seed,0,79)>.45?3:2},
      {p:[x+2.18,y-.08],size:1.72,count:hash(seed,1,79)>.55?2:1},
      {p:[x+.05,y+1.18],size:1.64,count:1},
    ];
    for(const {p,size,count} of stacks){
      let base=0;
      for(let i=0;i<count;i++){
        const width=size*(1-i*.13);
        crate([p[0]+i*.12,p[1]],base,width);
        base+=width*1.12;
      }
    }
  }else{
    oval(c,[x+.45,y+.23],2.65,.83,'#222b2055');
    const n=1+Math.floor(hash(seed,0,80)*2);
    for(let i=0;i<n;i++){
      const px=x+(i-(n-1)*.5)*2.1,py=y+i*.36,h=2.1+hash(seed,i,81)*.75;
      poly(c,[[px-1.05,py-h],[px+1.05,py-h],[px+1.27,py-h*.47],[px+.87,py],[px-.87,py],[px-1.27,py-h*.47]],'#85603c');
      oval(c,[px,py-h],1.05,.48,'#a98756');
      for(const z of [.48,h-.62])line(c,[px-1.05,py-z],[px+1.05,py-z],'#49473d',.32);
      if(lod===0)line(c,[px-.29,py-h+.3],[px-.35,py-.2],'#a58152',.24);
    }
  }
}

function drawLoadingLadder(c,point,floor,frozen,lod){
  const rails=[.414,.586].map(s=>[point(s,.982),up(point(s,.758),floor+.36)]);
  const timber=frozen?'#9c8d75':'#a47d50';
  const highlight=frozen?'#c5c6b7':'#c6a16c';
  c.save();
  c.lineCap='round';
  for(const t of [.22,.43,.64,.85]){
    const [a,b]=rails.map(([foot,head])=>mix(foot,head,t));
    line(c,a,b,'#4c3828',lod===2?.62:.72);
    line(c,up(a,.10),up(b,.10),timber,.36);
  }
  for(const [foot,head] of rails){
    line(c,foot,head,'#4c3828',lod===2?.78:.90);
    line(c,[foot[0]-.10,foot[1]],[head[0]-.10,head[1]],timber,.50);
    if(lod===0)line(c,mix(foot,head,.07),mix(foot,head,.96),highlight,.18);
  }
  c.restore();
}

export function makeGranarySurface(building,frozen,lod=0,seed=0){
  const {u1,v1,rotation=0}=building,turn=rotation&3;
  const point=(s,t)=>{const [u,v]=[[s,t],[1-t,s],[1-s,1-t],[t,1-s]][turn];return project(u*u1*2,v*v1*2);};
  const quad=(l,t,r,b)=>[point(l,t),point(r,t),point(r,b),point(l,b)];
  const floor=5.8,wall=14.2;
  const surface=structureSurface(buildingBounds(building),c=>{
    c.scale(.5,.5);
    const center=point(.5,.49);
    c.save();c.translate(center[0]+2.7,center[1]+1.6);c.scale(Math.max(1,Math.abs(project(u1+v1,0)[0])*.65),4.8);
    const shadow=c.createRadialGradient(0,0,.13,0,0,1);shadow.addColorStop(0,'#1c271c78');shadow.addColorStop(.58,'#1c271c52');shadow.addColorStop(1,'#1c271c00');c.fillStyle=shadow;c.fillRect(-1,-1,2,2);c.restore();
    for(const t of [.86,.94,.99])oval(c,point(.5,t),2.65,1.1,'#74543a56');
    const slots=[[.10,.28,3],[.88,.29,1],[.18,.90,2],[.83,.91,2],[.49,.08,0]];
    const offset=Math.floor(hash(seed,0,83)*3);
    const props=slots.map(([s,t,edge],i)=>({p:point(s,t),front:[1,2].includes((edge+turn)&3),kind:(i+offset)%3,i})).filter(({i})=>i<3||hash(seed,i,84)>.48);
    const drawProps=front=>{if(lod<2)props.filter(p=>p.front===front).sort((a,b)=>a.p[1]-b.p[1]).forEach(({p,kind,i})=>supplies(c,p,kind,seed+i,lod));};
    drawProps(false);
    const ladderInFront=turn===0||turn===3;
    if(!ladderInFront)drawLoadingLadder(c,point,floor,frozen,lod);
    const posts=[.27,.73].flatMap(s=>[.24,.68].map(t=>point(s,t))).sort((a,b)=>a[1]-b[1]);
    for(const p of posts){
      oval(c,p,1.45,.59,'#222b2050');
      box(c,diamond(p,.94,.48),0,1.2,['#5c5b50','#777568','#929080']);
      box(c,diamond(p,.62,.34),1.15,floor,['#4e3929','#74563a','#8e704d']);
      if(lod===0)line(c,[p[0]-.23,p[1]-1.5],[p[0]-.24,p[1]-floor+.3],'#a17e55',.23);
    }
    const g=quad(.20,.17,.80,.76),f=g.map(p=>up(p,floor)),e=g.map(p=>up(p,wall));
    for(const i of [0,1,2,3]){
      const face=(i+turn)&3;if(face!==1&&face!==2)continue;
      const j=(i+1)&3,lit=face===2;
      const p=(t,z)=>up(mix(g[i],g[j],t),z);
      const panel=(l,r,b,t,color)=>poly(c,[p(l,b),p(r,b),p(r,t),p(l,t)],color);
      poly(c,[f[i],f[j],e[j],e[i]],lit?'#94704b':'#6d5139');
      panel(0,1,floor-.5,floor+.8,lit?'#6a4b31':'#4d3728');
      if(lod<2){
        for(let row=0,z=floor+.8;z<wall;row++,z+=1.02){
          const top=Math.min(wall,z+1.02);
          if(hash(seed+i,row,141)>.48)panel(0,1,z,top,lit?'#a17b515c':'#8c684658');
          if(row>0){
            line(c,p(0,z),p(1,z),lit?'#62462f':'#4f3829',lod===0?.33:.45);
            if(z+.27<wall)line(c,p(.025,z+.27),p(.975,z+.27),lit?'#bc9565':'#95714e',lod===0?.20:.32);
          }
        }
        wallGrain(c,p,floor+.85,()=>wall,seed+i,lod,lit);
        for(const t of [.035,.965])line(c,p(t,floor),p(t,wall),'#513927',.67);
      }
      if(i===2){
        panel(.31,.69,floor,12.65,'#493528');panel(.35,.65,floor+.13,12.3,lit?'#80603f':'#63482f');
        line(c,p(.35,floor+.62),p(.65,11.8),'#b18a58',.46);
        if(lod===0){for(const t of [.42,.5,.58])line(c,p(t,floor+.2),p(t,12.2),'#5c412d',.24);oval(c,p(.59,9),.16,.14,'#c4a676');}
      }else{
        panel(.34,.66,11.5,13.2,'#3d3026');
        if(lod<2)for(const z of [11.88,12.34,12.8])line(c,p(.35,z),p(.65,z),lit?'#a58257':'#866646',.25);
      }
    }
    if(ladderInFront)drawLoadingLadder(c,point,floor,frozen,lod);
    const lower=quad(.165,.135,.835,.795).map(p=>up(p,wall-.26));
    const eaves=lower.map(p=>up(p,.94)),peak=up(point(.5,.465),22.2);
    for(const i of [0,1,2,3].sort((a,b)=>mix(eaves[a],eaves[(a+1)&3],.5)[1]-mix(eaves[b],eaves[(b+1)&3],.5)[1])){
      const j=(i+1)&3,a=eaves[i],b=eaves[j],lit=mix(a,b,.5)[0]<peak[0];
      poly(c,[a,b,lower[j],lower[i]],lit?'#7b603b':'#58452f');
      poly(c,[a,b,peak],frozen?(lit?'#e4ecee':'#b9c8cc'):lit?'#a58a55':'#7e6944');
      if(frozen&&lod===0)snowRoof(c,a,b,peak,peak,!lit,seed+i);
      if(!frozen)thatchGrain(c,a,b,peak,peak,seed+i,lod);
    }
    drawProps(true);
  },[4,2,1][lod]??1);
  return {...surface,effects:{}};
}
