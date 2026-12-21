// Exercise the real host player code and retries with fake iframe documents.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import vm from "node:vm";
const source=await readFile(new URL("../dolphin/player.js",import.meta.url),"utf8");
class El extends EventTarget{
 constructor(id){super();this.id=id;this.value="";this.files=[];this.children=[];this.classList={add(){},remove(){},toggle(){}};this.contentWindow={sent:[],postMessage(data,origin){this.sent.push({data,origin});}};}
 setAttribute(){} focus(){} scrollIntoView(){} remove(){this.removed=true;}
 replaceChildren(...items){this.children=items;} getContext(){return {getExtension(){return null;}};}
}
function setup({mobile=true,gpu=true}={}){
 const elements=new Map();const get=id=>{if(!elements.has(id))elements.set(id,new El(id));return elements.get(id);};
 const document=new EventTarget();document.getElementById=get;document.createElement=tag=>new El(tag);document.body=new El("body");document.hidden=false;
 const window=new EventTarget();window.crossOriginIsolated=true;
 const prefs=new Map(),timers=new Map();let seq=0,started=0,exited=0;
 window.addEventListener("emu-game-start",()=>started++);window.addEventListener("emu-game-exit",()=>exited++);
 const ctx=vm.createContext({window,document,location:{search:"?platform=gc",origin:"https://emuhub.pages.dev",hostname:"emuhub.pages.dev"},navigator:{gpu:gpu?{}:undefined,userAgent:mobile?"Android":"Chromium",storage:{getDirectory(){}}},matchMedia:()=>({matches:mobile}),localStorage:{getItem:k=>prefs.get(k)||null,setItem:(k,v)=>prefs.set(k,v)},File,URLSearchParams,SharedArrayBuffer,WebAssembly,Event,console,confirm:()=>true,setTimeout:(fn)=>{timers.set(++seq,fn);return seq;},clearTimeout:id=>timers.delete(id)});
 vm.runInContext(source,ctx);
 const frame=()=>get("frame-wrap").children[0];
 const event=(f,type,message)=>{const e=new Event("message");Object.defineProperties(e,{origin:{value:"https://emuhub.pages.dev"},source:{value:f.contentWindow},data:{value:{channel:"emu-dolphin-v1",type,message}}});window.dispatchEvent(e);};
 const counts=()=>[started,exited];const click=id=>get(id).dispatchEvent(new Event("click"));
 return {get,window,frame,event,counts,click,timers,prefs};
}
const mobile=setup();
assert.equal(mobile.get("launch-mode").value,"compat");
const file=new File(["disc"],"Melee.iso");
const done=mobile.window.DolphinLite.launch(file);
let first=mobile.frame(),url=new URL(first.src,"https://emuhub.pages.dev/dolphin/");
assert.equal(url.searchParams.get("video"),"software");
assert.equal(url.searchParams.get("presenter"),"webgl");
assert.equal(url.searchParams.get("present"),"half");
mobile.event(first,"ready");assert.equal(first.contentWindow.sent.at(-1).data.file,file);
mobile.event(first,"booting");mobile.event(first,"running");await done;
assert.deepEqual(mobile.counts(),[1,0]);
mobile.get("player-mode").value="safe";mobile.click("retry-player");
const second=mobile.frame();
assert.notEqual(first,second);assert.equal(first.removed,true);
url=new URL(second.src,"https://emuhub.pages.dev/dolphin/");
assert.equal(url.searchParams.get("video"),"software");
assert.equal(url.searchParams.get("presenter"),"2d");assert.equal(url.searchParams.get("nojitcache"),"1");
mobile.event(first,"running"); // stale iframe cannot change active attempt.
mobile.event(second,"ready");assert.equal(second.contentWindow.sent.at(-1).data.file,file);
mobile.event(second,"booting");mobile.event(second,"running");
assert.deepEqual(mobile.counts(),[1,0]); // a mode change isn't a new play count.
mobile.click("close-player");assert.deepEqual(mobile.counts(),[1,1]);
const desktop=setup({mobile:false});
assert.equal(desktop.get("launch-mode").value,"auto");
const waiting=desktop.window.DolphinLite.launch(file);
const desk=desktop.frame();assert.equal(new URL(desk.src,"https://emuhub.pages.dev/dolphin/").searchParams.get("video"),null);
desktop.event(desk,"ready");desktop.event(desk,"booting");desktop.event(desk,"error","test failure");
desktop.get("player-mode").value="compat";desktop.click("retry-player");
const recovered=desktop.frame();desktop.event(recovered,"ready");assert.equal(recovered.contentWindow.sent.at(-1).data.file,file);
desktop.event(recovered,"booting");desktop.event(recovered,"running");await waiting;
assert.deepEqual(desktop.counts(),[1,0]);desktop.click("close-player");
const noGPU=setup({mobile:false,gpu:false});
const canceled=noGPU.window.DolphinLite.launch(file);
assert.equal(new URL(noGPU.frame().src,"https://emuhub.pages.dev/dolphin/").searchParams.get("video"),"software");
noGPU.click("close-player");await assert.rejects(canceled,/취소/);
console.log("PASS: mobile software default, desktop auto, safe recovery without ROM re-download, stale-frame rejection, cancel, play counts.");
