import assert from "node:assert/strict";
import vm from "node:vm";
import {readFile} from "node:fs/promises";

const partSize=10*1024*1024;
for(const [path,platform] of [["psp/library.js","psp"],["nds/library.js","nds"],["dolphin/library.js","gc"],["dolphin/library.js","wii"]]){
 const source=await readFile(new URL("../"+path,import.meta.url),"utf8");
 const section=(path.startsWith("dolphin")?"const PLATFORM=KEY.split(\"-\")[0];\n":"")+source.slice(source.indexOf(path.startsWith("dolphin")?"let pausedUpload=null;":"const PLATFORM=KEY.split"),source.indexOf("loadLocal();setupStatsUI();"));
 let responses=[],attempts=0,actions=[],mode="queue",failSecond=false,startCount=0,delays=[],logs=[];
 const fakeElement=()=>({hidden:false,disabled:false,append(){},after(){},value:""});
 const elements=new Map();
 const context=vm.createContext({
  KEY:platform+"-library-v1",busy:false,editing:null,favoriteOnly:false,
  $:id=>{if(!elements.has(id))elements.set(id,fakeElement());return elements.get(id);},
  el:fakeElement,button:fakeElement,location:{hostname:"emuhub.pages.dev"},crypto,Blob,Uint8Array,Math,Date,Error,Number,Array,
  message:(...args)=>logs.push(args[0]),progress(){},clearProgress(){},setBusy(v){context.busy=v;},storageInfo(){},loadCloud:async()=>true,confirm:()=>true,
  setTimeout:(fn,delay)=>{delays.push(delay);fn();},
  fetch:async(url,init)=>{
   attempts++;const u=new URL(url,"https://emuhub.pages.dev"),action=u.pathname.split("/").pop(),part=Number(u.searchParams.get("part"));
   assert.equal(u.searchParams.get("platform"),platform);actions.push({action,part});
   if(mode==="queue")return responses.shift();
   if(action==="start"){startCount++;return Response.json({ticket:"test-ticket",partSize,parts:2});}
   if(action==="part"){
    const sha=Buffer.from(await crypto.subtle.digest("SHA-1",await init.body.arrayBuffer())).toString("hex");
    assert.equal(init.headers["X-EMU-Part-Sha1"],sha);
    if(part===2&&failSecond)return new Response("Cloudflare error 1102",{status:503,headers:{"CF-Ray":"abc123-ICN"}});
    return Response.json({ok:true,sha1:sha});
   }
   if(action==="finish")return Response.json({ok:true});
   throw Error("Unexpected "+action);
  }
 });
 vm.runInContext(section,context);
 // Raw 503 must retry, but a structured configuration error should not.
 responses=[new Response("<html>Service unavailable</html>",{status:503,headers:{"Retry-After":"3"}}),Response.json({ok:true})];
 assert.equal((await vm.runInContext('retryUpload(()=>uploadRequest("part",{},"ticket",1),"part")',context)).ok,true);
 assert.equal(attempts,2);assert.ok(delays[0]>=3000);
 responses=[Response.json({error:"미설정",code:"upload_unconfigured"},{status:503})];
 await assert.rejects(vm.runInContext('retryUpload(()=>uploadRequest("part",{},"ticket",1),"part")',context),/미설정/);
 assert.equal(attempts,3);
 // A final 503 must leave completed parts intact, and resume must not restart B2 or reupload part 1.
 mode="upload";actions=[];failSecond=true;
 const file=new Blob([new Uint8Array(partSize+1)]);Object.defineProperty(file,"name",{value:"test.iso"});
 context.file=file;
 await assert.rejects(vm.runInContext('uploadCloud(file,"test")',context),/1102.*이어서/);
 assert.equal(startCount,1);
 assert.equal(vm.runInContext("pausedUpload.sha.length",context),1);
 assert.equal(actions.filter(x=>x.action==="part"&&x.part===2).length,6);
 assert.equal(actions.filter(x=>x.action==="cancel").length,0);
 failSecond=false;actions=[];
 await vm.runInContext("resumeCloudUpload()",context);
 assert.equal(startCount,1);
 assert.equal(vm.runInContext("pausedUpload",context),null);
 assert.deepEqual(actions.map(x=>[x.action,x.part]),[["part",2],["finish",0]]);
}
console.log("PASS: PSP/NDS/GameCube/Wii 503 retry, Retry-After, config error, interrupted upload resume.");
