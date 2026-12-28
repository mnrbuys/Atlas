// Optional visual smoke test. Start a static HTTP server at the repo root,
// then run with Playwright installed in the development environment.
// PLAYWRIGHT_MODULE and CHROME_PATH can point to an existing cloud browser.
import {createRequire} from "node:module";
import {mkdir} from "node:fs/promises";
import assert from "node:assert/strict";
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const output=process.env.ATLAS_SCREENSHOTS||"/tmp/atlas-visual";
await mkdir(output,{recursive:true});
const browser=await chromium.launch({
  executablePath:process.env.CHROME_PATH||undefined,
  args:process.env.ATLAS_SOFTWARE_WEBGL==="1"?["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"]:[]
});
try{
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  page.on("console",message=>{if(message.type()==="error")errors.push(message.text());});
  if(process.env.BABYLON_TEST_LIBRARY)await page.route(
    "https://cdn.babylonjs.com/v9.40.0/babylon.js",
    route=>route.fulfill({path:process.env.BABYLON_TEST_LIBRARY,contentType:"application/javascript"}));
  // Test-only references in this browser context, never in the shipped game.
  await page.route("**/src/babylon/main.js*",async route=>{
    const response=await route.fetch();
    const body=(await response.text()).replace("if(sandbox){",
      "if(sandbox){window.fixture={renderer,calendar,world};");
    await route.fulfill({response,body});
  });
  await page.goto((process.env.ATLAS_URL||"http://localhost:8134")+"/babylon.html?sandbox=1");
  await page.waitForFunction(()=>window.fixture&&document.querySelector("#view-stat").textContent.endsWith("0.25 tile sampling"),null,{timeout:180000});
  await page.locator("#rotate").click();
  await page.waitForTimeout(2400);
  const foliage=[];
  await page.locator("#light-settings summary").click();
  for(const [month,light,weather] of [[4,"morning","shower"],[7,"daylight","clear"],[10,"evening","clear"],[1,"night","snow"]]){
    await page.selectOption("#preview-month",String(month));
    await page.selectOption("#sunlight",light);
    await page.selectOption("#preview-sky",weather);
    await page.waitForFunction(rain=>Boolean(BABYLON.EngineStore.LastCreatedScene.getMeshByName("Local precipitation")?.isEnabled())===rain,weather!=="clear");
    foliage.push(await page.evaluate(()=>{
      const scene=BABYLON.EngineStore.LastCreatedScene;
      return scene.getMaterialByName("Deciduous leaves").diffuseColor.asArray();
    }));
    await page.waitForTimeout(500);
    await page.screenshot({path:output+"/month-"+month+".png"});
    console.log("Captured month",month);
  }
  assert.equal(new Set(foliage.map(c=>c.join(","))).size,4);
  const initialTick=await page.evaluate(()=>window.fixture.calendar.tick);
  for(const [mode,season] of [["dawn","4"],["daylight","7"],["dusk","10"],["night","10"],["night","1"],["daylight","1"]]){
    await page.selectOption("#scene-season",season);
    await page.selectOption("#sunlight",mode);
    await page.evaluate(()=>window.fixture.renderer.renderFrame());
    const state=await page.evaluate(()=>{
      const scene=BABYLON.EngineStore.LastCreatedScene;
      return {tick:window.fixture.calendar.tick,sun:scene.getLightByName("Sun").direction.x,
        lamps:scene.meshes.filter(m=>m.name.startsWith("lamps:")&&m.isEnabled()).length};
    });
    assert.equal(state.tick,initialTick);
    if(mode==="dawn")assert.ok(state.sun<0);
    if(mode==="dusk")assert.ok(state.sun>0);
    if(mode==="night")assert.ok(state.lamps>0);
    await page.screenshot({path:output+"/"+mode+"-"+season+".png"});
    console.log("Captured",mode,season,state);
  }
  const result=await page.evaluate(async()=>{
    const {renderer,world}=window.fixture,scene=BABYLON.EngineStore.LastCreatedScene;
    const {u,v}=renderer.getView();
    const {advanceProduction}=await import("/src/systems/production.js");
    const {BUILDINGS}=await import("/src/systems/BuildingManager.js");
    const mills=["windmill","water-mill"].map((type,i)=>({
      type,id:9900+i,u0:u+i,v0:v,u1:u+i+.5,v1:v+.5,rotation:0,completion:100,
      activeDays:0,workRate:1,progress:0,inventory:{input:{"Wheat Grain":2},output:{}}
    }));
    const run=site=>advanceProduction(site,BUILDINGS[site.type].recipe,BUILDINGS[site.type].capacity,1);
    world.buildings.buildings.push(...mills);
    world.buildings.dispatchEvent(new Event("appearancechange"));
    for(let k=0;k<12;k++)renderer.renderFrame();
    const wheels=mills.map(m=>scene.getMeshByName("rotor:"+m.id));
    const angles=()=>wheels.map(w=>w.rotationQuaternion.asArray());
    const initial=angles();
    run(mills[0]);renderer.renderFrame();const first=angles();
    run(mills[1]);renderer.renderFrame();const second=angles();
    for(const mill of mills){mill.productionPaused=true;run(mill);}
    renderer.renderFrame();
    return {initial,first,second,paused:angles()};
  });
  assert.notDeepEqual(result.initial[0],result.first[0]);
  assert.deepEqual(result.initial[1],result.first[1]);
  assert.notDeepEqual(result.first[1],result.second[1]);
  assert.deepEqual(result.second,result.paused);
  assert.deepEqual(errors,[]);
  console.log("Seasonal views and independent working and idle mill axles passed.");
}finally{await browser.close();}
