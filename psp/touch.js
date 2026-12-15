"use strict";
(()=>{
 const wrap=document.getElementById("gameWrap");
 if(!wrap)return;
 const psp=document.body.dataset.platform==="psp",key="emu-touch-"+(psp?"psp":"nds");
 const make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
 const btn=(text,cls,label)=>{const b=make("button",cls,text);b.type="button";b.setAttribute("aria-label",label||text);return b;};
 const layer=make("div","emu-touch-layer");layer.hidden=true;
 const bar=make("div","emu-touch-toolbar"),toggle=btn("터치 패드","emu-pad-toggle");toggle.hidden=true;toggle.setAttribute("aria-pressed","false");bar.append(toggle);
 const settingsKey=key+"-appearance-v1";
 const defaults={transparency:0,size:100};
 function normalizeSettings(value){
   const clamp=(v,lo,hi,fallback)=>typeof v==="number"&&Number.isFinite(v)?Math.min(hi,Math.max(lo,Math.round(v/5)*5)):fallback;
   return {transparency:clamp(value?.transparency,0,80,defaults.transparency),size:clamp(value?.size,70,130,defaults.size)};
 }
 let appearance={...defaults};
 try{appearance=normalizeSettings(JSON.parse(localStorage.getItem(settingsKey)||"null"));}catch{}
 const settingsButton=btn("⚙ 패드 설정","emu-pad-settings-button","터치 패드 투명도 및 크기 설정");
 settingsButton.hidden=true;settingsButton.setAttribute("aria-expanded","false");settingsButton.setAttribute("aria-controls","emu-pad-settings");bar.append(settingsButton);
 const panel=make("section","emu-pad-settings");panel.id="emu-pad-settings";panel.hidden=true;panel.setAttribute("aria-label","터치 패드 설정");
 const panelHead=make("div","emu-pad-settings-head"),closeSettings=btn("닫기","emu-pad-settings-close");panelHead.append(make("strong","","터치 패드 설정"),closeSettings);
 function range(label,name,min,max){
   const row=make("label","emu-pad-range"),header=make("span","emu-pad-range-title"),out=make("output","emu-pad-value"),input=make("input");
   input.type="range";input.min=String(min);input.max=String(max);input.step="5";input.id="emu-pad-"+name;input.setAttribute("aria-label",label);out.htmlFor=input.id;
   header.append(make("span","",label),out);row.append(header,input);
   input.addEventListener("input",()=>{appearance=normalizeSettings({...appearance,[name]:Number(input.value)});applyAppearance(true);});
   return {row,input,out};
 }
 const opacityRange=range("투명도","transparency",0,80),sizeRange=range("크기","size",70,130),resetAppearance=btn("기본값 복원","emu-pad-settings-reset");
 panel.append(panelHead,opacityRange.row,sizeRange.row,make("p","emu-pad-settings-note","투명도가 높을수록 버튼이 흐려집니다. PSP와 NDS 설정은 따로 저장됩니다."),resetAppearance);
 function applyAppearance(save=false){
   layer.style.setProperty("--emu-pad-opacity",String(1-appearance.transparency/100));
   layer.style.setProperty("--emu-pad-scale",String(appearance.size/100));
   opacityRange.input.value=String(appearance.transparency);opacityRange.out.textContent=appearance.transparency+"%";
   sizeRange.input.value=String(appearance.size);sizeRange.out.textContent=appearance.size+"%";
   if(save)try{localStorage.setItem(settingsKey,JSON.stringify(appearance));}catch{}
 }
 function showSettings(show){clear();panel.hidden=!show;settingsButton.setAttribute("aria-expanded",String(show));}
 settingsButton.addEventListener("click",()=>{if(enabled)showSettings(panel.hidden);});
 closeSettings.addEventListener("click",()=>{showSettings(false);settingsButton.focus();});
 panel.addEventListener("keydown",e=>{if(e.key==="Escape"){e.preventDefault();showSettings(false);settingsButton.focus();}});
 resetAppearance.addEventListener("click",()=>{appearance={...defaults};applyAppearance(true);});
 applyAppearance();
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
 layer.append(shoulders,left,mid,right);wrap.append(layer,bar,panel);
 function setEnabled(value,save=false){clear();enabled=!!value&&started&&!!manager;layer.hidden=!enabled;settingsButton.hidden=!enabled;if(!enabled)showSettings(false);wrap.classList.toggle("emu-pad-on",enabled);toggle.setAttribute("aria-pressed",String(enabled));toggle.textContent=enabled?"터치 패드 끄기":"터치 패드 켜기";if(save)try{localStorage.setItem(key,value?"on":"off");}catch{}}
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
