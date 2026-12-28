import {cargoKind} from "./logistics.js";
// All animation clocks are in simulation days. No timers, inventory changes
// or additional paths are written into the save.
import { fieldCells,fieldHasCell } from "../systems/field-shape.js";
import { PLACEMENT_CELL_SIZE as cell,unproject } from "../world/grid.js";
import { toScene } from "./terrain-data.js";
import { hash } from "../math.js";
import { kit } from "./building-kit.js";

export function pasturePose(field,index,tick,cells=fieldCells(field)){
  if(!cells.length)return null;
  const seed=field.id??0;
  const [u,v]=cells[Math.floor(hash(index,seed,91)*cells.length)];
  const phase=(tick+hash(index,seed,92)*10)%10;
  const start=Math.floor(hash(index,seed,93)*4);
  let x=0,z=0;
  // Walk a single connected row, even in a U-shaped enclosure.
  for(let i=0;i<4;i++){
    const [du,dv]=[[cell,0],[0,cell],[-cell,0],[0,-cell]][(i+start)%4];
    for(let n=1;n<=3&&fieldHasCell(field,u+n*du,v+n*dv);n++){x=n*du;z=n*dv;}
    if(x||z)break;
  }
  const travel=Math.max(0,Math.min(1,(phase-1)/2,(8-phase)/2));
  return {u:u+cell*.5+x*travel,v:v+cell*.5+z*travel,
    yaw:Math.atan2(x,-z)+(phase>=6?Math.PI:0),rest:phase>8.5,
    moving:Boolean((x||z)&&travel>0&&travel<1)};
}

const wood="#885b34",iron="#494139",straw="#cba05a",bark="#654532";
export function createLife(B,scene,world,height,nearRoad){
  const materials=new Map();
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

  const nodes=new Map(),active=new WeakMap(),frames=new WeakMap();
  const frame=b=>{
    if(!frames.has(b))frames.set(b,kit(null,b,height,2));
    return frames.get(b);
  };
  function group(parent,name,x=0,y=0,z=0){
    const root=new B.TransformNode(name,scene);
    root.parent=parent;root.position.set(x,y,z);return root;
  }
  function piece(parent,name,colour,x,y,z,w,h,d,round=false){
    const p=part(parent,null,name,round?"CreateSphere":"CreateBox",round?{diameter:1,segments:4}:{size:1},colour,x,y);
    p.position.z=z;p.scaling.set(w,h,d);p.isPickable=false;
    return p;
  }
  const box=(parent,...args)=>piece(parent,"timber",...args);
  const oval=(parent,...args)=>piece(parent,"oval",...args,true);
  function shadow(root,w,d){
    const shade=oval(root,"#332b22",0,.001,0,w,.003,d);
    shade.material.alpha=.29;
  }
  function beast(root,kind){
    shadow(root,.058,.105);
    const sheep=kind==="sheep-pasture",horse=kind==="horse";
    const hide=horse?"#8c482c":sheep?"#e2d9bc":"#a16641";
    oval(root,hide,0,.048,0,.049,.05,.088);
    if(horse)box(root,bark,0,.077,.034,.019,.059,.028).rotation.x=.35;
    const head=group(root,"Neck",0,horse?.091:.059,.036);
    oval(head,sheep?iron:hide,0,0,.015,.031,.032,.044);
    oval(head,bark,0,-.008,.034,.023,.017,.019);
    const legs=[];
    for(const side of [-1,1]){
      box(head,sheep?iron:straw,side*.014,.015,.008,.006,.018,.007).rotation.z=-side*.65;
      for(const end of [-1,1])legs.push(box(root,bark,side*.014,.02,end*.026,.009,.041,.011));
    }
    return {head,legs};
  }
  function stride(model,t,moving,rest=false){
    model.head.rotation.x=moving||rest?.12:1.15+.25*Math.sin(t*6);
    model.legs.forEach((leg,i)=>{
      leg.rotation.x=rest?1.45:moving?Math.sin(t*17)*(i===0||i===3?.54:-.54):0;
      leg.position.y=rest?.032:.02;
    });
  }
  function cart(root){
    const horse=group(root,"Draught horse",.06,0,.067);
    horse.scaling.setAll(1.24);
    const animal=beast(horse,"horse"),wheels=[];
    box(root,wood,.06,.04,-.072,.096,.014,.123);
    for(const side of [-1,1]){
      box(root,wood,.06+side*.04,.047,.01,.007,.008,.138);
      box(root,wood,.06+side*.046,.062,-.072,.007,.035,.127);
      const wheel=group(root,"Wheel",.06+side*.056,.038,-.073);
      const rim=part(wheel,null,"rim","CreateTorus",{diameter:.071,thickness:.007,tessellation:12},iron,0,0);
      rim.rotation.z=Math.PI/2;rim.isPickable=false;
      for(let j=0;j<3;j++)box(wheel,wood,0,0,0,.006,.069,.005).rotation.x=j*Math.PI/3;
      wheels.push(wheel);
    }

    // Axle, rear gate, iron hubs and traces stay with the empty cart.
    box(root,iron,.06,.038,-.073,.126,.009,.009);
    box(root,wood,.06,.063,-.13,.092,.038,.009);
    for(const side of [-1,1]){
      oval(root,iron,.06+side*.062,.038,-.073,.012,.017,.017);
      box(root,iron,.06+side*.032,.072,.08,.007,.017,.019);
    }
    box(root,wood,.06,.082,.08,.076,.009,.016);
    return {animal,wheels,axle:0,cargo:null,kind:null,units:[]};
  }
  function cargo(model,root,job){
    const kind=job?.loaded?cargoKind(job.item):null;
    if(model.kind!==kind){
      model.cargo?.dispose();
      model.cargo=null;model.kind=kind;model.units=[];
      if(!kind)return;
      const goods=model.cargo=group(root,"Load "+kind,.06,.048,-.07);
      for(let i=0;i<6;i++){
        const unit=group(goods,"Bundle "+(i+1));
        model.units.push(unit);
        const x=i%2?.021:-.021,z=(Math.floor(i/2)-1)*.034;
        if(kind==="Timber"||kind==="Boards"){
          const log=kind==="Timber",dx=(i%3-1)*.026,h=.013+Math.floor(i/3)*.023;
          box(unit,log?bark:straw,dx,h,0,.024,log?.023:.014,.147);
          if(log)oval(unit,"#d4aa6b",dx,h,-.074,.022,.022,.003);
        }else if(kind==="Casks"){
          oval(unit,wood,x,.024,z,.041,.057,.036);
          for(const y of [.011,.036])oval(unit,iron,x,y,z,.038,.006,.035);
        }else if(kind==="Crates"){
          box(unit,"#b5804b",x,.022,z,.038,.043,.032);
          box(unit,"#724227",x,.04,z,.04,.006,.034);
        }else if(kind==="Stone"){
          box(unit,i%2?"#878780":"#aaa597",x,.021,z,.041,.037+i%3*.005,.033).rotation.y=.21*i;
        }else{
          oval(unit,straw,x,.021,z,.042,.054,.039);
          oval(unit,bark,x,.046,z,.013,.007,.011);
        }
      }
    }
    for(let i=0;i<model.units.length;i++)model.units[i].setEnabled(i<job.amount);
  }
  function equipment(root,action){
    if(action==="Cart")return cart(root);
    const grip=group(root,action,.017,.046,.014);
    switch(action){
      case "Play":oval(grip,"#b5643d",0,0,0,.018,.018,.018);break;
      case "logging-camp":{
        box(grip,wood,0,.026,0,.006,.059,.006);
        box(grip,iron,0,.054,0,.01,.024,.027);
        const trunk=group(root,"Falling tree",0,0,.064);
        box(trunk,bark,0,.077,0,.024,.16,.024);
        oval(trunk,"#566c39",0,.176,0,.116,.141,.122);
        oval(trunk,"#718743",.026,.204,.012,.081,.094,.09);
        return {grip,trunk};
      }
      case "fishery":
        for(let i=0;i<8;i++){
          const angle=i*Math.PI/4;
          box(grip,"#d0c8aa",0,0,0,.003,.003,.16).rotation.y=angle/2;
          box(grip,wood,Math.sin(angle)*.074,0,Math.cos(angle)*.074,.062,.003,.003).rotation.y=angle;
        }
        break;
    }
    return {grip};
  }
  function equip(state,action,t,job,progress,distance){
    if(state.gearAction!==action){
      state.gear?.dispose();state.model=null;state.gearAction=action;
      state.gear=action?group(state.root,"Gear "+action):null;
      if(action){
        state.gear.scaling.setAll(1000);
        state.model=equipment(state.gear,action);
      }
    }
    if(!action)return;
    const {grip,trunk,wheels,animal}=state.model;
    const wave=Math.sin(t*12),cast=(t*.8)%1;
    switch(action){
      case "Cart":
        // Use travelled map distance so the wheels stop during waits and
        // when paused, and turn at the same rate as the harnessed horse.
        if(distance!==null){
          state.model.axle=(state.model.axle+distance/.0355)%(Math.PI*2);
          stride(animal,state.model.axle*2/17,distance>0);
          for(const wheel of wheels)wheel.rotation.x=state.model.axle;
        }
        cargo(state.model,state.gear,job);
        break;
      case "logging-camp":
        grip.rotation.x=1.05+wave*.81;trunk.rotation.x=Math.min(1.48,Math.max(0,progress-.68)*6);break;
      case "Play":grip.position.set(.025,.011+.04*Math.abs(wave),.024);break;
      case "fishery":
        grip.position.set(0,.045+.08*Math.sin(Math.PI*cast)-.085*cast,.02+cast*.21);
        grip.scaling.setAll(.12+.88*Math.sin(Math.PI*cast));break;
    }
  }
  // Track repeated crossings of route segments, not predicted journeys.
  // Forget local wear on a route revision or when the game is reloaded.
  const tracks=new Map();
  let revision,lastDay;
  function crossed(path,from,to){
    if(!nearRoad||!path)return;
    for(let i=Math.floor(from);i<Math.min(Math.floor(to),path.length-1);i++){
      const [u,v]=unproject(...path[i]),[x,z]=unproject(...path[i+1]);
      const a=(u+x)/2,b=(v+z)/2,d=Math.hypot(u-x,v-z);
      if(!d||d>cell*1.5||nearRoad(a,b)||world.fields.fieldAt(a,b)||world.buildings.buildingAt(a,b))continue;
      const key=Math.round(a*16)+","+Math.round(b*16);
      let track=tracks.get(key);
      if(!track){
        if(tracks.size>=768)tracks.delete(tracks.keys().next().value);
        track={a,b,d,yaw:Math.atan2(x-u,v-z),uses:0};
        tracks.set(key,track);
      }
      track.day=lastDay;track.uses=Math.min(10,track.uses+1);
    }
  }
  function update(tick,days,view,reduced){
    const seen=new Set(),time=reduced?0:tick;
    const close=(u,v)=>Math.hypot(u-view.u,v-view.v)<view.halfHeight*3+1;
    function use(key,name,make){
      seen.add(key);
      if(!nodes.has(key)){
        const root=group(null,name);
        nodes.set(key,{root,...make(root)});
      }
      return nodes.get(key);
    }
    const rev=world.fields?.path?.revision;
    if(rev!==revision||tick<lastDay){tracks.clear();revision=rev;}
    lastDay=tick;
    if(view.halfHeight<=6){
      for(const [key,t] of tracks){
        if(tick-t.day>24){tracks.delete(key);continue;}
        if(t.uses<3||!close(t.a,t.b))continue;
        const mark=use(t,"Worn path",root=>{
          root.position.copyFromFloats(...toScene(t.a,t.b,height(t.a,t.b)+.005));
          root.rotation.y=t.yaw;
          return {patch:oval(root,"#97764c",0,0,0,.04,.004,t.d*1.36)};
        });
        mark.patch.scaling.x=.019+.004*t.uses;
      }
      for(const v of world.population?.villages??[]){
        for(const b of v.sites??[]){
          if(!b.activeDays||b.construction)continue;
          const last=active.get(b);
          if(days||!last)active.set(b,{days:b.activeDays,working:!!last&&b.activeDays>last.days});
        }
      }
    }
    for(const [key,node] of nodes)if(!seen.has(key)){node.root.dispose();nodes.delete(key);}
  }
  function working(b){return b&&!b.productionPaused&&!b.construction&&active.get(b)?.working;}
  return {frame,working,update,equip,shadow,crossed};
}
