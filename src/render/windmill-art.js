import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { mix, up, poly, line, oval, shadow, layout, box, sackPile, barrel, basket } from './brewing-art.js';

const visible=(i,turn)=>{const f=(i+turn)&3;return f===1||f===2;};
const css=n=>'#'+n.toString(16).padStart(6,'0');

// Four common sails: a stock, a lattice frame and a cloth panel on the
// trailing side. Coordinates are relative to the hub; the sail plane follows
// the front (breast) wall of the buck.
export function paintSails({along},angle,lod,stroke,fill){
  const R=10.5,r0=1.7,w=1.75;
  const at=(a,r,o)=>{const ca=Math.cos(a),sa=Math.sin(a),x=ca*r-sa*o,y=sa*r+ca*o;return [along[0]*x,along[1]*x-y];};
  for(let k=0;k<4;k++){
    const a=angle+k*Math.PI/2;
    fill([at(a,r0,.15),at(a,R,.15),at(a,R,w),at(a,r0,w)],0xd9ccaa);
    if(lod<2)fill([at(a,r0,.15),at(a,R,.15),at(a,R,w*.45),at(a,r0,w*.45)],0xc7b892);
    stroke(at(a,-1.2,0),at(a,R+.5,0),0x45331f,.75);
    if(lod<2){
      for(let n=0;n<=8;n++){const r=r0+(R-r0)*n/8;stroke(at(a,r,0),at(a,r,w),0x6b543a,.2);}
      stroke(at(a,r0,w),at(a,R,w),0x6b543a,.28);
      if(lod===0)stroke(at(a,r0,w*.5),at(a,R,w*.5),0x8d7656,.12);
    }
  }
  fill([[-.75,0],[0,-.75],[.75,0],[0,.75]],0x3a2d22);
  fill([[-.35,0],[0,-.35],[.35,0],[0,.35]],0x8b6c48);
}

function millstone(c,[x,y]){
  shadow(c,[x,y],1.1,.38);
  c.beginPath();c.ellipse(x,y-1.05,.46,1.08,0,0,Math.PI*2);c.fillStyle='#8a8476';c.fill();
  c.beginPath();c.ellipse(x+.07,y-1.05,.34,.9,0,0,Math.PI*2);c.fillStyle='#a49e90';c.fill();
  c.beginPath();c.ellipse(x+.07,y-1.05,.09,.22,0,0,Math.PI*2);c.fillStyle='#38332d';c.fill();
}
function cart(c,[x,y]){
  shadow(c,[x,y],1.8,.5);
  poly(c,[[x-1.6,y-1.3],[x+1.4,y-.6],[x+1.4,y-.1],[x-1.6,y-.8]],'#7a5a3b');
  line(c,[x-1.6,y-1.3],[x+1.4,y-.6],'#a5835a',.25);
  line(c,[x+1.4,y-.35],[x+3.1,y+.2],'#5b4331',.3);
  c.beginPath();c.ellipse(x-.2,y-.55,.36,.75,0,0,Math.PI*2);c.strokeStyle='#4a3726';c.lineWidth=.28;c.stroke();
}

// Post mill (4 x 4): a tall weatherboarded buck balanced on a great central
// post, carried by crossed sole-trees and raking quarter-bars on stone piers.
// The breast carries the windshaft and four sails; the tail has a steep
// ladder and long tailpole for turning the mill into the wind.
export function makeWindmillSurface(building,frozen,lod=0,seed=0,preview=false){
  const L=layout(building),{point,quad,turn}=L,effects={};
  const bounds=buildingBounds(building);bounds[0]-=14;bounds[2]+=14;bounds[1]-=10;
  const z0=5.6,z1=13.4,rise=3.4,B=[.32,.31,.68,.69];
  const g=quad(...B),e0=g.map(p=>up(p,z0)),e1=g.map(p=>up(p,z1));
  const r0=up(mix(e1[0],e1[1],.5),rise),r2=up(mix(e1[2],e1[3],.5),rise);
  const fa=point(0,.72),fb=point(1,.72),len=Math.hypot(fb[0]-fa[0],fb[1]-fa[1])||1;
  const along=[(fb[0]-fa[0])/len,(fb[1]-fa[1])/len];
  const hub=up(point(.5,.735),z1-.2);
  const animated=lod===0&&!preview;
  const surface=structureSurface(bounds,c=>{
    castShadow(c,g,z1+rise);
    castShadow(c,quad(.36,.36,.64,.64),z0*.6);
    for(const [k,t] of [.18,.11,.04].entries())oval(c,point(.5,t),1.2-k*.2,.45,'#7c5c4470');
    const items=[];
    // Trestle: stone piers, crossed sole-trees, raking quarter-bars, main post.
    items.push({y:point(.5,.5)[1]-.01,draw:()=>{
      const ends=[[.5,.28],[.72,.5],[.5,.72],[.28,.5]];
      line(c,up(point(...ends[0]),1.15),up(point(...ends[2]),1.15),'#5b4331',.85);
      line(c,up(point(...ends[3]),1.15),up(point(...ends[1]),1.15),'#5b4331',.85);
      for(const [s,t] of [...ends].sort((a,b)=>point(...a)[1]-point(...b)[1])){
        shadow(c,point(s,t),.95,.35);
        box(c,quad(s-.04,t-.04,s+.04,t+.04),0,1.05,turn,['#6f6858','#968b78','#a99e88']);
        line(c,up(point(s,t),1.2),up(point(.5,.5),z0*.72),'#5e4532',.55);
        if(lod===0)line(c,up(point(s,t),1.3),up(point(.5,.5),z0*.7),'#8d6c4a',.16);
      }
      box(c,quad(.47,.47,.53,.53),0,z0+.25,turn,['#4a3627','#715339','#8e704d']);
      line(c,up(point(.42,.42),z0-.1),up(point(.58,.58),z0-.1),'#4a3627',.6);
    }});
    // The buck: weatherboarded body with a boarded gabled roof.
    items.push({y:point(.5,.5)[1],draw:()=>{
      for(let i=0;i<4;i++){
        if(!visible(i,turn))continue;
        const j=(i+1)&3,lit=((i+turn)&3)===2,p=(s,z)=>up(mix(g[i],g[j],s),z);
        const gable=i===0||i===2;
        poly(c,[e0[i],e0[j],e1[j],...(gable?[i===0?r0:r2]:[]),e1[i]],frozen?(lit?'#8f7a62':'#6b5947'):(lit?'#a07a52':'#74573c'));
        if(lod<2)for(let z=z0+.55,row=0;z<z1+rise-.25;z+=lod===0?.55:.85,row++){
          let l=0,r=1;
          if(z>z1){if(!gable)break;const k=(z-z1)/rise*.5;l=k+.01;r=.99-k;if(r<=l)break;}
          const tone=.9+hash(seed+i,row,701)*.2;
          line(c,p(l,z),p(r,z),lit?'#654b33':'#4f3a29',.24);
          if(lod===0)line(c,p(l+.01,z+.14),p(r-.01,z+.14),tone>1?(lit?'#bc9566':'#8c6b4b'):(lit?'#a8845a':'#7d6044'),.12);
        }
        for(const s of [.02,.98])line(c,p(s,z0),p(s,z1),'#45331f',.55);
        line(c,p(0,z0),p(1,z0),'#45331f',.6);line(c,p(0,z1),p(1,z1),'#45331f',.45);
        if(i===0){
          poly(c,[p(.37,z0),p(.63,z0),p(.63,z0+3.4),p(.37,z0+3.4)],'#4a3627');
          if(lod<2){line(c,p(.39,z0+.4),p(.61,z0+3),'#a88458',.22);for(const s of [.45,.55])line(c,p(s,z0+.1),p(s,z0+3.3),'#6a4e36',.14);}
          poly(c,[p(.42,z1-1.6),p(.58,z1-1.6),p(.58,z1-.4),p(.42,z1-.4)],'#2f2a24');
        }else if(i===2){
          for(const s of [.22,.78])poly(c,[p(s-.06,z0+2.4),p(s+.06,z0+2.4),p(s+.06,z0+3.6),p(s-.06,z0+3.6)],'#2f2a24');
          line(c,p(.08,z1-.15),p(.92,z1-.15),'#45331f',.7);
        }else{
          for(const s of [.3,.7])poly(c,[p(s-.05,z0+3),p(s+.05,z0+3),p(s+.05,z0+4.3),p(s-.05,z0+4.3)],'#2f2a24');
          if(lod<2)for(const s of [.3,.7])line(c,p(s-.07,z0+2.9),p(s+.07,z0+2.9),'#a6865d',.22);
        }
      }
      const faces=[[e1[0],e1[3],r2,r0],[e1[1],e1[2],r2,r0]].sort((a,b)=>(a[0][1]+a[1][1])-(b[0][1]+b[1][1]));
      for(const [a,b,d,f] of faces){
        const lit=mix(a,b,.5)[0]<mix(f,d,.5)[0];
        poly(c,[a,b,d,f],frozen?(lit?'#e2eaeb':'#b9c6c7'):(lit?'#8a6c49':'#624c34'));
        if(!frozen&&lod<2){const n=lod===0?14:8;for(let k=1;k<n;k++)line(c,mix(a,b,k/n),mix(f,d,k/n),lit?'#5f4831':'#46362a',.16);}
        line(c,a,b,'#3e2f22',.5);
      }
      line(c,r0,r2,frozen?'#e8eded':'#a8875d',.55);
    }});
    // Tail ladder and tailpole.
    items.push({y:point(.5,.22)[1],draw:()=>{
      const rails=[.44,.56].map(s=>[point(s,.06),up(point(s,.31),z0+.1)]);
      for(let n=1;n<9;n++){const [a,b]=rails.map(([f,h])=>mix(f,h,n/9));line(c,a,b,'#4c3828',.32);}
      for(const [f,h] of rails)line(c,f,h,'#5b4331',.48);
      line(c,up(point(.5,.31),z0-.4),point(.5,.02),'#5b4331',.62);
      if(lod<2)line(c,up(point(.5,.3),z0-.4),up(point(.5,.02),.1),'#8d6c4a',.15);
      shadow(c,point(.5,.02),.5,.2);
    }});
    // Windshaft and sails on the breast.
    items.push({y:point(.5,.74)[1],draw:()=>{
      line(c,up(point(.5,.66),z1-.2),hub,'#45331f',.8);
      if(animated)return;
      c.save();c.translate(...hub);
      paintSails({along},.35+hash(seed,0,301)*1.2,lod,(a,b,col,w)=>line(c,a,b,css(col),w),(p,col)=>poly(c,p,css(col)));
      c.restore();
    }});
    // Randomised yard: meal sacks, baskets, barrel, spare millstone or a handcart.
    if(lod<2){
      const slots=[[.1,.2],[.9,.22],[.12,.88],[.88,.9],[.22,.06]];
      const o=Math.floor(hash(seed,0,302)*5);
      const kinds=[
        p=>sackPile(c,p,seed+1,3+Math.floor(hash(seed,1,303)*4)),
        p=>{basket(c,p);basket(c,[p[0]+1.4,p[1]+.35]);},
        p=>barrel(c,p,1.45,.62),
        p=>millstone(c,p),
        p=>cart(c,p),
      ];
      slots.forEach((s,k)=>{if(hash(seed,k,304)>.68)return;const p=point(...s);items.push({y:p[1],draw:()=>kinds[(k+o)%5](p)});});
    }
    items.sort((a,b)=>a.y-b.y).forEach(item=>item.draw());
  },[4,2,1][lod]??1);
  if(animated){
    effects.wheel=hub;effects.windSails={along};
    effects.wheelBehind=point(.5,.74)[1]<point(.5,.5)[1];
  }
  return {...surface,effects};
}
