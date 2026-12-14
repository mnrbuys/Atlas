import { hash } from '../math.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { paintFieldstone } from './fieldstone.js';
import { mix, up, poly, line, oval, shadow, layout, gabled, door, windowOpening, barrel } from './brewing-art.js';
import { heap, logPile } from './kiln-works-art.js';

// Blacksmith (4 x 5): a low smithy of rough rubble fieldstone, laid like the
// stone hovels rather than dressed ashlar, under a thatched roof. A squat
// rubble chimney stack rises from the back gable over the hearth, and a wide
// open forge arch in the front wall shows the glowing fire. Outside: the
// anvil on its oak stump, a stone quench trough, a shoeing post, a cartwheel
// waiting for its tyre, iron bar stock, a charcoal heap and firewood.
// Door on the t = 1 wall, like the other buildings.
const wallLen=p=>Math.hypot(p(1,0)[0]-p(0,0)[0],p(1,0)[1]-p(0,0)[1])||1;
const visible=(i,turn)=>{const f=(i+turn)&3;return f===1||f===2;};
const TIMBER='#5b4331';

// Rubble-stone chimney stack: a box with fieldstone on its visible faces.
function chimney(k,g,z,h){
  const top=g.map(p=>up(p,z+h)),base=g.map(p=>up(p,z));
  for(let i=0;i<4;i++){
    if(!visible(i,k.turn))continue;
    const j=(i+1)&3,lit=((i+k.turn)&3)===2,p=(s,zz)=>up(mix(g[i],g[j],s),zz);
    poly(k.c,[base[i],base[j],top[j],top[i]],lit?'#857b6b':'#625a4e');
    paintFieldstone(k.c,(s,zz)=>p(s,z+zz),h,0,k.seed+30+i,lit?1.06:.78,k.lod);
  }
  poly(k.c,top,'#4f483f');
  const mid=mix(mix(top[0],top[1],.5),mix(top[3],top[2],.5),.5);
  oval(k.c,mid,.45,.2,'#1f1a16');
  return mid;
}
function anvil(k,[x,y]){
  shadow(k.c,[x,y],1.1,.4);
  // Oak stump.
  poly(k.c,[[x-.6,y],[x+.6,y],[x+.55,y-1.1],[x-.55,y-1.1]],'#6b4c31');
  oval(k.c,[x,y-1.1],.55,.24,'#9c7448');
  // Anvil with horn.
  poly(k.c,[[x-.35,y-1.15],[x+.35,y-1.15],[x+.25,y-1.55],[x-.25,y-1.55]],'#3b3a39');
  poly(k.c,[[x-.75,y-1.55],[x+.55,y-1.55],[x+1.05,y-1.72],[x+.55,y-1.88],[x-.75,y-1.88]],'#4d4c4a');
  line(k.c,[x-.75,y-1.88],[x+.55,y-1.88],'#78777388',.1);
  if(k.lod===0){line(k.c,[x+.4,y-1.95],[x+.9,y-2.6],'#6b5139',.16);poly(k.c,[[x+.8,y-2.6],[x+1.1,y-2.5],[x+1.05,y-2.75],[x+.75,y-2.85]],'#3b3a39');}
}
function trough(k,[x,y]){
  shadow(k.c,[x,y],1.5,.45);
  const q=[[x-1.3,y-.5],[x+.1,y-1.1],[x+1.3,y-.5],[x-.1,y+.1]];
  poly(k.c,[q[3],q[2],up(q[2],.8),up(q[3],.8)],'#6d655a');
  poly(k.c,[q[0],q[3],up(q[3],.8),up(q[0],.8)],'#8a8274');
  poly(k.c,q.map(p=>up(p,.8)),'#958d7e');
  poly(k.c,q.map(([a,b])=>up([x+(a-x)*.75,y-.5+(b-y+.5)*.75],.75)),k.frozen?'#dfe6e8':'#3f4f55');
}
// A horseshoe hung on a nail.
function horseshoe(k,[x,y]){k.c.beginPath();k.c.arc(x,y,.2,Math.PI*.15,Math.PI*1.85);k.c.strokeStyle='#3b3a39';k.c.lineWidth=.08;k.c.stroke();}
function shoeingPost(k,[x,y]){
  shadow(k.c,[x,y],.6,.25);
  line(k.c,[x,y],[x,y-2.6],TIMBER,.4);
  oval(k.c,[x,y-1.9],.16,.1,'#2e2c2a');
  if(k.lod===0)for(const dz of [1.2,1.6])horseshoe(k,[x+.32,y-dz]);
}
function cartwheel(k,[x,y]){
  shadow(k.c,[x+.5,y],1.3,.4);
  k.c.save();k.c.translate(x,y-1.5);k.c.rotate(-.15);
  k.c.beginPath();k.c.ellipse(0,0,.75,1.5,0,0,Math.PI*2);k.c.strokeStyle='#5f452d';k.c.lineWidth=.22;k.c.stroke();
  for(let i=0;i<6;i++){const a=i*Math.PI/3;k.c.beginPath();k.c.moveTo(0,0);k.c.lineTo(Math.cos(a)*.7,Math.sin(a)*1.4);k.c.lineWidth=.1;k.c.stroke();}
  k.c.beginPath();k.c.ellipse(0,0,.18,.3,0,0,Math.PI*2);k.c.fillStyle='#7d5c3f';k.c.fill();
  k.c.restore();
}
function barStock(k,[x,y]){
  shadow(k.c,[x,y],1.4,.35);
  for(let i=0;i<5;i++)line(k.c,[x-1.3+i*.08,y-.1-i*.08],[x+1.3+i*.08,y-.55-i*.08],i%2?'#3d3b39':'#55524e',.14);
}

export function makeBlacksmithSurface(building,frozen,lod=0,seed=0){
  const L=layout(building),effects={};
  const surface=structureSurface(buildingBounds(building),c=>{
    const k={c,point:L.point,quad:L.quad,turn:L.turn,frozen,lod,seed};
    const R=[.14,.08,.78,.52],h=4.6,rise=4.2;
    castShadow(c,k.quad(...R),h+rise*.7);
    // Sooty, cinder-strewn ground in front of the forge.
    for(let i=0;i<9;i++){const [x,y]=k.point(.2+hash(seed,i,760)*.65,.55+hash(seed,i,761)*.4),r=1.6+hash(seed,i,762)*2;
      c.save();c.globalAlpha=frozen?.1:.18;oval(c,[x,y],r,r*.5,'#3d342c');c.restore();}
    const items=[],add=(s,t,draw)=>items.push({y:k.point(s,t)[1],draw});
    const frontVisible=visible(2,L.turn);
    add(.46,.3,()=>{
      gabled(c,L,{rect:R,h,rise,alongT:true,upper:lod<2?'rubble':'stone',roof:'thatch',lod,frozen,seed,openings:(i,p,lit)=>{
        const len=wallLen(p);
        if(i===2){
          // Wide open forge arch with the hearth glowing inside, and the door.
          const s=.32,w=1.25/len;
          poly(c,[p(s-w*1.15,0),p(s+w*1.15,0),p(s+w*1.15,2.9),p(s,3.4),p(s-w*1.15,2.9)],'#5a5248');
          poly(c,[p(s-w,0),p(s+w,0),p(s+w,2.7),p(s,3.15),p(s-w,2.7)],'#1d1714');
          poly(c,[p(s-w*.75,.9),p(s+w*.75,.9),p(s+w*.75,1.3),p(s-w*.75,1.3)],'#5a5248');
          oval(c,p(s,1.45),w*len*.55,.32,'#c2562a');oval(c,p(s,1.5),w*len*.3,.18,'#f3a748');
          if(frontVisible)effects.forge=p(s,1.45);
          door(c,p,.76,.8/len,3.1,lod);
        }else windowOpening(c,p,.5,.35/len,2.1,1,lit,lod,'shutter');
      }});
    });
    // Chimney against the back gable, over the hearth; sorted with the other
    // items so it sits behind the roof when the back faces away.
    add(.41,.11,()=>{effects.smoke=chimney(k,k.quad(.36,.04,.46,.14),0,h+rise+1.4);});
    if(lod<2){
      add(.42,.7,()=>anvil(k,k.point(.42,.7)));
      add(.12,.7,()=>trough(k,k.point(.12,.7)));
      add(.88,.62,()=>shoeingPost(k,k.point(.88,.62)));
      add(.86,.28,()=>cartwheel(k,k.point(.86,.28)));
      add(.66,.86,()=>barStock(k,k.point(.66,.86)));
      add(.9,.9,()=>heap(k,k.point(.9,.9),1.6,1.1,'#2b2826','#3d3935',seed+3,14,['#1c1a19','#4a4540']));
      add(.16,.9,()=>logPile(k,k.point(.16,.9),3));
      if(hash(seed,0,770)>.5)add(.08,.4,()=>{const p=k.point(.08,.4);shadow(c,p,1,.4);barrel(c,p,1.3,.55);});
    }
    items.sort((a,b)=>a.y-b.y).forEach(item=>item.draw());
  },[4,2,1][lod]??1);
  return {...surface,effects};
}
