import { DETAIL_THRESHOLD } from "../config.js";
import { hash, mix } from "../math.js";
import { BUILDINGS, entranceSegment } from "../systems/BuildingManager.js";
import { hasInterior, walkPath } from "../systems/Footpaths.js";
import { gardenActivity } from "./garden-activity.js";
import { gardenRoute, resumeGardenRoute } from "./garden-gate-route.js";
import { isChild } from "../systems/Villagers.js";
import { project, unproject } from "../world/grid.js";
import { foliageDepth } from "./depth-foliage.js";
import { PEASANT_HEIGHT, paintWalker, peasantLOD } from "./peasant-art.js";

const ERRAND_SPEED=2, ERRAND_SPREAD=.75;
const STAY={home:[20,40],church:[10,20],work:[6,12],other:[3,6]};
const START_INDOORS=.7;
function stayDays(p,site,seed){
  if(!hasInterior(site))return 0;
  const def=BUILDINGS[site.type];
  const home=site===p.home||(p.home===undefined&&def?.beds);
  const [lo,hi]=home?STAY.home:def?.role==='Worship'?STAY.church:site===(p.work??p.school)?STAY.work:STAY.other;
  return mix(lo,hi,hash(p.key,seed,91));
}
function itinerary(p,village){
  if(village.npc)return village.sites;
  const visit=roles=>village.sites.filter(b=>roles.includes(BUILDINGS[b.type].role));
  const pick=choices=>choices[p.id%choices.length];
  const market=pick(visit(['Trade','Logistics'])),stores=pick(visit(['Storage'])),church=pick(visit(['Worship']));
  const work=p.work??p.school;
  const [camp,wander]=!p.home&&village.yard?village.yard(p)??[]:[];
  const stops=[p.home??camp,work,stores,market,p.home??wander,work,church].filter(Boolean);
  return stops.length?stops:village.sites;
}
function crossApron(sprite,site,fraction){
  if(!hasInterior(site)||fraction<=0)return;
  const {a,b,mid}=entranceSegment(site),centre=[(site.u0+site.u1)/2,(site.v0+site.v1)/2];
  let along=.5,inset=.15;
  if(site.type==='brew-house'){along=.61;inset=.08;}
  if(site.type==='farmhouse'){along=.37;inset=.30;}
  if(site.type.startsWith('hovel-2x2')){along=site.appearanceSeed?.variant%2?.56:.44;inset=.10;}
  const [dx,dy]=project(...mid.map((x,i)=>(centre[i]-x)*2*inset+(b[i]-a[i])*(along-.5)));
  sprite.x+=dx*fraction;sprite.y+=dy*fraction;
}
function positionOnPath(path,distance){
  const i=Math.min(Math.floor(distance),path.length-1),a=path[i],b=path[i+1]??a;
  return a.map((x,j)=>mix(x,b[j],distance-i));
}
export function createVillagerRenderer(pixi,layer,findPath,walkerDepth){
  const figures=new Map(),textures=new Map();let lastTick=null,revision=findPath.revision;
  function texture(p,frame,lod,action){
    const female=p.female??(p.gender==='Female'),colour=p.key%6,key=[female,colour,frame,lod,action].join('/');
    if(!textures.has(key))textures.set(key,pixi.Texture.from(paintWalker(female,colour,frame,lod,action),true));
    return textures.get(key);
  }
  function nextLeg(state,p,village){
    const stops=itinerary(p,village);
    if(state.at&&!Array.isArray(state.at)&&!village.sites.includes(state.at))state.at=unproject(...entranceSegment(state.at).mid);
    state.path=[];if(!state.at)return;
    if(village.npc)state.index=Math.floor(hash(p.key,++state.visits,83)*stops.length);
    for(let i=0;i<stops.length;i++){
      const to=stops[++state.index%stops.length];if(to===state.at)continue;
      const path=findPath(state.at,to);if(path.length<2)continue;
      state.path=path;state.to=to;return;
    }
    state.to=state.at;state.path=findPath(state.at,state.at);
  }
  function replanGarden(state,point){
    const trip=state.gardenTrip,origin=unproject(...point);
    const path=resumeGardenRoute(findPath,trip,origin);
    state.at=origin;
    state.to=trip.phase==='return'?trip.house:trip.spot;
    state.distance=0;
    state.blocked=!path.length;
    // Keep a real position even when no route exists. Never send this
    // villager on an ordinary errand from inside a fenced plot.
    state.path=state.blocked?[point]:path;
  }
  function move(p,village,days,zoom,reduced,tick){
    const key=village.npc?p.key:p;let state=figures.get(key);
    if(!state){const sprite=layer.addChild(new pixi.Sprite());sprite.anchor.set(.5,.92);
      state={sprite,stride:0,visits:0,stays:0,stay:0,gardening:0,outdoors:false,spot:null,activity:null,gardenTrip:null};
      if(village.npc)state.walker=p;figures.set(key,state);
    }
    const {sprite}=state,task=p.buildTask??p.farmTask;
    if(task){
      state.inside=task.unloading?task.bin:null;sprite.visible=!state.inside;
      state.jobGround=[...task.position];
      sprite.position.set(...task.position);state.left=task.left;state.onJob=true;
      state.stay=state.gardening=0;state.outdoors=false;state.activity=null;state.gardenTrip=null;state.path=null;state.blocked=false;
      const walking=!task.action||task.action==='Carrying';
      state.stride=walking?(task.travel??0)+(task.approach??0)+p.id:tick*5+p.id;
    }else{
      walk(state,p,village,days,tick);
      if(!village.npc)p.walkPosition=sprite.visible?unproject(sprite.x,sprite.y):state.to;
    }
    if(!sprite.visible)return;
    let depth=foliageDepth(sprite.x,sprite.y,village.sites);
    if(task?.spot?.front&&task.action)depth=Math.max(depth,(task.site.u1+task.site.v1)*100+.001);
    if(!state.outdoors&&!state.blocked&&(!task||!task.action||task.action==='Carrying')){
      const distance=task?task.travel:state.distance;
      const remaining=(task?task.path:state.path).length-1-distance;
      if(distance<1)crossApron(sprite,task?task.from:state.at,1-distance);
      if(remaining<1&&(!task||task.action==='Carrying'))crossApron(sprite,task?task.target:state.to,1-remaining);
    }
    sprite.zIndex=walkerDepth ? walkerDepth(sprite.x,sprite.y,depth) : depth;
    // Elevation and centreline alignment are visual only. Keep the route,
    // depth key, and work hand-off on the unraised ground plane.
    if(findPath.bridgeDisplay)sprite.position.set(...findPath.bridgeDisplay(sprite.x,sprite.y));
    const height=PEASANT_HEIGHT*((p.small??isChild(p))?.74:1),lod=peasantLOD(height*zoom);
    const working=state.outdoors&&state.activity&&!task&&!reduced;
    const frame=reduced||(!task&&state.resting&&!working)||lod<2?0:Math.floor((working?tick*3:state.stride*4))%8;
    const action=lod>=2?(task?.carrying && task.slaughter ? "Carcass" : task?.action??(working?state.activity:null)):null;
    sprite.texture=texture(p,frame,lod,action);
    sprite.alpha=Math.min(1,(zoom-DETAIL_THRESHOLD)*2);
    const scale=height/sprite.texture.height;sprite.scale.set(state.left?-scale:scale,scale);
  }
  function walk(state,p,village,days,tick){
    const {sprite}=state;
    if(state.onJob){
      state.at=state.inside??unproject(...state.jobGround);
      state.to=p.work??p.home??village.sites[0];
      state.path=state.to?findPath(state.at,state.to):[];
      state.distance=state.index=0;
    }
    state.onJob=false;state.inside=null;
    if(!state.path){
      const stops=itinerary(p,village),index=Math.floor(hash(p.key,5)*stops.length);
      state.index=index;state.at=stops[index];nextLeg(state,p,village);
      const stay=hash(p.key,8)<START_INDOORS?stayDays(p,state.at,0)*hash(p.key,9):0;
      state.stay=stay;state.outdoors=false;
      state.distance=stay>0?0:hash(p.key,6)*Math.max(0,state.path.length-1);
    }
    if(state.gardenTrip&&state.gardenTrip.house.garden!==state.gardenTrip.garden){
      // A demolished garden no longer has a fence to route around.
      const point=state.gardenTrip.phase==='working'?state.spot:positionOnPath(state.path,state.distance);
      state.at=unproject(...point);
      state.gardenTrip=null;state.stay=state.gardening=state.distance=0;
      state.outdoors=state.blocked=false;state.activity=null;
      nextLeg(state,p,village);
    }
    if(state.stay>0){
      state.stay-=days;
      if(state.stay>0){
        state.resting=true;sprite.visible=state.outdoors&&!!state.spot;
        if(sprite.visible)sprite.position.set(...state.spot);
        return;
      }
      state.stay=0;state.outdoors=false;state.activity=null;state.distance=0;
      if(state.gardenTrip?.phase==='working'){
        state.gardenTrip.phase='return';
        replanGarden(state,state.spot);
      }else{
        const path=state.to&&state.to!==state.at?findPath(state.at,state.to):[];
        if(path.length>=2)state.path=path;else nextLeg(state,p,village);
      }
    }else if(revision!==findPath.revision&&state.path.length){
      if(state.gardenTrip){
        // Retry blocked trips and repair moving trips from their exact
        // current position, including when already past the gate.
        replanGarden(state,positionOnPath(state.path,state.distance));
      }else{
        const path=findPath.repair(state.path,state.distance,state.at,state.to);
        state.blocked=!path;if(path)state.path=path;
      }
    }
    if(state.gardenTrip&&state.blocked){
      state.resting=true;sprite.visible=true;sprite.position.set(...state.path[0]);
      return;
    }
    const travel=state.blocked?0:days*(ERRAND_SPEED+hash(p.key,7)*ERRAND_SPREAD);
    const step=walkPath(state.path,state.distance,travel,findPath.speedAt);
    state.stride+=step.distance-state.distance;state.distance=step.distance+step.remaining;
    if(!state.path.length||state.distance>=state.path.length-1){
      const arrived=state.to,end=state.path.at(-1);
      state.distance=0;state.at=state.to;
      if(state.gardening>0){
        state.stay=state.gardening;state.gardening=0;
        state.outdoors=true;state.spot=end??null;
        if(state.gardenTrip)state.gardenTrip.phase='working';
        state.resting=true;sprite.visible=!!state.spot;
        if(sprite.visible)sprite.position.set(...state.spot);
        return;
      }
      const returned=state.gardenTrip?.phase==='return';
      if(returned)state.gardenTrip=null;
      const stay=arrived?stayDays(p,arrived,++state.stays):0;
      const garden=!returned&&arrived&&arrived===p.home?arrived.garden:null;
      const activity=garden?gardenActivity(p,garden,tick,state.stays):null;
      if(activity&&stay>0){
        const path=gardenRoute(findPath,arrived,garden,activity.spot);
        if(path.length>=2){
          state.path=path;state.to=activity.spot;state.blocked=false;
          state.gardening=Math.min(stay*.5,activity.duration);
          state.activity=activity.action;state.stay=0;
          state.gardenTrip={house:arrived,garden,spot:activity.spot,phase:'approach'};
        }else{nextLeg(state,p,village);state.stay=stay;}
      }else{nextLeg(state,p,village);state.stay=stay;}
      if(state.stay>0){state.outdoors=false;state.activity=null;sprite.visible=false;state.resting=true;return;}
    }
    const path=state.path;state.resting=state.distance>=path.length-1;
    sprite.visible=!!path.length&&!(state.resting&&hasInterior(state.to));
    if(!sprite.visible)return;
    sprite.position.set(...positionOnPath(path,state.distance));
    const i=Math.min(Math.floor(state.distance),path.length-1),x=path[i][0],tx=path[i+1]?.[0]??x;
    if(tx!==x)state.left=tx<x;
  }
  function clear(){for(const {sprite} of figures.values())sprite.destroy();figures.clear();lastTick=null;}
  function update(population,camera,tick,moved){
    if(camera.zoom<=DETAIL_THRESHOLD){if(!figures.size)return false;clear();return true;}
    if(!moved&&tick===lastTick&&revision===findPath.revision)return false;
    const days=lastTick===null?0:Math.min(1,tick-lastTick);lastTick=tick;
    const [u,v]=unproject(camera.x,camera.y),visible=new Set();
    for(const village of population.villages){
      if(Math.hypot(u-village.u,v-village.v)>18+(camera.width+camera.height)/camera.zoom/32)continue;
      for(const p of village.residents){visible.add(p);move(p,village,days,camera.zoom,camera.reducedMotion,tick);}
    }
    for(const town of population.npcTowns){
      if(town.sites.length<2||Math.hypot(u-town.u,v-town.v)>8+(camera.width+camera.height)/camera.zoom/32)continue;
      for(let i=0;i<town.sites.length;i++){
        const key=town.seed*1000+i;
        const walker=figures.get(key)?.walker??{key,female:hash(key,1)<.5,small:hash(key,2)<.22};
        visible.add(key);move(walker,town,days,camera.zoom,camera.reducedMotion,tick);
      }
    }
    revision=findPath.revision;let changed=!!visible.size;
    for(const [p,{sprite}] of figures)if(!visible.has(p)){sprite.destroy();figures.delete(p);changed=true;}
    return changed;
  }
  function pick(camera,x,y){
    let closest=null,best=1;
    for(const [p,{sprite,walker}] of figures){
      if(walker||!sprite.visible||sprite.alpha<.2)continue;
      const [sx,sy]=camera.screenAt(sprite.x,sprite.y),h=sprite.height*camera.zoom;
      const score=((sx-x)/Math.max(7,h*.26))**2+((sy-y-h*.45)/Math.max(9,h*.55))**2;
      if(score<best){best=score;closest=p;}
    }
    return closest;
  }
  return {update,pick,clear};
}
