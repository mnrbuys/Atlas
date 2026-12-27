// Optional real-browser placement integration test, using the same cloud
// browser configuration as check-babylon-browser.mjs.
import {createRequire} from "node:module";
import {mkdir} from "node:fs/promises";
import assert from "node:assert/strict";
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const output=process.env.ATLAS_SCREENSHOTS||"/tmp/atlas-placement";
await mkdir(output,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,
  args:process.env.ATLAS_SOFTWARE_WEBGL==="1"?["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"]:[]});
try{
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  page.on("console",message=>{if(message.type()==="error")errors.push(message.text());});
  if(process.env.BABYLON_TEST_LIBRARY)await page.route("https://cdn.babylonjs.com/v9.40.0/babylon.js",
    route=>route.fulfill({path:process.env.BABYLON_TEST_LIBRARY,contentType:"application/javascript"}));
  await page.goto((process.env.ATLAS_URL||"http://localhost:8134")+"/babylon.html?sandbox=1",{waitUntil:"domcontentloaded",timeout:180000});
  await page.waitForFunction(()=>document.querySelector("#loading").hidden||document.querySelector("#loading").classList.contains("error"),{},{timeout:180000});
  assert.ok(await page.locator("#loading").isHidden(),await page.locator("#loading").textContent());
  const counts=()=>page.locator("#world-count").textContent(),status=()=>page.locator("#placement-status").textContent();
  const confirm=page.locator("#placement-confirm");
  const capture=async name=>{await page.waitForTimeout(950);await page.screenshot({path:output+"/"+name+".png",timeout:120000});};
  const pick=async(x,y)=>{await page.mouse.click(x,y);await page.waitForTimeout(120);};
  await page.waitForFunction(()=>document.querySelector("#view-stat").textContent.endsWith("0.25 tile sampling"),{},{timeout:120000});
  await page.locator("#atlas-view").click();
  await page.waitForTimeout(1500);
  assert.match(await counts(),/164 buildings · 56 plots/);
  await page.locator("#building-tool").click();
  await page.locator("#build-type").selectOption("hovel-2x2");
  // Original NPC pasture; the exact same site must remain blocked.
  await pick(780,610);
  assert.match(await status(),/overlap/i);
  assert.ok(await confirm.isDisabled());
  await capture("blocked-site");
  // Open land southeast of Winchester.
  await pick(900,550);
  assert.ok(await confirm.isEnabled(),await status());
  await page.locator("#build-turn").click();
  assert.equal(await page.locator("#build-heading").textContent(),"45°");
  assert.ok(await confirm.isEnabled(),await status());
  // Switch to perspective for the 3D ghost; the locked Atlas position survives.
  await page.locator("#iso-view").click();
  await capture("building-blueprint");
  await confirm.click();
  assert.match(await counts(),/165 buildings · 56 plots · 1 queued/);
  assert.match(await page.locator("#inspect-body").textContent(),/0% complete/);
  await capture("construction-queued");
  await page.locator("#atlas-view").click();await page.waitForTimeout(900);
  await pick(900,550);
  assert.match(await status(),/overlap/i);assert.ok(await confirm.isDisabled());
  await page.locator("#road-tool").click();
  await pick(670,697);await pick(930,697);
  assert.ok(await confirm.isEnabled(),await status());
  const measure=page.locator("#draft-measure");
  const length=await measure.textContent();
  assert.match(length,/tiles · 2 points/);
  await page.locator("#point-back").click();assert.ok(await confirm.isDisabled());
  await page.locator("#point-forward").click();assert.equal(await measure.textContent(),length);
  await page.locator("#point-lock").click();
  await pick(730,615);assert.equal(await measure.textContent(),length);
  await capture("road-alignment");
  await confirm.click();
  assert.match(await page.locator("#inspect-body").textContent(),/Road laid/);
  await page.locator("#plot-tool").click();
  await page.locator("#plot-shape").selectOption("polygon");
  await pick(880,585);await pick(940,585);await pick(940,655);await pick(880,655);
  await page.locator("#point-lock").click();
  assert.equal(await page.locator("#point-lock").textContent(),"Extend");
  const area=await measure.textContent();assert.match(area,/sq tiles/);
  await pick(700,510);assert.equal(await measure.textContent(),area);
  await page.locator("#plot-shape").selectOption("rectangle");
  await pick(880,585);await pick(940,655);
  await page.locator("#point-back").click();assert.ok(await confirm.isDisabled());
  await page.locator("#point-forward").click();
  assert.ok(await confirm.isEnabled(),await status());
  await page.locator("#plot-type").selectOption("sheep-pasture");
  assert.match(await status(),/Barn/);assert.ok(await confirm.isDisabled());
  await page.locator("#plot-type").selectOption("");
  assert.ok(await confirm.isEnabled(),await status());
  await capture("field-outline");
  await confirm.click();
  assert.match(await counts(),/165 buildings · 57 plots · 1 queued/);
  assert.match(await page.locator("#inspect-body").textContent(),/Unplowed/);
  await page.locator("#inspect-tool").click();
  await capture("placements-combined");
  assert.match(await page.locator("#placement-count").textContent(),/3 session changes/);
  for(let i=0;i<3;i++)await page.locator("#placement-undo").click();
  assert.match(await counts(),/164 buildings · 56 plots$/);
  assert.equal(await page.locator("#placement-count").textContent(),"No session changes");
  // Road undo and building undo release the site so it can be reserved again.
  await page.locator("#building-tool").click();await pick(900,550);
  assert.ok(await confirm.isEnabled(),await status());
  await page.locator("#placement-cancel").click();assert.ok(await page.locator("#placement-draft").isHidden());
  await capture("placements-undone");
  assert.deepEqual(errors,[]);
  console.log("Placement browser test passed: blocked NPC site, rotated blueprint, pending construction, road, field, barn requirement, undo, cancellation and restored footprints.");
}finally{await browser.close();}
