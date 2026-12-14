import { hash } from '../math.js';
import { project, TILE_WIDTH } from '../world/grid.js';
import { buildingBounds, structureSurface } from './building-art.js';
import { castShadow } from './building-shadow.js';
import { paintFieldstone } from './fieldstone.js';
import { roughWall } from './rough-timber.js';
import { mix, up, poly, line, oval, shadow, gabled, door, windowOpening, sackPile, barrel, basket } from './brewing-art.js';

// Wheel geometry is in world pixels. Its plane follows the selected wall,
// with a second rim displaced along the axle to show the paddle width.
// `along` is the screen direction of the wall per unit of wheel radius; older
// callers pass only `slope`, which assumes a wall at the usual iso angle.
export function paintMillWheel({slope,along=[.77,slope],axle},angle,lod,stroke,fill){
  const radius=6.4, count=lod===2?12:24;
  const p=(a,r,outer=true)=>{const k=Math.cos(a)*r;return [k*along[0]+(outer?0:-axle[0]),Math.sin(a)*r+k*along[1]+(outer?0:-axle[1])];};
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

// A spare or worn-out millstone propped on its edge.
function millstone(c,[x,y]){
  shadow(c,[x,y],1.1,.38);
  oval(c,[x,y-1.05],.46,1.08,'#8a8476');
  oval(c,[x+.07,y-1.05],.34,.9,'#a49e90');
  oval(c,[x+.07,y-1.05],.09,.22,'#38332d');
}

// Water mill (4 x 4): a rubble-stone wheel-house carrying a weatherboarded
// milling floor under a thatched gabled roof. The undershot wheel turns on the
// bank-facing wall; the opposite wall has the door, a loft taking-in door and
// a sack hoist. The yard holds meal sacks, barrels, baskets and a spare stone.
// Drawn at world scale with the shared wall, roof and shadow painters so it
// matches the other buildings; the model is drawn at 78% and pulled toward
// the water so the wheel still reaches the bank.
export function makeWatermillSurface(building,frozen,lod=0,seed=0,preview=false){
  const {u1,v1,rotation=0,waterEdge}=building,turn=rotation&3;
  const raw=(s,t)=>project(s*u1,t*v1);
  const plot=[raw(0,0),raw(1,0),raw(1,1),raw(0,1)];
  const cornersRaw=[raw(.14,.14),raw(.86,.14),raw(.86,.86),raw(.14,.86)];
  const edge=Number.isInteger(waterEdge)&&waterEdge>=0&&waterEdge<4?waterEdge:null;
  const front=(2+turn)&3,doorEdge=front===edge?(front+2)&3:front;
  const center=raw(.5,.5),scale=.78;
  const anchor=edge===null?center:mix(plot[edge],plot[(edge+1)&3],.5);
  const shrink=p=>mix(anchor,p,scale);
  const point=(s,t)=>shrink(raw(s,t));
  const quad=(l,t,r,b)=>[point(l,t),point(r,t),point(r,b),point(l,b)];
  const L={turn:0,point,quad};
  const rect=[.14,.14,.86,.86],stone=2.95,h=8.2,rise=4.3,hubZ=5.3*scale;
  const ground=quad(...rect),middle=point(.5,.5);
  const effects={};
  let hub=null,axleStart=null,wheel=null;
  if(edge!==null){
    const next=(edge+1)&3,a=cornersRaw[edge],b=cornersRaw[next];
    const dx=anchor[0]-center[0],dy=anchor[1]-center[1],len=Math.hypot(dx,dy)||1;
    hub=shrink(up([anchor[0]+dx/len*1.35,anchor[1]+dy/len*1.35],5.3));
    axleStart=shrink(up(mix(a,b,.5),5.3));
    // Scale the wall's screen direction so a square site keeps the original
    // .77 horizontal squash; diagonal sites then show the wheel face-on or
    // edge-on, as the wall itself appears. Keep x non-negative so the wheel
    // turns the same way on every wall.
    const span=.72*(edge%2?v1:u1)||1,k=.77/(TILE_WIDTH/2);
    let along=[(b[0]-a[0])/span*k,(b[1]-a[1])/span*k];
    if(along[0]<-1e-9||(Math.abs(along[0])<=1e-9&&along[1]<0))along=along.map(n=>-n);
    wheel={slope:Math.abs(along[0])>1e-9?along[1]/along[0]*.77:0,along,axle:[dx/len*1.55,dy/len*1.55]};
    if(lod===0&&!preview){
      effects.wheel=hub;
      effects.wheelBehind=edge===0||edge===3;
      effects.millWheel={...wheel,scale};
    }
  }
  const surface=structureSurface(buildingBounds(building),c=>{
    castShadow(c,ground,h+rise*.625);
    // Worn track to the door.
    const doorMid=mix(cornersRaw[doorEdge],cornersRaw[(doorEdge+1)&3],.5),doorOuter=mix(plot[doorEdge],plot[(doorEdge+1)&3],.5);
    for(const [k,t] of [.22,.49,.76].entries())oval(c,shrink(mix(doorMid,doorOuter,t)),1.25-k*.15,.46,'#7c5c4470');
    // Randomised yard on the dry sides: sacks, barrels, baskets or a millstone.
    const items=[];
    if(lod<2){
      const dry=[0,1,2,3].filter(i=>i!==edge),offset=Math.floor(hash(seed,0,101)*4);
      const kinds=[
        p=>sackPile(c,p,seed+1,lod===0?4+Math.floor(hash(seed,1,103)*4):3),
        p=>{shadow(c,p,1.4,.5);barrel(c,p,1.45,.62);if(lod===0)barrel(c,[p[0]+1.35,p[1]+.4],1.3,.56);},
        p=>{shadow(c,p,1.5,.5);basket(c,p);if(lod===0)basket(c,[p[0]+1.4,p[1]+.35]);},
        p=>millstone(c,p),
      ];
      dry.slice(0,3).forEach((i,j)=>{
        const t=i===doorEdge?.19+hash(seed,i,102)*.09:.30+hash(seed,i,102)*.40;
        const p=shrink(mix(mix(plot[i],plot[(i+1)&3],t),center,.10));
        items.push({y:p[1],draw:()=>kinds[(j+offset)%4](p)});
      });
    }
    const drawWheel=()=>{
      if(!wheel)return;
      line(c,axleStart,hub,'#4e3929',.86);
      if(effects.wheel)return;
      c.save();c.translate(...hub);c.scale(scale,scale);
      paintMillWheel(wheel,0,lod,(a,b,color,width)=>line(c,a,b,css(color),width),(p,color)=>poly(c,p,css(color)));
      c.restore();
    };
    const drawMill=()=>gabled(c,L,{rect,h,rise,alongT:Boolean(turn&1),roof:'thatch',lod,frozen,seed,
      // Rubble-stone wheel-house below, weatherboarded milling floor above.
      paintUpper:(c,p,{rise,lod,seed,lit})=>{
        poly(c,[p(0,0),p(1,0),p(1,stone),p(0,stone)],lit?'#857b6b':'#625a4e');
        paintFieldstone(c,p,stone,0,seed,lit?1.08:.8,lod);
        roughWall(c,p,{base:stone,h,rise,lod,seed:seed+50,lit});
        line(c,p(0,stone),p(1,stone),'#45331f',.6);
        for(const s of [.02,.98])line(c,p(s,stone),p(s,h),'#45331f',.5);
        line(c,p(0,h-.1),p(1,h-.1),'#45331f',.45);
      },
      openings:(i,p,lit)=>{
        if(i===edge){
          // Axle bearing, with damp staining from the wheel's spray.
          if(lod===0)for(const [s,w] of [[.36,.32],[.47,.42],[.61,.28]])line(c,p(s,hubZ-.8),p(s+.02,.1),'#3c4a3a50',w);
          oval(c,p(.5,hubZ),.72,.6,'#2f2a24');oval(c,p(.5,hubZ),.4,.33,'#4c4031');
        }else if(i===doorEdge){
          door(c,p,.5,.12,3.7,lod);
          windowOpening(c,p,.5,.075,5,2,lit,lod,'shutter');
          // Sack hoist beam over the loft door.
          const m=p(.5,0),dx=m[0]-middle[0],dy=m[1]-middle[1],l=Math.hypot(dx,dy)||1;
          const root=p(.5,h-.4),tip=[root[0]+dx/l*1.6,root[1]+dy/l*1.6];
          line(c,root,tip,'#5b4331',.45);
          if(lod<2){line(c,tip,[tip[0],tip[1]+2.4],'#c9b085',.12);oval(c,[tip[0],tip[1]+2.6],.36,.3,'#b49a70');}
        }else{
          for(const s of [.28,.72])windowOpening(c,p,s,.045,4.6,1.5,lit,lod,'shutter');
          poly(c,[p(.48,.9),p(.52,.9),p(.52,2.1),p(.48,2.1)],'#2b2520');
        }
      }});
    const behind=items.filter(item=>item.y<middle[1]).sort((a,b)=>a.y-b.y);
    const ahead=items.filter(item=>item.y>=middle[1]).sort((a,b)=>a.y-b.y);
    behind.forEach(item=>item.draw());
    if(edge===0||edge===3)drawWheel();
    drawMill();
    if(edge===1||edge===2)drawWheel();
    ahead.forEach(item=>item.draw());
  },[4,2,1][lod]??1);
  return {...surface,effects};
}
