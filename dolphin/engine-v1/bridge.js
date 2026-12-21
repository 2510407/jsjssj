// GPL-2.0-or-later. EMU HUB adapter for the pinned wasm-dolphin frontend.
import {installController} from "./controller.js?v=1";
const channel="emu-dolphin-v1";
let controller;
const send=(type,message)=>{if(parent!==window)parent.postMessage({channel,type,message},location.origin);};
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let pending=false;
async function boot(file,button){
 button.disabled=true;button.textContent="Dolphin 부팅 중…";send("booting");
 try{
  const input=document.getElementById("romInput"),host=window.__host;
  const dt=new DataTransfer();dt.items.add(file);input.files=dt.files;
  // Dispatch synchronously in the real click gesture to unlock audio.
  input.dispatchEvent(new Event("change",{bubbles:true}));
  const end=Date.now()+290000;
  while(Date.now()<end){
   const status=document.getElementById("statusPill"),note=document.getElementById("mountNote");
   if(status?.classList.contains("error"))throw Error(status.textContent);
   if(host.mode==="dolphin"&&host.game?.fullCore&&host.game?.coreBoot?.accepted&&note?.textContent.includes("active")&&!note.textContent.includes("Demo WASM")){
    button.parentElement.remove();controller?.focus();send("running");return;
   }
   if(/fallback|disc mounted for adapter/i.test(status?.textContent||""))throw Error(status.textContent+" · 실제 Dolphin 디스크 부팅 실패");
   if(host.mode==="dolphin"&&host.game?.coreBoot&&!host.game.coreBoot.accepted&&note?.textContent.includes("active")&&!note.textContent.includes("Demo WASM"))throw Error(host.game.coreStatus||"디스크 부팅이 승인되지 않았습니다.");
   await sleep(250);
  }
  throw Error("실제 코어 부팅을 확인하지 못했습니다.");
 }catch(e){button.textContent="부팅 실패 · 라이브러리에서 다시 시도하세요";send("error",e.message);}
}
try{
 await import("./src/app.js");
 // Wait for the frontend's asynchronous demo initialization and adapter probe.
 const end=Date.now()+90000;
 while(!window.__host?.running&&Date.now()<end){
  const status=document.getElementById("statusPill");
  if(status?.classList.contains("error"))throw Error(status.textContent);
  await sleep(150);
 }
 if(!window.__host?.running)throw Error("Dolphin 초기화 시간 초과");
 if(!await window.__host.adapterAvailable())throw Error("Dolphin 코어 파일을 불러오지 못했습니다.");
 controller=installController(window.__host,{channel});
 if(parent!==window){
  window.addEventListener("message",e=>{
   if(e.source!==parent||e.origin!==location.origin||e.data?.channel!==channel||e.data.type!=="mount"||pending||!(e.data.file instanceof File)||!e.data.file.size)return;
   pending=true;
   const file=e.data.file,bar=document.createElement("div"),button=document.createElement("button");
   bar.style.cssText="position:sticky;top:0;z-index:9999;background:#202a43;color:#fff;padding:12px;text-align:center";
   button.type="button";button.textContent="▶ 게임 시작";button.style.cssText="padding:12px 24px;background:#5765dd;border:0;color:white;border-radius:8px;font-weight:700;cursor:pointer";
   bar.append(button);document.body.prepend(bar);
   // Avoid changing discs behind the parent library's play statistics.
   document.getElementById("romInput").disabled=true;
   const drop=document.getElementById("dropZone");
   for(const event of ["drop","dragover"])drop?.addEventListener(event,x=>{x.preventDefault();x.stopImmediatePropagation();},true);
   button.addEventListener("click",()=>boot(file,button),{once:true});button.focus();
  });
  send("ready");
 }
}catch(e){send("error",e.message||"엔진 모듈 로딩 실패");}
