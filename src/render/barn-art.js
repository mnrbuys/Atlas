import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { mix, up, poly, line, oval, shadow, layout, gabled, door, sackPile, barrel } from './brewing-art.js';

function hayRick(c,[x,y],seed,frozen,lod){
  shadow(c,[x+.5,y+.15],2.3,.75);
  const r=1.9,base=1.1,tip=[x,y-base-3.1];
  poly(c,[[x-r,y-base],[x+r,y-base],[x+r*.92,y],[x-r*.92,y]],frozen?'#c9d0cd':'#a88d55');
  poly(c,[[x-r*1.08,y-base],tip,[x+r*1.08,y-base]],frozen?'#e4eaea':'#c2a668');
  poly(c,[[x,y-base],tip,[x+r*1.08,y-base]],frozen?'#c3cccc':'#a98f58');
  if(lod===0&&!frozen)for(let i=0;i<16;i++){
    const a=[x+(hash(seed,i,201)-.5)*2*r,y-base];
    line(c,a,mix(a,tip,.45+hash(seed,i,202)*.35),i%2?'#8a7144':'#dcc283',.16);
  }
}
function cart(c,[x,y]){
  shadow(c,[x,y],1.9,.5);
  poly(c,[[x-1.7,y-1.35],[x+1.5,y-.65],[x+1.5,y-.1],[x-1.7,y-.8]],'#7a5a3b');
  line(c,[x-1.7,y-1.35],[x+1.5,y-.65],'#a5835a',.25);
  line(c,[x+1.5,y-.35],[x+3.3,y+.2],'#5b4331',.32);
  c.beginPath();c.ellipse(x-.2,y-.6,.4,.82,0,0,Math.PI*2);c.strokeStyle='#4a3726';c.lineWidth=.3;c.stroke();
}
function pitchfork(c,[x,y]){
  line(c,[x-.4,y],[x+.5,y-4.4],'#8a6a45',.3);
  for(const d of [-.22,0,.22])line(c,[x+.5+d,y-4.4],[x+.55+d,y-5.2],'#6e6f68',.14);
}

// Barn (4 x 6): a tall timber threshing barn on a rubble plinth, black-stained
// weatherboarding, a steep thatched roof, opposed full-height wagon doors in the
// long walls, ventilation slits, and an owl hole and small door in the gables.
export function makeBarnSurface(building,frozen,lod=0,seed=0){
  const L=layout(building),{point,quad}=L;
  const rect=[.1,.07,.9,.93],h=7.4,rise=6.8,plinth=1.1;
  const surface=structureSurface(buildingBounds(building),c=>{
    castShadow(c,quad(...rect),h+rise*.6);
    for(const s of [.95,.99,.05,.01])oval(c,point(s,.5),1.6,.6,'#7c5c4470');
    const items=[];
    items.push({y:point(.5,.5)[1],draw:()=>gabled(c,L,{rect,h,rise,alongT:true,plinth,upper:'studs',roof:'thatch',lod,frozen,seed,openings:(i,p,lit,H)=>{
      const gable=i===0||i===2;
      poly(c,[p(0,plinth),p(1,plinth),p(1,H),p(0,H)],lit?'#7d6044':'#5a4431');
      if(lod<2)for(let z=plinth+.5,r=0;z<H;z+=lod===0?.55:.85,r++){
        line(c,p(0,z),p(1,z),lit?'#4f3b29':'#3e2f22',.24);
        if(lod===0)line(c,p(.01,z+.14),p(.99,z+.14),hash(seed+i,r,401)>.5?(lit?'#a3825a':'#7b6146'):(lit?'#93744f':'#6c543d'),.12);
      }
      const posts=gable?[.02,.5,.98]:[.02,.22,.36,.64,.78,.98];
      for(const s of posts)line(c,p(s,plinth),p(s,H),'#3e2f22',.5);
      line(c,p(0,H),p(1,H),'#3e2f22',.55);line(c,p(0,plinth),p(1,plinth),'#3e2f22',.6);
      if(!gable){
        const dl=.39,dr=.61,top=H-.45;
        poly(c,[p(dl-.02,0),p(dr+.02,0),p(dr+.02,top),p(dl-.02,top)],'#33271d');
        for(const [a,b] of [[dl,.5],[.5,dr]]){
          poly(c,[p(a+.004,0),p(b-.004,0),p(b-.004,top-.25),p(a+.004,top-.25)],lit?'#82603f':'#614731');
          if(lod<2){
            for(let k=1;k<4;k++){const s=a+(b-a)*k/4;line(c,p(s,.1),p(s,top-.35),'#4c3828',.14);}
            for(const z of [1,top-1.2])line(c,p(a+.01,z),p(b-.01,z),'#3e2f22',.3);
            line(c,p(a+.01,1),p(b-.01,top-1.2),'#3e2f22',.26);
          }
        }
        line(c,p(dl-.04,top),p(dr+.04,top),'#2f241b',.8);
        for(const s of [.12,.29,.71,.88])poly(c,[p(s-.01,2.8),p(s+.01,2.8),p(s+.01,4.9),p(s-.01,4.9)],'#221b16');
      }else{
        door(c,p,.5,.09,3.7,lod);
        oval(c,p(.5,H+rise*.5),.45,.42,'#221b16');
        if(lod<2)for(const s of [.3,.7])poly(c,[p(s-.012,H+.5),p(s+.012,H+.5),p(s+.012,H+2),p(s-.012,H+2)],'#221b16');
      }
    }})});
    if(lod<2){
      const slots=[[.03,.18],[.97,.2],[.03,.82],[.97,.82],[.5,.02],[.5,.98]];
      const kinds=[
        p=>hayRick(c,p,seed+5,frozen,lod),
        p=>cart(c,p),
        p=>sackPile(c,p,seed+6,lod===0?5:3),
        p=>{barrel(c,p,1.45,.62);if(lod===0)barrel(c,[p[0]+1.35,p[1]+.4],1.3,.56);},
        p=>pitchfork(c,p),
      ];
      const o=Math.floor(hash(seed,0,402)*5);
      slots.forEach((s,k)=>{if(hash(seed,k,403)>.6)return;const p=point(...s);items.push({y:p[1],draw:()=>kinds[(k+o)%5](p)});});
    }
    items.sort((a,b)=>a.y-b.y).forEach(item=>item.draw());
  },[4,2,1][lod]??1);
  return {...surface,effects:{}};
}
