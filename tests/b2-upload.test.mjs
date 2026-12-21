import assert from "node:assert/strict";
import {onRequest} from "../functions/api/[[path]].js";

const env={B2_KEY_ID:"readonly",B2_APPLICATION_KEY:"read-key",B2_BUCKET_ID:"bucket",B2_UPLOAD_KEY_ID:"writeonly",B2_UPLOAD_APPLICATION_KEY:"write-key",HUB_SECRET:"test-secret-0000000000000000000000000000"};
const origin="https://emuhub.pages.dev",partSize=10*1024*1024;
const completed=new Map(),pending=new Map();
let streamUploads=0,serial=0,failPart=false,failFinish=false,finishedLost=false,writeCaps=["writeFiles"],writeBuckets=[{id:"bucket"}],lastRequest=null;
const out=(data,status=200)=>Response.json(data,{status});
const sha1=async bytes=>Buffer.from(await crypto.subtle.digest("SHA-1",bytes)).toString("hex");
// Test double for Workers' runtime-specific FixedLengthStream.
globalThis.FixedLengthStream=class {
 constructor(expected){
  let length=0;
  const s=new TransformStream({
   transform(chunk,controller){length+=chunk.byteLength;if(length>expected)throw Error("oversized");controller.enqueue(chunk);},
   flush(){if(length!==expected)throw Error("undersized");}
  });
  this.readable=s.readable;this.writable=s.writable;
 }
};
async function readUploadBody(init,headers){
 const streamed=init.body instanceof ReadableStream;
 if(streamed)streamUploads++;
 const bytes=streamed?new Uint8Array(await new Response(init.body).arrayBuffer()):init.body;
 assert.equal(Number(headers.get("Content-Length")),bytes.byteLength);
 assert.equal(headers.get("X-Bz-Content-Sha1"),await sha1(bytes));
 return bytes.byteLength;
}
globalThis.fetch=async (url,init)=>{
 const u=new URL(url),op=u.pathname.split("/")[3],headers=new Headers(init.headers),auth=headers.get("Authorization");
 lastRequest={op,auth};
 if(op==="b2_authorize_account"){
  const write=auth==="Basic "+btoa("writeonly:write-key");
  assert.ok(write||auth==="Basic "+btoa("readonly:read-key"));
  return out({authorizationToken:write?"write-token":"read-token",apiInfo:{storageApi:{apiUrl:"https://api001.backblazeb2.com",downloadUrl:"https://f001.backblazeb2.com",allowed:{buckets:write?writeBuckets:[{id:"bucket"}],capabilities:write?writeCaps:["listFiles","readFiles"],namePrefix:null}}}});
 }
 if(op==="b2_list_file_names"){
  assert.equal(auth,"read-token");
  return out({files:[...completed.values()].filter(f=>f.fileName.startsWith(u.searchParams.get("prefix")||"")),nextFileName:null});
 }
 if(op==="b2_download_file_by_id"){
  assert.equal(auth,"read-token");
  const f=[...completed.values()].find(f=>f.fileId===u.searchParams.get("fileId"));
  return new Response(new Uint8Array(f.contentLength),{headers:{"X-Bz-File-Id":f.fileId,"Content-Length":String(f.contentLength)}});
 }
 if(op==="b2_upload_part"){
  assert.equal(auth,"part-token");
  assert.equal(u.hostname,"pod-123.backblaze.com");
  const f=pending.get(u.pathname.split("/")[4]);
  const partNumber=Number(headers.get("X-Bz-Part-Number")),contentLength=await readUploadBody(init,headers),contentSha1=headers.get("X-Bz-Content-Sha1");
  assert.equal(Number(headers.get("Content-Length")),contentLength);
  if(failPart){failPart=false;return out({code:"service_unavailable"},503);}
  const part={fileId:f.fileId,partNumber,contentLength,contentSha1};
  f.parts.set(partNumber,part);return out(part);
 }
 if(op==="b2_upload_file"){
  assert.equal(auth,"small-token");
  const fileName=decodeURIComponent(headers.get("X-Bz-File-Name"));
  const f={bucketId:"bucket",fileId:"f"+(++serial),fileName,action:"upload",contentLength:await readUploadBody(init,headers),contentSha1:headers.get("X-Bz-Content-Sha1"),fileInfo:{title:decodeURIComponent(headers.get("X-Bz-Info-title"))}};
  completed.set(fileName,f);return out(f);
 }
 assert.equal(auth,"write-token");
 const data=init.method==="GET"?Object.fromEntries(u.searchParams):JSON.parse(init.body);
 if(op==="b2_start_large_file"){const f={bucketId:data.bucketId,fileId:"f"+(++serial),fileName:data.fileName,fileInfo:data.fileInfo,parts:new Map()};pending.set(f.fileId,f);return out({...f,parts:undefined});}
 if(op==="b2_get_upload_part_url")return out({fileId:data.fileId,authorizationToken:"part-token",uploadUrl:"https://pod-123.backblaze.com/b2api/v4/b2_upload_part/"+data.fileId+"/0001"});
 if(op==="b2_get_upload_url")return out({bucketId:data.bucketId,authorizationToken:"small-token",uploadUrl:"https://pod-123.backblaze.com/b2api/v4/b2_upload_file/bucket"});
 if(op==="b2_list_parts")return out({parts:[...pending.get(data.fileId).parts.values()].sort((a,b)=>a.partNumber-b.partNumber),nextPartNumber:null});
 if(op==="b2_cancel_large_file"){pending.delete(data.fileId);return out({fileId:data.fileId});}
 if(op==="b2_finish_large_file"){
  if(failFinish){failFinish=false;return out({code:"service_unavailable"},503);}
  const f=pending.get(data.fileId),parts=[...f.parts.values()].sort((a,b)=>a.partNumber-b.partNumber);
  assert.deepEqual(parts.map(p=>p.contentSha1),data.partSha1Array);
  const record={bucketId:f.bucketId,fileId:f.fileId,fileName:f.fileName,fileInfo:f.fileInfo,action:"upload",contentLength:parts.reduce((a,p)=>a+p.contentLength,0)};
  pending.delete(f.fileId);completed.set(record.fileName,record);
  if(finishedLost){finishedLost=false;throw Error("connection lost after successful finish");}
  return out(record);
 }
 throw Error("unexpected "+op);
};
const send=(route,{cookie="",body=undefined,ticket="",site=origin,e=env,partSha=""}={})=>onRequest({request:new Request(origin+route,{method:body===undefined?"GET":"POST",headers:{Origin:site,Cookie:cookie,...(ticket?{"X-EMU-Upload":ticket}:{}),...(partSha?{"X-EMU-Part-Sha1":partSha}:{}),...(body instanceof Uint8Array?{"Content-Length":String(body.length)}:{})},...(body===undefined?{}:{body:body instanceof Uint8Array?body:JSON.stringify(body)})}),env:e});
const login=await send("/api/login",{body:{secret:env.HUB_SECRET}});
assert.equal(login.status,200);
const cookie=login.headers.get("Set-Cookie").split(";")[0];
const start=(p,filename,size,title="게임 테스트",opts={})=>send("/api/upload/start?platform="+p,{cookie,body:{filename,size,title},...opts});
const submit=(p,action,ticket,body,query="",partSha="")=>send("/api/upload/"+action+"?platform="+p+query,{cookie,ticket,body,partSha});
assert.equal((await start("psp","game.iso",1,"Game",{cookie:""})).status,401);
assert.equal((await start("psp","game.iso",1,"Game",{site:"https://other.example"})).status,403);
assert.equal((await start("psp","game.iso",1,"Game",{e:{...env,B2_UPLOAD_KEY_ID:""}})).status,503);
assert.equal((await start("psp","../game.iso",1)).status,400);
assert.equal((await start("nds","game.iso",1)).status,400);
assert.equal((await start("psp","game.iso",9*1024**3)).status,400);
writeCaps=["listFiles"];
assert.match((await (await start("psp","game.iso",1)).json()).error,/writeFiles/);
for(const cap of ["writeKeys","deleteKeys","writeBuckets","deleteBuckets","bypassGovernance","writeFileRetentions","writeUnexpected"]){
 writeCaps=["writeFiles", cap];
 const rejected=await start("psp","game.iso",1);
 assert.equal(rejected.status,502);
 assert.match((await rejected.json()).error,new RegExp(cap));
}
// Browser-created single-bucket Write Only keys can include these capabilities.
writeCaps=["listBuckets","listFiles","writeFiles","deleteFiles","writeBucketEncryption","writeBucketLifecycleRules","writeBucketLogging","writeBucketNotifications","writeBucketReplications"];
writeBuckets=[{id:"other"}];
assert.equal((await start("psp","game.iso",1)).status,502);
writeBuckets=[{id:"bucket"},{id:"other"}];
assert.equal((await start("psp","game.iso",1)).status,502);
writeBuckets=[{id:"bucket"}];
// Exercise the actual end-to-end upload below with the web-console capability bundle.

const small=(await (await start("nds","한글.nds",16)).json());
assert.equal(small.parts,1);
const part=await submit("nds","part",small.ticket,new Uint8Array(16),"&part=1");
assert.equal(part.status,200,await part.clone().text());const a=await part.json();
assert.equal((await submit("nds","part",small.ticket,new Uint8Array(16),"&part=1")).status,200);
assert.equal(completed.size,1);
assert.equal((await submit("nds","finish",small.ticket,{sha1:[a.sha1]})).status,200);
const size=520*1024*1024+17;
const response=await start("psp","MLB.iso",size,"MLB 테스트");
assert.equal(response.status,200,await response.clone().text());
const big=await response.json();assert.equal(big.parts,53);assert.equal(big.partSize,partSize);
assert.equal((await submit("nds","part",big.ticket,new Uint8Array(1),"&part=1")).status,403);
assert.equal((await submit("psp","part",big.ticket+"x",new Uint8Array(1),"&part=1")).status,403);
assert.equal((await submit("psp","part",big.ticket,new Uint8Array(1),"&part=1")).status,413);
assert.equal((await submit("psp","finish",big.ticket,{sha1:Array(big.parts).fill("a".repeat(40))})).status,409);
let hashes=[];const full=new Uint8Array(partSize),fullSha=await sha1(full);
for(let i=1;i<=big.parts;i++){
 const bytes=i===big.parts?new Uint8Array(17):full,partSha=i===big.parts?await sha1(bytes):fullSha;
 if(i===1){failPart=true;assert.equal((await submit("psp","part",big.ticket,bytes,"&part="+i,partSha)).status,502);}
 const res=await submit("psp","part",big.ticket,bytes,"&part="+i,partSha);
 assert.equal(res.status,200,await res.clone().text());hashes.push((await res.json()).sha1);
}
failFinish=true;assert.equal((await submit("psp","finish",big.ticket,{sha1:hashes})).status,502);
finishedLost=true;assert.equal((await submit("psp","finish",big.ticket,{sha1:hashes})).status,502);
assert.equal((await submit("psp","finish",big.ticket,{sha1:hashes})).status,200);
let list=await (await send("/api/library?platform=psp",{cookie})).json();
assert.equal(list.games.length,1);assert.equal(list.games[0].size,size);assert.equal(list.games[0].title,"MLB 테스트");assert.equal(list.games[0].filename,"MLB.iso");
list=await (await send("/api/library?platform=nds",{cookie})).json();
assert.equal(list.games[0].title,"게임 테스트");
assert.equal((await send(list.games[0].url,{cookie})).status,200);
const aborted=(await (await start("psp","cancel.iso",partSize+1)).json());
assert.equal((await submit("psp","cancel",aborted.ticket,{})).status,200);
assert.equal(pending.size,0);
assert.equal(streamUploads,big.parts+1);
// Separate GameCube/Wii catalogs and scoped download tickets; fake bytes only.
for(const [platform,name,other] of [["gc","test.gcm","wii"],["wii","test.wbfs","gc"]]){
 const created=await start(platform,name,12,"Dolphin test");
 assert.equal(created.status,200,await created.clone().text());
 const upload=await created.json();
 assert.equal((await submit(other,"part",upload.ticket,new Uint8Array(12),"&part=1")).status,403);
 const result=await submit(platform,"part",upload.ticket,new Uint8Array(12),"&part=1");
 assert.equal(result.status,200);
 const part=await result.json();
 assert.equal((await submit(platform,"finish",upload.ticket,{sha1:[part.sha1]})).status,200);
 const catalog=await(await send("/api/library?platform="+platform,{cookie})).json();
 assert.equal(catalog.games.length,1);
 assert.equal(catalog.games[0].filename,name);
 assert.equal((await send(catalog.games[0].url,{cookie})).status,200);
 assert.notEqual((await send(catalog.games[0].url.replace("platform="+platform,"platform="+other),{cookie})).status,200);
}
assert.equal((await start("wii","wrong.gcm",12)).status,400);
assert.equal((await start("gc","wrong.wbfs",12)).status,400);
assert.equal((await(await send("/api/library?platform=nds",{cookie})).json()).games.length,1);
assert.equal((await(await send("/api/library?platform=psp",{cookie})).json()).games.length,1);
console.log("PASS: GameCube/Wii upload, catalog, download, extension validation and platform isolation.");
console.log("PASS: auth, scope, input validation, small ROM, 520MiB multipart, retry, finish recovery, catalog, download, abort.");
