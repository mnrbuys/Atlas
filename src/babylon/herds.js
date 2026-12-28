import { livestockOf } from "../systems/Livestock.js";
import { fieldCells,fieldPoly,edgeDistance,fieldContains } from "../systems/field-shape.js";
import { PLACEMENT_CELL_SIZE as CELL } from "../world/grid.js";
import { fade,hash,clamp } from "../math.js";
import { toScene } from "./terrain-data.js";

const cream=0xe1d5b5,brown=0x894b31,dark=0x45342b;
function trunk(m,cow){
  if(cow){
    m.oval(0,39,0,19,17,34,brown,8);
    m.oval(0,40,-17,19,16,10,cream);
    m.oval(0,41,21,17,15,12,brown);
  }else{
    m.oval(0,31,0,20,18,27,cream);
    for(const z of [-14,0,14])m.oval(0,35,z,20,16,14,0xf2ead1);
  }
}
function head(m,cow){
  const fur=cow?brown:dark;
  m.oval(0,0,8,10,11,14,fur);
  m.oval(0,1,19,12,13,12,fur);
  for(const s of [-1,1]){
    m.oval(s*12,7,16,7,3,4,fur,5);
    m.box(s*8,3,27,3,3,3,0x271e17);
    if(cow)m.loft([[8,3,3,s*7,18],[17,1,1,s*12,18]],cream,5);
  }
  m.oval(0,-4,29,9,6,6,cow?0xc08d73:0x78634f,6);
  if(!cow)m.oval(0,10,18,12,6,10,cream);
}

function animalRig(B,scene,part,cow){
  const kind=cow?"cow":"sheep",root=new B.TransformNode("Grazing "+kind,scene);
  const add=(name,build,x=0,y=0,z=0)=>part(root,kind+name,kind+":"+name,null,build,x,y,z);
  add("body",m=>trunk(m,cow));
  const neck=add("head",m=>head(m,cow),0,cow?39:33,cow?25:17);
  const tail=add("tail",m=>{
    m.box(0,-8,0,4,17,4,cow?brown:cream);
    m.oval(0,-17,0,3,5,3,cow?dark:cream,5);
  },0,cow?46:36,cow?-31:-26);
  const leg=cow?32:25;
  const legs=[-1,1].flatMap(end=>[-1,1].map(side=>add("leg",m=>{
    m.loft([[-leg+4,3,3],[-leg*.45,4,4],[3,6,6]],cow?brown:dark,5);
    m.box(0,-leg+3,1,7,6,9,dark);
  },side*11,leg,end*(cow?20:14))));
  return {root,neck,legs,tail};
}

// Use consecutive interior cell centres. A line between arbitrary cells
// could leave a concave field or pass through its fence.
const laneCache=new WeakMap();
export function grazingLanes(field,count=1){
  const cells=fieldCells(field);
  const cached=laneCache.get(field);
  if(cached?.cells===cells)return count>cached.lanes.length?cached.singles:cached.lanes;
  const poly=fieldPoly(field),lanes=[],safe=new Map(),singles=[];
  const key=(x,z)=>x+","+z;
  for(const [x,z] of cells){
    const u=x+CELL/2,v=z+CELL/2;
    if(fieldContains(field,u,v)&&edgeDistance(poly,u,v)>=.061)safe.set(key(u,v),[u,v]);
  }
  // A narrow diagonal paddock may have no full-width cell. Keep the
  // animals stationary on its interior strip instead of crossing a fence.
  if(!safe.size)for(const [x,z] of cells){
    const a=[x+CELL/2,z+CELL/2];
    if(fieldContains(field,...a)&&edgeDistance(poly,...a)>.04)singles.push([a,a]);
  }
  for(const a of safe.values())singles.push([a,a]);
  // Pair cells once, so neighbouring animals never share an endpoint.
  for(const a of safe.values()){
    const dirs=hash(a[0]/CELL,a[1]/CELL,91)<.5?[[CELL,0],[0,CELL]]:[[0,CELL],[CELL,0]];
    let b;
    for(const [du,dv] of dirs){
      b=safe.get(key(a[0]+du,a[1]+dv));
      if(b){safe.delete(key(...b));break;}
    }
    lanes.push([a,b??a]);
  }
  laneCache.set(field,{cells,lanes,singles});
  return count>lanes.length?singles:lanes;
}

export function grazingPose(lane,tick,phase,reduced){
  const [[x,z],[u,v]]=lane;
  // Alternate short walks with a grazing pause and a turn at each end.
  const cycle=reduced?phase:(tick*.42+phase)%2,back=cycle>=1,t=cycle%1;
  const progress=clamp(t/.37,0,1),fraction=back?1-progress:progress;
  const turn=fade(clamp((t-.82)/.18,0,1));
  const yaw=Math.atan2(u-x,z-v)+Math.PI*((back?1:0)+turn);
  const grazing=fade(clamp((t-.37)/.11,0,1))*fade(clamp((.82-t)/.11,0,1));
  const gait=x===u&&z===v?0:Math.sin(progress*4*Math.PI);
  return {u:x+(u-x)*fraction,v:z+(v-z)*fraction,yaw,grazing,gait};
}

export function createHerds(B,scene,part,height){
  const figures=new Map();
  return {update(fields,tick,view,reduced){
    if(view.halfHeight>9&&!figures.size)return;
    const active=new Set(),range=view.halfHeight*3.5+1;
    if(view.halfHeight<=9)for(const field of fields){
      const kind=livestockOf(field);
      if(!kind||!field.herd?.length||field.u1<view.u-range||field.u0>view.u+range||
        field.v1<view.v-range||field.v0>view.v+range)continue;
      const count=Math.min(100,field.herd.length);
      const lanes=grazingLanes(field,count),cow=field.pastureType==="cow-pasture";
      if(!lanes.length)continue;
      for(let i=0;i<count;i++){
        const animal=field.herd[i];
        active.add(animal);
        let state=figures.get(animal);
        if(!state||state.cow!==cow){
          state?.root.dispose();
          state={...animalRig(B,scene,part,cow),cow,phase:2*hash(i,field.id,121)};
          figures.set(animal,state);
        }
        const {root,neck,legs,tail,phase}=state;
        const lane=lanes[(Math.floor(hash(field.id,17)*lanes.length)+i)%lanes.length];
        const {u,v,yaw,gait,grazing}=grazingPose(lane,tick,phase,reduced);
        const maturity=clamp((tick-animal.born)/kind.mature,0,1);
        root.scaling.setAll((cow?.001:.00079)*(.57+.43*maturity));
        const rest=reduced?0:Math.max(0,Math.min(1,((tick+phase*5)%10-8.5)*5,(10-(tick+phase*5)%10)*5))*grazing;
        root.position.set(...toScene(u,v,height(u,v)+.012-rest*18*root.scaling.x));
        root.rotation.y=yaw;
        const t=reduced?0:tick;
        neck.rotation.x=-.19+grazing*(1.37+.09*Math.sin(t*11+phase));
        neck.rotation.y=.14*Math.sin(t*3+phase);
        tail.rotation.z=.34*Math.sin(t*8+phase);
        for(let j=0;j<4;j++)legs[j].rotation.x=rest*1.38+(j===0||j===3?1:-1)*gait*.39;
      }
    }
    for(const [animal,state] of figures)if(!active.has(animal)){
      state.root.dispose();figures.delete(animal);
    }
  }};
}
