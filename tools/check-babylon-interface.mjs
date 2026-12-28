// Run against a local preview server with Playwright and Chromium installed.
// ATLAS_URL, PLAYWRIGHT_MODULE, CHROME_PATH and BABYLON_TEST_LIBRARY are optional.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const browser=await chromium.launch({
  executablePath:process.env.CHROME_PATH||undefined,
  args:process.env.ATLAS_SOFTWARE_WEBGL==="1"?["--use-angle=swiftshader","--enable-unsafe-swiftshader"]:[]
});
try{
  const page=await browser.newPage({viewport:{width:1280,height:800},hasTouch:true});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  if(process.env.BABYLON_TEST_LIBRARY)await page.route("https://cdn.babylonjs.com/v9.40.0/babylon.js",
    r=>r.fulfill({path:process.env.BABYLON_TEST_LIBRARY,contentType:"application/javascript"}));
  await page.goto((process.env.ATLAS_URL||"http://localhost:8134")+"/babylon.html?sandbox=1");
  const at=id=>page.locator("#"+id);
  await at("loading").waitFor({state:"hidden",timeout:180000});
  await page.waitForFunction(()=>document.getElementById("view-stat").textContent.includes("0.25 tile"));
  const scale=await at("scale").textContent();
  await at("fit").click();
  await page.waitForFunction(()=>document.getElementById("places").value==="atlas");
  await at("return-view").click();
  await page.waitForFunction(s=>document.getElementById("scale").textContent===s,scale);
  await at("scene").press("b");
  await at("scene").press("q");
  assert.equal(await at("build-heading").textContent(),"45°");
  await at("build-search").fill("bread");
  await at("build-search").press("f");
  assert.equal(await at("focus-view").getAttribute("aria-pressed"),"false");
  await at("scene").press("Escape");
  await at("help").click();
  assert.ok(await at("guide").isVisible());
  await page.keyboard.press("Escape");
  for(const [width,height] of [[1280,800],[844,390],[390,844],[320,568]]){
    await page.setViewportSize({width,height});
    await page.waitForFunction(()=>new Promise(done=>requestAnimationFrame(()=>done(true))));
    const blocked=await page.evaluate(()=>Array.from(document.querySelectorAll("#dock button"))
      .filter(b=>!b.hidden).filter(b=>{
        const {x,y,width:w,height:h}=b.getBoundingClientRect();
        return x<0||y<0||x+w>innerWidth||y+h>innerHeight||!b.contains(document.elementFromPoint(x+w/2,y+h/2));
      }).map(b=>b.id||b.dataset.panel));
    assert.deepEqual(blocked,[],width+"px command strip");
    await at("building-tool").tap();
    assert.ok(await at("build-panel").isVisible());
    if(width<=900)assert.ok(!await at("map-panel").isVisible());
    await at("focus-view").tap();
    assert.ok(!await at("build-panel").isVisible());
    await at("focus-view").tap();
    assert.ok(await at("build-panel").isVisible());
    await at("inspect-tool").tap();
    console.log(width,height,"toolbar, placement and focus mode OK");
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
