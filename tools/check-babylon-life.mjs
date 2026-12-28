// Run against the same server and pinned engine as check-babylon-crowd.
import {createRequire} from "node:module";
import assert from "node:assert/strict";
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||"playwright");
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,
  args:process.env.ATLAS_SOFTWARE_WEBGL==="1"?["--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"]:[]});
try{
  const page=await browser.newPage({viewport:{width:1220,height:820}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto((process.env.ATLAS_URL||"http://127.0.0.1:8134")+"/package.json");
  await page.setContent('<style>body{margin:0}</style><canvas width="1220" height="820"></canvas>');
  await page.addScriptTag({path:process.env.BABYLON_TEST_LIBRARY});
  page.on("console",msg=>{if(msg.type()==="error")errors.push(msg.text());});
  const result=await page.evaluate(async()=>{
    const {createPeople}=await import("/src/babylon/people.js");
    const {project}=await import("/src/world/grid.js");
    const {MAP_WIDTH,MAP_HEIGHT}=await import("/src/config.js");
    const {Batch,buildDecorationLayers}=await import("/src/babylon/geometry.js");
    const {buildingFootprint}=await import("/src/systems/BuildingManager.js");
    const {createBuildingMaterial}=await import("/src/babylon/materials.js");
    const B=window.BABYLON,engine=new B.Engine(document.querySelector("canvas"),true,{preserveDrawingBuffer:true});
    const scene=new B.Scene(engine),camera=new B.FreeCamera("camera",new B.Vector3(.36,2,-2),scene);
    camera.setTarget(B.Vector3.Zero());camera.mode=B.Camera.ORTHOGRAPHIC_CAMERA;
    camera.orthoTop=.76;camera.orthoBottom=-.76;camera.orthoLeft=-1.13;camera.orthoRight=1.13;
    new B.HemisphericLight("sky",new B.Vector3(-.5,1,-.5),scene);
    const u=MAP_WIDTH/2,v=MAP_HEIGHT/2,view={u,v,halfHeight:.76};
    const sites=["fishery","blacksmith","logging-camp","hovel-2x2"].map((type,i)=>({
      type,id:44+i,...buildingFootprint(type,u-1+i*.56,v-.66,0),activeDays:1,progress:1
    }));
    const residents=sites.slice(0,3).map((work,i)=>({work,id:i+1,age:25}));
    const field=(x,type)=>({u0:u+x,v0:v+.25,u1:u+x+.625,v1:v+.875,id:4,
      pastureType:type,herd:type?[{born:-900},{born:0},{born:-600}]:[],stage:"Ripe",crop:"wheat"});
    const fields=[field(-1,"cow-pasture"),field(-.31,null),field(.38,"sheep-pasture")];
    residents.push({id:4,age:6,home:sites[3]});
    for(const [i,action] of ["Plowing","Sowing","Harvesting","Carrying Logs"].entries()){
      const position=i===3?project(u-.33,v+.09):project(u-.24+i*.21,v+.42);
      residents.push({id:5+i,age:29,farmTask:{position,action,haul:i===3,load:3,item:"Logs"}});
    }
    const village={u,v,residents,sites,yard:()=>[]};
    const world={population:{villages:[village]},fields:{fields,fieldAt:()=>true},
      buildings:{buildings:sites,buildingAt:()=>true},roadSegments:[],nearRoad:()=>false};
    const people=createPeople(B,scene,world,()=>0),architecture=new Batch();
    architecture.uvs=[];
    const empty=[];
    const {ground,props}=buildDecorationLayers({biome:empty,land:empty},
      {u0:u-1.2,v0:v-1.2,u1:u+1.2,v1:v+1.2,step:.125},world,()=>0,{architecture,lod:()=>3});
    ground.box(u,v,-.025,4,4,.025,[125,148,82]);
    ground.box(u-.75,v-.85,.001,.68,.68,.003,[50,112,132]);
    ground.box(u,v+.09,.001,4,.13,.004,[177,149,111]);
    for(const batch of [ground,props,architecture]){
      const mesh=new B.Mesh("Landscape",scene),data=new B.VertexData();
      Object.assign(data,batch);data.normals=[];
      B.VertexData.ComputeNormals(data.positions,data.indices,data.normals);data.applyToMesh(mesh);
      mesh.material=batch===architecture?createBuildingMaterial(B,scene):new B.StandardMaterial("land",scene);
      mesh.material.backFaceCulling=false;mesh.material.specularColor=B.Color3.Black();
    }
    people.update(1,view);for(const b of sites)b.activeDays+=.5;people.update(1.5,view);
    await scene.whenReadyAsync();scene.render();
    const enabled=name=>scene.transformNodes.some(n=>n.name===name&&n.isEnabled());
    // Smoke now belongs to the shared renderer pass tested by check-babylon-streaming.
    const running=["Gear fishery","Gear logging-camp","seedbag grip","hoe grip","sickle grip",
      "Gear Cart","Gear Play","hammer grip","Grazing cow","Grazing sheep"].filter(enabled);
    window.stopWork=()=>{
      for(const b of sites)b.productionPaused=true;
      people.update(2,view);
      const stopped=!enabled("Gear fishery")&&!enabled("Gear logging-camp")&&!enabled("hammer grip");
      village.residents=[];world.fields.fields=[];people.update(3,view);
      if(scene.transformNodes.length)throw Error("Orphaned settlement nodes");
      for(const type of ["school","timber-church","market-stall","tavern"]){
        const stop={type,...buildingFootprint(type,u,v,0),workRate:1};
        const pupil=type==="school";
        const visitor={id:99,age:pupil?9:38,school:pupil?stop:null};
        village.sites=[stop];village.residents=[visitor];people.update(4,view);
        const actor=scene.getTransformNodeByName("Resident 99");
        if(!actor?.isEnabled()||enabled("Gear Play"))throw Error("Missing visitor at "+type);
        village.residents=[];people.update(4,view);
      }
      return {stopped,remaining:scene.transformNodes.length};
    };
    return running;
  });
  if(process.env.ATLAS_SCREENSHOTS)await page.screenshot({path:process.env.ATLAS_SCREENSHOTS+"/life.png"});
  assert.equal(result.length,10,result.join(", "));
  assert.deepEqual(await page.evaluate(()=>window.stopWork()),{stopped:true,remaining:0});
  assert.deepEqual(errors,[]);
  console.log("Trade, farm, cart, herd, play, school, gathering and cleanup checks passed.");
}finally{await browser.close();}
