"use strict";
(()=>{
 const $=id=>document.getElementById(id);
 const wii=new URLSearchParams(location.search).get("platform")==="wii";
 const accept=wii?".iso,.rvz,.wbfs":".iso,.gcm,.rvz";
 const valid=name=>(wii?/\.(iso|rvz|wbfs)$/i:/\.(iso|gcm|rvz)$/i).test(name);
 const platform=wii?"Wii":"GameCube";
 $("platform-title").textContent=platform.toUpperCase()+" / DOLPHIN";
 document.title="EMU HUB · "+platform;
 $(wii?"wii-tab":"gc-tab").setAttribute("aria-current","page");
 $("rom").accept=$("lib-file").accept=accept;
 $("lib-file-label").textContent="게임 파일 ("+accept.replaceAll(","," / ")+")";
 const issues=[];
 if(!window.crossOriginIsolated||typeof SharedArrayBuffer==="undefined")issues.push("멀티스레드 격리 헤더(COOP/COEP)");
 if(typeof WebAssembly==="undefined")issues.push("WebAssembly");
 if(!navigator.gpu)issues.push("WebGPU");
 if(!navigator.storage?.getDirectory)issues.push("OPFS");
 if(location.hostname.endsWith(".github.io"))issues.push("Cloudflare Pages 엔진 경로");
 const cap=$("capability");
 cap.textContent=issues.length?"실행 환경 미지원: "+issues.join(", "):"필수 브라우저 기능 확인 완료 · 실제 속도는 기기에 따라 다릅니다.";
 cap.className=issues.length?"bad":"good";
 let session=null;
 const playerStatus=(s,error=false)=>{$("player-status").textContent=s;$("player-status").classList.toggle("bad",error);};
 const updateStart=()=>{$("start").disabled=!!issues.length||!!session||!$("rom").files[0];};
 function timeout(s,ms,message){clearTimeout(s.timer);s.timer=setTimeout(()=>fail(s,message),ms);}
 function fail(s,message){if(session!==s||s.failed)return;s.failed=true;clearTimeout(s.timer);playerStatus(message,true);s.reject(Error(message));}
 function close(force=false){
  const s=session;if(!s)return;
  if(!force&&!confirm("게임을 종료할까요? 내보내지 않은 세이브는 손실될 수 있습니다."))return;
  clearTimeout(s.timer);session=null;s.frame.remove();
  if(!s.running&&!s.failed)s.reject(Error("실행을 취소했습니다."));
  if(s.running)window.dispatchEvent(new Event("emu-game-exit"));
  $("player").hidden=true;$("collection").hidden=false;updateStart();
 }
 function launch(file){
  if(issues.length)return Promise.reject(Error(cap.textContent));
  if(session)return Promise.reject(Error("현재 플레이어를 먼저 종료하세요."));
  if(!(file instanceof File)||!file.size||!valid(file.name))return Promise.reject(Error("지원되는 디스크 파일을 선택하세요."));
  return new Promise((resolve,reject)=>{
   const frame=document.createElement("iframe");
   frame.title=platform+" Dolphin 플레이어";frame.allow="fullscreen; autoplay; cross-origin-isolated";frame.allowFullscreen=true;
   const s=session={frame,file,resolve,reject,running:false,failed:false,phase:"loading",timer:null};
   $("player-name").textContent=file.name;$("collection").hidden=true;$("player").hidden=false;
   playerStatus("Dolphin 엔진 준비 중…");frame.src="./engine-v1/";
   $("frame-wrap").replaceChildren(frame);$("player").scrollIntoView({block:"start"});
   $("rom").value="";updateStart();timeout(s,120000,"엔진 로딩 시간이 초과되었습니다. 다시 시도하거나 네트워크를 확인하세요.");
  });
 }
 window.addEventListener("message",e=>{
  const s=session;if(!s||e.origin!==location.origin||e.source!==s.frame.contentWindow||e.data?.channel!=="emu-dolphin-v1"||s.failed)return;
  const {type,message}=e.data;
  if(type==="ready"&&s.phase==="loading"){
   s.phase="gesture";clearTimeout(s.timer);playerStatus("아래 엔진 화면의 ‘게임 시작’ 버튼을 눌러 주세요.");
   s.frame.contentWindow.postMessage({channel:"emu-dolphin-v1",type:"mount",file:s.file},location.origin);s.file=null;
  }else if(type==="booting"&&s.phase==="gesture"){
   s.phase="booting";playerStatus("실제 Dolphin 코어 로딩 및 디스크 부팅 중…");timeout(s,300000,"부팅 시간이 초과되었습니다. 게임 형식, 네트워크, 기기 메모리를 확인하세요.");
  }else if(type==="running"&&s.phase==="booting"){
   clearTimeout(s.timer);s.running=true;s.phase="running";playerStatus("Dolphin 코어 부팅 승인 · 게임별 호환성 및 FPS는 다를 수 있습니다.");window.dispatchEvent(new Event("emu-game-start"));s.resolve();
  }else if(type==="error")fail(s,String(message||"Dolphin 엔진 실행 실패"));
 });
 $("rom").addEventListener("change",updateStart);
 $("start").addEventListener("click",async()=>{try{$("local-status").textContent="";await launch($("rom").files[0]);}catch(e){$("local-status").textContent=e.message;}});
 $("close-player").addEventListener("click",()=>close());
 $("player-fullscreen").addEventListener("click",async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await $("frame-wrap").requestFullscreen();}catch(e){playerStatus("전체 화면을 사용할 수 없습니다: "+e.message,true);}});
 window.DolphinLite={ready:()=>!issues.length&&!session,launch};
 updateStart();
})();
