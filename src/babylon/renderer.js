import {leafPixels, LEAF_SIZE} from "./foliage.js";
import {createLamplight} from "./sky.js";
import {fieldGrowthPercent} from "../systems/FieldManager.js";
import { createNature } from "./nature.js";
import { mapGesture, pinchView, wheelZoom, TILT, NORTH } from "./map-gesture.js";
import { MAP_WIDTH, MAP_HEIGHT } from "../config.js";
import { clamp } from "../math.js";
import { buildingLOD,buildStage } from "./architecture.js";
import { makeTerrainGeometry, terrainWindow, chunksInWindow, cacheTerrainGrid, heightAt, meshHeightAt, toScene, fromScene, DEEP_SEA_RGB } from "./terrain-data.js";
import { Batch, BuildingBatch, FoliageBatch, indexType, buildRivers, buildDecorationLayers, snapshotRoads,joinedRibbon } from "./geometry.js";

import { makeStandingSampler,buildStandingWater } from "./water-geometry.js";
import { createAtlasMaterials } from "./materials.js";
import { affectedChunk,boundsForPoints,MAX_PLACEMENT_STEP } from "./placement.js";
import { placementGeometry } from "./placement-geometry.js";
import { contourSegments,contourInterval } from "./map-overlays.js";
import { createPeople } from "./people.js";

import { createReflections } from "./reflections.js";
import { createAtmosphere } from "./atmosphere.js";
import { positionShadows } from "./lighting.js";
import { frameMeter,streamSlice } from "./performance.js";
import { unproject } from "../world/grid.js";

export function createBabylonRenderer(B,canvas,terrain,world,onChange=()=>{},options={}) {
  const engine=options.engine??new B.Engine(canvas,true,{preserveDrawingBuffer:false,stencil:true,adaptToDeviceRatio:false});
  const scene=new B.Scene(engine);
  // Atlas handles all picking explicitly (including the placement tool).
  scene.skipPointerMovePicking=scene.skipPointerDownPicking=scene.skipPointerUpPicking=true;
  const meter=options.onPerformance?frameMeter(options.onPerformance):null;
  scene.clearColor=new B.Color4(...DEEP_SEA_RGB.map(x=>x/255),1);
  scene.ambientColor=new B.Color3(.12,.15,.17);
  const camera=new B.ArcRotateCamera("Atlas camera",-Math.PI/2,.10,100,new B.Vector3(0,0,0),scene);
  camera.mode=B.Camera.ORTHOGRAPHIC_CAMERA;
  camera.minZ=.02;camera.maxZ=30000;
  scene.activeCamera=camera;
  const sky=new B.HemisphericLight("Sky",new B.Vector3(0,1,0),scene);
  const sun=new B.DirectionalLight("Sun",new B.Vector3(.68,-1.0,-.55),scene);
  const {earth,props:details,ground,ocean,water,architecture}=createAtlasMaterials(B,scene,terrain);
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
    // The only moving shadow casters are the mill rotors. Reuse the map
    // until a caster, the seasonal sun angle or the camera frustum changes.
    shadows.getShadowMap().refreshRate=B.RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
    sun.autoUpdateExtends=false;sun.shadowMinZ=.5;sun.shadowMaxZ=180;
  }
  let day=world.calendar?.tick??0;
  const inhabited=new Set(),lamps=createLamplight(B,scene);
  const eye=new B.Vector3();
  const viewWorld={...world,growth:new WeakMap(),...snapshotRoads(world.roadManager)};
  const chunks=new Map(), handlers=new AbortController();
  let u=MAP_WIDTH/2,v=MAP_HEIGHT/2,halfHeight=MAP_HEIGHT*.53,bearing=-Math.PI/2;
  let flat=true,dirty=true,queued=true,disposed=false,keys=new Set();
  let last=performance.now();
  let stats={chunks:0,triangles:0,step:0};
  let windowKey="",missing=[],targetStep=null;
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
    // Keep Babylon's CPU-side geometry in upload format. Dense forests
    // can exceed 16-bit indices. Retain positions for picking and contours.
    vd.positions=new Float32Array(data.positions);
    const Index=indexType(data.positions.length/3);
    vd.indices=data.indices instanceof Index?data.indices:new Index(data.indices);
    if(data.uvs)vd.uvs=new Float32Array(data.uvs);
    else if(material===ground){
      // Use continuous coordinates across road segments and plot cells.
      vd.uvs=new Float32Array(vd.positions.length/3*2);
      for(let i=0,j=0;i<data.positions.length;i+=3){
        vd.uvs[j++]=data.positions[i]/MAP_WIDTH;
        vd.uvs[j++]=-data.positions[i+2]/MAP_HEIGHT;
      }
    }
    if(data.uvs2)vd.uvs2=new Float32Array(data.uvs2);
    if(data.colors)vd.colors=data.colors instanceof Float32Array?data.colors:new Float32Array(data.colors);
    if(data.normals)vd.normals=new Float32Array(data.normals);
    else if(material instanceof B.StandardMaterial){
      vd.normals=new Float32Array(data.positions.length);
      B.VertexData.ComputeNormals(data.positions,vd.indices,vd.normals);
    }
    vd.applyToMesh(m);
    if(material===water)m.alphaIndex=-1;
    m.material=material;m.isPickable=pickable;m.receiveShadows=material===earth||material===ground||material===details||material===foliage||material===architecture;m.freezeWorldMatrix();
    return m;
  }
  function removeMesh(m){shadows?.removeShadowCaster(m);m.dispose();}
  function disposeChunk(id,entry) {
    for(const m of [...entry.base,...entry.decor])removeMesh(m);
    reflections.invalidate();
    chunks.delete(id);refreshQueue.delete(id);
  }
  const foliage=details.clone("Deciduous leaves");
  const leavesMap=B.RawTexture.CreateRGBATexture(leafPixels(),LEAF_SIZE*2,LEAF_SIZE,scene,true,false,B.Texture.TRILINEAR_SAMPLINGMODE);
  leavesMap.hasAlpha=true;
  leavesMap.wrapU=leavesMap.wrapV=B.Texture.CLAMP_ADDRESSMODE;
  foliage.diffuseTexture=leavesMap;
  foliage.transparencyMode=B.Material.MATERIAL_ALPHATEST;
  foliage.useAlphaFromDiffuseTexture=true;
  foliage.twoSidedLighting=false;
  foliage.alphaCutOff=.46;
  const atmosphere=createAtmosphere(B,scene,{sun,sky,shadows,earth,ground,details,architecture,foliage,water,ocean});
  const reflections=createReflections(B,scene,water);
  const nature=createNature(B,scene,terrain,world,mesh);
  const reducedMotion=globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  const people=createPeople(B,scene,world,(u,v)=>meshHeightAt(sampler.ground,u,v,activeStep??.125),(u,v)=>viewWorld.nearRoad(u,v));
  const signatures=new WeakMap();let districtLines=[],districtMesh=null,districtVisible=false,districtKey="";
  let contoursVisible=false,contourMesh=null,contourKey="",navigationVisible=false,navigationRoutes=[],navigationMeshes=[],navigationKey="";
  let onPerson=()=>{};
  // This bias affects model detail only. Picking, zoom, and the construction
  // grid always use the actual camera and terrain coordinates.
  const profiles={performance:.85,balanced:1.35,high:1.85};
  let quality="balanced";
  const pixelsPerTile=()=>profiles[quality]*engine.getRenderHeight()/(2*halfHeight);
  let levels=new WeakMap(),interior=null;
  let lastScale;
  function rebuildDecoration(entry,enabled,h=cacheTerrainGrid(entry.bounds,sampler.ground)) {
    const c=entry.bounds;
    const leaves=new FoliageBatch(),structures=new BuildingBatch(),rotors=[];
    const windows=new Batch();windows.uvs=[];
    structures.lamps=windows;
    structures.interior=interior;
    structures.occupied=site=>site.npcTown||inhabited.has(site);
    entry.hearths=[];
    const meadow=new Batch();meadow.uvs=[];
    structures.hearth=(site,point,scale)=>entry.hearths.push({site,point,scale});
    const rotor=(site,centre,axis)=>{
      const data=new Batch();
      rotors.push({site,centre,axis,data});
      return data;
    };
    const scale=pixelsPerTile();
    entry.levels=new Map();
    const lod=site=>{
      const level=buildingLOD(site,scale,levels.get(site));
      levels.set(site,level);
      entry.levels.set(site,level);
      return site===interior?3:level;
    };
    reflections.invalidate();
    entry.silhouettes=c.step<=.25?[]:null;
    const {ground:roads,props}=buildDecorationLayers(terrain,c,viewWorld,h,
      {leaves,meadow,rotor,architecture:structures,lod,quality,silhouettes:entry.silhouettes});
    const next=[];
    if(windows.indices.length)next.push(mesh("lamps:"+c.key,windows,lamps,false));
    entry.meadow=null;
    if(meadow.indices.length){
      entry.meadow=mesh("meadow:"+c.key,meadow,nature.meadow,false);
      entry.meadow.isVisible=nature.enabled;
      next.push(entry.meadow);
    }
    if(roads.indices.length)next.push(mesh("ground:"+c.key,roads,ground,false));
    if(structures.indices.length){
      const buildings=mesh("buildings:"+c.key,structures,architecture,false);
      next.push(buildings);shadows?.addShadowCaster(buildings);
    }
    if(props.indices.length){
      const m=mesh("settlement:"+c.key,props,details,false);next.push(m);
      shadows?.addShadowCaster(m);
    }
    if(leaves.crowns.length){
      leaves.pack();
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
    entry.triangles=entry.baseTriangles+movingTriangles+(windows.indices.length+meadow.indices.length+roads.indices.length+props.indices.length+leaves.indices.length+structures.indices.length)/3;
  }
  function buildChunk(c,enabled){
    const wetAt=cacheTerrainGrid(c,sampler.wetAt);
    const h=cacheTerrainGrid(c,c.step<=2?(u,v)=>sampler.ground(u,v,wetAt(u,v)):baseHeight);
    const geo=makeTerrainGeometry(terrain,c,h),banks=new Batch();
    const rivers=buildRivers(terrain,c,viewWorld,h,banks);
    const shore=c.step<=.5?new Batch():null;
    const standing=buildStandingWater(c,{wetAt,ground:h},new Batch(),geo.colors,shore);
    const base=[mesh("land:"+c.key,geo,earth,true)];
    if(shore?.indices.length){
      const coast=mesh("shore:"+c.key,shore,ground,false);
      coast.hasVertexAlpha=true;base.push(coast);
    }
    if(banks.indices.length)base.push(mesh("banks:"+c.key,banks,ground,false));
    if(rivers.indices.length)base.push(mesh("rivers:"+c.key,rivers,water,false));
    if(standing.indices.length)base.push(mesh("standing:"+c.key,standing,water,false));
    const entry={hasWater:!!(rivers.indices.length||standing.indices.length),bounds:c,step:c.step,base,decor:[],baseTriangles:(geo.indices.length+(shore?.indices.length??0)+banks.indices.length+rivers.indices.length+standing.indices.length)/3};
    for(const m of base)m.setEnabled(enabled);
    rebuildDecoration(entry,enabled,h);
    return entry;
  }
  function invalidate(bounds,roadsChanged=false) {
    if(roadsChanged)Object.assign(viewWorld,snapshotRoads(world.roadManager));
    for(const [id,entry] of chunks)if(entry.step<=2&&affectedChunk(entry.bounds,bounds))refreshQueue.add(id);
    if(refreshQueue.size)queued=true;
  }
  for(const manager of [world.buildings,world.fields])
    listen(manager,"footprintchange",({detail})=>invalidate(detail));
  for(const b of world.buildings.buildings)signatures.set(b,buildingSignature(b));
  listen(world.buildings,"appearancechange",refreshSimulation);
  listen(world.buildings,"completed",({detail})=>invalidate(detail));
  listen(world.roadManager,"roadplaced",({detail:{prepared}})=>invalidate(boundsForPoints(prepared.points.map(p=>unproject(...p))),true));
  listen(world.roadManager,"roaddemolished",({detail:section})=>invalidate(boundsForPoints(section.points.map(p=>unproject(...p))),true));
  function activateTarget(){
    for(const [id,entry] of chunks){
      if(entry.step!==targetStep)disposeChunk(id,entry);
      else{
        for(const m of entry.base)m.setEnabled(true);
        for(const m of entry.decor)m.setEnabled(true);
      }
    }
    activeStep=targetStep;
    overlayDirty=true;
  }
  function updateChunks() {
    const area=terrainWindow(u,v,halfHeight*aspect(),halfHeight,targetStep);
    if(windowKey!==area.key){
      windowKey=area.key;
      targetStep=area.step;
      const want=chunksInWindow(area),ids=new Set(want.map(c=>c.key));
      // During a zoom keep just the displayed LOD and the current target.
      // Reversing direction or crossing a boundary cancels obsolete work.
      let covered=false;
      for(const [id,entry] of chunks){
        if(activeStep!==targetStep&&entry.step===activeStep){
          const c=entry.bounds;
          if(c.u0<=u&&u<=c.u1&&c.v0<=v&&v<=c.v1)covered=true;
        }else if(!ids.has(id))disposeChunk(id,entry);
      }
      // After a distant jump the previous terrain cannot cover the new
      // centre. Release it immediately and reveal new chunks progressively.
      if(!covered&&activeStep!==targetStep)activateTarget();
      const distance=c=>((c.u0+c.u1)/2-u)**2+((c.v0+c.v1)/2-v)**2;
      missing=want.filter(c=>!chunks.has(c.key)).sort((a,b)=>distance(b)-distance(a));
    }else if(!queued)return;

    // Camera coverage takes priority over edits. A Set coalesces repeated
    // changes to a single decoration batch while terrain stays intact.
    streamSlice(()=>{
      if(missing.length){
        const c=missing.pop();
        chunks.set(c.key,buildChunk(c,activeStep===targetStep));
        if(!missing.length&&activeStep!==targetStep)activateTarget();
      }else if(refreshQueue.size){
        const id=refreshQueue.values().next().value,entry=chunks.get(id);
        refreshQueue.delete(id);
        rebuildDecoration(entry,entry.step===activeStep);
      }
      return missing.length||refreshQueue.size;
    });
    queued=!!(missing.length||refreshQueue.size);
    let count=0,triangles=0;
    for(const entry of chunks.values())if(entry.step===activeStep){count++;triangles+=entry.triangles;}
    stats={chunks:count,triangles,step:activeStep};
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
      for(const pair of contourSegments(positions,indices,metres,Math.max(.016,halfHeight*.0005)))lines.push(pair.map(p=>B.Vector3.FromArray(p)));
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
  function buildingSignature(b){return [buildStage(b),b.stallCanopy,b.joins,inhabited.has(b)].join("/");}
  function refreshSimulation(){
    inhabited.clear();
    for(const v of world.population?.villages??[])
      for(const p of v.residents)if(p.home)inhabited.add(p.home);
    for(const b of world.buildings.buildings){
      const key=buildingSignature(b);
      if(signatures.get(b)!==key)invalidate(b);
      signatures.set(b,key);
    }
    for(const f of world.fields.fields){
      const growth=Math.floor(fieldGrowthPercent(f,day)/20);
      viewWorld.growth.set(f,growth);
      const progress=f.pass?Math.floor(f.pass.done/Math.max(1,Math.ceil(f.pass.total/32))):growth;
      const key=[f.stage,f.crop,f.pastureType,progress,Math.min(4,Math.ceil((f.produce??0)/3))].join("/");
      if(signatures.has(f)&&signatures.get(f)!==key)invalidate(f);
      signatures.set(f,key);
    }
  }
  function setView() {
    u=clamp(u,0,MAP_WIDTH);v=clamp(v,0,MAP_HEIGHT);
    halfHeight=limitSpan(halfHeight);
    const target=B.Vector3.FromArray(toScene(u,v,heightAt(terrain,u,v)));
    camera.setTarget(target);
    camera.alpha=flat?NORTH:bearing;
    camera.beta=flat?.015:TILT;
    camera.radius=Math.max(50,halfHeight*2.1);
    // Orthographic depth precision is uniform. A country-sized far plane
    // makes millimetre-scale trim and window panes fight at street zoom.
    camera.maxZ=camera.radius+halfHeight*4+30;
    camera.orthoLeft=-halfHeight*aspect();camera.orthoRight=halfHeight*aspect();
    camera.orthoTop=halfHeight;camera.orthoBottom=-halfHeight;
    water.setFloat("span",halfHeight);
    water.setVector3("eye",eye.set(Math.cos(camera.alpha)*Math.sin(camera.beta),Math.cos(camera.beta),Math.sin(camera.alpha)*Math.sin(camera.beta)));
    // A building can cross a detail threshold inside a single terrain LOD.
    // Reuse the budgeted edit queue and leave the ground meshes in place.
    const scale=pixelsPerTile();
    if(scale!==lastScale){
      for(const [id,entry] of chunks)for(const [site,level] of entry.levels){
        if(buildingLOD(site,scale,level)!==level){refreshQueue.add(id);queued=true;break;}
      }
      lastScale=scale;
    }
    updateChunks();
    if(districtVisible)rebuildDistricts();if(contoursVisible)rebuildContours();if(navigationVisible)rebuildNavigation();
    onChange({u,v,halfHeight,flat,bearing,...stats});
    dirty=false;
  }
  function overviewSpan(){return Math.max(MAP_HEIGHT,MAP_WIDTH/aspect())*.60;}
  function limitSpan(span){return clamp(span,.53,Math.max(MAP_HEIGHT*.8,overviewSpan()));}
  function zoom(factor){halfHeight=limitSpan(halfHeight*factor);dirty=true;}
  function turn(direction=1){
    bearing=((flat?NORTH:bearing)+direction*Math.PI/4)%(Math.PI*2);
    flat=false;dirty=true;
  }
  function pan(dx,dy,span=halfHeight) {
    const scale=2*span/Math.max(1,canvas.clientHeight),alpha=flat?NORTH:bearing;
    // Right is (-sin alpha, cos alpha) in world X/Z. Screen-up
    // faces the camera target; correct the shortened ground-plane axis.
    const k=flat?1:Math.cos(TILT);
    u+=(-dx*-Math.sin(alpha) - dy*Math.cos(alpha)/k)*scale;
    v-=(-dx*Math.cos(alpha) - dy*Math.sin(alpha)/k)*scale;
    dirty=true;
  }
  function jump(nextU,nextV,span=9,top=false) {
    u=nextU;v=nextV;halfHeight=span;flat=top;bearing=top?-Math.PI/2:-Math.PI/4;dirty=true;
  }
  function fit() { jump(MAP_WIDTH/2,MAP_HEIGHT/2,overviewSpan(),true); }
  function pick(event) {
    const rect=canvas.getBoundingClientRect(),x=(event.clientX-rect.left)*engine.getRenderWidth()/rect.width,y=(event.clientY-rect.top)*engine.getRenderHeight()/rect.height;
    const hit=scene.pick(x,y,m=>m.name.startsWith("land:")&&m.isEnabled(),false,camera);
    return hit?.hit?fromScene(hit.pickedPoint.x,hit.pickedPoint.z):null;
  }
  const gesture=mapGesture();
  function pinch(before,after){
    halfHeight=pinchView(before,after,canvas.getBoundingClientRect(),halfHeight,limitSpan,pan);
  }
  listen(canvas,"pointerdown",e=>{
    if(!gesture.start(e))return;
    canvas.focus();
    canvas.setPointerCapture(e.pointerId);
    if(e.pointerType==="touch")pointer=null;
  });
  listen(canvas,"pointermove",e=>{
    if(gesture.active){gesture.move(e,pan,pinch);return;}
    if(!e.isPrimary||e.pointerType==="touch")return;
    pointer={clientX:e.clientX,clientY:e.clientY};
    if(placementActive)onHover(pick(pointer));
  });
  listen(canvas,"pointerup",e=>{
    const clicked=gesture.end(e);
    if(clicked===null)return;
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
  function cancelPointer(e){
    if(gesture.cancel(e)){pointer=null;onHover(null);}
  }
  listen(canvas,"pointercancel",cancelPointer);
  listen(canvas,"lostpointercapture",cancelPointer);
  listen(canvas,"pointerleave",()=>{pointer=null;onHover(null);});
  listen(canvas,"wheel",e=>{
    e.preventDefault();
    halfHeight=wheelZoom(e,canvas.getBoundingClientRect(),halfHeight,limitSpan,pan);
    dirty=true;
  },{passive:false});
  listen(canvas,"keydown",e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
    if(onKey(e)){e.preventDefault();return;}
    const key=e.key.toLowerCase();
    if(["w","a","s","d","arrowup","arrowdown","arrowleft","arrowright","r","+","=","-","q","e"].includes(key)){
      e.preventDefault();keys.add(key);
      if(key==="r")fit();
      if(key==="+"||key==="=")zoom(.75);
      if(key==="-")zoom(1/.75);
      if((key==="q"||key==="e")&&!e.repeat)turn(key==="q"?-1:1);
    }
  });
  listen(window,"keyup",e=>keys.delete(e.key.toLowerCase()));
  listen(canvas,"blur",()=>keys.clear());
  listen(window,"blur",()=>keys.clear());
  listen(window,"resize",()=>{engine.resize();dirty=true;});
  function renderFrame(){
    if(disposed)return;
    const now=performance.now(),dt=Math.min(.05,(now-last)/1000);last=now;
    const dx=(keys.has("a")||keys.has("arrowleft")?1:0)-(keys.has("d")||keys.has("arrowright")?1:0);
    const dy=(keys.has("w")||keys.has("arrowup")?1:0)-(keys.has("s")||keys.has("arrowdown")?1:0);
    if(dx||dy)pan(dx*dt*canvas.clientHeight*.7,dy*dt*canvas.clientHeight*.7);
    let shadowsDirty=dirty||queued||atmosphere.sunMoved;
    const moved=dirty,renderNeeded=shadowsDirty||overlayDirty||atmosphere.changed||halfHeight<=100;
    if(dirty)setView();
    else if(queued){const oldStep=activeStep;updateChunks();if(districtVisible&&oldStep!==activeStep)rebuildDistricts();if(contoursVisible)rebuildContours();if(navigationVisible&&oldStep!==activeStep)rebuildNavigation();onChange({u,v,halfHeight,flat,bearing,...stats});}
    if(moved&&pointer&&!gesture.active&&placementActive)onHover(pick(pointer));
    renderOverlay();
    if(renderNeeded){
      if(moved||atmosphere.sunMoved)positionShadows(B,sun,shadows,camera.target,halfHeight,aspect());
      reflections.draw(chunks,camera.target,halfHeight,flat,queued);
      atmosphere.draw(camera,halfHeight,flat,dt,reducedMotion?.matches);
      lamps.setFloat("amount",atmosphere.state.lamps);
      nature.draw(atmosphere,chunks,u,v,halfHeight,aspect(),reducedMotion?.matches);
      options.ambience?.update(u,v,halfHeight,atmosphere.state);
      if(!reducedMotion?.matches)for(const entry of chunks.values()){
        for(const rotor of entry.rotors){
          const {wheel,site,axis}=rotor,days=site.activeDays??0;
          if(rotor.lastDays===days)continue;
          rotor.lastDays=days;shadowsDirty=true;
          const rate=site.type==="windmill"?1.6:-2.2;
          B.Quaternion.RotationAxisToRef(axis,(days*rate)%(2*Math.PI),wheel.rotationQuaternion);
        }
      }
      if(shadowsDirty)shadows?.getShadowMap()?.resetRefreshCounter();
      scene.render();
    }
    if(meter){
      const end=performance.now();
      meter(end,renderNeeded,end-now,missing.length+refreshQueue.size);
    }
  }
  if(options.autoRender!==false)engine.runRenderLoop(renderFrame);
  return {
    renderFrame,
    jump,fit,refreshSimulation,
    setInterior(site){
      if(interior===site)return;
      if(interior)invalidate(interior);
      interior=site;
      if(site)invalidate(site);
    },
    getView:()=>({u,v,halfHeight,flat,bearing}),
    restoreView(view){jump(view.u,view.v,view.halfHeight,Boolean(view.flat));bearing=view.bearing;},
    setDistricts(lines){districtLines=lines;rebuildDistricts();dirty=true;},
    showDistricts(value){districtVisible=value;rebuildDistricts();dirty=true;},
    setDetail(value){
      if(!Object.hasOwn(profiles,value)||value===quality)return;
      quality=value;
      // A manual preset change starts from the new nominal levels.
      levels=new WeakMap();
      if(shadows)shadows.filteringQuality=value==="high"?B.ShadowGenerator.QUALITY_MEDIUM:B.ShadowGenerator.QUALITY_LOW;
      for(const [id,entry] of chunks)if(entry.step<=2)refreshQueue.add(id);
      dirty=true;queued=true;
    },
    showNature(value){
      nature.enabled=value;
      for(const entry of chunks.values())if(entry.meadow)entry.meadow.isVisible=value;
      overlayDirty=true;
    },
    showContours(value){contoursVisible=value;rebuildContours();dirty=true;},
    setNavigation(routes){navigationRoutes=routes;rebuildNavigation();dirty=true;},
    showNavigation(value){navigationVisible=value;rebuildNavigation();dirty=true;},
    updatePeople(tick){day=tick;people.update(tick,{u,v,halfHeight});},
    onPerson(fn){onPerson=fn;},
    setEnvironment(calendar,local,light="daylight",moving){
      return atmosphere.update(calendar,local,light==="auto"&&reducedMotion?.matches?"day":light,moving);
    },
    zoom,turn,
    setFlat(value){flat=value;dirty=true;},
    north(){bearing=NORTH;dirty=true;},
    onPick(fn){onPick=fn;},
    onHover(fn){onHover=fn;},
    onKey(fn){onKey=fn;},
    setPreview(data){preview=data;overlayDirty=true;},
    setPlacementActive(value){placementActive=value;},
    focusPlacement(){if(halfHeight>6){halfHeight=4.5;dirty=true;}},
    dispose(){
      disposed=true;handlers.abort();options.ambience?.dispose();engine.stopRenderLoop();scene.dispose();engine.dispose();
      chunks.clear();refreshQueue.clear();missing.length=0;
    },
  };
}
