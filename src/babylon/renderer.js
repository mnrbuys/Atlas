import {skyState,addSnow,createLamplight} from "./sky.js";
import { fieldGrowthPercent } from "../systems/FieldManager.js";
import {buildingLOD} from "./architecture.js";
import {constructionPhase} from "../systems/BuildingManager.js";
import { MAP_WIDTH, MAP_HEIGHT } from "../config.js";
import { clamp } from "../math.js";
import { makeTerrainGeometry, visibleTerrainChunks, heightAt, meshHeightAt, toScene, fromScene, DEEP_SEA_RGB } from "./terrain-data.js";
import { Batch, buildRivers, buildDecorationLayers, snapshotRoads,joinedRibbon } from "./geometry.js";

import { makeStandingSampler,buildStandingWater } from "./water-geometry.js";
import { createAtlasMaterials } from "./materials.js";
import { affectedChunk,boundsForPoints,MAX_PLACEMENT_STEP } from "./placement.js";
import { placementGeometry } from "./placement-geometry.js";
import { contourSegments,contourInterval } from "./map-overlays.js";
import { createPeople } from "./people.js";
import { unproject } from "../world/grid.js";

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
  const {earth,props:details,architecture,ground,ocean,water}=createAtlasMaterials(B,scene,terrain);
  // A continuous surrounding sea prevents a rectangular map boundary from
  // showing against a differently coloured clear background.
  const outer=B.MeshBuilder.CreateGround("Outer Atlantic",{width:24000,height:24000},scene);
  outer.position.y=-.22;outer.material=ocean;outer.isPickable=false;outer.freezeWorldMatrix();
  const sampler=makeStandingSampler(terrain,world.shoreline);
  const baseHeight=(u,v)=>heightAt(terrain,u,v);
  let shadows=null;
  if(!options.engine && engine.getCaps().maxTextureSize>=1024){
    const resolution=engine.getCaps().maxTextureSize>=2048&&engine.getRenderWidth()>=1100?2048:1024;
    shadows=new B.ShadowGenerator(resolution,sun);
    shadows.usePercentageCloserFiltering=true;shadows.filteringQuality=B.ShadowGenerator.QUALITY_LOW;
    shadows.bias=.00011;shadows.normalBias=.002;shadows.darkness=.18;
    sun.autoUpdateExtends=false;sun.shadowMinZ=1;sun.shadowMaxZ=120;
  }
  const roadData=snapshotRoads(world.roadManager);
  const viewWorld={...world,...roadData,growth:new WeakMap()};
  let day=0;
  const chunks=new Map(), handlers=new AbortController();
  let u=MAP_WIDTH/2,v=MAP_HEIGHT/2,halfHeight=MAP_HEIGHT*.53,bearing=-Math.PI/2;
  let flat=true,dirty=true,queued=true,drag=null,disposed=false,keys=new Set();
  let last=performance.now();
  let stats={chunks:0,triangles:0,step:0};
  let relocated=false;
  let activeStep=null, refreshQueue=new Set(), onHover=()=>{}, onPick=()=>{}, onKey=()=>false;
  let pointer=null, preview=null, overlayMeshes=[], overlayDirty=false,placementActive=false;
  const overlayMaterial=(name,opacity)=>{
    const m=new B.ShaderMaterial(name,scene,{
      vertexSource:`precision highp float; attribute vec3 position; attribute vec4 color;
        uniform mat4 worldViewProjection; varying vec4 vColor;
        void main(){vColor=color;gl_Position=worldViewProjection*vec4(position,1.);}`,
      fragmentSource:`precision highp float; varying vec4 vColor; uniform float opacity;
        void main(){gl_FragColor=vec4(vColor.rgb,opacity);}`
    },{attributes:["position","color"],uniforms:["worldViewProjection","opacity"],needAlphaBlending:true});
    m.setFloat("opacity",opacity);m.backFaceCulling=false;m.disableDepthWrite=true;
    return m;
  };
  const fillMaterial=overlayMaterial("Placement footprint",.30),edgeMaterial=overlayMaterial("Placement boundary",.82),ghostMaterial=overlayMaterial("Building blueprint",.43),navigationMaterial=overlayMaterial("River chart",.93);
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
    m.material=material;m.isPickable=pickable;m.receiveShadows=material===earth||material===ground||material===details||material===architecture;m.freezeWorldMatrix();
    return m;
  }
  function removeMesh(m){shadows?.removeShadowCaster(m);m.dispose();}
  function disposeChunk(id,entry) {
    for(const m of [...entry.base,...entry.decor])removeMesh(m);
    chunks.delete(id);refreshQueue.delete(id);
  }
  const foliage=details.clone("Deciduous leaves");
  const lamps=createLamplight(B,scene),waterTint=new B.Vector3(1,1,1);
  const snowLayers=[[earth,1],[architecture,.92],[foliage,.85],[ground,.68],[details,.58]]
    .map(([material,coverage])=>addSnow(B,material,coverage));
  const inhabited=new Set();
  let lastSky="",skyDirty=false;
  const reducedMotion=globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  const people=createPeople(B,scene,world,(u,v)=>sampler.ground(u,v),(u,v)=>viewWorld.nearRoad(u,v));
  const signatures=new Map();let districtLines=[],districtMesh=null,districtVisible=false,districtKey="";
  let contoursVisible=false,contourMesh=null,contourKey="",navigationVisible=false,navigationRoutes=[],navigationMeshes=[],navigationKey="";
  let onPerson=()=>{};
  const allMeshes=entry=>[...entry.base,...entry.decor];
  const pixelsPerTile=()=>engine.getRenderHeight()/(2*halfHeight);
  function rebuildDecoration(entry,enabled=true) {
    const c=entry.bounds,h=c.step<=2?sampler.ground:baseHeight;
    const leaves=new Batch(),rotors=[];
    const rotor=(site,centre,axis)=>{
      const data=new Batch();
      rotors.push({site,centre,axis,data});
      return data;
    };
    const homes=new Batch(),scale=pixelsPerTile();
    homes.uvs=[];
    const windows=new Batch();
    windows.uvs=[];
    homes.lamps=windows;
    homes.occupied=site=>site.npcTown||inhabited.has(site);
    entry.levels=new Map();
    const lod=site=>{
      const level=buildingLOD(site,scale);
      entry.levels.set(site,level);
      return level;
    };
    const {ground:roads,props}=buildDecorationLayers(terrain,c,viewWorld,h,{leaves,rotor,architecture:homes,lod});
    const next=[];
    if(windows.indices.length)next.push(mesh("lamps:"+c.key,windows,lamps,false));
    if(roads.indices.length)next.push(mesh("ground:"+c.key,roads,ground,false));
    if(homes.indices.length){
      const buildings=mesh("buildings:"+c.key,homes,architecture,false);
      next.push(buildings);
      shadows?.addShadowCaster(buildings);
    }
    if(props.indices.length){
      const m=mesh("settlement:"+c.key,props,details,false);next.push(m);
      shadows?.addShadowCaster(m);
    }
    if(leaves.indices.length){
      const crown=mesh("foliage:"+c.key,leaves,foliage,false);
      next.push(crown);shadows?.addShadowCaster(crown);
    }
    entry.rotors=[];
    let movingTriangles=0;
    for(const {site,centre,axis,data} of rotors){
      // Centre the geometry on its axle so rotation never moves the building.
      for(let i=0;i<data.positions.length;i++)data.positions[i]-=centre[i%3];
      const wheel=mesh("rotor:"+site.id,data,details,false);
      wheel.unfreezeWorldMatrix();wheel.position.copyFromFloats(...centre);
      wheel.rotationQuaternion=B.Quaternion.Identity();
      entry.rotors.push({wheel,site,axis:B.Vector3.FromArray(axis)});
      next.push(wheel);shadows?.addShadowCaster(wheel);
      movingTriangles+=data.indices.length/3;
    }
    for(const m of next)m.setEnabled(enabled);
    for(const m of entry.decor)removeMesh(m);
    entry.decor=next;
    entry.triangles=entry.baseTriangles+movingTriangles+(windows.indices.length+roads.indices.length+homes.indices.length+props.indices.length+leaves.indices.length)/3;
  }
  function buildChunk(c,enabled){
    const h=c.step<=2?sampler.ground:baseHeight;
    const geo=makeTerrainGeometry(terrain,c,h),banks=new Batch(),shore=new Batch();
    const rivers=buildRivers(terrain,c,viewWorld,h,banks);
    const standing=buildStandingWater(c,sampler,new Batch(),shore);
    const base=[mesh("land:"+c.key,geo,earth,true)];
    if(shore.indices.length){
      const coast=mesh("shore:"+c.key,shore,ground,false);
      coast.hasVertexAlpha=true;base.push(coast);
    }
    if(banks.indices.length)base.push(mesh("banks:"+c.key,banks,ground,false));
    if(rivers.indices.length)base.push(mesh("rivers:"+c.key,rivers,water,false));
    if(standing.indices.length)base.push(mesh("standing:"+c.key,standing,water,false));
    const entry={bounds:c,step:c.step,base,decor:[],baseTriangles:(geo.indices.length+banks.indices.length+shore.indices.length+rivers.indices.length+standing.indices.length)/3};
    for(const m of base)m.setEnabled(enabled);
    rebuildDecoration(entry,enabled);
    return entry;
  }
  function invalidate(bounds,roadsChanged=false) {
    if(roadsChanged)Object.assign(viewWorld,snapshotRoads(world.roadManager));
    for(const [id,entry] of chunks)if(affectedChunk(entry.bounds,bounds))refreshQueue.add(id);
    queued=true;
  }
  for(const manager of [world.buildings,world.fields])
    listen(manager,"footprintchange",({detail})=>invalidate(detail));
  listen(world.buildings,"appearancechange",()=>invalidate(null));
  listen(world.buildings,"completed",({detail})=>invalidate(detail));
  listen(world.roadManager,"roadplaced",({detail:{prepared}})=>invalidate(boundsForPoints(prepared.points.map(p=>unproject(...p))),true));
  listen(world.roadManager,"roaddemolished",({detail:section})=>invalidate(boundsForPoints(section.points.map(p=>unproject(...p))),true));
  function updateChunks() {
    const want=visibleTerrainChunks(u,v,halfHeight*aspect(),halfHeight);
    const targetStep=want[0]?.step??1,ids=new Set(want.map(c=>c.key));
    // A far jump cannot reuse the previous view as a backdrop. Draw the
    // destination's visible core immediately, then stream in its margins.
    if(relocated){
      for(const [id,entry] of chunks)if(!ids.has(id))disposeChunk(id,entry);
      activeStep=null;
    }
    const switching=activeStep!==null&&activeStep!==targetStep;
    for(const [id,entry] of chunks)
      if(!ids.has(id)&&!(switching&&entry.step===activeStep))disposeChunk(id,entry);
    const distance=c=>Math.hypot((c.u0+c.u1)/2-u,(c.v0+c.v1)/2-v);
    const missing=want.filter(c=>!chunks.has(c.key)).sort((a,b)=>distance(a)-distance(b));
    // Keep terrain and waterways intact for model-side changes. Rebuild only
    // the affected decoration batches, swap each atomically, and use the
    // same four-chunk budget shared with the camera's streaming work.
    const refresh=[...refreshQueue].filter(id=>chunks.has(id)).sort((a,b)=>distance(chunks.get(a).bounds)-distance(chunks.get(b).bounds));
    let budget=4;
    if(relocated){
      const extent=halfHeight*Math.hypot(aspect(),flat?1:1/Math.cos(.93));
      const inSight=c=>distance(c)<=extent+(c.u1-c.u0)*.72;
      budget=Math.max(budget,missing.filter(inSight).length+refresh.length);
      relocated=false;
    }
    for(const id of refresh.slice(0,budget)){
      const entry=chunks.get(id);
      rebuildDecoration(entry,entry.step===activeStep||!switching);
      refreshQueue.delete(id);budget--;
    }
    for(const c of missing.slice(0,budget))chunks.set(c.key,buildChunk(c,!switching));
    const missingPending=missing.length>budget;
    queued=missingPending||refreshQueue.size>0;
    if(!missingPending){
      for(const [id,entry] of chunks) {
        if(!ids.has(id))disposeChunk(id,entry);
        else for(const m of allMeshes(entry))m.setEnabled(true);
      }
      if(activeStep!==targetStep)overlayDirty=true;
      activeStep=targetStep;
    }else if(!switching)activeStep=targetStep;
    const active=[...chunks.values()].filter(entry=>entry.step===activeStep);
    stats={chunks:active.length,triangles:active.reduce((n,x)=>n+x.triangles,0),step:activeStep??targetStep};
  }
  function renderOverlay(){
    if(!overlayDirty)return;
    overlayDirty=false;
    for(const m of overlayMeshes)removeMesh(m);
    overlayMeshes=[];
    if(!preview||activeStep===null||activeStep>MAX_PLACEMENT_STEP)return;
    const h=(u,v)=>meshHeightAt(sampler.ground,u,v,activeStep);
    const geometry=placementGeometry(preview,h,activeStep);
    for(const [name,data,mat] of [["footprint",geometry.fill,fillMaterial],["edges",geometry.edges,edgeMaterial],["ghost",geometry.ghost,ghostMaterial]]){
      if(!data.indices.length)continue;
      const m=mesh("preview:"+name,data,mat,false);
      m.renderingGroupId=1;
      // Keep the depth buffer to occlude the draped footprint behind hills.
      scene.setRenderingAutoClearDepthStencil(1,false);
      overlayMeshes.push(m);
    }
  }
  function rebuildDistricts(){
    const key=districtVisible?String(activeStep)+"/"+Math.round(Math.log2(halfHeight))+"/"+districtLines.length:"";
    if(key===districtKey)return;districtKey=key;
    districtMesh?.dispose();districtMesh=null;
    if(!districtVisible||!districtLines.length)return;
    const span=halfHeight,offset=Math.max(.03,span*.0016);
    const lines=districtLines.map(line=>line.map(([x,y])=>{
      const [a,b]=unproject(x,y);return B.Vector3.FromArray(toScene(a,b,meshHeightAt(baseHeight,a,b,activeStep??1)+offset));
    })).filter(line=>line.length>1);
    if(lines.length){
      districtMesh=B.MeshBuilder.CreateLineSystem("Historic district boundaries",{lines},scene);
      districtMesh.color=new B.Color3(.96,.82,.47);districtMesh.isPickable=false;
    }
  }
  function rebuildContours(){
    const metres=contourInterval(halfHeight),active=[...chunks.values()].filter(entry=>entry.step===activeStep);
    const key=contoursVisible?metres+"/"+active.map(c=>c.bounds.key).join(","):"";
    if(key===contourKey)return;contourKey=key;contourMesh?.dispose();contourMesh=null;
    if(!contoursVisible)return;
    const lines=[];
    for(const entry of active){
      const surface=entry.base[0],positions=surface.getVerticesData(B.VertexBuffer.PositionKind),indices=surface.getIndices();
      if(!positions||!indices)continue;
      for(const pair of contourSegments(Array.from(positions),Array.from(indices),metres,Math.max(.016,halfHeight*.0005)))lines.push(pair.map(p=>B.Vector3.FromArray(p)));
    }
    if(lines.length){contourMesh=B.MeshBuilder.CreateLineSystem("Survey contours",{lines},scene);contourMesh.color=new B.Color3(.89,.79,.59);contourMesh.isPickable=false;}
  }
  function rebuildNavigation(){
    const key=navigationVisible?(activeStep??1)+"/"+Math.round(Math.log2(halfHeight))+"/"+navigationRoutes.length:"";
    if(key===navigationKey)return;navigationKey=key;
    for(const mesh of navigationMeshes)mesh.dispose();navigationMeshes=[];
    if(!navigationVisible)return;
    const chart=new Batch(),offset=Math.max(.075,halfHeight*.0018),width=Math.max(.028,halfHeight*.0037);
    const colors=[null,[102,231,240],[23,133,237],[24,62,153]];
    const height=(a,b)=>meshHeightAt(baseHeight,a,b,activeStep??1);
    for(const route of navigationRoutes)for(const reach of [route.approach,...route.reaches].filter(Boolean)){
      if(!reach.tier||reach.points.length<2)continue;
      const points=reach.points.map(p=>unproject(p.x,p.y));
      joinedRibbon(chart,height,points,width*1.35,[33,46,60],offset);
      joinedRibbon(chart,height,points,width,colors[reach.tier],offset+.003);
    }
    if(chart.indices.length){
      const m=mesh("Navigable river classes",chart,navigationMaterial,false);m.renderingGroupId=1;
      scene.setRenderingAutoClearDepthStencil(1,false);navigationMeshes.push(m);
    }
  }
  function refreshSimulation(){
    const alive=new Set();
    inhabited.clear();
    for(const v of world.population?.villages??[]){
      for(const p of v.residents)if(p.home)inhabited.add(p.home);
    }
    for(const b of world.buildings.buildings){
      alive.add(b);const key=[constructionPhase(b),b.stallCanopy,inhabited.has(b)].join("/");
      if(signatures.has(b)&&signatures.get(b)!==key)invalidate(b);
      signatures.set(b,key);
    }
    for(const f of world.fields.fields){
      alive.add(f);
      const growth=Math.floor(fieldGrowthPercent(f,day)/20);
      viewWorld.growth.set(f,growth);
      const progress=f.pass?Math.floor(f.pass.done/Math.max(1,Math.ceil(f.pass.total/32))):growth;
      const key=[f.stage,f.crop,f.pastureType,progress,Math.min(4,Math.ceil((f.produce??0)/3))].join("/");
      if(signatures.has(f)&&signatures.get(f)!==key)invalidate(f);
      signatures.set(f,key);
    }
    for(const entry of signatures.keys())if(!alive.has(entry))signatures.delete(entry);
  }
  function setView() {
    u=clamp(u,0,MAP_WIDTH);v=clamp(v,0,MAP_HEIGHT);
    halfHeight=clamp(halfHeight,.53,Math.max(MAP_HEIGHT,MAP_WIDTH)*.8);
    camera.setTarget(B.Vector3.FromArray(toScene(u,v,heightAt(terrain,u,v))));
    camera.alpha=flat?-Math.PI/2:bearing;
    camera.beta=flat?.015:.93;
    camera.radius=Math.max(50,halfHeight*2.1);
    camera.orthoLeft=-halfHeight*aspect();camera.orthoRight=halfHeight*aspect();
    camera.orthoTop=halfHeight;camera.orthoBottom=-halfHeight;
    water.setFloat("span",halfHeight);
    water.setVector3("eye",new B.Vector3(Math.cos(camera.alpha)*Math.sin(camera.beta),Math.cos(camera.beta),Math.sin(camera.alpha)*Math.sin(camera.beta)));
    if(shadows){
      sun.shadowEnabled=halfHeight<=20;
      const target=B.Vector3.FromArray(toScene(u,v,heightAt(terrain,u,v)));
      sun.position=target.subtract(sun.direction.normalizeToNew().scale(60));
      sun.shadowFrustumSize=Math.max(3,halfHeight*2.6*Math.max(1,aspect()));
    }
    // Projected size can cross a model threshold within one terrain LOD.
    const scale=pixelsPerTile();
    for(const [id,entry] of chunks)for(const [site,level] of entry.levels){
      if(buildingLOD(site,scale)!==level){refreshQueue.add(id);break;}
    }
    updateChunks();
    if(districtVisible)rebuildDistricts();if(contoursVisible)rebuildContours();if(navigationVisible)rebuildNavigation();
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
    relocated ||= Math.hypot(nextU-u,nextV-v)>span*3||halfHeight>span*6;
    u=nextU;v=nextV;halfHeight=span;flat=top;bearing=top?-Math.PI/2:-Math.PI/4;dirty=true;
  }
  function fit() { jump(MAP_WIDTH/2,MAP_HEIGHT/2,Math.max(MAP_HEIGHT/2,MAP_WIDTH/(2*aspect()))*1.20,true); }
  function pick(event) {
    const rect=canvas.getBoundingClientRect(),x=(event.clientX-rect.left)*engine.getRenderWidth()/rect.width,y=(event.clientY-rect.top)*engine.getRenderHeight()/rect.height;
    const hit=scene.pick(x,y,m=>m.name.startsWith("land:")&&m.isEnabled(),false,camera);
    return hit?.hit?fromScene(hit.pickedPoint.x,hit.pickedPoint.z):null;
  }
  listen(canvas,"pointerdown",e=>{
    if(e.button!==0||!e.isPrimary)return;canvas.focus();canvas.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,total:0};
  });
  listen(canvas,"pointermove",e=>{
    if(!e.isPrimary)return;
    pointer={clientX:e.clientX,clientY:e.clientY};
    if(!drag){if(placementActive)onHover(pick(pointer));return;}
    if(drag.id!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    drag.total+=Math.abs(dx)+Math.abs(dy);
    drag.x=e.clientX;drag.y=e.clientY;pan(dx,dy);
  });
  listen(canvas,"pointerup",e=>{
    if(drag?.id!==e.pointerId)return;
    const clicked=drag.total<5;drag=null;
    pointer=e.pointerType==="touch"?null:{clientX:e.clientX,clientY:e.clientY};
    if(clicked){
      let resident=null;
      if(!placementActive&&halfHeight<=9){
        const rect=canvas.getBoundingClientRect(),x=(e.clientX-rect.left)*engine.getRenderWidth()/rect.width,y=(e.clientY-rect.top)*engine.getRenderHeight()/rect.height;
        resident=scene.pick(x,y,m=>Boolean(m.metadata?.person)&&m.isEnabled(),false,camera)?.pickedMesh?.metadata?.person;
      }
      if(resident)onPerson(resident);else{const p=pick(e);if(p)onPick(...p);}
    }
    if(pointer&&placementActive)onHover(pick(pointer));
  });
  listen(canvas,"pointercancel",()=>{drag=null;pointer=null;onHover(null);});
  listen(canvas,"pointerleave",()=>{pointer=null;onHover(null);});
  listen(canvas,"wheel",e=>{
    e.preventDefault();halfHeight*=Math.exp(clamp(e.deltaY,-500,500)*.0015);dirty=true;
  },{passive:false});
  listen(canvas,"keydown",e=>{
    if(onKey(e)){e.preventDefault();return;}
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
    const moved=dirty,renderNeeded=dirty||queued||overlayDirty||skyDirty||halfHeight<=100;
    skyDirty=false;
    if(dirty)setView();
    else if(queued){const oldStep=activeStep;updateChunks();if(districtVisible&&oldStep!==activeStep)rebuildDistricts();if(contoursVisible)rebuildContours();if(navigationVisible&&oldStep!==activeStep)rebuildNavigation();onChange({u,v,halfHeight,flat,...stats});}
    if(moved&&pointer&&!drag&&placementActive)onHover(pick(pointer));
    renderOverlay();
    if(halfHeight<=100)water.setFloat("time",reducedMotion?.matches?0:(now-started)/1000);
    if(renderNeeded){
      if(!reducedMotion?.matches)for(const entry of chunks.values()){
        for(const {wheel,site,axis} of entry.rotors){
          const rate=site.type==="windmill"?1.6:-2.2;
          B.Quaternion.RotationAxisToRef(axis,((site.activeDays??0)*rate)%(2*Math.PI),wheel.rotationQuaternion);
        }
      }
      scene.render();
    }
  }
  if(options.autoRender!==false)engine.runRenderLoop(renderFrame);
  return {
    renderFrame,
    jump,fit,refreshSimulation,
    getView:()=>({u,v,halfHeight,flat,bearing}),
    restoreView(view){jump(view.u,view.v,view.halfHeight,Boolean(view.flat));bearing=view.bearing;},
    setDistricts(lines){districtLines=lines;rebuildDistricts();dirty=true;},
    showDistricts(value){districtVisible=value;rebuildDistricts();dirty=true;},
    showContours(value){contoursVisible=value;rebuildContours();dirty=true;},
    setNavigation(routes){navigationRoutes=routes;rebuildNavigation();dirty=true;},
    showNavigation(value){navigationVisible=value;rebuildNavigation();dirty=true;},
    updatePeople(tick){day=tick;people.update(tick,{u,v,halfHeight});},
    onPerson(fn){onPerson=fn;},
    setEnvironment(calendar,local,mode="auto"){
      const state=skyState(calendar,local,mode,reducedMotion?.matches);
      const {winter,autumn,spring,summer,day:light,snow,rain,twilight}=state;
      foliage.diffuseColor.set(1+.78*autumn+.14*spring+.05*winter,
        1-.23*autumn+.16*spring-.08*winter,1-.49*autumn-.12*spring+.018*winter);
      foliage.emissiveColor.set(.14*autumn*light,.03*spring*light,.014*winter*light);
      earth.diffuseColor.set(1+.075*summer-.085*winter,
        1-.15*autumn+.05*spring-.055*winter,1-.24*autumn-.075*summer);
      earth.specularColor.setAll(.012+.068*rain);
      ground.specularColor.setAll(.008+.12*rain);
      ground.diffuseColor.set(1-.17*rain,1-.18*rain,1-.13*rain);
      architecture.specularColor.setAll(.018+.055*rain);
      for(const layer of snowLayers)layer.amount=snow;
      sun.direction.copyFromFloats(...state.direction).normalize();
      sun.position.copyFrom(camera.target).subtractInPlace(sun.direction.scale(60));
      sun.diffuse.set(...state.sun);sky.diffuse.set(...state.sky);
      sun.intensity=state.sunlight;sky.intensity=state.skylight;
      water.setVector3("lightTint",waterTint.copyFromFloats(...state.water));
      water.setVector3("sunRay",sun.direction);
      water.setFloat("sunset",twilight);
      ocean.emissiveColor.set(...DEEP_SEA_RGB.map((c,i)=>c*state.water[i]/255));
      scene.clearColor.set(...ocean.emissiveColor.asArray(),1);
      lamps.setFloat("amount",state.glow);
      // The national overview normally sleeps. Redraw only for visible
      // lighting changes without rebuilding the map or its overlays.
      const key=[...state.direction,...state.water,snow,autumn,spring].map(n=>Math.round(n*40)).join("/");
      if(key!==lastSky){lastSky=key;skyDirty=true;}
      return state.label;
    },
    zoom(factor){halfHeight*=factor;dirty=true;},
    setFlat(value){flat=value;dirty=true;},
    turn(){flat=false;bearing+=Math.PI/4;dirty=true;},
    onPick(fn){onPick=fn;},
    onHover(fn){onHover=fn;},
    onKey(fn){onKey=fn;},
    setPreview(data){preview=data;overlayDirty=true;},
    setPlacementActive(value){placementActive=value;},
    focusPlacement(){if(halfHeight>6){halfHeight=4.5;dirty=true;}},
    dispose(){disposed=true;handlers.abort();engine.stopRenderLoop();scene.dispose();engine.dispose();},
  };
}
