// Isolate resident rendering from terrain, simulation and route generation.
// Serve the repository over HTTP and set BABYLON_TEST_LIBRARY to the pinned JS.
import {createRequire} from "node:module";
import assert from "node:assert/strict";
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||"playwright");
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,
  args:process.env.ATLAS_SOFTWARE_WEBGL==="1"?["--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"]:[]});
try{
  const page=await browser.newPage({viewport:{width:800,height:500}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto((process.env.ATLAS_URL||"http://127.0.0.1:8134")+"/package.json");
  await page.setContent('<style>body{margin:0}</style><canvas width="800" height="500"></canvas>');
  await page.addScriptTag({path:process.env.BABYLON_TEST_LIBRARY});
  const results=await page.evaluate(async()=>{
    const {createPeople}=await import("/src/babylon/people.js");
    const {project}=await import("/src/world/grid.js");
    const {MAP_WIDTH,MAP_HEIGHT}=await import("/src/config.js");
    const B=window.BABYLON,engine=new B.Engine(document.querySelector("canvas"),true);
    const scene=new B.Scene(engine),camera=new B.FreeCamera("camera",new B.Vector3(0,2,-3),scene);
    camera.setTarget(B.Vector3.Zero());camera.mode=B.Camera.ORTHOGRAPHIC_CAMERA;
    camera.orthoTop=.8;camera.orthoBottom=-.8;camera.orthoLeft=-1.28;camera.orthoRight=1.28;
    new B.HemisphericLight("sky",new B.Vector3(0,1,-1),scene);
    const u=MAP_WIDTH/2,v=MAP_HEIGHT/2,view={u,v,halfHeight:.8};
    const village={u,v,residents:[]},world={population:{villages:[village]}};
    const people=createPeople(B,scene,world,()=>0),stats=new B.SceneInstrumentation(scene);
    const result=[];
    for(const count of [8,100,400]){
      village.residents=Array.from({length:count},(_,id)=>({id,age:id%5?25:8,
        buildTask:{position:project(u+(id%20-9.5)*.115,v+(Math.floor(id/20)-9.5)*.119)}}));
      const start=performance.now();people.update(0,view);
      const setupMs=performance.now()-start;
      await scene.whenReadyAsync();
      const frames=[];
      for(let i=0;i<18;i++){
        await new Promise(requestAnimationFrame);
        const t=performance.now();people.update(i/90,view);scene.render();
        if(i>=3)frames.push(performance.now()-t);
      }
      const body=scene.meshes.find(m=>m.metadata?.person===village.residents[1]&&m.name==="person:body");
      const screen=B.Vector3.Project(body.getAbsolutePosition(),B.Matrix.Identity(),scene.getTransformMatrix(),camera.viewport.toGlobal(800,500));
      const picked=scene.pick(screen.x,screen.y,m=>!!m.metadata?.person&&m.isEnabled());
      result.push({count,setupMs,medianSubmitMs:frames.sort((a,b)=>a-b)[7],draws:stats.drawCallsCounter.current,
        picked:picked.hit&&picked.pickedMesh.metadata.person===village.residents[1]});
    }
    village.residents=[];people.update(1,view);
    return {result,remaining:scene.meshes.filter(m=>m.metadata?.person).length};
  });
  console.table(results.result);assert.deepEqual(errors,[]);assert.equal(results.remaining,0);
  if(process.env.ATLAS_SCREENSHOTS)await page.screenshot({path:process.env.ATLAS_SCREENSHOTS+"/crowd.png"});
  const last=results.result.at(-1);
  assert.ok(last.draws>0&&last.draws<=12);assert.ok(results.result.every(row=>row.picked));
}finally{await browser.close();}
