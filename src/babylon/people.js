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

export function createPeople(B,scene,world,height){
  const figures=new Map(),part=figurePool(B,scene);
  const herds=createHerds(B,scene,part,height);
  let lastTick=null;
  const reducedMotion=globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  // Historic towns have streets and sites but no simulation residents.
  // Keep their passers-by unpickable and out of the population and saves.
  const towns=(world.towns??[]).filter(t=>t.npc&&t.sites.length>=2).map(t=>{
    const residents=Array.from({length:Math.min(8,t.sites.length)},(_,i)=>({
      id:i+1,key:t.seed*10000+i,age:i===2?10:30,home:t.sites[i],work:t.sites[(i+Math.ceil(t.sites.length/2))%t.sites.length]
    }));
    return {...t,residents,yard:()=>null};
  });
  function make(p,ambient){
    return {...makeResident(B,scene,part,p,ambient),at:null,to:null,path:[],distance:0,
      index:p.id,rest:0,point:null,onTask:false,placed:false};
  }
  function stops(p,v,places){
    const camp=v.yard?.(p)??[],work=p.work??p.school;
    return [p.home??camp[0],work,places[p.id%Math.max(1,places.length)],p.home??camp[1]].filter(Boolean);
  }
  const pointOf=(site)=>Array.isArray(site)?site:site?entranceSegment(site)?.mid:null;
  function walk(state,p,v,days,places){
    const options=stops(p,v,places),pathfinder=world.fields?.path;
    if(!options.length)return [v.u,v.v];
    if(!state.at||state.onTask){
      state.at=state.point??p.walkPosition??options[p.id%options.length];state.onTask=false;state.path=[];state.rest=0;
      state.point=pointOf(state.at)??[v.u,v.v];
    }
    if(state.at?.type&&!v.sites.includes(state.at)){state.at=state.point;state.path=[];state.rest=0;}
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
        state.path=route;state.to=to;state.distance=0;state.revision=pathfinder.revision;break;
      }
      if(!state.path.length)state.rest=.5;
    }
    if(state.path.length){
      const moved=walkPath(state.path,state.distance,days*WALK_SPEED,pathfinder?.speedAt);
      state.distance=moved.distance;
      const i=Math.floor(state.distance),a=state.path[i],b=state.path[i+1]??a,t=state.distance-i;
      state.point=unproject(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t);
      if(state.distance>=state.path.length-1){state.at=state.to;state.path=[];state.rest=.6+(p.id%5)*.16;}
    }
    if(!v.npc)p.walkPosition=!state.path.length&&hasInterior(state.at)?state.at:state.point;
    return state.point;
  }
  return {
    update(tick,view){
      const days=lastTick===null?0:Math.max(0,tick-lastTick);lastTick=tick;
      const reduced=!!reducedMotion?.matches;
      herds.update(world.fields?.fields??[],tick,view,reduced);
      if(view.halfHeight>9){
        for(const state of figures.values())state.root.dispose();
        figures.clear();
        return;
      }
      const alive=new Set();
      const inView=point=>Math.hypot(point[0]-view.u,point[1]-view.v)<=view.halfHeight*3.5+1;
      for(const village of [...(world.population?.villages??[]),...towns]){
        let places;
        const nearby=Math.hypot(village.u-view.u,village.v-view.v)<view.halfHeight*4+16;
        for(const p of village.residents){
          const task=p.buildTask??p.farmTask;
          const destination=task?.position?.every(Number.isFinite)?unproject(...task.position):null;
          if(!nearby&&!(destination&&inView(destination)))continue;
          alive.add(p);
          let state=figures.get(p);
          if(!state){state=make(p,village.npc);figures.set(p,state);}
          let point;
          if(destination){
            point=destination;state.point=point;state.onTask=true;state.at=null;state.path=[];
          }else{
            places??=village.sites.filter(b=>!b.construction&&["Trade","Storage","Worship","Logistics"].includes(BUILDINGS[b.type]?.role));
            point=walk(state,p,village,days,places);
          }
          const hidden=task?.unloading||(!task&&!state.path.length&&hasInterior(state.at))
            ||!point?.every(Number.isFinite)||!inView(point);
          state.root.setEnabled(!hidden);
          if(hidden){state.placed=false;continue;}
          const next=toScene(...point,height(...point)+.014),old=state.root.position;
          let dx=next[0]-old.x,dz=next[2]-old.z;
          const travel=state.placed?Math.hypot(dx,dz):0;
          if(task?.action==="Hammering"&&task.site){
            dx=(task.site.u0+task.site.u1)/2-point[0];
            dz=point[1]-(task.site.v0+task.site.v1)/2;
          }else if(task?.action&&task.row?.cells.length>1){
            const cells=task.row.cells,a=cells[0],b=cells.at(-1);
            dx=b[0]-a[0];dz=a[1]-b[1];
          }else if(!state.placed)dx=dz=0;
          if(dx*dx+dz*dz>1e-12)state.root.rotation.y=Math.atan2(dx,dz);
          state.root.position.set(...next);
          // Holding the clock still also holds a mid-stride pose.
          const action=task?.blocked?null:task?.action;
          if(days||!state.placed||state.action!==action||state.reduced!==reduced)
            state.pose(tick,travel,action,reduced);
          state.action=action;state.reduced=reduced;state.placed=true;
        }
      }
      for(const [p,state] of figures)if(!alive.has(p)){state.root.dispose();figures.delete(p);}
    }
  };
}
