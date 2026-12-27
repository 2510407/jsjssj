import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {Script} from "node:vm";
const read=name=>readFileSync(new URL("../"+name,import.meta.url),"utf8");
const hub=read("hub/index.html"),nav=read("ui/navigation.js");
test("hub provides all four console routes, same-origin cloud UI and actual preferences",()=>{
 for(const href of ["../?platform=nds","../psp/","../dolphin/?platform=gc","../dolphin/?platform=wii"])assert.ok(hub.includes('href="'+href+'"'));
 for(const id of ["home-view","cloud-view","settings-view","status","login","secret","logout","theme","motion","quick-dialog"])assert.ok(hub.includes('id="'+id+'"'));
 for(const name of ["hub/hub.js","hub/dashboard.js","ui/navigation.js"])assert.doesNotThrow(()=>new Script(read(name)));
 assert.match(read("hub/hub.js"),/fetch\("\.\.\/api\/"\+route/);
});
test("existing library DOM IDs and launch hooks remain accessible",()=>{
 const pages=[["index.html","NDSLite"],["psp/index.html","PSPLite"],["dolphin/index.html","player.js"]];
 for(const [name,engine] of pages){
  const source=read(name);
  for(const id of ["library","lib-grid","lib-add","lib-dialog","lib-file","lib-title","lib-search","lib-filter","rom","start"])assert.ok(source.includes('id="'+id+'"'),name+" "+id);
  assert.ok(source.includes(engine),name+" launch code");
  assert.ok(source.includes("ui/dashboard.css")&&source.includes("ui/navigation.js"));
  const ids=[...source.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
  assert.equal(ids.length,new Set(ids).size,name+" duplicate IDs");
 }
 assert.match(read("index.html"),/get\("platform"\)!=="nds"\)location\.replace\("\.\/hub\/"\)/);
});
test("appearance uses persisted preferences and blocks invalid theme names",()=>{
 const data=new Map([["emu-hub-theme-v1","blue"],["emu-hub-motion-v1","off"]]);
 const root={dataset:{}},win={};
 const context={document:{documentElement:root,body:{dataset:{page:"hub"}},addEventListener(){}},localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},window:win,navigator:{},location:{search:""},URLSearchParams,requestAnimationFrame(){}};
 vm.runInNewContext(nav,context);
 assert.equal(root.dataset.theme,"blue");
 assert.equal(root.dataset.motion,"off");
 win.EmuAppearance.setTheme("amber");
 assert.equal(data.get("emu-hub-theme-v1"),"amber");
 win.EmuAppearance.setTheme("invalid");
 assert.equal(root.dataset.theme,"amber");
 win.EmuAppearance.setMotion(true);
 assert.equal(data.get("emu-hub-motion-v1"),"on");
});
test("controller dashboard avoids taking inputs from an active emulator",()=>{
 const listeners={},root={dataset:{}},win={};
 let activeGame=false,frames=[],scrolls=0,clicks=0;
 class Element{
  constructor(x){this.x=x;this.disabled=false;this.tabIndex=0;this.classList={add(){},remove(){},contains(){return false}};}
  getClientRects(){return [this.getBoundingClientRect()];}
  closest(){return null;}
  getBoundingClientRect(){return {left:this.x,top:0,width:20,height:20};}
  focus(){doc.activeElement=this;}
  scrollIntoView(){scrolls++;}
  matches(){return false;}
  click(){clicks++;}
 }
 const a=new Element(0),b=new Element(80);
 const doc={documentElement:root,body:{dataset:{page:"hub"}},hidden:false,activeElement:a,addEventListener(k,fn){listeners[k]=fn},querySelector(s){return s.startsWith("#gameWrap")&&activeGame?{}:null;},querySelectorAll(s){return s.startsWith("a[href]")?[a,b]:[];}};
 const buttons=Array.from({length:16},()=>({pressed:false}));
 const context={document:doc,HTMLElement:Element,getComputedStyle:()=>({visibility:"visible"}),window:win,navigator:{getGamepads:()=>[{connected:true,mapping:"standard",axes:[0,0],buttons}]},location:{search:""},URLSearchParams,localStorage:{getItem(){return null},setItem(){}},requestAnimationFrame:fn=>frames.push(fn)};
 vm.runInNewContext(nav,context);
 buttons[15].pressed=true;frames.shift()(1);
 assert.equal(doc.activeElement,b);assert.equal(scrolls,1);
 buttons[15].pressed=false;buttons[0].pressed=true;frames.shift()(2);assert.equal(clicks,1);
 activeGame=true;buttons[0].pressed=false;buttons[14].pressed=true;frames.shift()(3);
 assert.equal(doc.activeElement,b);assert.equal(scrolls,1);
});
