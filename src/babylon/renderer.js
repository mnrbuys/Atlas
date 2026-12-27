import { MAP_WIDTH, MAP_HEIGHT } from "../config.js";
import { clamp } from "../math.js";
import { makeTerrainGeometry, visibleTerrainChunks, heightAt, toScene, fromScene, DEEP_SEA_RGB } from "./terrain-data.js";
import { Batch, buildRivers, buildDecorationLayers, snapshotRoads } from "./geometry.js";

import { makeStandingSampler,buildStandingWater } from "./water-geometry.js";
import { createAtlasMaterials } from "./materials.js";

export function createBabylonRenderer(B,canvas,terrain,world,onChange=()=>{},options={}) {
  const engine=options.engine??new B.Engine(canvas,true,{preserveDrawingBuffer:false,stencil:true,adaptToDeviceRatio:false});
  const scene=new B.Scene(engine);
  scene.clearColor=new B.Color4(...DEEP_SEA_RGB.map(x=>x/255),1);
  scene.ambientColor=new B.Color3(.12,.15,.17);
  const camera=new B.ArcRotateCamera("Atlas camera",-Math.PI/2,.10,100,new B.Vector3(0,0,0),scene);
  camera.mode=B.Camera.ORTHOGRAPHIC_CAMERA;
  camera.minZ=.02;camera.maxZ=30000;
  scene.activeCamera=camera;
  const sky=new B.HemisphericLight("Sky",new B.Vector3(0,1,0),scene);
  sky.intensity=.76;sky.diffuse=new B.Color3(.86,.94,1);
  sky.groundColor=new B.Color3(.39,.44,.39);
  const sun=new B.DirectionalLight("Sun",new B.Vector3(.68,-1.0,-.55),scene);
  sun.intensity=.88;sun.diffuse=new B.Color3(1,.96,.87);
  const {earth,props:details,ground,ocean,water}=createAtlasMaterials(B,scene,terrain);
  // A continuous surrounding sea prevents a rectangular map boundary from
  // showing against a differently coloured clear background.
  const outer=B.MeshBuilder.CreateGround("Outer Atlantic",{width:24000,height:24000},scene);
  outer.position.y=-.22;outer.material=ocean;outer.isPickable=false;outer.freezeWorldMatrix();
  const sampler=makeStandingSampler(terrain,world.shoreline);
  const baseHeight=(u,v)=>heightAt(terrain,u,v);
  let shadows=null;
  if(!options.engine && engine.getCaps().maxTextureSize>=1024){
    shadows=new B.ShadowGenerator(1024,sun);
    shadows.usePercentageCloserFiltering=true;shadows.filteringQuality=B.ShadowGenerator.QUALITY_LOW;
    shadows.bias=.00035;shadows.normalBias=.006;shadows.darkness=.24;
    sun.autoUpdateExtends=false;sun.shadowMinZ=.5;sun.shadowMaxZ=180;
  }
  const roadData=snapshotRoads(world.roadManager);
  const viewWorld={...world,...roadData};
  const chunks=new Map(), handlers=new AbortController();
  let u=MAP_WIDTH/2,v=MAP_HEIGHT/2,halfHeight=MAP_HEIGHT*.53,bearing=-Math.PI/2;
  let flat=true,dirty=true,queued=true,drag=null,disposed=false,keys=new Set();
  let last=performance.now();
  let stats={chunks:0,triangles:0,step:0};
  let activeStep=null;
  const listen=(target,type,callback,options={})=>target.addEventListener(type,callback,{...options,signal:handlers.signal});
  const aspect=()=>Math.max(.25,engine.getRenderWidth()/Math.max(1,engine.getRenderHeight()));
  function mesh(name,data,material,pickable) {
    const m=new B.Mesh(name,scene),vd=new B.VertexData();
    vd.positions=data.positions;vd.indices=data.indices;
    if(data.uvs) vd.uvs=data.uvs;
    if(data.colors) vd.colors=data.colors;
    vd.normals=data.normals??[];
    if(!data.normals) B.VertexData.ComputeNormals(vd.positions,vd.indices,vd.normals);
    vd.applyToMesh(m);
    m.material=material;m.isPickable=pickable;m.receiveShadows=material===earth||material===ground||material===details;m.freezeWorldMatrix();
    return m;
  }
  function disposeChunk(id,entry) {
    for(const m of entry.meshes){shadows?.removeShadowCaster(m);m.dispose();}
    chunks.delete(id);
  }
  function updateChunks() {
    const want=visibleTerrainChunks(u,v,halfHeight*aspect(),halfHeight);
    const targetStep=want[0]?.step??1,ids=new Set(want.map(c=>c.key));
    const switching=activeStep!==null&&activeStep!==targetStep;
    for(const [id,entry] of chunks)
      if(!ids.has(id)&&!(switching&&entry.step===activeStep))disposeChunk(id,entry);
    const missing=want.filter(c=>!chunks.has(c.key))
      .sort((a,b)=>Math.hypot((a.u0+a.u1)/2-u,(a.v0+a.v1)/2-v)-Math.hypot((b.u0+b.u1)/2-u,(b.v0+b.v1)/2-v));
    for(const c of missing.slice(0,4)) {
      const h=c.step<=2?sampler.ground:baseHeight;
      const geo=makeTerrainGeometry(terrain,c,h), banks=new Batch();
      const rivers=buildRivers(terrain,c,viewWorld,h,banks);
      const standing=buildStandingWater(c,sampler,new Batch());
      const {ground:roads,props}=buildDecorationLayers(terrain,c,viewWorld,h);
      banks.append(roads);
      const meshes=[mesh("land:"+c.key,geo,earth,true)];
      if(banks.indices.length)meshes.push(mesh("ground:"+c.key,banks,ground,false));
      if(rivers.indices.length)meshes.push(mesh("rivers:"+c.key,rivers,water,false));
      if(standing.indices.length)meshes.push(mesh("standing:"+c.key,standing,water,false));
      if(props.indices.length){
        const m=mesh("settlement:"+c.key,props,details,false);meshes.push(m);
        shadows?.addShadowCaster(m);
      }
      if(switching)for(const m of meshes)m.setEnabled(false);
      chunks.set(c.key,{step:c.step,meshes,triangles:(geo.indices.length+banks.indices.length+rivers.indices.length+standing.indices.length+props.indices.length)/3});
    }
    queued=missing.length>4;
    // Stage a new LOD out of sight until all its desired chunks have loaded,
    // then swap as one unit, avoiding the large black/sea-coloured holes.
    if(!queued){
      for(const [id,entry] of chunks) {
        if(!ids.has(id))disposeChunk(id,entry);
        else for(const m of entry.meshes)m.setEnabled(true);
      }
      activeStep=targetStep;
    }else if(!switching)activeStep=targetStep;
    const active=[...chunks.values()].filter(entry=>entry.step===activeStep);
    stats={chunks:active.length,triangles:active.reduce((n,x)=>n+x.triangles,0),step:activeStep??targetStep};
  }
  function setView() {
    u=clamp(u,0,MAP_WIDTH);v=clamp(v,0,MAP_HEIGHT);
    halfHeight=clamp(halfHeight,.9,Math.max(MAP_HEIGHT,MAP_WIDTH)*.8);
    camera.setTarget(B.Vector3.FromArray(toScene(u,v,heightAt(terrain,u,v))));
    camera.alpha=flat?-Math.PI/2:bearing;
    camera.beta=flat?.015:.93;
    camera.radius=Math.max(50,halfHeight*2.1);
    camera.orthoLeft=-halfHeight*aspect();camera.orthoRight=halfHeight*aspect();
    camera.orthoTop=halfHeight;camera.orthoBottom=-halfHeight;
    water.setFloat("span",halfHeight);
    if(shadows){
      sun.shadowEnabled=halfHeight<=20;
      const target=B.Vector3.FromArray(toScene(u,v,heightAt(terrain,u,v)));
      sun.position=target.subtract(sun.direction.normalizeToNew().scale(60));
      sun.shadowFrustumSize=Math.max(8,halfHeight*2.6*Math.max(1,aspect()));
    }
    updateChunks();
    onChange({u,v,halfHeight,flat,...stats});
    dirty=false;
  }
  function pan(dx,dy) {
    const scale=2*halfHeight/Math.max(1,canvas.clientHeight),alpha=flat?-Math.PI/2:bearing;
    // Right is (-sin alpha, cos alpha) in world X/Z. Screen-up
    // faces the camera target; correct the shortened ground-plane axis.
    const k=flat?1:Math.cos(.93);
    u+=(-dx*-Math.sin(alpha) - dy*Math.cos(alpha)/k)*scale;
    v-=(-dx*Math.cos(alpha) - dy*Math.sin(alpha)/k)*scale;
    dirty=true;
  }
  function jump(nextU,nextV,span=9,top=false) {
    u=nextU;v=nextV;halfHeight=span;flat=top;bearing=top?-Math.PI/2:-Math.PI/4;dirty=true;
  }
  function fit() { jump(MAP_WIDTH/2,MAP_HEIGHT/2,Math.max(MAP_HEIGHT/2,MAP_WIDTH/(2*aspect()))*1.20,true); }
  function pick(event) {
    const rect=canvas.getBoundingClientRect(),x=(event.clientX-rect.left)*engine.getRenderWidth()/rect.width,y=(event.clientY-rect.top)*engine.getRenderHeight()/rect.height;
    const hit=scene.pick(x,y,m=>m.name.startsWith("land:"),false,camera);
    return hit?.hit?fromScene(hit.pickedPoint.x,hit.pickedPoint.z):null;
  }
  let onPick=()=>{};
  listen(canvas,"pointerdown",e=>{
    if(e.button!==0)return;canvas.focus();canvas.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,total:0};
  });
  listen(canvas,"pointermove",e=>{
    if(drag?.id!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    drag.total+=Math.abs(dx)+Math.abs(dy);
    drag.x=e.clientX;drag.y=e.clientY;pan(dx,dy);
  });
  listen(canvas,"pointerup",e=>{
    if(drag?.id!==e.pointerId)return;
    if(drag.total<5){const p=pick(e);if(p)onPick(...p);}
    drag=null;
  });
  listen(canvas,"pointercancel",()=>{drag=null;});
  listen(canvas,"wheel",e=>{
    e.preventDefault();halfHeight*=Math.exp(clamp(e.deltaY,-500,500)*.0015);dirty=true;
  },{passive:false});
  listen(canvas,"keydown",e=>{
    const key=e.key.toLowerCase();
    if(["w","a","s","d","arrowup","arrowdown","arrowleft","arrowright","r","+","-","q","e"].includes(key)){
      e.preventDefault();keys.add(key);
      if(key==="r")fit();
      if(key==="+"){halfHeight*=.75;dirty=true;}
      if(key==="-"){halfHeight*=1.35;dirty=true;}
      if(key==="q"||key==="e"){flat=false;bearing+=(key==="q"?-1:1)*Math.PI/4;dirty=true;}
    }
  });
  listen(window,"keyup",e=>keys.delete(e.key.toLowerCase()));
  listen(canvas,"blur",()=>keys.clear());
  listen(window,"resize",()=>{engine.resize();dirty=true;});
  const started=performance.now();
  function renderFrame(){
    if(disposed)return;
    const now=performance.now(),dt=Math.min(.05,(now-last)/1000);last=now;
    const dx=(keys.has("a")||keys.has("arrowleft")?1:0)-(keys.has("d")||keys.has("arrowright")?1:0);
    const dy=(keys.has("w")||keys.has("arrowup")?1:0)-(keys.has("s")||keys.has("arrowdown")?1:0);
    if(dx||dy)pan(dx*dt*canvas.clientHeight*.7,dy*dt*canvas.clientHeight*.7);
    const renderNeeded=dirty||queued||halfHeight<=100;
    if(dirty)setView();
    else if(queued){updateChunks();onChange({u,v,halfHeight,flat,...stats});}
    if(halfHeight<=100)water.setFloat("time",(now-started)/1000);
    if(renderNeeded)scene.render();
  }
  if(options.autoRender!==false)engine.runRenderLoop(renderFrame);
  return {
    renderFrame,
    jump,fit,
    zoom(factor){halfHeight*=factor;dirty=true;},
    setFlat(value){flat=value;dirty=true;},
    turn(){flat=false;bearing+=Math.PI/4;dirty=true;},
    onPick(fn){onPick=fn;},
    dispose(){disposed=true;handlers.abort();engine.stopRenderLoop();scene.dispose();engine.dispose();},
  };
}
