import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { mix, up, poly, line, oval, shadow, layout, gabled, door, windowOpening, sackPile, barrel, basket } from './brewing-art.js';
import { weatheredGabled } from './roof-weathering.js';

function rand(seed,n){let x=Math.imul((seed|0)+n*127,1664525)+1013904223;x^=x>>>16;return (x>>>0)/4294967296;}
export function hovelAppearance(id){
  const seed=Math.imul(id|0,2654435761)>>>0;
  return {variant:Math.floor(rand(seed,1)*5),roof:Math.floor(rand(seed,2)*5),wall:Math.floor(rand(seed,3)*5),
    timber:Math.floor(rand(seed,4)*5),detail:Math.floor(rand(seed,5)*5),seed};
}

function woodpile(c,[x,y],lod){
  shadow(c,[x,y],1.6,.45);
  c.save();c.translate(x,y);c.scale(.5,.5);
  for(let row=0;row<3;row++)for(let col=0;col<4-row%2;col++){
    const q=[(col-1.5+(row%2)*.5)*1.13,-.45-row*.8];
    line(c,[q[0]+1.65,q[1]-.88],q,'#765536',.87);
    oval(c,q,.5,.39,'#bb9667');if(lod===0)oval(c,q,.19,.14,'#916943');
  }
  c.restore();
}
function choppingBlock(c,[x,y],lod){
  shadow(c,[x,y],.9,.3);
  poly(c,[[x-.7,y-1.1],[x+.7,y-1.1],[x+.7,y],[x-.7,y]],'#6f5137');
  oval(c,[x,y],.7,.28,'#6f5137');oval(c,[x,y-1.1],.7,.28,'#b8935f');
  if(lod===0)oval(c,[x,y-1.1],.35,.13,'#9c7a4e');
  line(c,[x+.1,y-1.2],[x+.9,y-2.6],'#8a6a45',.3);
  poly(c,[[x+.7,y-2.7],[x+1.25,y-2.45],[x+1.05,y-2.05]],'#7b7d74');
}
function ivy(c,p,s,h,seed,frozen,lod){
  if(lod===2)return;
  const top=h*(.55+hash(seed,0,211)*.35),n=lod===0?12:7;
  let prev=p(s,0);
  for(let i=1;i<=n;i++){
    const q=p(s+Math.sin(i*1.3+(seed&7))*.015,top*i/n);
    line(c,prev,q,'#4e5e37',.26);
    for(let j=0;j<(lod===0?3:2);j++){
      const a=hash(seed,i*5+j,212)*Math.PI*2;
      oval(c,[q[0]+Math.cos(a)*.4,q[1]+Math.sin(a)*.26],.22,.16,frozen?'#7f8a6f':j%2?'#5f7a43':'#7d9150');
    }
    prev=q;
  }
}

export function makeHovelSurface(building,frozen,lod=0){
  const a=building.appearanceSeed??hovelAppearance(building.id??1),seed=a.seed;
  const stone=building.type.endsWith('-stone'),small=building.type.startsWith('hovel-2x2');
  const upper=stone?(lod<2?'rubble':'stone'):'plaster';
  const L=layout(building),{point,quad,turn}=L,effects={};
  const sLen=turn&1?building.v1:building.u1,tLen=turn&1?building.u1:building.v1;
  const alongT=tLen>=sLen;
  // The smallest hovel is a narrow one-room dwelling with a gable entrance.
  const rect=small?[.165,.08,.835,.90]:[.15,.15,.85,.85];
  const h=small?4.25+a.variant*.08:5+a.variant*.12;
  const rise=small?3.65+a.wall*.12:4.4+a.wall*.18;
  const front=small?2:alongT?1:2,rear=(front+2)&3;
  const entry=small?(a.variant%2?.59:.41):.5;
  const surface=structureSurface(buildingBounds(building),c=>{
    castShadow(c,quad(...rect),h);
    const doorSide=small?[rect[2]+(rect[0]-rect[2])*entry,rect[3]+.025]:[[.5,.07],[.93,.5],[.5,.93],[.07,.5]][front];
    for(const [k,t] of [.0,.35,.7].entries())oval(c,point(...doorSide.map((v,i)=>i===(front%2?0:1)?v+(v<.5?-t*.06:t*.06):v)),1.25-k*.2,.5,'#7c5c4470');
    const items=[];
    items.push({y:point(.5,.5)[1],draw:()=>{
      const paint=stone&&!frozen?weatheredGabled:gabled;
      const material=building.type==='hovel-3x3-stone'?'honey':building.type==='hovel-2x3-stone'?'dark':(['grey','honey','dark'][Math.floor(hash(seed,0,619)*3)]??'grey');
      paint(c,L,{rect,h,rise,alongT:small||alongT,plinth:stone?0:small?.42:.8,upper,roof:'thatch',material,lod,frozen,seed,openings:(i,p,lit,wallH)=>{
        const len=Math.hypot(p(1,0)[0]-p(0,0)[0],p(1,0)[1]-p(0,0)[1])||1;
        if(small){
          if(i===front){
            const w=.91/len;
            poly(c,[p(entry-w,0),p(entry+w,0),p(entry+w,2.95),p(entry-w,2.95)],'#624630');
            line(c,p(entry-w*1.18,2.95),p(entry+w*1.18,2.95),'#9c784f',.37);
            if(lod<2)for(const s of [-.52,0,.52])line(c,p(entry+s*w,.1),p(entry+s*w,2.74),'#896442',.17);
          }else if(i%2===1){
            const s=i===1?.34:.66,w=.44/len;
            poly(c,[p(s-w,1.62),p(s+w,1.62),p(s+w,2.31),p(s-w,2.31)],'#3c3529');
            if(lod<2)line(c,p(s-w*1.25,1.56),p(s+w*1.25,1.56),'#977958',.24);
          }
          return;
        }
        if(hash(seed,i,213)<.55)ivy(c,p,hash(seed,i,214)<.5?.05:.95,wallH,seed+i*31,frozen,lod);
        const dw=1.05/len,ww=.62/len,gap=.45/len;
        if(i===front){
          door(c,p,.5,dw,3.3,lod);
          const off=dw*1.22+gap+ww*2.2;
          if(.5-off-ww*1.3>.06)for(const s of [.5-off,.5+off])windowOpening(c,p,s,ww,2.4,1.25,lit,lod,'shutter');
        }else if(i===rear){
          for(const s of [.3,.7])windowOpening(c,p,s,ww,2.4,1.25,lit,lod,'shutter');
        }else windowOpening(c,p,.5,ww*.8,wallH+.7,.9,lit,lod,'louvre');
      }});
      if(small){
        const vent=up(point(.5,.29+a.roof*.06),h+rise);
        oval(c,vent,.61,.24,'#594832');
        if(lod===0)effects.smoke=vent;
        return;
      }
      // Thatched smoke vent on the ridge; hovels had no chimney.
      const v=up(alongT?point(.5,.42):point(.42,.5),h+rise-.1);
      poly(c,[[v[0]-.9,v[1]+.1],[v[0]+.9,v[1]+.1],[v[0]+.7,v[1]-.9],[v[0]- .7,v[1]-.9]],frozen?'#c9d1d2':'#5f4a33');
      poly(c,[[v[0]-1.15,v[1]-.85],[v[0],v[1]-1.7],[v[0]+1.15,v[1]-.85]],frozen?'#e3eaea':'#a08756');
      // A soot-darkened flue mouth and a stepped, weathered rim make the
      // smoke outlet legible without turning the hovel into a tall chimney.
      poly(c,[[v[0]-.66,v[1]-.79],[v[0]+.66,v[1]-.79],[v[0]+.47,v[1]-.40],[v[0]-.47,v[1]-.40]],'#2b2924');
      line(c,[v[0]-.73,v[1]-.83],[v[0]+.73,v[1]-.83],frozen?'#e1e6e3':'#c1aa7b',.24);
      line(c,[v[0]-.72,v[1]-.39],[v[0]+.72,v[1]-.39],'#4d3b2b',.30);
      if(lod<2){
        for(const z of [.14,.43,.70]){
          line(c,[v[0]-.74,v[1]-z],[v[0]-.48,v[1]-z+.05],'#48372c',.14);
          line(c,[v[0]+.48,v[1]-z+.05],[v[0]+.74,v[1]-z],'#604c38',.14);
        }
        line(c,[v[0]-.6,v[1]-.45],[v[0]+.6,v[1]-.45],'#2f2a24',.22);
      }
      if(lod===0){
        for(let i=0;i<5;i++){
          const x=v[0]-.68+hash(seed,i,921)*1.36,y=v[1]-.85+hash(seed,i,922)*.48;
          line(c,[x,y],[x+.12,y-.08],'#4c392a88',.09);
        }
      }
      if(lod===0)effects.smoke=[v[0],v[1]-1.6];
    }});
    if(lod<2&&small){
      const p=point(a.detail%2?.11:.89,.79);
      items.push({y:p[1],draw:()=>basket(c,p)});
    }else if(lod<2){
      const slots=[[.05,.24],[.76,.05],[.95,.76],[.24,.95]];
      const kinds=[p=>woodpile(c,p,lod),p=>barrel(c,p,1.3,.55),p=>{basket(c,p);if(lod===0)basket(c,[p[0]+1.3,p[1]+.3]);},p=>sackPile(c,p,seed+3,3),p=>choppingBlock(c,p,lod)];
      const o=Math.floor(hash(seed,0,220)*kinds.length);
      slots.forEach((s,k)=>{if(hash(seed,k,221)>.62)return;const p=point(...s);items.push({y:p[1],draw:()=>kinds[(k+o)%kinds.length](p)});});
    }
    items.sort((x,y)=>x.y-y.y).forEach(item=>item.draw());
  },[4,2,1][lod]??1);
  return {...surface,effects};
}
