// Presentation of original residents. Actual construction and farm tasks
// provide their model-side position; ordinary errands use the same footpaths
// and walking speed as the 2D renderer. No job progress is created here.
import { BUILDINGS,entranceSegment } from "../systems/BuildingManager.js";
import { hasInterior,walkPath,WALK_SPEED } from "../systems/Footpaths.js";
import { createLife } from "./life.js";
import { isChild,occupation } from "../systems/Villagers.js";
import { unproject } from "../world/grid.js";
import { toScene } from "./terrain-data.js";

export function createPeople(B,scene,world,height,nearRoad){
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
  const life=createLife(B,scene,world,height,part,nearRoad);
  const uniforms={Farmer:"#af8841",Blacksmith:"#594842",Woodcutter:"#426147",Fisher:"#436b82",
    Shepherd:"#978065",Teacher:"#703f42",Clerk:"#4b4544",Trader:"#983f35",Baker:"#c5b493",Pupil:"#758b88"};
  function dress(state,p){
    const role=occupation(p);
    if(role===state.role)return;
    state.role=role;
    state.body?.dispose();
    state.apron?.dispose();state.apron=null;
    if(["Blacksmith","Baker","Butcher","Tanner","Woodcutter","Miller"].includes(role)){
      const leather=["Baker","Miller"].includes(role)?"#dfcba0":"#704129";
      state.apron=part(state.root,p,"apron","CreateBox",{width:.021,height:.033,depth:.003},leather,0,.041);
      state.apron.position.z=.014;
    }
    const coat=uniforms[role]??colours[Math.abs(p.key??p.id)%colours.length];
    state.body=part(state.root,p,"body","CreateCylinder",{height:.049,diameterTop:.023,diameterBottom:.031,tessellation:6},coat,0,.039);
    state.brim.setEnabled(!["Clerk","Blacksmith","Pupil","Child"].includes(role));
  }
  const make=person=>{
    const root=new B.TransformNode("Resident "+person.id,scene);
    life.shadow(root,.042,.032);
    const add=(...args)=>part(root,person,...args);
    add("belt","CreateCylinder",{height:.004,diameter:.030,tessellation:6},"#503b2c",0,.037);
    add("head","CreateSphere",{diameter:.021,segments:5},"#b68f6d",0,.075);
    add("cap","CreateCylinder",{height:.009,diameterTop:.017,diameterBottom:.027,tessellation:7},"#634c3a",0,.086);
    const brim=add("brim","CreateCylinder",{height:.003,diameter:.035,tessellation:8},"#745335",0,.081);
    const legs=[-1,1].map(side=>add("leg","CreateBox",{width:.009,height:.024,depth:.011},"#4b4039",side*.008,.013));
    const arms=[-1,1].map(side=>add("leg","CreateBox",{width:.009,height:.024,depth:.011},"#4b4039",side*.015,.048));
    return {root,legs,arms,brim,at:null,to:null,path:[],distance:0,index:person.id,rest:0,point:null,onTask:false};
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
      life.crossed(state.path,state.distance,moved.distance);
      state.distance=moved.distance;
      const i=Math.floor(state.distance),a=state.path[i],b=state.path[i+1]??a,t=state.distance-i;
      state.point=unproject(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t);
      if(state.distance>=state.path.length-1){state.at=state.to;state.path=[];state.rest=state.at===p.work||state.at===p.school?3.5:.6+(p.id%5)*.16;}
    }
    p.walkPosition=!state.path.length&&hasInterior(state.at)?state.at:state.point;
    return state.point;
  }
  return {
    update(tick,view){
      const days=lastTick===null?0:Math.max(0,tick-lastTick);lastTick=tick;
      life.update(tick,days,view,reducedMotion?.matches);
      const alive=new Set();
      for(const village of world.population?.villages??[]){
        let places;
        const occupied=new Set();
        for(const p of village.residents){
          alive.add(p);
          const nearby=view.halfHeight<=9&&Math.hypot(village.u-view.u,village.v-view.v)<view.halfHeight*4+16;
          let state=figures.get(p);
          if(!nearby){state?.root.setEnabled(false);continue;}
          if(!state){state=make(p);figures.set(p,state);}
          dress(state,p);
          state.root.scaling.setAll(isChild(p)?.74:1);
          const task=p.buildTask??p.farmTask;
          let point;
          if(task?.position?.every(Number.isFinite)){point=unproject(...task.position);state.point=point;state.onTask=true;state.at=null;state.path=[];}
          else{
            places??=village.sites.filter(b=>!b.construction&&(b.type!=="tavern"||b.workRate>0)&&["Trade","Hospitality","Worship","Logistics"].includes(BUILDINGS[b.type].role));
            point=walk(state,p,village,days,places);
          }
          const stopped=!task&&!state.path.length,site=stopped&&state.at;
          const visit=site&&(places?.includes(site)||site===p.school);
          const job=view.halfHeight<=6&&site&&site===p.work&&!occupied.has(site)&&life.working(site)&&
            ["blacksmith","fishery","logging-camp"].includes(site.type)?site.type:null;
          const playing=isChild(p)&&stopped&&!p.school&&!visit;
          const hidden=task?.unloading||(stopped&&!job&&!visit&&!playing&&hasInterior(site));
          state.root.setEnabled(!hidden);
          if(!point?.every(Number.isFinite))continue;
          const old=state.root.position.clone(),next=B.Vector3.FromArray(toScene(...point,height(...point)+.014));
          const time=reducedMotion?.matches?0:tick;
          if(job){
            occupied.add(site);
            const yard=life.frame(site);
            if(job==="blacksmith")state.root.scaling.setAll(1.22);
            const spot=job==="fishery"?[0,-.412,.05]:job==="blacksmith"?[.213,.366,0]:[.407,.105,0];
            next.copyFromFloats(...yard.point(...spot));
            state.root.rotation.y=yard.angle;
          }else if(visit||playing){
            const angle=p.id*2.4+(playing?time*2:0),r=.044+.012*(p.id%4);
            next.x+=r*Math.sin(angle);next.z+=r*Math.cos(angle);
            state.root.rotation.y=angle+Math.PI;
          }
          state.root.position.copyFrom(next);
          if(!job&&!visit&&!playing&&B.Vector3.DistanceSquared(next,old)>1e-7){state.root.rotation.y=Math.atan2(next.x-old.x,next.z-old.z);}
          const carrying=task?.action?.startsWith("Carrying");
          const hammering=task?.action==="Hammering"||job==="blacksmith";
          const cart=task?.haul&&(task.load>=2||task.want>=2||task.item==="Logs");
          const tool=["Plowing","Sowing","Harvesting"].includes(task?.action)?task.action:null;
          const action=cart?"Cart":tool??(playing?"Play":job==="blacksmith"?null:job);
          life.equip(state,hidden||view.halfHeight>6?null:action,time,task,job?site.progress/BUILDINGS[job].recipe.days:0);
          if(carrying&&(!cart||view.halfHeight>6)&&!state.sack){
            state.sack=part(state.root,p,"sack","CreateSphere",{diameter:.032,segments:4},"#c29a59",0,.045);
            state.sack.position.z=-.019;
            state.sack.scaling.y=1.23;
          }
          state.sack?.setEnabled(Boolean(carrying&&(!cart||view.halfHeight>6)));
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
          for(const [i,leg] of state.legs.entries()){
            leg.rotation.x=moving||playing||tool?Math.sin(time*20+i*Math.PI)*.55:0;
            const arm=state.arms[i];
            arm.rotation.x=tool||hammering||job?-.94+.5*Math.sin(time*12+i):-leg.rotation.x;
            arm.position.z=-.011*Math.sin(arm.rotation.x);
          }
        }
      }
      for(const [p,state] of figures)if(!alive.has(p)){state.root.dispose();figures.delete(p);}
    }
  };
}
