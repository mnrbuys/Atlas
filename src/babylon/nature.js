import { hash, clamp } from "../math.js";
import { Batch } from "./geometry.js";
import { meadowVertex } from "./meadow.js";
import { FLIGHT_CELL, flightPaths, flock, birdVertex } from "./wildlife.js";

const opaque=`precision highp float;
varying vec3 pigment;
void main(){gl_FragColor=vec4(pigment,1.);}`;

const smokeVertex=`
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec4 color;
uniform mat4 worldViewProjection;
uniform vec4 wind;
varying vec2 local;
varying float opacity;
void main(){
  float age=fract(wind.x*.29+color.x);
  float lift=age*color.y;
  vec3 p=position;
  float bend=lift*lift*(.42+wind.y)+.042*lift*sin(color.z*6.28+wind.x*2.2);
  p+=vec3(.97*bend,lift,-.22*bend+.05*lift*sin(5.*color.z+wind.x));
  gl_Position=worldViewProjection*vec4(p,1.);
  gl_Position.xy+=uv*(.054+.19*lift)*wind.zw;
  local=uv;
  opacity=.31*(1.-age)*(1.-age)*smoothstep(0.,.11,age);
}`;
const smokeFragment=`
precision highp float;
uniform vec3 tint;
varying vec2 local;
varying float opacity;
void main(){
  float haze=1.-smoothstep(.02,1.,dot(local,local));
  gl_FragColor=vec4(vec3(.88,.87,.82)*tint,opacity*haze);
}`;

export function litHearth(site,population,history,time){
  if(site.construction||site.productionPaused)return false;
  if(site.npcTown)return true;
  if(site.type.startsWith("hovel-"))
    return population?.forSite(site)?.residents.some(person=>person.home===site)??false;
  if(site.type==="tavern")return site.workerCount>0;
  const days=site.activeDays??0;
  const last=history.get(site);
  if(!last||last.days!==days)history.set(site,{days,until:last&&days>last.days?time+1.4:0});
  return time<history.get(site).until;
}

export function smokeBatch(sources){
  const batch=new Batch();batch.uvs=[];
  for(const {point,scale} of sources){
    const seed=hash(Math.floor(point[0]*10),Math.floor(point[2]*10),339);
    for(let i=0;i<10;i++){
      const offset=(seed+i*.1)%1;
      batch.face([point,point,point,point],[255*offset,255*clamp(scale,.62,1.3),255*hash(i,0,120)]);
      batch.uvs.push(-1,-1,1,-1,1,1,-1,1);
    }
  }
  return batch;
}

export function createNature(B,scene,terrain,world,mesh){
  function shader(name,vertexSource,uniforms,fragmentSource=opaque,extra=[]){
    const blend=fragmentSource!==opaque;
    const material=new B.ShaderMaterial(name,scene,{vertexSource,fragmentSource},{
      attributes:["position","uv","color",...extra],
      uniforms:["worldViewProjection","tint",...uniforms],needAlphaBlending:blend
    });
    material.backFaceCulling=false;
    material.disableDepthWrite=blend;
    return material;
  }
  const meadow=shader("Meadows",meadowVertex,["season"]);
  const bird=shader("Flocks",birdVertex,["time"],opaque,["uv2"]);
  const smoke=shader("Hearths",smokeVertex,["wind"],smokeFragment);
  const tint=new B.Vector3(),season=new B.Vector4(),wind=new B.Vector4();
  const history=new WeakMap();
  let birds,plumes,lastCol,lastRow,active=[],enabled=true;
  function batchMesh(name,batch,material){
    if(!batch.indices.length)return null;
    const m=mesh(name,batch,material,false);
    // The CPU bounds describe the anchors, not the animated vertices.
    m.alwaysSelectAsActiveMesh=true;
    return m;
  }
  function draw({time,state},chunks,u,v,span,aspect,reduced){
    const {water,bloom,winter,autumn,snow,storm}=state;
    tint.set(...water);
    const close=enabled&&span<=12;
    meadow.setVector3("tint",tint).setVector4("season",season.set(time,bloom,snow,winter+.63*autumn));
    const fly=close&&!reduced&&state.lamps<1&&storm<.5&&snow<.6;
    const col=Math.floor(u/FLIGHT_CELL),row=Math.floor(v/FLIGHT_CELL);
    if(fly&&(col!==lastCol||row!==lastRow)){
      lastCol=col;lastRow=row;
      const batch=new Batch();batch.uvs=[];batch.uvs2=[];
      flock(batch,flightPaths(terrain,col,row));
      birds?.dispose();
      birds=batchMesh("birds",batch,bird);
    }
    if(birds&&birds.isEnabled()!==fly)birds.setEnabled(fly);
    if(fly)bird.setVector3("tint",tint).setFloat("time",time);
    if(span>12&&active.length){
      active=[];
      plumes.dispose();
      plumes=null;
    }
    if(!close||reduced){
      if(plumes?.isEnabled())plumes.setEnabled(false);
      return;
    }
    const candidates=[];
    for(const entry of chunks.values()){
      if(!entry.hearths.length||!entry.base[0].isEnabled())continue;
      for(const source of entry.hearths){
        if(!litHearth(source.site,world.population,history,time))continue;
        const {u0,u1,v0,v1}=source.site;
        source.distance=((u0+u1)*.5-u)**2+((v0+v1)*.5-v)**2;
        candidates.push(source);
      }
    }
    if(candidates.length>16){
      candidates.sort((a,b)=>a.distance-b.distance);
      candidates.length=16;
    }
    // Keep the same buffers when only the order of nearby houses changes.
    if(candidates.length!==active.length||candidates.some(s=>!active.includes(s))){
      active=candidates;
      plumes?.dispose();
      plumes=batchMesh("smoke",smokeBatch(active),smoke);
    }
    if(plumes&&!plumes.isEnabled())plumes.setEnabled(true);
    smoke.setVector3("tint",tint).setVector4("wind",wind.set(time,storm*.74,1/(span*aspect),1/span));
  }
  return {draw,meadow,get enabled(){return enabled;},set enabled(value){enabled=value;}};
}
