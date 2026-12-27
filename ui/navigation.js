"use strict";
(() => {
 const root=document.documentElement;
 const keys={theme:"emu-hub-theme-v1",motion:"emu-hub-motion-v1"};
 const get=(k,d)=>{try{return localStorage.getItem(k)||d;}catch{return d;}};
 const set=(k,v)=>{try{localStorage.setItem(k,v);}catch{}};
 const theme=()=>["teal","blue","amber"].includes(get(keys.theme,"teal"))?get(keys.theme,"teal"):"teal";
 const apply=()=>{root.dataset.theme=theme();root.dataset.motion=get(keys.motion,"on")==="off"?"off":"on";};
 apply();
 window.EmuAppearance={theme:()=>root.dataset.theme,motion:()=>root.dataset.motion!=="off",setTheme(v){if(["teal","blue","amber"].includes(v)){set(keys.theme,v);root.dataset.theme=v;}},setMotion(v){set(keys.motion,v?"on":"off");root.dataset.motion=v?"on":"off";}};
 const isHub=document.body.dataset.page==="hub";
 const platform=document.body.dataset.platform==="dolphin"?(new URLSearchParams(location.search).get("platform")==="wii"?"wii":"gc"):document.body.dataset.platform;
 if(!isHub&&platform){set("emu-hub-last-platform-v1",platform);}
 const active=()=>!document.hidden&&!document.querySelector("#gameWrap:not([hidden]),#player:not([hidden])");
 const modal=()=>document.querySelector("dialog[open]");
 const scope=()=>modal()||document;
 const visible=e=>e instanceof HTMLElement&&!e.disabled&&e.tabIndex>=0&&e.getClientRects().length>0&&!e.closest("[hidden],[inert]")&&getComputedStyle(e).visibility!=="hidden";
 const controls=()=>[...scope().querySelectorAll("a[href],button,input,select,summary,[tabindex]")].filter(visible);
 const focus=(target,pad)=>{
  if(!target)return;
  document.querySelectorAll(".pad-focus").forEach(e=>e.classList.remove("pad-focus"));
  if(pad)target.classList.add("pad-focus");
  target.focus({preventScroll:true});
  target.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"});
  if(target.classList.contains("lib-art")&&target.getAttribute("aria-pressed")!=="true")target.click();
 };
 function move(dx,dy,pad=false){
  if(!active())return false;
  const list=controls(),current=document.activeElement;
  if(!list.length)return false;
  if(!list.includes(current)){focus(list[0],pad);return true;}
  const origin=current.getBoundingClientRect(),cx=origin.left+origin.width/2,cy=origin.top+origin.height/2;
  let best=null,score=Infinity;
  for(const item of list){
   if(item===current)continue;
   const r=item.getBoundingClientRect(),x=r.left+r.width/2-cx,y=r.top+r.height/2-cy,along=x*dx+y*dy,cross=Math.abs(x*dy-y*dx);
   if(along<4)continue;
   const value=along+cross*3+(cross>along?cross:0);
   if(value<score){score=value;best=item;}
  }
  if(best)focus(best,pad);return !!best;
 }
 function back(){
  if(!active())return false;
  if(!isHub&&document.querySelector("#lib-progress:not([hidden])"))return false;
  const dialog=modal();
  if(dialog){if(dialog.id==="quick-dialog"){dialog.close();return true;}const event=new Event("cancel",{cancelable:true});if(dialog.dispatchEvent(event))dialog.close();return true;}
  if(isHub){if(location.hash&&location.hash!=="#home"){location.hash="home";return true;}document.getElementById("quick-menu")?.click();return true;}
  const home=document.querySelector(".shell-brand");if(home){location.href=home.href;return true;}return false;
 }
 function activate(){if(!active())return;const current=document.activeElement;if(visible(current)){if(current.matches("input:not([type=checkbox]):not([type=button]),select")){if(typeof current.showPicker==="function")try{current.showPicker();}catch{}return;}current.click();}else focus(controls()[0],true);}
 const arrows={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
 document.addEventListener("keydown",e=>{
  if(!active()||e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
  if(e.target.matches?.("input,textarea,select,[contenteditable=true]"))return;
  if(e.key==="Escape"){if(back())e.preventDefault();return;}
  if(arrows[e.key]){if(move(...arrows[e.key]))e.preventDefault();}
 });
 document.addEventListener("pointerdown",()=>document.querySelectorAll(".pad-focus").forEach(e=>e.classList.remove("pad-focus")));
 document.addEventListener("focusin",e=>{document.querySelectorAll(".pad-focus").forEach(el=>{if(el!==e.target)el.classList.remove("pad-focus");});});
 let previous=new Set(),nextRepeat=0,heldDirection="";
 function poll(now){
  if(!active()){previous.clear();heldDirection="";requestAnimationFrame(poll);return;}
  const pad=Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected&&p.mapping==="standard");
  if(!pad){previous.clear();heldDirection="";requestAnimationFrame(poll);return;}
  const pressed=new Set(pad.buttons.flatMap((b,i)=>b.pressed?[i]:[]));
  const x=pad.axes[0]||0,y=pad.axes[1]||0;
  const dir=pressed.has(12)?"up":pressed.has(13)?"down":pressed.has(14)?"left":pressed.has(15)?"right":Math.abs(x)>.55&&Math.abs(x)>Math.abs(y)?(x<0?"left":"right"):Math.abs(y)>.55?(y<0?"up":"down"):"";
  if(dir&&(dir!==heldDirection||now>=nextRepeat)){const v={up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]}[dir];move(...v,true);nextRepeat=now+(dir!==heldDirection?320:115);}
  heldDirection=dir;
  if(pressed.has(0)&&!previous.has(0))activate();
  if(pressed.has(1)&&!previous.has(1))back();
  if(isHub&&pressed.has(9)&&!previous.has(9))document.getElementById("quick-menu")?.click();
  previous=pressed;requestAnimationFrame(poll);
 }
 if(typeof navigator.getGamepads==="function")requestAnimationFrame(poll);
})();
