// Reproducible static browser build. No build/runtime install on the player's PC.
// Usage: node tools/package-babylon.mjs [directory] [exact Babylon script]
// Or set BABYLON_TEST_LIBRARY to a vetted local copy of the pinned engine.
import { cp,mkdir,readFile,writeFile,stat } from "node:fs/promises";
import { resolve,join } from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
const root=fileURLToPath(new URL("../",import.meta.url));
const output=resolve(process.argv[2]??join(root,"dist/babylon"));
const url="https://cdn.babylonjs.com/v9.40.0/babylon.js";
const expected="d252dd1d16e568d1194273179c227341c602e5be3536eb84e118b160d72883a0";
const local=process.argv[3]??process.env.BABYLON_TEST_LIBRARY;
const hash=data=>createHash("sha256").update(data).digest("hex");
const data=local?await readFile(local):await (async()=>{const r=await fetch(url);if(!r.ok)throw new Error("Engine download failed: "+r.status);return Buffer.from(await r.arrayBuffer());})();
if(hash(data)!==expected)throw new Error("Babylon engine checksum differs from the pinned build.");
if(await stat(output).then(()=>true,()=>false))throw new Error("Output already exists. Choose a fresh directory.");
await mkdir(output,{recursive:true});
for(const file of ["assets","src","styles","vendor","index.html","README.md"])await cp(join(root,file),join(output,file),{recursive:true});
await writeFile(join(output,"vendor","babylon-9.40.0.js"),data);
for(const page of ["babylon.html","buildings.html"]){
  const html=await readFile(join(root,page),"utf8");
  await writeFile(join(output,page),html.replace(url,"vendor/babylon-9.40.0.js"));
}
// Keep the old play link working with the same camera and sandbox parameters.
await cp(join(output,"index.html"),join(output,"play.html"));
console.log("Verified and packaged Babylon.js 9.40.0 at "+output+". Serve over HTTP and open index.html.");
