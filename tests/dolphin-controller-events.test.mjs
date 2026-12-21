// Exercise actual event handlers against a small DOM double (no ROM).
import assert from "node:assert/strict";
import {installController} from "../dolphin/engine-v1/controller.js";
import {BUTTONS,NEUTRAL} from "../dolphin/engine-v1/pad-state.js";
class E extends EventTarget{
 constructor(tag="div"){super();this.tagName=tag.toUpperCase();this.children=[];this.textContent="";this.attrs={};this.hidden=false;this.className="";this.style={setProperty(){}};this.classList={add(){},toggle(){},contains(){return false;}};}
 append(...children){this.children.push(...children);}
 setAttribute(k,v){this.attrs[k]=String(v);}
 getAttribute(k){return this.attrs[k]??null;}
 closest(){return null;}
 focus(){}
 click(){this.dispatchEvent(new Event("click"));}
 setPointerCapture(){}
 getBoundingClientRect(){return {left:0,top:0,width:100,height:100};}
}
globalThis.Element=E;
const ids=new Map();
const get=id=>{if(!ids.has(id))ids.set(id,new E());return ids.get(id);};
const document=new EventTarget();
document.getElementById=get;document.createElement=tag=>new E(tag);document.body=new E("body");document.hidden=false;
globalThis.document=document;
const window=new EventTarget();globalThis.window=window;globalThis.parent=window;
globalThis.location={origin:"https://example.test"};
globalThis.matchMedia=()=>({matches:true});
const stored=new Map();globalThis.localStorage={getItem:k=>stored.get(k)||null,setItem:(k,v)=>stored.set(k,v)};
const sent=[];const host={setInputState(state){sent.push(state);}};
const controller=installController(host);
function all(e){return [e,...e.children.flatMap(all)];}
const find=(fn)=>all(get("dropZone")).find(fn);
const btn=name=>find(x=>x.attrs["aria-label"]===name&&x.tagName==="BUTTON");
const last=()=>sent.at(-1);
function fire(el,type,props={}){const event=new Event(type,{cancelable:true});for(const [key,value] of Object.entries(props))Object.defineProperty(event,key,{value});el.dispatchEvent(event);}
const a=btn("A"),l=btn("L");assert.ok(a&&l);
fire(a,"pointerdown",{pointerId:1,button:0});
fire(l,"pointerdown",{pointerId:2,button:0});
assert.equal(last().mask,BUTTONS.A|BUTTONS.L);
assert.equal(last().triggerLeft,255);assert.equal(last().analogA,255);
fire(a,"pointerup",{pointerId:1});assert.equal(last().mask,BUTTONS.L);
// Browser loses pointer capture; ensure neutral state.
fire(l,"lostpointercapture",{pointerId:2});assert.deepEqual(last(),NEUTRAL);
const ring=find(x=>x.className==="emu-stick-ring");
fire(ring,"pointerdown",{pointerId:3,button:0,clientX:80,clientY:20});
assert.ok(last().stickX>128&&last().stickY>128);
host.setInputState({...NEUTRAL,mask:BUTTONS.Z});
assert.equal(last().mask,BUTTONS.Z);assert.ok(last().stickX>128);
fire(ring,"pointercancel",{pointerId:3});assert.equal(last().stickX,128);assert.equal(last().mask,BUTTONS.Z);
host.setInputState(NEUTRAL);
// Keyboard uses the same actual host API.
fire(window,"keydown",{code:"KeyW",repeat:false});fire(window,"keydown",{code:"KeyX",repeat:false});
assert.equal(last().mask,BUTTONS.STICK_UP|BUTTONS.A);
assert.equal(last().stickY,224);
fire(window,"keyup",{code:"KeyW"});assert.equal(last().stickY,128);
fire(window,"blur");assert.deepEqual(last(),NEUTRAL);
// Hide pad while holding a button and check saved preference + release.
fire(a,"pointerdown",{pointerId:5,button:0});assert.equal(last().mask,BUTTONS.A);
btn("터치 컨트롤러 표시 전환").click();assert.deepEqual(last(),NEUTRAL);
assert.equal(JSON.parse(stored.get("emu-dolphin-controller-v1")).visibility,"off");
controller.release();
console.log("PASS: actual controller event wiring, independent simultaneous fingers, cancel/lost capture, physical input merge, key release and hiding.");
