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
 // WebGPU is optional: the pinned core supports software rendering with WebGL/Canvas presentation.
 const hasGPU=!!navigator.gpu;
 let presenter="webgl";
 try{const canvas=document.createElement("canvas");const gl=canvas.getContext("webgl2")||canvas.getContext("webgl");if(!gl)presenter="2d";else gl.getExtension("WEBGL_lose_context")?.loseContext();}catch{presenter="2d";}
 // Auto per-game hardware profiles were measured on desktop. Mobile GPU
 // drivers can show corrupt/black output even when the disc boots.
 const mobile=matchMedia("(pointer: coarse)").matches||(/Android|iPhone|iPad/i.test(navigator.userAgent||""));
 const PROFILE_KEY="emu-dolphin-launch-mode-v1";
 const profileNames={auto:"자동 / 게임별 최적화",compat:"모바일 호환",safe:"안정 모드"};
 const validProfile=mode=>Object.hasOwn(profileNames,mode);
 let initialProfile=mobile?"compat":"auto";
 try{const saved=localStorage.getItem(PROFILE_KEY);if(validProfile(saved))initialProfile=saved;}catch{}
 function setProfile(mode){
  if(!validProfile(mode))mode=mobile?"compat":"auto";
  $("launch-mode").value=$("player-mode").value=mode;
  try{localStorage.setItem(PROFILE_KEY,mode);}catch{}
  return mode;
 }
 setProfile(initialProfile);
 function launchQuery(mode){
  const query=new URLSearchParams({platform:wii?"wii":"gc",ui:"3"});
  // An explicit video parameter disables upstream's per-disc GPU override.
  if(mode==="compat"||mode==="safe"||!hasGPU){
   query.set("video","software");query.set("presenter",mode==="safe"?"2d":presenter);
   if(mode!=="auto")query.set("present","half");
  }
  if(mode==="safe")query.set("nojitcache","1");
  return query;
 }
 if(!navigator.storage?.getDirectory)issues.push("OPFS");
 if(location.hostname.endsWith(".github.io"))issues.push("Cloudflare Pages 엔진 경로");
 const cap=$("capability");
 cap.textContent=issues.length?"실행 환경 미지원: "+issues.join(", "):(hasGPU?"필수 브라우저 기능 확인 완료 · 실제 속도는 기기에 따라 다릅니다.":"WebGPU 없음 · 소프트웨어 렌더링 / "+(presenter==="webgl"?"WebGL":"Canvas 2D")+" 모드로 실행을 시도합니다.");
 cap.className=issues.length?"bad":"good";
 let session=null;
 const keyCodes=new Set(["KeyX","KeyZ","KeyV","KeyB","Enter","KeyQ","KeyE","KeyC","ArrowUp","ArrowDown","ArrowLeft","ArrowRight","KeyW","KeyS","KeyA","KeyD","KeyI","KeyK","KeyJ","KeyL"]);
 const forwarded=new Set();
 const messageFrame=(data)=>session?.frame?.contentWindow?.postMessage({channel:"emu-dolphin-v1",...data},location.origin);
 function releaseForwarded(){forwarded.clear();messageFrame({type:"keys-release"});}
 // The iframe handles its own keyboard; when focus is on the host page,
 // send only the mapped game keys. Clear on focus loss / tab switching.
 for(const type of ["keydown","keyup"])window.addEventListener(type,e=>{
  if(!session?.running||!keyCodes.has(e.code))return;
  const down=type==="keydown";
  if(!down){if(forwarded.delete(e.code)){e.preventDefault();messageFrame({type:"key",code:e.code,down:false});}return;}
  if(e.ctrlKey||e.metaKey||e.altKey||e.target?.closest?.("input,select,textarea,[contenteditable=true]")||e.code==="Enter"&&e.target?.closest?.("button,a"))return;
  e.preventDefault();if(!e.repeat){forwarded.add(e.code);messageFrame({type:"key",code:e.code,down:true});}
 },true);
 window.addEventListener("blur",releaseForwarded);
 document.addEventListener("visibilitychange",()=>{if(document.hidden)releaseForwarded();});
 const playerStatus=(s,error=false)=>{$("player-status").textContent=s;$("player-status").classList.toggle("bad",error);};
 const updateStart=()=>{$("start").disabled=!!issues.length||!!session||!$("rom").files[0];};
 function timeout(s,ms,message){clearTimeout(s.timer);s.timer=setTimeout(()=>fail(s,message),ms);}
 function fail(s,message){if(session!==s||s.failed)return;s.failed=true;s.running=false;s.lastError=message;clearTimeout(s.timer);playerStatus(message+" · 다른 모드를 선택해 재시작할 수 있습니다.",true);}
 // Preserve the File/OPFS reference; only the previous engine iframe is
 // discarded so recovery does not download or copy the ROM again.
 function startAttempt(s,mode){
  releaseForwarded();clearTimeout(s.timer);s.frame?.remove();
  s.mode=setProfile(mode);s.running=false;s.failed=false;s.lastError=null;s.phase="loading";
  const frame=document.createElement("iframe");
  frame.title=platform+" Dolphin 플레이어";frame.allow="fullscreen; autoplay; gamepad; cross-origin-isolated";frame.allowFullscreen=true;
  s.frame=frame;
  playerStatus(profileNames[s.mode]+" · Dolphin 엔진 준비 중…");
  frame.src="./engine-v1/?"+launchQuery(s.mode);
  $("frame-wrap").replaceChildren(frame,$("exit-fullscreen"));
  timeout(s,120000,"엔진 로딩 시간이 초과되었습니다. 다시 시도하거나 네트워크를 확인하세요.");
 }
 function retry(){
  const s=session;if(!s)return;
  if((s.running||s.phase==="booting")&&!s.failed&&!confirm("현재 게임을 다시 시작합니다. 저장하지 않은 진행 상황은 사라질 수 있습니다. 계속할까요?"))return;
  startAttempt(s,$("player-mode").value);
 }
 function close(force=false){
  const s=session;if(!s)return;
  if(!force&&!confirm("게임을 종료할까요? 내보내지 않은 세이브는 손실될 수 있습니다."))return;
  releaseForwarded();clearTimeout(s.timer);session=null;s.frame.remove();document.body.classList.remove("dolphin-playing");if(document.fullscreenElement=== $("frame-wrap"))document.exitFullscreen().catch(()=>{});
  if(!s.everStarted)s.reject(Error(s.lastError||"실행을 취소했습니다."));
  if(s.everStarted)window.dispatchEvent(new Event("emu-game-exit"));
  $("player").classList.remove("immersive");$("player").hidden=true;$("collection").hidden=false;updateStart();
 }
 function launch(file){
  if(issues.length)return Promise.reject(Error(cap.textContent));
  if(session)return Promise.reject(Error("현재 플레이어를 먼저 종료하세요."));
  if(!(file instanceof File)||!file.size||!valid(file.name))return Promise.reject(Error("지원되는 디스크 파일을 선택하세요."));
  return new Promise((resolve,reject)=>{
   const s=session={frame:null,file,resolve,reject,running:false,everStarted:false,failed:false,phase:"loading",timer:null};
   $("player-name").textContent=file.name;$("collection").hidden=true;$("player").hidden=false;
   document.body.classList.add("dolphin-playing");
   startAttempt(s,$("launch-mode").value);$("player").scrollIntoView({block:"start"});
   $("rom").value="";updateStart();
  });
 }
 window.addEventListener("message",e=>{
  const s=session;if(!s||e.origin!==location.origin||e.source!==s.frame.contentWindow||e.data?.channel!=="emu-dolphin-v1")return;
  const {type,message}=e.data;
  if(type==="ready"&&!s.failed){
   // The upstream settings form can restart the iframe document itself.
   // Re-send the retained file on its fresh ready handshake.
   releaseForwarded();s.running=false;s.phase="gesture";clearTimeout(s.timer);playerStatus(profileNames[s.mode]+" · 아래 ‘게임 시작’을 눌러 주세요.");
   s.frame.contentWindow.postMessage({channel:"emu-dolphin-v1",type:"mount",file:s.file},location.origin);
  }else if(type==="booting"&&!s.failed&&s.phase==="gesture"){
   s.phase="booting";playerStatus("실제 Dolphin 코어 로딩 및 디스크 부팅 중…");timeout(s,300000,"부팅 시간이 초과되었습니다. 게임 형식, 네트워크, 기기 메모리를 확인하세요.");
  }else if(type==="running"&&!s.failed&&s.phase==="booting"){
   clearTimeout(s.timer);s.running=true;s.phase="running";playerStatus(profileNames[s.mode]+" · 코어 부팅 승인. 화면 이상·멈춤 시 모드를 변경하고 재시작하세요.");
   if(!s.everStarted){s.everStarted=true;window.dispatchEvent(new Event("emu-game-start"));s.resolve();}
  }else if(type==="fullscreen-exit"&&document.fullscreenElement=== $("frame-wrap"))document.exitFullscreen().catch(()=>{});else if(type==="error")fail(s,String(message||"Dolphin 엔진 실행 실패"));
 });
 $("launch-mode").addEventListener("change",()=>setProfile($("launch-mode").value));
 $("retry-player").addEventListener("click",retry);
 $("rom").addEventListener("change",updateStart);
 $("start").addEventListener("click",async()=>{try{$("local-status").textContent="";await launch($("rom").files[0]);}catch(e){$("local-status").textContent=e.message;}});
 $("close-player").addEventListener("click",()=>close());
 $("player-fullscreen").addEventListener("click",async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if($("frame-wrap").requestFullscreen)await $("frame-wrap").requestFullscreen();else throw Error("브라우저가 네이티브 전체 화면을 지원하지 않습니다.");}catch(e){$("player").classList.toggle("immersive");playerStatus("브라우저 화면에 맞춘 전체 화면 모드를 전환했습니다.");}finally{releaseForwarded();session?.frame.focus();}});
 $("exit-fullscreen").addEventListener("click",()=>{if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});else $("player").classList.remove("immersive");session?.frame.focus();});
 document.addEventListener("fullscreenchange",releaseForwarded);
 window.DolphinLite={ready:()=>!issues.length&&!session,launch};
 updateStart();
})();
