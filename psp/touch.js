"use strict";
(()=>{
 const wrap=document.getElementById("gameWrap");
 if(!wrap)return;
 const psp=document.body.dataset.platform==="psp",key="emu-touch-"+(psp?"psp":"nds");
 const make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
 const btn=(text,cls,label)=>{const b=make("button",cls,text);b.type="button";b.setAttribute("aria-label",label||text);return b;};
 const layer=make("div","emu-touch-layer");layer.hidden=true;
 const bar=make("div","emu-touch-toolbar"),toggle=btn("터치 패드","emu-pad-toggle");toggle.hidden=true;toggle.setAttribute("aria-pressed","false");bar.append(toggle);
 const left=make("div","emu-pad-left"),right=make("div","emu-pad-right"),mid=make("div","emu-pad-mid");
 const pointers=new Map(),sent=new Map();let manager=null,enabled=false,started=false;
 let preference=null;try{preference=localStorage.getItem(key);}catch{}
 function transmit(){
   if(!manager)return;
   const merged=new Map();
   for(const state of pointers.values())for(const [id,value] of state)merged.set(id,Math.max(value,merged.get(id)||0));
   for(const id of new Set([...sent.keys(),...merged.keys()])){
     const value=merged.get(id)||0;if(value===(sent.get(id)||0))continue;
     try{manager.simulateInput(0,id,value);if(value)sent.set(id,value);else sent.delete(id);}catch(e){console.warn("Touch input",e);}
   }
 }
 function clear(){pointers.clear();transmit();layer.querySelectorAll(".is-pressed").forEach(b=>b.classList.remove("is-pressed"));layer.querySelectorAll(".emu-stick-knob").forEach(n=>n.style.transform="translate(-50%,-50%)");}
 function bindPointer(target,calculate,reset,single=false){
   const owned=new Set();
   function release(e){if(!owned.delete(e.pointerId))return;pointers.delete(e.pointerId);transmit();if(!owned.size){target.classList.remove("is-pressed");reset?.();}}
   target.addEventListener("pointerdown",e=>{if(!enabled||!started||e.button!==0)return;if(single&&[...owned].some(id=>pointers.has(id)))return;for(const id of owned)if(!pointers.has(id))owned.delete(id);e.preventDefault();e.stopPropagation();owned.add(e.pointerId);try{target.setPointerCapture(e.pointerId);}catch{}target.classList.add("is-pressed");pointers.set(e.pointerId,calculate(e));transmit();});
   target.addEventListener("pointermove",e=>{if(!owned.has(e.pointerId)||!pointers.has(e.pointerId))return;e.preventDefault();pointers.set(e.pointerId,calculate(e));transmit();});
   for(const t of ["pointerup","pointercancel","lostpointercapture"])target.addEventListener(t,release);
   target.addEventListener("contextmenu",e=>e.preventDefault());
 }
 function digital(text,id,cls,label){const b=btn(text,"emu-pad-button "+(cls||""),label);bindPointer(b,()=>new Map([[id,1]]));return b;}
 function stick(analog){
   const outer=make("div","emu-stick"+(analog?" analog":" digital"));outer.setAttribute("role","group");outer.setAttribute("aria-label",analog?"아날로그 스틱":"방향 조이스틱");
   const knob=make("div","emu-stick-knob");outer.append(knob);
   bindPointer(outer,e=>{
     const rect=outer.getBoundingClientRect(),radius=Math.max(1,Math.min(rect.width,rect.height)*.34);
     let x=(e.clientX-rect.left-rect.width/2)/radius,y=(e.clientY-rect.top-rect.height/2)/radius;
     const len=Math.hypot(x,y);if(len>1){x/=len;y/=len;}
     knob.style.transform="translate(calc(-50% + "+(x*radius)+"px),calc(-50% + "+(y*radius)+"px))";
     if(analog){const val=a=>Math.round(Math.max(0,(a-.12)/.88)*32767);return new Map([[19,val(-y)],[18,val(y)],[17,val(-x)],[16,val(x)]]);}
     const d=.28;return new Map([[4,y<-d?1:0],[5,y>d?1:0],[6,x<-d?1:0],[7,x>d?1:0]]);
   },()=>{knob.style.transform="translate(-50%,-50%)";},true);
   return outer;
 }
 const shoulders=make("div","emu-shoulders");shoulders.append(digital("L",10,"shoulder","왼쪽 숄더 L"),digital("R",11,"shoulder","오른쪽 숄더 R"));
 const dpad=make("div","emu-dpad");
 for(const [t,id,cls] of [["▲",4,"up"],["◀",6,"left"],["▶",7,"right"],["▼",5,"down"]])dpad.append(digital(t,id,"dir "+cls));
 left.append(dpad,stick(psp));
 const face=make("div","emu-face");
 const buttons=psp?[["△",9,"up","세모"],["□",1,"left","네모"],["○",8,"right","동그라미"],["×",0,"down","엑스"]]:[["X",9,"up"],["Y",1,"left"],["A",8,"right"],["B",0,"down"]];
 for(const [t,id,cls,label] of buttons)face.append(digital(t,id,"face "+cls,label));
 right.append(face);mid.append(digital("SELECT",2,"small"),digital("START",3,"small"));
 layer.append(shoulders,left,mid,right);wrap.append(layer,bar);
 function setEnabled(value,save=false){clear();enabled=!!value&&started&&!!manager;layer.hidden=!enabled;wrap.classList.toggle("emu-pad-on",enabled);toggle.setAttribute("aria-pressed",String(enabled));toggle.textContent=enabled?"터치 패드 끄기":"터치 패드 켜기";if(save)try{localStorage.setItem(key,value?"on":"off");}catch{}}
 toggle.addEventListener("click",()=>{if(!manager)return;setEnabled(!enabled,true);});
 window.addEventListener("emu-game-start",()=>{
   started=true;manager=window.EJS_emulator?.gameManager;
   if(typeof manager?.simulateInput!=="function"){manager=null;return;} // Leave the emulator's native controls available.
   wrap.classList.add("emu-custom-input");toggle.hidden=false;
   const auto=matchMedia("(pointer: coarse)").matches||((navigator.maxTouchPoints||0)>0&&matchMedia("(max-width: 900px)").matches);
   setEnabled(preference===null?auto:preference==="on");
 });
 window.addEventListener("emu-game-exit",()=>{setEnabled(false);started=false;manager=null;toggle.hidden=true;wrap.classList.remove("emu-custom-input");});
 window.addEventListener("blur",clear);window.addEventListener("pagehide",clear);
 document.addEventListener("visibilitychange",()=>{if(document.hidden)clear();});
 document.addEventListener("fullscreenchange",clear);
})();
