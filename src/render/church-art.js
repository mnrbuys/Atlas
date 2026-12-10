import { project } from '../world/grid.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { roofTiles, snowRoof } from './settlement.js';

const mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
const up=([x,y],z)=>[x,y-z];
const shade=(hex,k)=>'#'+hex.slice(1).match(/../g).map(n=>Math.min(255,Math.round(parseInt(n,16)*k)).toString(16).padStart(2,'0')).join('');
function poly(c,p,fill,edge){c.beginPath();p.forEach((q,i)=>i?c.lineTo(...q):c.moveTo(...q));c.closePath();c.fillStyle=fill;c.fill();if(edge){c.strokeStyle=edge;c.lineWidth=.48;c.stroke();}}
function line(c,a,b,color,width){c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=color;c.lineWidth=width;c.stroke();}
function muddyPath(c,point,frozen,lod){
  const start=point(.5,.07),end=point(.5,-.17),dx=end[0]-start[0],dy=end[1]-start[1];
  const length=Math.hypot(dx,dy),angle=Math.atan2(dy,dx);
  const mud=frozen?'#79664f':'#75543a';
  for(const [t,rx,ry,alpha] of [[.06,2.4,1.8,'df'],[.36,2.7,1.65,'cb'],[.64,2.25,1.5,'a4'],[.87,1.8,1.18,'73']]){
    c.save();c.translate(start[0]+dx*t,start[1]+dy*t);c.rotate(angle);c.scale(rx,ry);
    const g=c.createRadialGradient(0,0,0,0,0,1);g.addColorStop(0,mud+alpha);g.addColorStop(.43,mud+alpha);g.addColorStop(1,mud+'00');
    c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
  }
  if(lod===0)for(let i=0;i<13;i++){
    const t=(i+.5)/14,s=Math.sin(i*12.7)*.92;
    c.fillStyle=i%2?'#b091676e':'#48342563';
    c.fillRect(start[0]+dx*t-dy*s/length,start[1]+dy*t+dx*s/length,.29,.21);
  }
}
function opening(c,a,b,t,half,z,height,door,stone,light,lod){
  const p=(s,h)=>up(mix(a,b,t+s*half),z+h*height);
  const arch=w=>[p(-w,0),p(w,0),p(w,.68),p(w*.72,.89),p(0,1),p(-w*.72,.89),p(-w,.68)];
  poly(c,arch(1.22),shade(stone?'#b4a389':'#957454',light));
  poly(c,arch(1),shade(door?'#57422f':'#302c27',light));
  if(lod===0){
    if(door)for(const s of [-.45,.32])line(c,p(s,.03),p(s,.79),shade('#92704b',light),.32);
    else for(const h of [.22,.42,.62])line(c,p(-.82,h),p(.82,h),shade('#6b6051',light),.36);
  }
}
export function makeChurchSurface(building,frozen,lod=0){
  const stone=building.type==='stone-church',turn=(building.rotation??0)&3;
  const wall=stone?'#a3957e':'#8c6b48',roof=stone?'#655b4b':'#756047';
  const surface=structureSurface(buildingBounds(building),c=>{
    c.scale(.5,.5);
    const u=(building.u1-building.u0)*2,v=(building.v1-building.v0)*2;
    function point(s,t){const [x,y]=[[s,t],[1-t,s],[1-s,1-t],[t,1-s]][turn];return project(x*u,y*v);}
    muddyPath(c,point,frozen,lod);
    const centre=point(.5,.52),span=Math.abs(project(u,0)[0]-project(0,v)[0]);
    if(!frozen){c.save();c.translate(centre[0]+7,centre[1]+3);c.rotate(.19);c.scale(span*.53,span*.19);const g=c.createRadialGradient(0,0,.24,0,0,1);g.addColorStop(0,'#17211a83');g.addColorStop(.58,'#17211a50');g.addColorStop(1,'#17211a00');c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();}
    const parts=[{kind:'tower',l:.26,r:.74,a:.07,b:.34,h:25,rise:7},{kind:'nave',l:.09,r:.91,a:.34,b:.75,h:14,rise:7},{kind:'chancel',l:.22,r:.78,a:.75,b:.94,h:11,rise:5}];
    parts.sort((a,b)=>point(.5,(a.a+a.b)/2)[1]-point(.5,(b.a+b.b)/2)[1]);
    for(const {kind,l,r,a,b,h,rise} of parts){
      const tower=kind==='tower',g=[point(l,a),point(r,a),point(r,b),point(l,b)],e=g.map(p=>up(p,h));
      const ridge=[up(mix(e[0],e[1],.5),rise),up(mix(e[3],e[2],.5),rise)],peak=up(mix(e[0],e[2],.5),rise);
      for(let i=0;i<4;i++){
        const j=(i+1)&3,edge=(i+turn)&3;
        if(edge!==1&&edge!==2)continue;
        const light=edge===1?.75:1.13,p=g[i],q=g[j];
        poly(c,[e[i],e[j],q,p],shade(wall,light),'#534637');
        if(lod<2){
          const rows=Math.ceil(h/(stone?2.45:1.75));
          for(let row=1;row<rows;row++){
            const z=h*row/rows,x=up(p,z),y=up(q,z);
            line(c,x,y,shade(stone?'#716450':'#503b29',light),.38);
            if(stone&&lod===0)for(let k=1;k<5;k++){
              const t=(k+(row%2)*.35)/5,at=mix(x,y,t);
              line(c,at,up(at,h/rows*.9),shade('#766754',light),.32);
            }
          }
          for(const k of [i,j])line(c,g[k],e[k],shade(stone?'#b7a88d':'#5e452e',light),stone?1.15:.8);
        }
        if(tower){opening(c,p,q,.5,.13,h-8,5,false,stone,light,lod);if(i===0)opening(c,p,q,.5,.22,0,9,true,stone,light,lod);}
        else if(i===1||i===3){for(const t of kind==='nave'?[.28,.72]:[.5])opening(c,p,q,t,kind==='nave'?.075:.11,4,5,false,stone,light,lod);}
        else if(kind==='chancel'&&i===2)opening(c,p,q,.5,.095,4,5,false,stone,light,lod);
        if(!tower&&(i===0||i===2))poly(c,[e[i],e[j],ridge[i===0?0:1]],shade(wall,light),'#534637');
      }
      if(tower){
        for(const i of [0,1,2,3].sort((a,b)=>mix(e[a],e[(a+1)&3],.5)[1]-mix(e[b],e[(b+1)&3],.5)[1])){
          const j=(i+1)&3,lit=mix(e[i],e[j],.5)[0]<peak[0];
          poly(c,[e[i],e[j],peak],frozen?(lit?'#e1e9e9':'#b5c3c6'):shade(roof,lit?1.12:.72),'#44392e');
          if(lod===0&&!frozen)for(const t of [.22,.44,.66,.84])line(c,mix(e[i],peak,t),mix(e[j],peak,t),'#3f352b8c',.48);
        }
        line(c,peak,up(peak,4.4),'#443d34',.65);
        line(c,[peak[0]-1.45,peak[1]-3],[peak[0]+1.45,peak[1]-3],'#443d34',.65);
      }else{
        const planes=[[e[0],e[3],ridge[1],ridge[0]],[e[1],e[2],ridge[1],ridge[0]]];
        planes.sort((a,b)=>mix(a[0],a[1],.5)[1]-mix(b[0],b[1],.5)[1]);
        for(const [i,f] of planes.entries()){
          const lit=mix(f[0],f[1],.5)[0]<mix(ridge[0],ridge[1],.5)[0];
          poly(c,f,frozen?(lit?'#e1e9e9':'#b5c3c6'):shade(roof,lit?1.13:.76),'#44392e');
          if(lod===0){if(frozen)snowRoof(c,f[0],f[1],f[3],f[2],!lit,317+i);else roofTiles(c,f,false,317+i,!lit);}
        }
        if(lod<2)line(c,ridge[0],ridge[1],frozen?'#e3e7e4':'#99836a',.65);
      }
    }
  },[4,2,1][lod]??1);
  return {...surface,effects:{}};
}
