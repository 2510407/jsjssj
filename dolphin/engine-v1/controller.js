// GPL-2.0-or-later. Custom controls connected to the actual Dolphin input state.
import {NEUTRAL,knownKey,stickFromPoint,mixPadState,samePadState,controlsFromSources} from "./pad-state.js?v=1";
const PREF="emu-dolphin-controller-v1";
const $=id=>document.getElementById(id);
const elem=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
function button(label,cls,aria=label){const b=elem("button",cls,label);b.type="button";b.setAttribute("aria-label",aria);return b;}
export function installController(host,{channel="emu-dolphin-v1"}={}){
 if(!host||typeof host.setInputState!=="function")throw Error("Dolphin 입력 API를 찾을 수 없습니다.");
 const coarse=matchMedia("(pointer: coarse)").matches||navigator.maxTouchPoints>0;
 let prefs={visibility:"auto",scale:100,opacity:76};
 try{const saved=JSON.parse(localStorage.getItem(PREF));if(saved&&typeof saved==="object"){
  if(["auto","on","off"].includes(saved.visibility))prefs.visibility=saved.visibility;
  if(Number.isFinite(saved.scale))prefs.scale=Math.max(75,Math.min(125,saved.scale));
  if(Number.isFinite(saved.opacity))prefs.opacity=Math.max(20,Math.min(100,saved.opacity));
 }}catch{}
 const crt=$("dropZone"),screen=$("screen");
 const localKeys=new Set(),remoteKeys=new Set(),pointers=new Map(),sticks={main:null,c:null};
 let native={...NEUTRAL},last=null,enabled=false;
 const write=host.setInputState.bind(host);
 const current=()=>controlsFromSources(localKeys,remoteKeys,pointers.values());
 // Preserve upstream physical-gamepad polling and merge it with keyboard,
 // independent multi-touch buttons and exact analog stick coordinates.
 function flush(force=false){
  const merged=mixPadState(native,current(),{main:sticks.main?.value,c:sticks.c?.value});
  if(force||!samePadState(last,merged)){last=merged;write(merged);}
 }
 host.setInputState=state=>{native={...NEUTRAL,...state};flush();};
 const pad=elem("section","emu-touch-pad");pad.setAttribute("aria-label","가상 GameCube 컨트롤러");
 const tools=elem("div","emu-pad-tools");
 const toggle=button("터치","emu-pad-toggle","터치 컨트롤러 표시 전환");
 const gear=button("⚙","emu-pad-gear","조작 설정 및 키보드 안내");
 const fsExit=button("⛶","emu-pad-exit","전체 화면 종료");
 fsExit.addEventListener("click",()=>{if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});else if(parent!==window)parent.postMessage({channel,type:"fullscreen-exit"},location.origin);});
 tools.append(toggle,gear,fsExit);crt.append(tools,pad);
 const left=elem("div","emu-pad-side"),right=elem("div","emu-pad-side"),mid=elem("div","emu-pad-mid");
 const shoulderLeft=elem("div","emu-shoulders"),shoulderRight=elem("div","emu-shoulders");
 const pressedElements=new Map(),stickElements={};
 const setVisual=()=>{for(const [name,el] of pressedElements){const active=[...pointers.values()].includes(name);el.classList.toggle("held",active);el.setAttribute("aria-pressed",String(active));}};
 function releasePointer(id){if(pointers.delete(id)){setVisual();flush();}for(const name of ["main","c"])if(sticks[name]?.id===id){sticks[name]=null;stickElements[name]?.knob.style.setProperty("--dx","0px");stickElements[name]?.knob.style.setProperty("--dy","0px");flush();}}
 function padButton(name,label= name,cls=""){
  const b=button(label,"emu-pad-btn "+cls,name.replace("D_","D-pad "));b.setAttribute("aria-pressed","false");pressedElements.set(name,b);
  b.addEventListener("pointerdown",e=>{if(!enabled||e.button!==0)return;e.preventDefault();e.stopPropagation();b.setPointerCapture(e.pointerId);pointers.set(e.pointerId,name);setVisual();flush();});
  for(const ev of ["pointerup","pointercancel","lostpointercapture"])b.addEventListener(ev,e=>releasePointer(e.pointerId));
  b.addEventListener("contextmenu",e=>e.preventDefault());return b;
 }
 function analog(name,label){
  const base=elem("div","emu-stick "+(name==="c"?"emu-stick-c":""));base.setAttribute("role","group");base.setAttribute("aria-label",label);
  const ring=elem("div","emu-stick-ring"),knob=elem("span","emu-stick-knob",name==="c"?"C":"");ring.append(knob);base.append(ring,elem("span","emu-stick-label",label));stickElements[name]={knob};
  function move(e){const r=ring.getBoundingClientRect(),radius=Math.min(r.width,r.height)*.39,value=stickFromPoint(e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2,radius);sticks[name]={id:e.pointerId,value};knob.style.setProperty("--dx",value.dx*radius+"px");knob.style.setProperty("--dy",value.dy*radius+"px");flush();}
  ring.addEventListener("pointerdown",e=>{if(!enabled||e.button!==0||sticks[name])return;e.preventDefault();e.stopPropagation();ring.setPointerCapture(e.pointerId);move(e);});
  ring.addEventListener("pointermove",e=>{if(sticks[name]?.id!==e.pointerId)return;e.preventDefault();move(e);});
  for(const ev of ["pointerup","pointercancel","lostpointercapture"])ring.addEventListener(ev,e=>releasePointer(e.pointerId));
  ring.addEventListener("contextmenu",e=>e.preventDefault());return base;
 }
 shoulderLeft.append(padButton("L","L","shoulder"));
 shoulderRight.append(padButton("Z","Z","shoulder"),padButton("R","R","shoulder"));
 const dpad=elem("div","emu-dpad");for(const [key,label,cls] of [["D_UP","▲","up"],["D_LEFT","◀","left"],["D_RIGHT","▶","right"],["D_DOWN","▼","down"]])dpad.append(padButton(key,label,cls));
 const face=elem("div","emu-face");for(const [key,cls] of [["Y","y"],["X","x"],["B","b"],["A","a"]])face.append(padButton(key,key,cls));
 left.append(shoulderLeft,analog("main","스틱"),dpad);right.append(shoulderRight,face,analog("c","C 스틱"));mid.append(padButton("START","START","start"));
 pad.append(left,mid,right);
 const settings=elem("div","emu-pad-settings");settings.hidden=true;settings.setAttribute("role","dialog");settings.setAttribute("aria-label","컨트롤러 설정");
 const heading=elem("div","emu-settings-head");heading.append(elem("strong","","조작 설정"));const done=button("닫기","emu-settings-close");heading.append(done);
 const options=elem("div","emu-pad-options");const visibility=elem("select");visibility.setAttribute("aria-label","터치 컨트롤러 표시");
 for(const [v,label] of [["auto","자동 (터치 기기)"],["on","항상 표시"],["off","숨기기"]]){const opt=elem("option","",label);opt.value=v;visibility.append(opt);}
 const makeRange=(title,field,min,max)=>{const wrap=elem("label","emu-range");const row=elem("span","emu-range-title",title),value=elem("output","",prefs[field]+"%");row.append(value);const input=elem("input");input.type="range";input.min=min;input.max=max;input.step=5;input.value=prefs[field];input.setAttribute("aria-label",title);wrap.append(row,input);input.addEventListener("input",()=>{prefs[field]=Number(input.value);value.textContent=prefs[field]+"%";applyPrefs();});return wrap;};
 options.append(visibility,makeRange("버튼 크기","scale",75,125),makeRange("투명도","opacity",20,100));
 const keys=elem("div","emu-key-grid");for(const [control,key] of [["메인 스틱","W A S D"],["D-pad","↑ ↓ ← →"],["A / B / X / Y","X / Z / V / B"],["L / R / Z","Q / E / C"],["C 스틱","I J K L"],["START","Enter"]]){keys.append(elem("span","",control),elem("kbd","",key));}
 const quick=elem("div","emu-pad-quick");
 for(const [label,id] of [["일시정지 / 재개","runButton"],["소리","muteButton"],["세이브 내보내기","dlStateButton"]]){const action=button(label,"emu-quick-btn");action.addEventListener("click",()=>$(id)?.click());quick.append(action);}
 settings.append(heading,options,quick,elem("h3","","PC 키보드"),keys,elem("p","emu-input-note","Wii는 GameCube 컨트롤러 호환 게임에 한해 조작 가능하며 Wii 리모컨·모션 입력은 미지원입니다."));
 crt.append(settings);
 function resetInputs(){pointers.clear();localKeys.clear();remoteKeys.clear();for(const name of ["main","c"]){sticks[name]=null;stickElements[name].knob.style.setProperty("--dx","0px");stickElements[name].knob.style.setProperty("--dy","0px");}setVisual();flush();}
 function applyPrefs(){
  const next=prefs.visibility==="on"||(prefs.visibility==="auto"&&coarse);
  if(enabled&&!next)resetInputs();enabled=next;pad.hidden=!enabled;crt.classList.toggle("emu-touch-active",enabled);
  toggle.textContent=enabled?"터치 ON":"터치 OFF";toggle.setAttribute("aria-pressed",String(enabled));visibility.value=prefs.visibility;
  crt.style.setProperty("--emu-pad-scale",prefs.scale/100);crt.style.setProperty("--emu-pad-opacity",prefs.opacity/100);
  try{localStorage.setItem(PREF,JSON.stringify(prefs));}catch{}
 }
 visibility.addEventListener("change",()=>{prefs.visibility=visibility.value;applyPrefs();});
 toggle.addEventListener("click",()=>{prefs.visibility=enabled?"off":"on";applyPrefs();});
 function openSettings(){resetInputs();settings.hidden=false;done.focus();}
 function closeSettings(){settings.hidden=true;screen.focus({preventScroll:true});}
 gear.addEventListener("click",()=>settings.hidden?openSettings():closeSettings());done.addEventListener("click",closeSettings);
 const topbar=$("panelToggle")?.parentElement;const shortcut=button("조작","icon-button emu-controls-shortcut","조작 설정 및 키보드 안내");shortcut.addEventListener("click",()=>settings.hidden?openSettings():closeSettings());topbar?.append(shortcut);
 function interactive(target){return target instanceof Element&&!!target.closest("input,select,textarea,[contenteditable=true]");}
 screen.tabIndex=0;
 // Capture our known key codes before upstream's document-wide handler.
 // Do not turn slider adjustments / form navigation into game inputs.
 for(const type of ["keydown","keyup"])window.addEventListener(type,e=>{
  if(!knownKey(e.code))return;
  e.stopImmediatePropagation();
  if(type==="keyup"){const held=localKeys.delete(e.code);if(held){e.preventDefault();flush();}return;}
  if(e.ctrlKey||e.metaKey||e.altKey||!settings.hidden||interactive(e.target)||(e.code==="Enter"&&e.target?.closest?.("button,a")))return;
  e.preventDefault();if(!e.repeat){localKeys.add(e.code);flush();}
 },true);
 window.addEventListener("message",e=>{
  if(parent===window||e.source!==parent||e.origin!==location.origin||e.data?.channel!==channel)return;
  if(e.data.type==="keys-release"){remoteKeys.clear();flush();}
  if(e.data.type==="key"&&knownKey(e.data.code)&&typeof e.data.down==="boolean"){
   if(e.data.down&&settings.hidden)remoteKeys.add(e.data.code);else remoteKeys.delete(e.data.code);flush();
  }
 });
 window.addEventListener("blur",resetInputs);
 document.addEventListener("visibilitychange",()=>{if(document.hidden)resetInputs();});
 document.addEventListener("fullscreenchange",()=>{resetInputs();screen.focus({preventScroll:true});});
 window.addEventListener("pagehide",resetInputs);
 window.addEventListener("resize",()=>{if(document.hidden)resetInputs();});
 screen.addEventListener("pointerdown",()=>screen.focus({preventScroll:true}));
 // Preserve the real pad state on boot / adapter replacement.
 applyPrefs();flush(true);
 if(coarse){document.body.classList.add("emu-mobile");if($("panelToggle")?.getAttribute("aria-expanded")==="true")$("panelToggle").click();if($("overlayToggle")?.getAttribute("aria-pressed")==="true")$("overlayToggle").click();}
 return {focus(){screen.focus({preventScroll:true});flush(true);},release:resetInputs};
}
