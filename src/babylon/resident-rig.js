import { hash,clamp } from "../math.js";
import { isChild } from "../systems/Villagers.js";
import { tunic,head,sleeve,forearm,thigh,boot,equipment } from "./figure-mesh.js";

const TAU=2*Math.PI;
const tools={Hammering:"hammer",Plowing:"hoe",Harvesting:"sickle",Sowing:"seedbag"};

// Aim a two-link arm at a grip in torso coordinates. The hand is 13
// units from the elbow and the upper arm is 14 units long.
function reach({arm,hand},x,y,z){
  const dx=x-arm.position.x,dy=y-arm.position.y;
  const bend=-Math.acos(clamp((dx*dx+dy*dy+z*z-14*14-13*13)/(2*14*13),-1,1));
  const length=14+13*Math.cos(bend);
  hand.rotation.x=bend;
  arm.rotation.z=Math.asin(clamp(dx/length,-1,1));
  arm.rotation.x=Math.atan2(-z,-dy)-Math.atan2(13*Math.sin(bend),length*Math.cos(arm.rotation.z));
}

export function makeResident(B,scene,part,p,ambient=false){
  const root=new B.TransformNode("Resident "+p.id,scene);
  const seed=p.key??p.id,coat=Math.floor(hash(seed,2,47)*5),style=Math.floor(hash(seed,3,52)*3);
  const data=ambient?null:{person:p};
  const add=(parent,name,model,x,y,z=0,key=name)=>part(parent,key,"person:"+name,data,model,x,y,z);
  const hips=new B.TransformNode("Hips",scene);
  hips.parent=root;
  const body=add(hips,"body",m=>tunic(m,coat),0,0,0,"coat"+coat);
  const face=add(body,"head",m=>head(m,style),0,30,0,"head"+style);
  const limbs=[-1,1].map(side=>{
    const leg=add(hips,"leg",thigh,side*6,0);
    const arm=add(body,"arm",sleeve,side*14,22);
    arm.rotation.z=side*.12;
    return {leg,shin:add(leg,"boot",boot,0,-16),arm,hand:add(arm,"forearm",forearm,0,-14)};
  });
  const gear=new Map();
  let active=null;
  function equip(name){
    if(name===active)return;
    gear.get(active)?.setEnabled(false);
    active=name;
    if(!name)return;
    if(!gear.has(name)){
      const grip=new B.TransformNode(name+" grip",scene);
      if(name==="sack"||name==="seedbag"){
        grip.parent=body;
        if(name==="sack")grip.position.set(0,13,-17);
        else grip.position.set(-13,4,11);
      }else if(name==="hoe"){
        grip.parent=body;
        grip.rotation.z=.31;
        grip.position.set(3,10,6);
      }else{
        grip.parent=limbs[1].hand;
        grip.position.set(0,-13,0);
      }
      add(grip,name,equipment[name],0,0);
      gear.set(name,grip);
    }
    gear.get(name).setEnabled(true);
  }
  const phase=hash(seed,8,89)*TAU,stature=.96+.08*hash(seed,7,83);
  let stride=phase;
  function pose(tick,travel,action,reduced){
    const size=stature*(isChild(p)?.60+.018*p.age:1);
    root.scaling.setAll(.001*size);
    const carrying=action?.startsWith("Carrying");
    equip(carrying?"sack":tools[action]);
    const t=reduced?0:tick,walking=!reduced&&travel>0;
    if(walking)stride=(stride+travel*TAU/(.074*size))%TAU;
    const step=walking?Math.sin(stride):0;
    hips.position.y=33-(walking?1.6*step*step:0);
    body.rotation.x=carrying?.23:walking?.09:0;
    body.rotation.y=step*.105;
    face.rotation.y=active?0:.23*Math.sin(t*2.6+phase);
    face.rotation.x=.055*Math.sin(t*4+phase);
    for(let i=0;i<2;i++){
      const {leg,shin,arm,hand}=limbs[i],side=i?1:-1;
      // Solve the knee from the trailing/leading foot and lift only the
      // swinging foot. The other leg stays planted beneath the moving hips.
      const forward=side*step*9.2;
      const lift=walking?Math.max(0,side*Math.cos(stride))*6:0;
      const drop=hips.position.y-lift;
      const reach=Math.hypot(drop,forward);
      leg.rotation.x=-Math.atan2(forward,drop)-Math.acos(clamp((reach*reach+16*16-19*19)/(32*reach),-1,1));
      shin.rotation.x=Math.acos(clamp((reach*reach-16*16-19*19)/(2*16*19),-1,1));
      arm.rotation.x=carrying?-.32:step*side*.55+.06;
      arm.rotation.z=side*.12;
      hand.rotation.x=carrying?-1.28:-.22;
    }
    if(action==="Selling"||action==="Shopping"){
      const trade=.5+.5*Math.sin(t*4.4+phase),seller=action==="Selling";
      body.rotation.x=.08+.17*trade;
      face.rotation.x=.14-.12*trade;
      reach(limbs[1],11,10+5*trade,9+(seller?12:7)*trade);
      reach(limbs[0],-12,6,7+trade*5);
      return;
    }
    if(!active||carrying)return;
    const {arm,hand}=limbs[1],left=limbs[0];
    const swing=.5+.5*Math.sin(t*(active==="hammer"?18:12)+phase);
    let angle;
    if(active==="hammer"){
      // A short downswing followed by a longer recovery.
      const hit=swing**.58;
      body.rotation.x=.09+.37*hit;
      arm.rotation.x=-2.28+1.36*hit;
      hand.rotation.x=-.9+.51*hit;
      angle=-.36+2.22*hit;
    }else if(active==="hoe"){
      body.rotation.x=.35+.31*swing;
      const grip=gear.get(active),pitch=1.72+.76*swing-body.rotation.x;
      grip.rotation.x=pitch;
      const span=11*Math.cos(grip.rotation.z);
      reach(limbs[1],3,10,6);
      reach(left,3-11*Math.sin(grip.rotation.z),10+span*Math.cos(pitch),6+span*Math.sin(pitch));
      face.rotation.x=.19;
      return;
    }else if(active==="sickle"){
      body.rotation.x=.68;body.rotation.y=.72-1.48*swing;
      arm.rotation.x=-1.06;arm.rotation.z=.31-.66*swing;
      hand.rotation.x=-.33;
      angle=2.18;
    }else{
      body.rotation.y=.32-.65*swing;
      // One hand supports the pouch while the other sweeps out from it.
      reach(left,-18,5,12);
      reach(limbs[1],-6+33*swing,11+6*swing,12+6*swing);
      return;
    }
    gear.get(active).rotation.x=angle-body.rotation.x-arm.rotation.x-hand.rotation.x;
    face.rotation.x=.24;
  }
  // Trade clothing moves with the articulated torso.
  let role,apron;
  function dress(next){
    if(next===role)return;
    role=next;
    apron?.dispose();apron=null;
    const linen=["Baker","Miller"].includes(role);
    if(linen||["Blacksmith","Butcher","Tanner","Woodcutter"].includes(role)){
      apron=add(body,"apron",m=>m.box(0,0,0,22,30,3,linen?0xdecba1:0x71432e),0,7,12,linen?"linen apron":"leather apron");
    }
  }
  return {root,pose,dress};
}
