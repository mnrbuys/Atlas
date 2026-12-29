import {BUILDINGS,buildingFootprint,entranceEdge} from "../systems/BuildingManager.js";
import {MAP_WIDTH,MAP_HEIGHT} from "../config.js";
import {Batch} from "./geometry.js";
import {buildArchitecture,buildingLOD,hasInterior,milestones} from "./architecture.js";
import {createBuildingMaterial} from "./materials.js";
import {DETAIL_SIZE,makeDetailPixels} from "./terrain-data.js";

const get=id=>document.getElementById(id);
const building=get("building"),phase=get("phase"),detail=get("detail"),hint=get("hint");
const canvas=document.querySelector("canvas");
for(const def of Object.values(BUILDINGS))building.add(new Option(def.name,def.id));
building.value=Object.hasOwn(BUILDINGS,location.hash.slice(1))?location.hash.slice(1):"stone-church";

function start(B){
  const engine=new B.Engine(canvas,true),scene=new B.Scene(engine);
  const camera=new B.ArcRotateCamera("Catalogue",-.99,1.035,3,B.Vector3.Zero(),scene);
  camera.minZ=.01;camera.maxZ=100;
  camera.lowerBetaLimit=.08;camera.upperBetaLimit=1.48;
  camera.wheelDeltaPercentage=.095;camera.pinchDeltaPercentage=.008;
  camera.panningSensibility=0;camera.attachControl(canvas,false);
  const sky=new B.HemisphericLight("Sky",new B.Vector3(0,1,0),scene);
  sky.intensity=.76;sky.diffuse=new B.Color3(.86,.94,1);sky.groundColor=new B.Color3(.39,.44,.39);
  const sun=new B.DirectionalLight("Sun",new B.Vector3(.68,-1,-.55),scene);
  sun.position=sun.direction.normalizeToNew().scale(-5);
  sun.shadowMinZ=1;sun.shadowMaxZ=10;sun.intensity=.88;sun.diffuse=new B.Color3(1,.96,.87);
  const shadow=new B.ShadowGenerator(1536,sun);
  shadow.usePercentageCloserFiltering=true;shadow.bias=.00016;shadow.normalBias=.00055;shadow.darkness=.21;
  const base=B.MeshBuilder.CreateGround("Meadow",{width:150,height:150},scene);
  base.material=new B.StandardMaterial("Grass",scene);
  base.material.diffuseColor=new B.Color3(.56,.67,.367);
  base.material.specularColor=B.Color3.Black();
  const grass=makeDetailPixels();
  for(let i=0;i<grass.length;i+=4){
    grass[i+1]=grass[i+2]=grass[i];grass[i+3]=255;
  }
  const texture=B.RawTexture.CreateRGBATexture(grass,DETAIL_SIZE,DETAIL_SIZE,scene,true,false,B.Texture.TRILINEAR_SAMPLINGMODE);
  texture.uScale=texture.vScale=300;base.material.diffuseTexture=texture;base.receiveShadows=true;
  scene.clearColor=new B.Color4(.36,.44,.29,1);
  const material=createBuildingMaterial(B,scene);
  const button=get("inside");
  let model,site,level,size,shortSide;
  let inside=new URLSearchParams(location.search).get("inside")==="1";
  function controls(){
    const available=hasInterior(building.value);
    if(!available||phase.value!=="100")inside=false;
    button.disabled=!available||phase.value!=="100";
    button.setAttribute("aria-pressed",String(inside));
    button.textContent=inside?"Replace roof":"Look inside";
    detail.disabled=inside;
    level=null;
  }
  function frame(){
    const focus=inside?(site.type==="windmill"?.34:.115):site.type.endsWith("church")?.42:.285;
    camera.setTarget(new B.Vector3(0,shortSide*focus,0));
    camera.alpha=!inside&&(site.type==="windmill"||site.type==="fishery")?.98:-.99;
    camera.beta=inside?.56:1.035;
    const distance=inside?1.79:site.type==="windmill"?2.62:2.26;
    camera.radius=size*distance*Math.max(1,canvas.clientHeight/canvas.clientWidth);
    const url=new URL(location.href);
    if(inside)url.searchParams.set("inside","1");
    else url.searchParams.delete("inside");
    url.hash=site.type;
    history.replaceState(null,"",url);
  }
  button.onclick=()=>{
    inside=!inside;
    controls();
    frame();
  };
  function select(){
    const type=building.value;
    const last=Number(phase.value||100);
    const stages=hasInterior(type)?milestones.map((label,i)=>[[5,23,42,59,74,91][i],label]):
      [[5,"Setting out"],[42,"Structure"],[74,"Finishing"]];
    stages.push([100,"Complete"]);
    phase.replaceChildren(...stages.map(([n,label])=>new Option(label,n)));
    phase.value=String(stages.filter(([n])=>n<=last).at(-1)[0]);
    controls();
    const rotation=(6-entranceEdge({type,rotation:0,...buildingFootprint(type,0,0,0)}))%4;
    const {u1:w,v1:d}=buildingFootprint(type,0,0,rotation);
    size=Math.max(w,d);shortSide=Math.min(w,d);
    site={type,id:17,rotation,...buildingFootprint(type,(MAP_WIDTH-w)/2,(MAP_HEIGHT-d)/2,rotation)};
    camera.lowerRadiusLimit=size*.83;camera.upperRadiusLimit=size*100;
    sun.shadowFrustumSize=size*2.5;
    frame();
    level=null;
  }
  function renderModel(next){
    if(model){shadow.removeShadowCaster(model);model.dispose();}
    const data=new Batch();data.uvs=[];
    const completion=Number(phase.value);
    const modelSite={...site,completion,construction:completion<100?{}:null};
    if(inside)data.interior=modelSite;
    buildArchitecture(data,modelSite,()=>0,.125,null,next);
    const vd=new B.VertexData();
    vd.positions=data.positions;vd.indices=data.indices;vd.colors=data.colors;vd.uvs=data.uvs;vd.normals=[];
    B.VertexData.ComputeNormals(vd.positions,vd.indices,vd.normals);
    model=new B.Mesh("Catalogue model",scene);vd.applyToMesh(model);
    model.material=material;model.receiveShadows=true;shadow.addShadowCaster(model);
    level=next;
    hint.textContent=(inside?"Interior · ":!hasInterior(site.type)?"Open site · ":"")+(site.type==="windmill"?"Later medieval post mill · ":"")+"Drag to rotate · Scroll or pinch to zoom";
  }
  building.onchange=select;
  phase.onchange=()=>{const wasInside=inside;controls();if(wasInside)frame();};
  for(const [id,delta] of [["previous",-1],["next",1]])get(id).onclick=()=>{
    building.selectedIndex=(building.selectedIndex+delta+building.length)%building.length;select();
  };
  window.addEventListener("resize",()=>{engine.resize();select();});
  select();
  engine.runRenderLoop(()=>{
    const scale=engine.getRenderHeight()/(2*camera.radius*Math.tan(camera.fov/2));
    const target=inside?3:detail.value==="-1"?buildingLOD(site,scale):Number(detail.value);
    if(level!==target)renderModel(target);
    scene.render();
  });
}
window.addEventListener("DOMContentLoaded",()=>{
  if(window.BABYLON?.Engine.isSupported())start(window.BABYLON);
  else hint.textContent="WebGL and the Babylon.js engine are required to view the models.";
});
