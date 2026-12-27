// Presentation of original residents. Actual construction and farm tasks
// provide their model-side position; ordinary errands use the same footpaths
// and walking speed as the 2D renderer. No job progress is created here.
import { BUILDINGS,entranceSegment } from "../systems/BuildingManager.js";
import { hasInterior,walkPath,WALK_SPEED } from "../systems/Footpaths.js";
import { isChild } from "../systems/Villagers.js";
import { project,unproject } from "../world/grid.js";
import { toScene } from "./terrain-data.js";

export function createPeople(B,scene,world,height){
  const figures=new Map(),materials=new Map();
  let lastTick=null;
  const reducedMotion=globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  const colours=["#94755c","#536b87","#77865b","#aa8050","#8c524c","#67635a"];
  const mat=hex=>{
    if(!materials.has(hex)){const m=new B.StandardMaterial("Villager "+hex,scene);m.diffuseColor=B.Color3.FromHexString(hex);m.specularColor=new B.Color3(0,0,0);materials.set(hex,m);}
    return materials.get(hex);
  };
  // Hidden source meshes share geometry and draw calls. Instances retain
  // their own parent transforms and picking metadata.
  const sources=new Map();
  function part(root,person,name,shape,options,colour,x,y){
    const key=name+colour;
    let source=sources.get(key);
    if(!source){
      source=B.MeshBuilder[shape](key,options,scene);
      source.isVisible=false;source.material=mat(colour);
      sources.set(key,source);
    }
    const instance=source.createInstance("person:"+name);
    instance.parent=root;instance.position.set(x,y,0);instance.metadata={person};
    return instance;
  }
  const make=person=>{
    const root=new B.TransformNode("Resident "+person.id,scene);
    const add=(...args)=>part(root,person,...args);
    const coat=colours[Math.abs(person.key??person.id)%colours.length];
    add("body","CreateCylinder",{height:.049,diameterTop:.023,diameterBottom:.031,tessellation:6},coat,0,.039);
    add("belt","CreateCylinder",{height:.004,diameter:.030,tessellation:6},"#503b2c",0,.037);
    add("head","CreateSphere",{diameter:.021,segments:5},"#b68f6d",0,.075);
    add("cap","CreateCylinder",{height:.009,diameterTop:.017,diameterBottom:.027,tessellation:7},"#634c3a",0,.086);
    add("brim","CreateCylinder",{height:.003,diameter:.035,tessellation:8},"#745335",0,.081);
    const legs=[-1,1].map(side=>add("leg","CreateBox",{width:.009,height:.024,depth:.011},"#4b4039",side*.008,.013));
    return {root,legs,at:null,to:null,path:[],distance:0,index:person.id,rest:0,point:null,onTask:false};
  };
  function stops(p,v,places){
    const camp=v.yard(p)??[],work=p.work??p.school;

    return [p.home??camp[0],work,places[p.id%Math.max(1,places.length)],p.home??camp[1]].filter(Boolean);
  }
  const pointOf=(site)=>Array.isArray(site)?site:site?entranceSegment(site)?.mid:null;
  function walk(state,p,v,days,places){
    const options=stops(p,v,places),pathfinder=world.fields.path;
    if(!options.length)return [v.u,v.v];
    if(!state.at||state.onTask){
      state.at=state.point??options[p.id%options.length];state.onTask=false;state.path=[];state.rest=0;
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
    p.walkPosition=!state.path.length&&hasInterior(state.at)?state.at:state.point;
    return state.point;
  }
  return {
    update(tick,view){
      const days=lastTick===null?0:Math.max(0,tick-lastTick);lastTick=tick;
      const alive=new Set();
      for(const village of world.population?.villages??[]){
        let places;
        for(const p of village.residents){
          alive.add(p);
          const nearby=view.halfHeight<=9&&Math.hypot(village.u-view.u,village.v-view.v)<view.halfHeight*4+16;
          let state=figures.get(p);
          if(!nearby){state?.root.setEnabled(false);continue;}
          if(!state){state=make(p);figures.set(p,state);}
          state.root.scaling.setAll(isChild(p)?.74:1);
          const task=p.buildTask??p.farmTask;
          let point;
          if(task?.position?.every(Number.isFinite)){point=unproject(...task.position);state.point=point;state.onTask=true;state.at=null;state.path=[];}
          else{
            places??=village.sites.filter(b=>!b.construction&&["Trade","Storage","Worship","Logistics"].includes(BUILDINGS[b.type].role));
            point=walk(state,p,village,days,places);
          }
          const hidden=task?.unloading||(!task&&!state.path.length&&hasInterior(state.at));
          state.root.setEnabled(!hidden);
          if(!point?.every(Number.isFinite))continue;
          const old=state.root.position.clone(),next=B.Vector3.FromArray(toScene(...point,height(...point)+.014));
          state.root.position.copyFrom(next);
          if(B.Vector3.DistanceSquared(next,old)>1e-7){state.root.rotation.y=Math.atan2(next.x-old.x,next.z-old.z);}
          const carrying=task?.action?.startsWith("Carrying");
          const hammering=task?.action==="Hammering";
          if(carrying&&!state.sack){
            state.sack=part(state.root,p,"sack","CreateSphere",{diameter:.032,segments:4},"#c29a59",0,.045);
            state.sack.position.z=-.019;
            state.sack.scaling.y=1.23;
          }
          state.sack?.setEnabled(Boolean(carrying));
          if(hammering&&!state.hammer){
            const pivot=new B.TransformNode("Hammer grip",scene);
            pivot.parent=state.root;pivot.position.set(.017,.046,0);
            part(pivot,p,"handle","CreateBox",{width:.005,height:.036,depth:.005},"#845632",0,.018);
            part(pivot,p,"hammer","CreateBox",{width:.012,height:.011,depth:.021},"#545559",0,.036);
            state.hammer=pivot;
          }
          if(state.hammer){
            state.hammer.setEnabled(hammering);
            state.hammer.rotation.x=reducedMotion?.matches ? .7 : .85+.85*Math.sin(tick*14+p.id);
          }
          const moving=!reducedMotion?.matches&&Boolean(task?(!task.action||carrying||task.action.startsWith("Fetching")):state.path.length);
          for(const [i,leg] of state.legs.entries())leg.rotation.x=moving?Math.sin(tick*20+i*Math.PI)*.55:0;
        }
      }
      for(const [p,state] of figures)if(!alive.has(p)){state.root.dispose();figures.delete(p);}
    }
  };
}
