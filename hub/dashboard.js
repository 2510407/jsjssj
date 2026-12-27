"use strict";
(() => {
 const id=x=>document.getElementById(x);
 const views=["home","cloud","settings"];
 const icons={nds:["DS","Nintendo DS","DeSmuME · melonDS","../?platform=nds"],psp:["PSP","PSP","PPSSPP","../psp/"],gc:["GC","GameCube","Dolphin · 실험 지원","../dolphin/?platform=gc"],wii:["Wii","Wii","Dolphin · 실험 지원","../dolphin/?platform=wii"]};
 const last=()=>{try{return localStorage.getItem("emu-hub-last-platform-v1");}catch{return null;}};
 const show=()=>{
  const view=views.includes(location.hash.slice(1))?location.hash.slice(1):"home";
  for(const v of views)id(v+"-view").hidden=v!==view;
  document.querySelectorAll("[data-view]").forEach(a=>{if(a.dataset.view===view)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");});
  if(id("quick-dialog").open)id("quick-dialog").close();
 };
 function updateContinue(){const platform=Object.hasOwn(icons,last())?last():"nds",d=icons[platform];id("continue-card").dataset.platform=platform;id("continue-label").textContent=last()&&Object.hasOwn(icons,last())?"최근 방문한 콘솔":"추천 콘솔";id("continue-symbol").textContent=d[0];id("continue-name").textContent=d[1];id("continue-detail").textContent=d[2];id("continue-link").href=d[3];id("continue-link").dataset.platform=platform;}
 updateContinue();window.addEventListener("pageshow",updateContinue);
 document.querySelectorAll("a[data-platform]").forEach(a=>a.addEventListener("click",()=>{try{localStorage.setItem("emu-hub-last-platform-v1",a.dataset.platform);}catch{}}));
 window.addEventListener("hashchange",show);show();
 const clock=()=>{id("hub-clock").textContent=new Intl.DateTimeFormat("ko-KR",{hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date());};clock();setInterval(clock,20000);
 id("theme").value=window.EmuAppearance?.theme()||"teal";id("motion").checked=window.EmuAppearance?.motion()??true;
 id("theme").addEventListener("change",e=>window.EmuAppearance?.setTheme(e.target.value));
 id("motion").addEventListener("change",e=>window.EmuAppearance?.setMotion(e.target.checked));
 const quick=id("quick-dialog");id("quick-menu").onclick=()=>quick.open?quick.close():quick.showModal();id("close-quick").onclick=()=>quick.close();
 quick.querySelectorAll("a").forEach(a=>a.onclick=()=>quick.close());
 document.querySelectorAll("[data-fullscreen]").forEach(b=>{if(!document.fullscreenEnabled)b.disabled=true;b.addEventListener("click",async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{b.textContent="전체 화면을 사용할 수 없습니다";}});});
 document.addEventListener("fullscreenchange",()=>document.querySelectorAll("[data-fullscreen]").forEach(b=>b.textContent=document.fullscreenElement?"전체 화면 종료":"전체 화면"));
 const chip=id("connection-chip"),state=()=>{const s=id("status").dataset.state||"checking";chip.dataset.state=s;chip.lastChild.textContent=s==="connected"?" 클라우드 연결됨":s==="login"?" 클라우드 로그인 필요":s==="local"?" 로컬 모드":" 연결 확인 중";};
 new MutationObserver(state).observe(id("status"),{attributes:true,attributeFilter:["data-state"]});state();
})();
