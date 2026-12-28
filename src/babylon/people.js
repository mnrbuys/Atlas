import {delivery,market,counterPosition,townResidents} from "./logistics.js";
import {createLife} from "./life.js";
import {isChild,occupation} from "../systems/Villagers.js";
// Presentation of original residents. Actual construction and farm tasks
// provide their model-side position; ordinary errands use the same footpaths
// and walking speed as the 2D renderer. No job progress is created here.
import { BUILDINGS,entranceSegment } from "../systems/BuildingManager.js";
import { hasInterior,walkPath,WALK_SPEED } from "../systems/Footpaths.js";
import { figurePool } from "./figure-mesh.js";
import { makeResident } from "./resident-rig.js";
import { createHerds } from "./herds.js";
import { unproject } from "../world/grid.js";
import { toScene } from "./terrain-data.js";

export function createPeople(B,scene,world,height,nearRoad){
  const figures=new Map(),part=figurePool(B,scene);
  const herds=createHerds(B,scene,part,height);
  const life=createLife(B,scene,world,height,nearRoad);
  let lastTick=null;
  const reducedMotion=globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  // Historic towns have streets and sites but no simulation residents.
  // Keep their passers-by unpickable and out of the population and saves.
  const towns=(world.towns??[]).filter(t=>t.npc&&t.sites.length>=2).map(t=>({
    ...t,residents:townResidents(t),yard:()=>null
  }));
  function make(p,ambient){
    const rig=makeResident(B,scene,part,p,ambient);
    const shade=new B.TransformNode("Contact shadow",scene);
    shade.parent=rig.root;shade.scaling.setAll(1000);
    life.shadow(shade,.042,.032);
    return {...rig,at:null,to:null,path:[],distance:0,
      index:p.freight?0:p.id,rest:0,point:null,onTask:false,placed:false};
  }
  function stops(p,v,places){
    if(p.seller)return [p.work];
    if(p.freight||p.shopper)return [p.home,p.work];
    const camp=v.yard?.(p)??[],work=p.work??p.school;
    const home=p.home??camp[0];
    const visit=places[p.id%Math.max(1,places.length)];
    // A market visit is a round trip, with work and school kept in the loop.
    return [home,work,visit,p.home??camp[1]].filter(Boolean);
  }
  const pointOf=(site)=>Array.isArray(site)?site:site?entranceSegment(site)?.mid:null;
  function walk(state,p,v,days,places){
    const options=stops(p,v,places),pathfinder=world.fields?.path;
    if(!options.length)return [v.u,v.v];
    if(!state.at||state.onTask){
      state.at=state.point??p.walkPosition??options[state.index%options.length];state.onTask=false;state.path=[];state.rest=0;
      state.point=pointOf(state.at)??[v.u,v.v];
    }
    if(state.at?.type&&!v.sites.includes(state.at)){state.at=state.point;state.path=[];state.rest=0;}
    if(state.path.length&&state.to?.type&&!v.sites.includes(state.to)){
      state.at=state.point;state.path=[];state.rest=0;
    }
    if(state.path.length&&state.revision!==pathfinder?.revision){
      const repaired=pathfinder?.repair?.(state.path,state.distance,state.at,state.to);
      if(repaired){state.path=repaired;state.revision=pathfinder.revision;}
      else{state.at=state.point;state.path=[];state.rest=0;}
    }
    state.rest=Math.max(0,state.rest-days);
    if(!state.path.length&&!state.rest){
      for(let i=0;i<options.length;i++){
        const to=options[++state.index%options.length];if(to===state.at)continue;
        const route=pathfinder?.(state.at,to)??[];
        if(route.length<2)continue;
        state.path=route;state.to=to;
        if(p.freight)state.loaded=to===p.work;
        state.distance=0;state.revision=pathfinder.revision;break;
      }
      if(!state.path.length)state.rest=.5;
    }
    if(state.path.length){
      const moved=walkPath(state.path,state.distance,days*WALK_SPEED,pathfinder?.speedAt);
      life.crossed(state.path,state.distance,moved.distance);
      state.distance=moved.distance;
      const i=Math.floor(state.distance),a=state.path[i],b=state.path[i+1]??a,t=state.distance-i;
      state.point=unproject(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t);
      if(state.distance>=state.path.length-1){state.at=state.to;state.path=[];
        if(p.freight)state.loaded=false;
        state.rest=market(state.at)?1.1+(p.id%4)*.25:.6+(p.id%5)*.16;}
    }
    if(!v.npc)p.walkPosition=!state.path.length&&hasInterior(state.at)?state.at:state.point;
    return state.point;
  }
  return {
    update(tick,view){
      const days=lastTick===null?0:Math.max(0,tick-lastTick);lastTick=tick;
      const reduced=!!reducedMotion?.matches;
      life.update(tick,days,view,reduced);
      herds.update(world.fields?.fields??[],tick,view,reduced);
      if(view.halfHeight>9){
        for(const state of figures.values())state.root.dispose();
        figures.clear();
        return;
      }
      const alive=new Set(),occupied=new Set();
      const inView=point=>Math.hypot(point[0]-view.u,point[1]-view.v)<=view.halfHeight*3.5+1;
      for(const village of [...(world.population?.villages??[]),...towns]){
        let places;
        const nearby=Math.hypot(village.u-view.u,village.v-view.v)<view.halfHeight*4+16;
        for(const p of village.residents){
          const task=p.buildTask??p.farmTask;
          const shipment=delivery(task);
          const freight=p.freight&&village.npc;
          const destination=task?.position?.every(Number.isFinite)?unproject(...task.position):null;
          if(!nearby&&!(destination&&inView(destination)))continue;
          alive.add(p);
          let state=figures.get(p);
          if(!state){state=make(p,village.npc);figures.set(p,state);}
          state.dress(occupation(p));
          let point;
          if(destination){
            point=destination;state.point=point;state.onTask=true;state.at=null;state.path=[];
          }else{
            places??=village.sites.filter(b=>!b.construction&&(b.type!=="tavern"||b.workRate>0)&&["Trade","Storage","Worship","Hospitality","Logistics"].includes(BUILDINGS[b.type]?.role));
            point=walk(state,p,village,village.npc&&reduced?0:days,places);
          }
          const stopped=!task&&!state.path.length,site=stopped&&state.at;
          const atMarket=market(site)&&!freight;
          const seller=atMarket&&!p.shopper&&site===p.work;
          const visit=site&&(atMarket||places?.includes(site)||site===p.school);
          const cart=view.halfHeight<=6&&(freight||shipment?.cart);
          const job=view.halfHeight<=6&&site&&site===p.work&&!occupied.has(site)&&life.working(site)&&
            ["blacksmith","fishery","logging-camp"].includes(site.type)?site.type:null;
          const playing=isChild(p)&&stopped&&!p.school&&!visit;
          const hidden=(task?.unloading&&!cart)||(stopped&&!cart&&!job&&!visit&&!playing&&hasInterior(site))
            ||!point?.every(Number.isFinite)||!inView(point);
          state.root.setEnabled(!hidden);
          if(hidden){state.placed=false;continue;}
          const next=toScene(...point,height(...point)+.014),old=state.root.position;
          const time=reduced?0:tick;
          if(atMarket){
            const place=counterPosition(site,seller,p.id);
            next.splice(0,3,...toScene(place.u,place.v,height(place.u,place.v)+.014));
            state.root.rotation.y=place.yaw;
          }else if(job){
            occupied.add(site);
            const spot=job==="fishery"?[0,-.412,.05]:job==="blacksmith"?[.213,.366,0]:[.407,.105,0];
            const yard=life.frame(site);
            next.splice(0,3,...yard.point(...spot));
            state.root.rotation.y=yard.angle;
          }else if(!freight&&(visit||playing)){
            const angle=p.id*2.4+(playing?time*2:0),r=.044+.012*(p.id%4);
            next[0]+=r*Math.sin(angle);next[2]+=r*Math.cos(angle);
            state.root.rotation.y=angle+Math.PI;
          }
          let dx=next[0]-old.x,dz=next[2]-old.z;
          const travel=state.placed?Math.hypot(dx,dz):0;
          const route=task?.path??state.path;
          if(cart&&!state.placed&&route?.length>1){
            const i=Math.min(route.length-2,Math.floor(task?.travel??state.distance));
            const [x,y]=unproject(...route[i]),[u,v]=unproject(...route[i+1]);
            dx=u-x;dz=y-v;
          }else if(task?.action==="Hammering"&&task.site){
            dx=(task.site.u0+task.site.u1)/2-point[0];
            dz=point[1]-(task.site.v0+task.site.v1)/2;
          }else if(task?.action&&task.row?.cells.length>1){
            const cells=task.row.cells,a=cells[0],b=cells.at(-1);
            dx=b[0]-a[0];dz=a[1]-b[1];
          }else if(!state.placed)dx=dz=0;
          if(!job&&(!visit||freight)&&!playing&&dx*dx+dz*dz>1e-12)state.root.rotation.y=Math.atan2(dx,dz);
          state.root.position.set(...next);
          // Holding the clock still also holds a mid-stride pose.
          const action=seller?"Selling":atMarket?"Shopping":job==="blacksmith"?"Hammering":
            task?.blocked||cart?null:task?.action;
          const extra=cart?"Cart":playing?"Play":job==="blacksmith"?null:job;
          const cargo=freight?{item:p.freight,amount:4,loaded:state.loaded}:shipment;
          const holdPose=!days&&state.placed&&!reduced&&!task?.blocked;
          const distance=holdPose?null:reduced||task?.blocked?0:Math.min(travel,days*2);
          life.equip(state,view.halfHeight<=6?extra:null,time,cargo,job?site.progress/BUILDINGS[job].recipe.days:0,distance);
          if(days||!state.placed||state.action!==action||state.reduced!==reduced)
            state.pose(tick,travel,action,reduced);
          state.action=action;state.reduced=reduced;state.placed=true;
        }
      }
      for(const [p,state] of figures)if(!alive.has(p)){state.root.dispose();figures.delete(p);}
    }
  };
}
