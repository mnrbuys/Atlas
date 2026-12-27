import { MAP_WIDTH, MAP_HEIGHT, TERRAIN_WIDTH, TERRAIN_HEIGHT } from "../config.js";
import { clamp } from "../math.js";
import { makeAtlasPixels, makeTerrainGeometry, visibleTerrainChunks, heightAt, toScene, fromScene } from "./terrain-data.js";
import { buildRivers, buildDetails, snapshotRoads } from "./geometry.js";

export function createBabylonRenderer(B,canvas,terrain,world,onChange=()=>{},options={}) {
  const engine=options.engine??new B.Engine(canvas,true,{preserveDrawingBuffer:false,stencil:true,adaptToDeviceRatio:false});
  const scene=new B.Scene(engine);
  scene.clearColor=new B.Color4(.40,.57,.60,1);
  scene.ambientColor=new B.Color3(.22,.24,.24);
  const camera=new B.ArcRotateCamera("Atlas camera",-Math.PI/2,.10,100,new B.Vector3(0,0,0),scene);
  camera.mode=B.Camera.ORTHOGRAPHIC_CAMERA;
  camera.minZ=.02;camera.maxZ=30000;
  scene.activeCamera=camera;
  const sky=new B.HemisphericLight("Sky",new B.Vector3(0,1,0),scene);
  sky.intensity=.78;sky.groundColor=new B.Color3(.40,.45,.43);
  const sun=new B.DirectionalLight("Sun",new B.Vector3(.65,-.95,.45),scene);
  sun.intensity=.9;
  const texture=B.RawTexture.CreateRGBATexture(makeAtlasPixels(terrain),TERRAIN_WIDTH,TERRAIN_HEIGHT,scene,false,false,B.Texture.BILINEAR_SAMPLINGMODE);
  texture.wrapU=texture.wrapV=B.Texture.CLAMP_ADDRESSMODE;
  const earth=new B.StandardMaterial("Atlas terrain",scene);
  earth.diffuseTexture=texture;
  earth.specularColor=new B.Color3(.015,.015,.015);
  earth.backFaceCulling=false;
  const details=new B.StandardMaterial("Settlement geometry",scene);
  details.diffuseColor=new B.Color3(1,1,1);
  details.specularColor=new B.Color3(.02,.02,.02);
  details.backFaceCulling=false;
  const water=new B.StandardMaterial("River ribbons",scene);
  water.diffuseColor=new B.Color3(1,1,1);
  water.specularColor=new B.Color3(.24,.29,.28);
  water.backFaceCulling=false;

  const roadData=snapshotRoads(world.roadManager);
  const viewWorld={...world,...roadData};
  const chunks=new Map(), handlers=new AbortController();
  let u=MAP_WIDTH/2,v=MAP_HEIGHT/2,halfHeight=MAP_HEIGHT*.53,bearing=-Math.PI/2;
  let flat=true,dirty=true,queued=true,drag=null,disposed=false,keys=new Set();
  let last=performance.now();
  let stats={chunks:0,triangles:0,step:0};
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
    m.material=material;m.isPickable=pickable;m.freezeWorldMatrix();
    return m;
  }
  function updateChunks() {
    const want=visibleTerrainChunks(u,v,halfHeight*aspect(),halfHeight);
    const ids=new Set(want.map(c=>c.key));
    for(const [id,entry] of chunks) if(!ids.has(id)) {
      for(const m of entry.meshes) m.dispose();chunks.delete(id);
    }
    // Build the closest chunks first. Limit creation per animation frame to
    // avoid one large synchronous GPU upload when zooming or jumping.
    const missing=want.filter(c=>!chunks.has(c.key))
      .sort((a,b)=>Math.hypot((a.u0+a.u1)/2-u,(a.v0+a.v1)/2-v)-Math.hypot((b.u0+b.u1)/2-u,(b.v0+b.v1)/2-v));
    for(const c of missing.slice(0,5)) {
      const geo=makeTerrainGeometry(terrain,c), rivers=buildRivers(terrain,c), props=buildDetails(terrain,c,viewWorld);
      const meshes=[mesh("land:"+c.key,geo,earth,true)];
      if(rivers.indices.length) meshes.push(mesh("rivers:"+c.key,rivers,water,false));
      if(props.indices.length) meshes.push(mesh("settlement:"+c.key,props,details,false));
      chunks.set(c.key,{meshes,triangles:(geo.indices.length+rivers.indices.length+props.indices.length)/3});
    }
    queued=missing.length>5;
    stats={chunks:chunks.size,triangles:[...chunks.values()].reduce((n,x)=>n+x.triangles,0),step:want[0]?.step??0};
  }
  function setView() {
    u=clamp(u,0,MAP_WIDTH);v=clamp(v,0,MAP_HEIGHT);
    halfHeight=clamp(halfHeight,.9,Math.max(MAP_HEIGHT,MAP_WIDTH)*.8);
    camera.setTarget(B.Vector3.FromArray(toScene(u,v,heightAt(terrain,u,v))));
    camera.alpha=flat?-Math.PI/2:bearing;
    camera.beta=flat?.015:.77;
    camera.radius=Math.max(50,halfHeight*2.1);
    camera.orthoLeft=-halfHeight*aspect();camera.orthoRight=halfHeight*aspect();
    camera.orthoTop=halfHeight;camera.orthoBottom=-halfHeight;
    updateChunks();
    onChange({u,v,halfHeight,flat,...stats});
    dirty=false;
  }
  function pan(dx,dy) {
    const scale=2*halfHeight/Math.max(1,canvas.clientHeight),alpha=flat?-Math.PI/2:bearing;
    // Right is (-sin alpha, cos alpha) in world X/Z. Screen-up
    // faces the camera target; correct the shortened ground-plane axis.
    const k=flat?1:Math.cos(.77);
    u+=(-dx*-Math.sin(alpha) - dy*Math.cos(alpha)/k)*scale;
    v-=(-dx*Math.cos(alpha) - dy*Math.sin(alpha)/k)*scale;
    dirty=true;
  }
  function jump(nextU,nextV,span=9,top=false) {
    u=nextU;v=nextV;halfHeight=span;flat=top;bearing=top?-Math.PI/2:-Math.PI/4;dirty=true;
  }
  function fit() { jump(MAP_WIDTH/2,MAP_HEIGHT/2,Math.max(MAP_HEIGHT/2,MAP_WIDTH/(2*aspect()))*1.06,true); }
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
  function renderFrame(){
    if(disposed)return;
    const now=performance.now(),dt=Math.min(.05,(now-last)/1000);last=now;
    const dx=(keys.has("a")||keys.has("arrowleft")?1:0)-(keys.has("d")||keys.has("arrowright")?1:0);
    const dy=(keys.has("w")||keys.has("arrowup")?1:0)-(keys.has("s")||keys.has("arrowdown")?1:0);
    if(dx||dy)pan(dx*dt*canvas.clientHeight*.7,dy*dt*canvas.clientHeight*.7);
    if(dirty)setView();
    else if(queued){updateChunks();onChange({u,v,halfHeight,flat,...stats});}
    scene.render();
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
