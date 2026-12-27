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
  await page.goto((process.env.ATLAS_URL||"http://localhost:8134")+"/babylon.html?sandbox=1",{waitUntil:"domcontentloaded",timeout:180000});
  await page.waitForFunction(()=>document.querySelector("#loading").hidden||document.querySelector("#loading").classList.contains("error"),{},{timeout:180000});
  assert.ok(await page.locator("#loading").isHidden(),await page.locator("#loading").textContent());
  assert.match(await page.locator("#world-count").textContent(),/8 towns · 164 buildings · 56 plots/);
  const waitStep=step=>page.waitForFunction(step=>document.querySelector("#view-stat").textContent.endsWith(step+" tile sampling"),step,{timeout:120000});
  const capture=async(name,step)=>{
    await waitStep(step);
    await page.waitForTimeout(2200);
    await page.screenshot({path:output+"/"+name+".png",timeout:120000});
    console.log(name,await page.locator("#view-stat").textContent());
  };
  await capture("winchester",.25);
  await page.locator("#scene").click({position:{x:800,y:520}});
  assert.match(await page.locator("#inspect-body").textContent(),/elevation · tile/);
  const originalPosition=await page.locator("#position").textContent();
  await page.mouse.move(830,570);await page.mouse.down();await page.mouse.move(900,610,{steps:5});await page.mouse.up();
  await page.waitForFunction(p=>document.querySelector("#position").textContent!==p,originalPosition);
  await page.locator("#fit").click();
  await capture("overview",128);
  assert.equal(await page.locator("#inspect-title").textContent(),"Great Britain");
  assert.equal(await page.locator("#places").inputValue(),"atlas");
  await page.locator("#places").selectOption("highland-crags");
  await capture("highlands",1);
  await page.locator("#places").selectOption("southampton-water");
  await capture("coast",1);
  await page.locator("#places").selectOption("woodland-valley");
  await capture("woodland",1);
  await page.locator("#places").selectOption("winchester");
  await waitStep(.25);
  await page.locator("#rotate").click();await page.locator("#zoom-in").click();
  await capture("settlement-detail",.25);
  assert.equal(await page.locator("#iso-view").getAttribute("aria-pressed"),"true");
  assert.deepEqual(errors,[]);
  console.log("Browser smoke passed: loading, geographic navigation, picking, pan, fit, rotate, zoom, shader compilation.");
}finally{await browser.close();}
