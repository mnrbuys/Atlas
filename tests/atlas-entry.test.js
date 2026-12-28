import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

test("Atlas launches the 3D game and retains map links", async()=>{
  const page=async name=>readFile(new URL("../"+name,import.meta.url),"utf8");
  const root=await page("index.html"),game=await page("babylon.html");
  assert.match(root,/location\.replace\("babylon\.html" \+ location\.search \+ location\.hash\)/);
  assert.match(game,/src="src\/babylon\/main\.js"/);
  assert.doesNotMatch(root+game,/Classic 2D|src="(?:\.\/)?src\/main\.js"|pixi\.min\.mjs/i);
});
