import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { mix, up, poly, line, oval, shadow, layout, box, roofFace, sackPile, barrel, basket } from './brewing-art.js';

const visible=(i,turn)=>{const f=(i+turn)&3;return f===1||f===2;};
const css=n=>'#'+n.toString(16).padStart(6,'0');

// Four common sails: a stock with a lattice frame and cloth on one side.
// Coordinates are relative to the hub; the sail plane follows the front wall.
export function paintSails({along},angle,lod,stroke,fill){
  const R=8.4,r0=1.5,w=1.3;
  const at=(a,r,o)=>{const ca=Math.cos(a),sa=Math.sin(a),x=ca*r-sa*o,y=sa*r+ca*o;return [along[0]*x,along[1]*x-y];};
  for(let k=0;k<4;k++){
    const a=angle+k*Math.PI/2;
    fill([at(a,r0,.12),at(a,R,.12),at(a,R,w),at(a,r0,w)],0xd6c8a6);
    stroke(at(a,0,0),at(a,R+.35,0),0x4b3828,.62);
    if(lod<2){
      for(let n=0;n<=6;n++){const r=r0+(R-r0)*n/6;stroke(at(a,r,0),at(a,r,w),0x6f573c,.2);}
      stroke(at(a,r0,w),at(a,R,w),0x6f573c,.26);
      if(lod===0)stroke(at(a,r0,w*.5),at(a,R,w*.5),0x9b845f,.12);
    }
  }
  fill([[-.6,0],[0,-.6],[.6,0],[0,.6]],0x3f3125);
}

function millstone([x,y]){
  shadow(c0,[x,y],1,.35);
}
let c0=null;

// Post mill (3 x 3): weatherboarded body raised on a central post and open
// trestle, gabled roof, rear ladder and tailpole, and four sails at the front.
export function makeWindmillSurface(building,frozen,lod=0,seed=0,preview=false){
  const L=layout(building),{point,quad,turn}=L,effects={};
  const bounds=buildingBounds(building);bounds[0]-=10;bounds[2]+=10;bounds[1]-=8;
  const z0=4.4,z1=10.4,rise=2.8,B=[.31,.30,.69,.70];
  const g=quad(...B),e0=g.map(p=>up(p,z0)),e1=g.map(p=>up(p,z1));
  const fa=point(0,.745),fb=point(1,.745),len=Math.hypot(fb[0]-fa[0],fb[1]-fa[1])||1;
  const along=[(fb[0]-fa[0])/len,(fb[1]-fa[1])/len];
  const hub=up(point(.5,.76),z1-1.2);
  const animated=lod===0&&!preview;
  const surface=structureSurface(bounds,c=>{
    c0=c;
    castShadow(c,g,z1);
    for(const [k,t] of [.2,.12,.05].entries())oval(c,point(.5,t),1.1-k*.2,.42,'#7c5c4466');
    const items=[];
    // Trestle: stone piers, crossed sole-trees, quarter bars and the main post.
    items.push({y:point(.5,.5)[1]-.01,draw:()=>{
      line(c,up(point(.5,.36),1.1),up(point(.5,.64),1.1),'#5b4331',.7);
      line(c,up(point(.36,.5),1.1),up(point(.64,.5),1.1),'#5b4331',.7);
      const piers=[[.5,.36],[.64,.5],[.5,.64],[.36,.5]].sort((a,b)=>point(...a)[1]-point(...b)[1]);
      for(const [s,t] of piers){
        shadow(c,point(s,t),.8,.3);
        box(c,quad(s-.035,t-.035,s+.035,t+.035),0,1,turn,['#6f6858','#968b78','#a99e88']);
        line(c,up(point(s,t),1.1),up(point(.5,.5),z0*.74),'#5e4532',.46);
      }
      box(c,quad(.475,.475,.525,.525),0,z0+.2,turn,['#4e3929','#74563a','#8e704d']);
    }});
    // Weatherboarded body with gables front and back.
    items.push({y:point(.5,.5)[1],draw:()=>{
      const r0=up(mix(e1[0],e1[1],.5),rise),r2=up(mix(e1[2],e1[3],.5),rise);
      for(let i=0;i<4;i++){
        if(!visible(i,turn))continue;
        const j=(i+1)&3,lit=((i+turn)&3)===2,p=(s,z)=>up(mix(g[i],g[j],s),z);
        const gable=i===0||i===2;
        poly(c,[e0[i],e0[j],e1[j],...(gable?[i===0?r0:r2]:[]),e1[i]],frozen?(lit?'#8f7a62':'#6b5947'):(lit?'#9a7650':'#72563b'));
        if(lod<2)for(let z=z0+.5;z<z1+rise-.2;z+=lod===0?.5:.8){
          if(z<z1){
            line(c,p(0,z),p(1,z),lit?'#6a4f35':'#513c2a',.22);
            if(lod===0)line(c,p(.02,z+.12),p(.98,z+.12),lit?'#b38d60':'#866648',.12);
          }else if(gable){
            const h=(z-z1)/(2*rise);
            if(h<.48)line(c,p(h+.02,z),p(.98-h,z),lit?'#6a4f35':'#513c2a',.22);
          }
        }
        for(const s of [.02,.98])line(c,p(s,z0),p(s,z1),'#4c3828',.45);
        line(c,p(0,z0),p(1,z0),'#4c3828',.5);
        if(i===0){
          poly(c,[p(.38,z0),p(.62,z0),p(.62,z0+3),p(.38,z0+3)],'#4a3627');
          if(lod<2)line(c,p(.4,z0+.4),p(.6,z0+2.6),'#a88458',.2);
        }else if(i===2){
          poly(c,[p(.2,z0+2.2),p(.32,z0+2.2),p(.32,z0+3.4),p(.2,z0+3.4)],'#2f2a24');
        }else{
          poly(c,[p(.44,z0+2.4),p(.56,z0+2.4),p(.56,z0+3.7),p(.44,z0+3.7)],'#2f2a24');
          if(lod<2)line(c,p(.42,z0+2.3),p(.58,z0+2.3),'#a6865d',.22);
        }
      }
      const faces=[[e1[0],e1[3],r2,r0],[e1[1],e1[2],r2,r0]].sort((a,b)=>(a[0][1]+a[1][1])-(b[0][1]+b[1][1]));
      for(const [k,f] of faces.entries())roofFace(c,f,mix(f[0],f[1],.5)[0]<mix(f[3],f[2],.5)[0],frozen,lod,seed+k,'thatch');
      line(c,r0,r2,frozen?'#e8eded':'#b29b6c',.5);
    }});
    // Rear ladder and tailpole, used to turn the body into the wind.
    items.push({y:point(.5,.2)[1],draw:()=>{
      const rails=[.45,.55].map(s=>[point(s,.1),up(point(s,.3),z0+.05)]);
      for(let n=1;n<7;n++){const [a,b]=rails.map(([f,h])=>mix(f,h,n/7));line(c,a,b,'#4c3828',.3);}
      for(const [f,h] of rails)line(c,f,h,'#5b4331',.42);
      line(c,up(point(.6,.3),z0+.5),point(.6,.03),'#5b4331',.55);
    }});
    // Windshaft and sails on the front gable.
    items.push({y:point(.5,.76)[1],draw:()=>{
      line(c,up(point(.5,.68),z1-1.2),hub,'#4b3828',.65);
      if(animated)return;
      c.save();c.translate(...hub);
      paintSails({along},.35+hash(seed,0,301)*1.2,lod,(a,b,col,w)=>line(c,a,b,css(col),w),(p,col)=>poly(c,p,css(col)));
      c.restore();
    }});
    // Randomised yard: sacks, baskets, a barrel or a spare millstone.
    if(lod<2){
      const slots=[[.12,.2],[.88,.24],[.14,.86],[.86,.9]];
      const o=Math.floor(hash(seed,0,302)*4);
      const kinds=[
        p=>sackPile(c,p,seed+1,3+Math.floor(hash(seed,1,303)*4)),
        p=>{basket(c,p);basket(c,[p[0]+1.4,p[1]+.35]);},
        p=>barrel(c,p,1.4,.6),
        ([x,y])=>{shadow(c,[x,y],1,.35);c.beginPath();c.ellipse(x,y-.95,.42,1,0,0,Math.PI*2);c.fillStyle='#8d877a';c.fill();
          c.beginPath();c.ellipse(x+.06,y-.95,.3,.82,0,0,Math.PI*2);c.fillStyle='#a59f91';c.fill();
          c.beginPath();c.ellipse(x+.06,y-.95,.08,.2,0,0,Math.PI*2);c.fillStyle='#3a352f';c.fill();},
      ];
      slots.forEach((s,k)=>{if(hash(seed,k,304)>.72)return;const p=point(...s);items.push({y:p[1],draw:()=>kinds[(k+o)%4](p)});});
    }
    items.sort((a,b)=>a.y-b.y).forEach(item=>item.draw());
  },[4,2,1][lod]??1);
  if(animated){
    effects.wheel=hub;effects.windSails={along};
    effects.wheelBehind=point(.5,.76)[1]<point(.5,.5)[1];
  }
  return {...surface,effects};
}
