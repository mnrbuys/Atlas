import { hash } from '../math.js';
import { project } from '../world/grid.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { snowRoof } from './settlement.js';

const at=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const up=([x,y],z)=>[x,y-z];
const shift=([x,y],[dx,dy])=>[x+dx,y+dy];
function poly(c,p,color){c.beginPath();p.forEach((q,i)=>i?c.lineTo(...q):c.moveTo(...q));c.closePath();c.fillStyle=color;c.fill();}
function line(c,a,b,color,width){c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=color;c.lineWidth=width;c.stroke();}
function oval(c,[x,y],rx,ry,color){c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fillStyle=color;c.fill();}
function shadow(c,p,rx,ry){
  c.save();c.translate(...p);c.scale(rx,ry);
  const g=c.createRadialGradient(0,0,.18,0,0,1);g.addColorStop(0,'#1c271c78');g.addColorStop(.58,'#1c271c50');g.addColorStop(1,'#1c271c00');
  c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
}

// Wheel geometry is in world pixels. Its plane follows the selected wall,
// with a second rim displaced along the axle to show the paddle width.
export function paintMillWheel({slope,axle},angle,lod,stroke,fill){
  const radius=6.4, count=lod===2?12:24;
  const p=(a,r,outer=true)=>[Math.cos(a)*r*.77+(outer?0:-axle[0]),Math.sin(a)*r+Math.cos(a)*r*slope+(outer?0:-axle[1])];
  const rim=(outer,color,width)=>{for(let i=0;i<count;i++)stroke(p(i*2*Math.PI/count,radius,outer),p((i+1)*2*Math.PI/count,radius,outer),color,width);};
  rim(false,0x523c29,.78);
  const blades=lod===2?8:12;
  for(let i=0;i<blades;i++){
    const a=angle+i*2*Math.PI/blades,b=a+.16;
    fill([p(a,radius,false),p(b,radius,false),p(b,radius),p(a,radius)],i%2?0x997347:0x805a37);
  }
  for(let i=0;i<8;i++){
    const a=angle+i*Math.PI/4;
    stroke([0,0],p(a,radius-.38),0x5b412b,.78);
    if(lod===0)stroke(p(a,.8),p(a,radius-.52),0xb48c59,.27);
  }
  rim(true,0x513a27,1.05);rim(true,0xa37c4e,.47);
  fill([[0,-.8],[.9,0],[0,.8],[-.9,0]],0xd0a76e);
}
const css=color=>'#'+color.toString(16).padStart(6,'0');

function supplies(c,p,kind,seed,lod){
  shadow(c,shift(p,[.7,.3]),5.2,1.65);
  if(kind===0){
    const tiers=hash(seed,0,71)>.48?[4,3,2]:[3,2,1];
    for(const [tier,count] of tiers.entries())for(let i=0;i<count;i++){
      const n=tier*4+i,r=hash(seed,n,72),q=shift(p,[(i-(count-1)*.5)*2.1+(r-.5)*.4,-tier*1.35+(r-.5)*.32]);
      oval(c,up(q,.74),1.38+r*.19,1.05,r>.5?'#b49a70':'#9a8059');oval(c,up(q,1.48),.36,.24,'#c5ab7d');
      if(lod===0)line(c,up(q,1.25),shift(q,[.33,-1.2]),'#66523b',.24);
    }
  }else if(kind===1){
    for(const [i,[dx,dy]] of [[.2,-1.2],[-2.2,-.25],[2.2,.15],[0,1.25]].entries()){
      let z=0;const n=i===3?1:1+Math.floor(hash(seed,i,74)*3);
      for(let j=0;j<n;j++){
        const w=1.65-j*.19,h=w*1.1,q=up(shift(p,[dx,dy]),z);
        const a=shift(q,[0,-w*.5]),b=shift(q,[w,0]),d=shift(q,[0,w*.5]),e=shift(q,[-w,0]);
        poly(c,[b,d,up(d,h),up(b,h)],'#715136');poly(c,[d,e,up(e,h),up(d,h)],'#8c6742');poly(c,[a,b,d,e].map(v=>up(v,h)),'#a68354');
        if(lod===0)line(c,up(e,.24),up(d,h-.2),'#b08b5b',.3);
        z+=h;
      }
    }
  }else{
    for(let i=0;i<2+Math.floor(hash(seed,0,75)*2);i++){
      const [x,y]=shift(p,[(i-1)*2.25,i*.4]),h=2.35+hash(seed,i,76)*.55;
      poly(c,[[x-1.05,y-h],[x+1.05,y-h],[x+1.27,y-h*.47],[x+.87,y],[x-.87,y],[x-1.27,y-h*.47]],'#85603c');
      oval(c,[x,y-h],1.05,.48,'#a98756');
      for(const z of [.48,h-.62])line(c,[x-1.05,y-z],[x+1.05,y-z],'#49473d',.32);
    }
  }
}

export function makeWatermillSurface(building,frozen,lod=0,seed=0,preview=false){
  const {u1,v1,rotation=0,waterEdge}=building,turn=rotation&3;
  const point=(s,t)=>project(s*u1*2,t*v1*2);
  const corners=[point(.14,.14),point(.86,.14),point(.86,.86),point(.14,.86)];
  const plot=[point(0,0),point(1,0),point(1,1),point(0,1)];
  const edge=Number.isInteger(waterEdge)&&waterEdge>=0&&waterEdge<4?waterEdge:null;
  const front=(2+turn)&3,door=front===edge?(front+2)&3:front;
  const effects={},wall=21,base=7.6;
  const center=point(.5,.5);
  const scale=.78;
  // Shrink toward the bank-facing edge so the wheel still reaches the water.
  const anchor=edge===null?center:at(plot[edge],plot[(edge+1)&3],.5);
  let hub, axleStart, wheel;
  if(edge!==null){
    const next=(edge+1)&3,a=corners[edge],b=corners[next],mid=at(a,b,.5);
    const dx=anchor[0]-center[0],dy=anchor[1]-center[1],len=Math.hypot(dx,dy)||1;
    const outer=[anchor[0]+dx/len*2.7,anchor[1]+dy/len*2.7];
    hub=up(outer,10.6);axleStart=up(mid,10.6);
    wheel={slope:.77*(b[1]-a[1])/(b[0]-a[0]),axle:[dx/len*1.55,dy/len*1.55]};
    if(lod===0&&!preview){
      effects.wheel=at(anchor,hub,scale).map(n=>n*.5);
      effects.wheelBehind=edge===0||edge===3;
      effects.millWheel={...wheel,scale};
    }
  }
  const surface=structureSurface(buildingBounds(building),c=>{
    c.translate(anchor[0]*(1-scale)*.5,anchor[1]*(1-scale)*.5);
    c.scale(scale*.5,scale*.5);
    shadow(c,shift(center,[8,3]),Math.abs(plot[1][0]-plot[3][0])*.57,Math.abs(plot[2][1]-plot[0][1])*.34);
    const doorMid=at(corners[door],corners[(door+1)&3],.5),doorOuter=at(plot[door],plot[(door+1)&3],.5);
    for(const t of [.22,.49,.76])oval(c,at(doorMid,doorOuter,t),3.7-t,1.45,'#76563961');
    const dry=[0,1,2,3].filter(i=>i!==edge),offset=Math.floor(hash(seed,0,101)*3);
    const props=dry.slice(0,3).map((i,j)=>{
      const t=i===door?.19+hash(seed,i,102)*.09:.30+hash(seed,i,102)*.40;
      const a=at(plot[i],plot[(i+1)&3],t);
      return {p:at(a,center,.10),front:i===1||i===2,kind:(j+offset)%3,i};
    });
    const drawProps=frontSide=>{if(lod<2)props.filter(p=>p.front===frontSide).sort((a,b)=>a.p[1]-b.p[1]).forEach(({p,kind,i})=>supplies(c,p,kind,seed+i,lod));};
    function drawWheel(){
      if(!wheel)return;
      line(c,axleStart,hub,'#4e3929',2.2);
      if(effects.wheel)return;
      c.save();c.translate(...hub);c.scale(2,2);
      paintMillWheel(wheel,0,lod,(a,b,color,width)=>line(c,a,b,css(color),width),(p,color)=>poly(c,p,css(color)));
      c.restore();
    }
    drawProps(false);
    if(edge===0||edge===3)drawWheel();
    const e=corners.map(p=>up(p,wall)),alongV=Boolean(turn&1);
    const ends=alongV?[[0,1],[3,2]]:[[0,3],[1,2]];
    const [[a,b],[d,f]]=ends;
    const ridge=[up(at(e[a],e[b],.5),11),up(at(e[d],e[f],.5),11)];
    for(const i of [1,2]){
      const j=(i+1)&3,lit=i===2,p=(t,z)=>up(at(corners[i],corners[j],t),z);
      const panel=(l,r,bottom,top,color)=>poly(c,[p(l,bottom),p(r,bottom),p(r,top),p(l,top)],color);
      panel(0,1,0,base,lit?'#938976':'#70695b');
      panel(0,1,base,wall,lit?'#c5b594':'#a08f74');
      const gable=ends.findIndex(pair=>pair.includes(i)&&pair.includes(j));
      if(gable>=0)poly(c,[e[i],e[j],ridge[gable]],lit?'#a88a62':'#82694d');
      if(lod<2){
        for(let z=1.8;z<base;z+=1.8){line(c,p(0,z),p(1,z),'#4d483e89',.43);for(let k=1;k<7;k++){const t=(k+(z>3&&z<5?.45:0))/7;line(c,p(t,z),p(t,z-1.8),'#4d483e75',.37);}}
        for(const t of [.03,.29,.71,.97])line(c,p(t,base),p(t,wall+(gable>=0?22*Math.min(t,1-t):0)),'#5b4330',.9);
        for(const [l,r] of [[.035,.28],[.72,.965]])line(c,p(l,base+.6),p(r,wall-1),'#745439',.76);
        line(c,p(0,base),p(1,base),'#58412f',1.05);
        line(c,p(0,wall-.5),p(1,wall-.5),'#58412f',.82);
      }
      if(i===door){
        panel(.34,.66,0,10,'#4d3929');panel(.37,.63,.3,9.5,'#806044');
        if(lod<2){for(const t of [.43,.50,.57])line(c,p(t,.35),p(t,9.4),'#58412f',.33);line(c,p(.38,2),p(.62,8.2),'#b28b5b',.52);}
        panel(.40,.60,13.4,18.3,'#554031');panel(.425,.575,13.7,18,'#8e6d4a');
        line(c,p(.37,13.2),p(.63,13.2),'#4d3827',.85);
      }else if(i!==edge){
        panel(.38,.62,13,17,'#4b4033');
        if(lod<2)for(const t of [.44,.50,.56])line(c,p(t,13.1),p(t,16.9),'#9d8059',.43);
      }
      if(i===edge)oval(c,p(.5,10.6),1.75,1.45,'#4c4031');
    }
    if(edge===1||edge===2)drawWheel();
    const roofs=[[e[a],e[d],ridge[1],ridge[0]],[e[b],e[f],ridge[1],ridge[0]]];
    roofs.sort((a,b)=>at(a[0],a[1],.5)[1]-at(b[0],b[1],.5)[1]);
    for(const [i,[a,b,d,f]] of roofs.entries()){
      const lit=at(a,b,.5)[0]<at(f,d,.5)[0];
      poly(c,[a,b,d,f],frozen?(lit?'#e4ecee':'#b9c8cc'):lit?'#a58a56':'#7e6944');
      line(c,a,b,lit?'#7b603b':'#58452f',1.55);
      if(frozen&&lod===0)snowRoof(c,a,b,f,d,!lit,seed+i);
      if(!frozen&&lod<2)for(let k=0;k<(lod===0?125:34);k++){
        const t=hash(seed,k,112+i),z=hash(seed,k,115+i),edge=at(a,b,t),top=at(f,d,t);
        line(c,at(top,edge,z),at(top,edge,Math.min(1,z+.13+hash(seed,k,119)*.30)),k%2?'#c5a96c83':'#58442d79',.37);
      }
    }
    line(c,...ridge,frozen?'#e6eeed':'#b39a65',1.1);
    drawProps(true);
  },[4,2,1][lod]??1);
  return {...surface,effects};
}
