import assert from "node:assert/strict";
import {onRequest,REVISION} from "../functions/dolphin/engine-v1/[[path]].js";
const origin="https://emuhub.pages.dev/dolphin/engine-v1/";
let calls=0,fail=false;
globalThis.fetch=async(url,init)=>{
 calls++;assert.equal(url,"https://raw.githubusercontent.com/dougchansan/wasm-dolphin/"+REVISION+"/"+url.split("/").slice(6).join("/"));
 assert.equal(init.redirect,"manual");assert.equal(init.headers,undefined);
 if(fail)return new Response("missing",{status:404});
 return new Response(init.method==="HEAD"?null:"EXAMPLE",{headers:{"Content-Type":"text/html","Set-Cookie":"test=secret"}});
};
const req=(path,method="GET")=>onRequest({request:new Request(origin+path,{method,headers:{Cookie:"private",Authorization:"secret"}})});
for(const [path,type] of [["src/app.js","text/javascript; charset=utf-8"],["src/styles.css","text/css; charset=utf-8"],["cores/dolphin/dolphin-core-upstream.wasm","application/wasm"]]){
 const r=await req(path);assert.equal(r.status,200);assert.equal(r.headers.get("Content-Type"),type);assert.equal(r.headers.get("Set-Cookie"),null);assert.equal(r.headers.get("Cross-Origin-Embedder-Policy"),"require-corp");assert.equal(await r.text(),"EXAMPLE");
}
const head=await req("src/app.js","HEAD");assert.equal(head.status,200);assert.equal(await head.text(),"");
assert.equal((await req("src/extra.js")).status,404);
assert.equal((await req("src/app.js","POST")).status,405);
assert.equal((await req("src/../../api/status")).status,404);
assert.equal(calls,4);
fail=true;assert.equal((await req("src/app.js")).status,502);
console.log("PASS: pinned Dolphin proxy allowlist, GET/HEAD, MIME, COEP, no credential forwarding, unavailable upstream.");
