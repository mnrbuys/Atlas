import { PLACEMENT_CELL_SIZE, project } from '../world/grid.js';
import { buildingBounds, makeBuildingSurface, structureSurface } from './building-art.js';
import { withBuildingTextureScale } from './building-texture-density.js';
import { addShadowBeneath } from './building-shadow.js';
import { TRADE_TYPES } from './trade-art.js';
import { makeJoinersWorkshopSurface } from './joiners-workshop-art.js';

// Reference footprint areas for models with fixed-size vertical details.
const referenceCells = Object.freeze({
  bakery: 16, 'brew-house': 30, 'timber-church': 24, 'stone-church': 24,
});
export const isChurch = type => type === 'timber-church' || type === 'stone-church';

// Painters that already draw their own shadow in snow as well as in summer.
const OWN_SNOW_SHADOW=new Set(['school','builders-workshop','farmhouse','small-farmhouse','granary','small-granary','barn','water-mill','windmill','bakery','malthouse','brew-house','salt-house','storehouse','small-storehouse','mason','bloomery','potters-workshop','blacksmith','tavern','timber-church','stone-church','sawyer-yard','firewood-yard',...TRADE_TYPES]);
const FLAT=new Set(['pasture','cow-pasture','sheep-pasture','horse-pasture','fish-pond']);
const genericReplacements = Object.freeze({'joiners-workshop':makeJoinersWorkshopSurface});

export function buildingArtScale({type,u0,v0,u1,v1}) {
  const baseline = referenceCells[type];
  if (!baseline) return 1;
  const area = (u1-u0)*(v1-v0)/PLACEMENT_CELL_SIZE**2;
  return Number.isFinite(area) && area > 0 ? Math.sqrt(area/baseline) : 1;
}

export function placedArtBounds(building) {
  const bounds = buildingBounds(building), scale = buildingArtScale(building);
  if (scale <= 1 && !isChurch(building.type) && !building.type.startsWith('hovel-')) return bounds;
  const extra = 40*(scale-1)+5*scale;
  return bounds.map((n,i)=>n+(i<2?-extra:extra));
}

// Churches and generic buildings skip their shadow in the snow texture,
// which fully covers the summer texture in deep winter.
function snowShadow(surface,{type,u1,v1}) {
  if(OWN_SNOW_SHADOW.has(type)||type.startsWith('hovel-')||FLAT.has(type))return surface;
  const ground=[[.15,.15],[.85,.15],[.85,.85],[.15,.85]].map(([a,b])=>project(a*u1,b*v1));
  return addShadowBeneath(surface,ground,isChurch(type)?7:6.5);
}

const reported = new Set();
function churchFallback(building,frozen,lod) {
  const {u1,v1,rotation=0,type}=building, turn=rotation&3;
  const point=(s,t)=>{const [u,v]=[[s,t],[1-t,s],[1-s,1-t],[t,1-s]][turn];return project(u*u1,v*v1);};
  const lift=([x,y],z)=>[x,y-z];
  const polygon=(c,points,color)=>{
    c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
    c.closePath();c.fillStyle=color;c.fill();
  };
  const surface=structureSurface(buildingBounds(building),c=>{
    const parts=[{l:.26,r:.74,a:.07,b:.34,h:10.6,rise:3.3,tower:true},{l:.09,r:.91,a:.34,b:.75,h:6.7,rise:3.3},{l:.22,r:.78,a:.75,b:.94,h:5.5,rise:2.5}];
    parts.sort((a,b)=>point(.5,(a.a+a.b)/2)[1]-point(.5,(b.a+b.b)/2)[1]);
    for(const {l,r,a,b,h,rise,tower} of parts){
      const g=[point(l,a),point(r,a),point(r,b),point(l,b)], e=g.map(p=>lift(p,h));
      const wall=type==='stone-church'?'#a3957e':'#8c6b48';
      for(let i=0;i<4;i++){
        const edge=(i+turn)&3,j=(i+1)&3;
        if(edge!==1&&edge!==2)continue;
        polygon(c,[g[i],g[j],e[j],e[i]],edge===2?wall:'#75644f');
        const at=(t,z)=>lift([g[i][0]+(g[j][0]-g[i][0])*t,g[i][1]+(g[j][1]-g[i][1])*t],z);
        const base=tower&&i===0?0:h*.44, top=tower&&i===0?h*.37:h*.72;
        polygon(c,[at(.36,base),at(.64,base),at(.64,top*.94),at(.5,top),at(.36,top*.94)],'#40352c');
      }
      const peak=lift(point((l+r)/2,(a+b)/2),h+rise);
      for(const i of [0,1,2,3].sort((a,b)=>(e[a][1]+e[(a+1)&3][1])-(e[b][1]+e[(b+1)&3][1])))
        polygon(c,[e[i],e[(i+1)&3],peak],frozen?'#dce6e8':i%2?'#665441':'#7b6950');
      if(tower){c.beginPath();c.moveTo(...peak);c.lineTo(...lift(peak,2.2));c.moveTo(peak[0]-.7,peak[1]-1.5);c.lineTo(peak[0]+.7,peak[1]-1.5);c.strokeStyle='#443d34';c.lineWidth=.4;c.stroke();}
    }
  },[4,2,1][lod]??1);
  return {...surface,effects:{}};
}

export function paintPlacedBuilding(paint,building,frozen,lod,variant,previewing) {
  // Only replace the generic finished-building painter, not construction stages.
  const replacement=paint===makeBuildingSurface&&Object.hasOwn(genericReplacements,building.type)
    ?genericReplacements[building.type]:null;
  const scale=buildingArtScale(building);
  const model=scale===1?building:{...building,u1:building.u1/scale,v1:building.v1/scale};
  const surface=withBuildingTextureScale(scale,()=>{
    try {
      return (replacement??paint)(model,frozen,lod,variant,previewing);
    } catch(error) {
      if(!isChurch(building.type))throw error;
      const message=String(error);
      if(!reported.has(message)){reported.add(message);console.warn('Church artwork failed; using simplified church.',error);}
      return churchFallback(model,frozen,lod);
    }
  });
  let result=surface;
  if(scale!==1){
    const {left,top,width,height,resolution}=surface;
    const effects={...surface.effects};
    for(const key of ['smoke','forge','wheel'])if(effects[key])effects[key]=effects[key].map(n=>n*scale);
    result={...surface,left:left*scale,top:top*scale,width:width*scale,height:height*scale,resolution:resolution/scale,effects};
  }
  return frozen&&!replacement?snowShadow(result,building):result;
}
