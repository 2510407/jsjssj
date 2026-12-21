"use strict";
(()=>{
const $=id=>document.getElementById(id);
const PLATFORM=new URLSearchParams(location.search).get("platform")==="wii"?"wii":"gc";
const PLATFORM_LABEL=PLATFORM==="wii"?"Wii":"GameCube";
const KEY=PLATFORM+"-library-v1";
let local=[],cloud=[],busy=false,editing=null,opfs=null,metadataOK=true;
const validName=name=>(PLATFORM==="wii"?/\.(iso|rvz|wbfs)$/i:/\.(iso|gcm|rvz)$/i).test(name);
const sizeText=n=>Number.isFinite(n)&&n>0?(n>=1073741824?(n/1073741824).toFixed(2)+" GB":(n/1048576).toFixed(1)+" MB"):"용량 미등록";
function message(msg,error=false){$("lib-message").textContent=msg;$("lib-message").classList.toggle("error",error);}
function progress(n,total){const el=$("lib-progress");el.hidden=false;if(total>0){el.max=total;el.value=n;}else el.removeAttribute("value");}
function clearProgress(){$("lib-progress").hidden=true;}
function persist(next){localStorage.setItem(KEY,JSON.stringify(next));local=next;}
function loadLocal(){try{const raw=JSON.parse(localStorage.getItem(KEY)||"[]");if(!Array.isArray(raw))throw Error("잘못된 라이브러리 데이터");local=raw.filter(x=>x&&typeof x.id==="string"&&/^[a-f0-9-]{36}$/.test(x.id)&&typeof x.filename==="string"&&validName(x.filename)&&typeof x.title==="string");}catch(e){metadataOK=false;message("라이브러리 정보를 읽지 못했습니다. 기존 저장 데이터는 덮어쓰지 않습니다: "+e.message,true);}}
async function directory(){if(!opfs)opfs=(await navigator.storage.getDirectory()).getDirectoryHandle(KEY,{create:true});return opfs;}
async function storageInfo(){try{const e=await navigator.storage.estimate();$("lib-storage").textContent="브라우저 저장 공간: "+sizeText(e.usage||0)+" 사용 / "+sizeText(e.quota||0)+" 한도 · 한도는 기기 상태에 따라 변동됩니다.";}catch{$("lib-storage").textContent="브라우저 저장 공간을 확인할 수 없습니다.";}}
async function writeStream(name,stream,total){const dir=await directory();const handle=await dir.getFileHandle(name,{create:true});let writer,reader,n=0;try{writer=await handle.createWritable();reader=stream.getReader();while(true){const {done,value}=await reader.read();if(done)break;await writer.write(value);n+=value.byteLength;progress(n,total);}if(total>0&&n!==total)throw Error("파일 크기가 예상과 다릅니다.");if(n===0)throw Error("빈 파일입니다.");await writer.close();return n;}catch(e){if(reader)await reader.cancel().catch(()=>{});if(writer)await writer.abort().catch(()=>{});await dir.removeEntry(name).catch(()=>{});throw e;}finally{if(reader)reader.releaseLock();}}
async function getFile(name,filename){const dir=await directory();const blob=await (await dir.getFileHandle(name)).getFile();return new File([blob],filename,{type:"application/octet-stream",lastModified:blob.lastModified});}
async function removeFile(name){const dir=await directory();try{await dir.removeEntry(name);}catch(e){if(e.name!=="NotFoundError")throw e;}}
async function coverData(file){if(!file)return "";if(!file.type.startsWith("image/")||file.size>12*1024*1024)throw Error("표지는 12MB 이하 이미지 파일이어야 합니다.");const bitmap=await createImageBitmap(file);try{const canvas=document.createElement("canvas");const ratio=Math.min(1,360/bitmap.width,480/bitmap.height);canvas.width=Math.max(1,Math.round(bitmap.width*ratio));canvas.height=Math.max(1,Math.round(bitmap.height*ratio));const ctx=canvas.getContext("2d");ctx.fillStyle="#17171c";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);return canvas.toDataURL("image/jpeg",0.78);}finally{bitmap.close();}}
function el(tag,cls,txt){const x=document.createElement(tag);if(cls)x.className=cls;if(txt!==undefined)x.textContent=txt;return x;}
function button(label,fn,cls=""){const b=el("button",cls,label);b.type="button";b.disabled=busy;b.addEventListener("click",fn);return b;}

const STATS_KEY=KEY+"-stats";
let armed=null,active=null,visibleSince=null;
function readStats(){try{const data=JSON.parse(localStorage.getItem(STATS_KEY)||"{}");return data&&typeof data==="object"&&!Array.isArray(data)?data:{};}catch{return {};}}
function statKey(g){return g.source+":"+g.id;}
function gameStats(g,all=readStats()){const x=all[statKey(g)]||{};return {favorite:x.favorite===true,last:Math.max(Number(x.last)||0,Number(g.lastPlayed)||0),seconds:Math.max(0,Number(x.seconds)||0),count:Math.max(0,Number(x.count)||0)};}
function mutateStats(key,fn){try{const data=readStats();data[key]=fn(data[key]||{});localStorage.setItem(STATS_KEY,JSON.stringify(data));return true;}catch{return false;}}
function toggleFavorite(g){if(busy)return;const ok=mutateStats(statKey(g),x=>({...x,favorite:!x.favorite}));if(!ok)message("즐겨찾기를 저장하지 못했습니다. 브라우저 저장 공간을 확인하세요.",true);render();}
function formatTime(s){const m=Math.floor(s/60);return m>=60?Math.floor(m/60)+"시간 "+m%60+"분":m>0?m+"분":s>0?"1분 미만":"0분";}
function checkpoint(){if(!active||visibleSince===null)return;const now=performance.now(),seconds=Math.min(30,Math.max(0,(now-visibleSince)/1000));visibleSince=now;if(seconds>0)mutateStats(active,x=>({...x,seconds:(Number(x.seconds)||0)+seconds}));}
function endSession(){checkpoint();active=null;armed=null;visibleSince=null;}
window.addEventListener("emu-game-start",()=>{if(!armed||active)return;active=armed;armed=null;mutateStats(active,x=>({...x,last:Date.now(),count:(Number(x.count)||0)+1}));visibleSince=document.hidden?null:performance.now();});
window.addEventListener("emu-game-exit",endSession);
window.addEventListener("pagehide",()=>{checkpoint();visibleSince=null;});
window.addEventListener("pageshow",()=>{if(active&&!document.hidden)visibleSince=performance.now();});
document.addEventListener("visibilitychange",()=>{if(document.hidden){checkpoint();visibleSince=null;}else if(active)visibleSince=performance.now();});
setInterval(checkpoint,15000);
function setupStatsUI(){
 const tools=$("lib-search").parentElement;
 const select=el("select");select.id="lib-sort";select.setAttribute("aria-label","정렬");
 for(const [value,label] of [["recent","최근 플레이순"],["name","제목순"],["time","플레이 시간순"],["size","용량순"],["added","최근 등록순"]]){const o=el("option","",label);o.value=value;select.append(o);}
 try{const saved=localStorage.getItem(KEY+"-sort");if([...select.options].some(o=>o.value===saved))select.value=saved;}catch{}
 select.onchange=()=>{try{localStorage.setItem(KEY+"-sort",select.value);}catch{}render();};
 tools.insertBefore(select,$("lib-count"));
 const row=el("div","lib-extra-tools"),fav=button("☆ 즐겨찾기만",()=>{favoriteOnly=!favoriteOnly;render();},"lib-favorites"),recent=button("▶ 최근 게임 실행",()=>{if(recentGame)play(recentGame);},"lib-recent");
 fav.id="lib-favorites";recent.id="lib-recent";row.append(fav,recent);tools.after(row);
 const summary=el("div","lib-summary");summary.id="lib-summary";row.after(summary);
}
let favoriteOnly=false,recentGame=null;


let selectedKey=null,visibleGames=[];
function setupConsoleUI(){
 const feature=el("section","emu-feature");
 feature.id="emu-feature";feature.setAttribute("aria-label","선택한 게임");
 $("lib-grid").after(feature);
 $("lib-grid").addEventListener("keydown",e=>{
   if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key)||e.target?.classList?.contains("lib-art")!==true)return;
   const arts=[...$("lib-grid").querySelectorAll(".lib-art")],i=arts.indexOf(e.target);
   if(i<0)return;
   const index=e.key==="Home"?0:e.key==="End"?arts.length-1:Math.max(0,Math.min(arts.length-1,i+(e.key==="ArrowRight"?1:-1)));
   e.preventDefault();arts[index]?.focus();arts[index]?.scrollIntoView({block:"nearest",inline:"nearest"});if(visibleGames[index])selectGame(visibleGames[index]);
 });
}
function selectGame(g){selectedKey=g?statKey(g):null;refreshFeature(g);}
function refreshFeature(g){
 const panel=$("emu-feature");if(!panel)return;
 panel.replaceChildren();
 for(const card of $("lib-grid").querySelectorAll(".lib-card")){
   const selected=!!g&&card.dataset.gameKey===statKey(g);card.classList.toggle("selected",selected);
   card.querySelector(".lib-art")?.setAttribute("aria-pressed",String(selected));
 }
 if(g?.cover){const art=el("img","emu-feature-art");art.alt="";art.onerror=()=>art.remove();art.src=g.cover;panel.append(art);}
 const content=el("div","emu-feature-content"),tag=el("div","emu-feature-tag",g?(g.source==="local"?"LOCAL LIBRARY":"CLOUD LIBRARY"):"YOUR COLLECTION");
 content.append(tag,el("h2","",g?g.title:"플레이할 게임을 선택하세요"));
 const actions=el("div","emu-feature-actions");
 if(g){
   const stats=gameStats(g);content.append(el("p","",(g.source==="local"?"이 기기":"클라우드")+" · "+sizeText(g.size)+" · 플레이 "+formatTime(stats.seconds)+" · "+stats.count+"회"));
   if(stats.last)content.append(el("p","","최근 실행 "+new Date(stats.last).toLocaleDateString("ko-KR")));
   actions.append(button("▶ 플레이",()=>play(g),"lib-primary"),button(stats.favorite?"★ 즐겨찾기 해제":"☆ 즐겨찾기",()=>toggleFavorite(g)));
   if(g.source==="local")actions.append(button("게임 정보 편집",()=>openDialog(g)),button("클라우드 복사",()=>copyToCloud(g)),button("삭제",()=>deleteGame(g)));else actions.append(button("캐시 삭제",()=>deleteCache(g)));
 }else{
   content.append(el("p","","게임을 등록하면 이곳에 게임 정보와 실행 버튼이 표시됩니다."));
   const add=button("＋ 게임 등록",()=>openDialog(),"lib-primary");add.disabled=busy||!metadataOK;actions.append(add);
 }
 content.append(actions);panel.append(content);
}

function render(){const q=$("lib-search").value.trim().toLowerCase(),filter=$("lib-filter").value;const all=[...local.map(x=>({...x,source:"local"})),...cloud.map(x=>({...x,source:"cloud"}))];const stored=readStats();for(const g of all)g.stats=gameStats(g,stored);
 const order=$("lib-sort")?.value||"recent",byName=(a,b)=>a.title.localeCompare(b.title,"ko");
 const sorters={recent:(a,b)=>b.stats.last-a.stats.last,name:byName,time:(a,b)=>b.stats.seconds-a.stats.seconds,size:(a,b)=>(b.size||0)-(a.size||0),added:(a,b)=>(b.addedAt||0)-(a.addedAt||0)};
 all.sort((a,b)=>Number(b.stats.favorite)-Number(a.stats.favorite)||(sorters[order]||sorters.recent)(a,b)||byName(a,b));
 recentGame=all.filter(g=>g.stats.last>0).sort((a,b)=>b.stats.last-a.stats.last)[0]||null;
 const fav=$("lib-favorites"),recent=$("lib-recent");fav.textContent=(favoriteOnly?"★":"☆")+" 즐겨찾기만";fav.setAttribute("aria-pressed",String(favoriteOnly));fav.disabled=busy;
 recent.textContent=recentGame?"▶ "+recentGame.title+" 실행":"▶ 최근 게임 실행";recent.disabled=busy||!recentGame;
 $("lib-summary").textContent="등록 "+all.length+"개 · 즐겨찾기 "+all.filter(g=>g.stats.favorite).length+"개 · 누적 "+formatTime(all.reduce((sum,g)=>sum+g.stats.seconds,0));
 const items=all.filter(x=>(!favoriteOnly||x.stats.favorite)&&(filter==="all"||x.source===filter)&&x.title.toLowerCase().includes(q));$("lib-count").textContent=items.length+" / "+all.length+"개";const grid=$("lib-grid"),oldScroll=grid.scrollLeft;grid.replaceChildren();visibleGames=items;$("lib-add").disabled=busy||!metadataOK;
if(!items.length){const empty=el("div","lib-empty");empty.append(el("b","",all.length?"검색 결과 없음":"아직 등록된 게임이 없습니다."),el("span","",all.length?"검색어나 필터를 변경하세요.":"게임 등록에서 보유한 "+PLATFORM_LABEL+" 파일을 한 번 추가하세요."));grid.append(empty);selectGame(null);return;}
for(const g of items){const card=el("article","lib-card"),art=button("",()=>selectGame(g),"lib-art");card.dataset.gameKey=statKey(g);art.setAttribute("aria-label",g.title+" 선택");art.setAttribute("aria-pressed","false");art.addEventListener("dblclick",()=>play(g));art.append(el("strong","",g.title));if(g.cover){const img=el("img");img.alt="";img.loading="lazy";img.onerror=()=>img.remove();img.src=g.cover;art.append(img);}art.append(el("span","lib-platform",PLATFORM_LABEL));const info=el("div","lib-card-info");info.append(el("h3","",g.title),el("p","",(g.source==="local"?"이 기기":"클라우드")+" · "+sizeText(g.size)));if(g.stats.last)info.append(el("p","","최근: "+new Date(g.stats.last).toLocaleDateString("ko-KR")));info.append(el("p","","플레이 "+formatTime(g.stats.seconds)+" · "+g.stats.count+"회"));const favBtn=button(g.stats.favorite?"★":"☆",()=>toggleFavorite(g),"lib-star");favBtn.setAttribute("aria-label",g.title+" 즐겨찾기");favBtn.setAttribute("aria-pressed",String(g.stats.favorite));const actions=el("div","lib-card-actions");actions.append(button("▶ 플레이",()=>play(g),"lib-primary"));if(g.source==="local"){actions.append(button("편집",()=>openDialog(g)),button("삭제",()=>deleteGame(g)));}else actions.append(button("캐시 삭제",()=>deleteCache(g)));card.append(art,favBtn,info,actions);grid.append(card);}grid.scrollLeft=oldScroll;selectGame(items.find(g=>statKey(g)===selectedKey)||items[0]||null);}
function setBusy(value){busy=value;render();$("lib-submit").disabled=value;$("lib-cancel").disabled=value;syncUploadControls();}
function openDialog(game=null){if(busy)return;editing=game;$("lib-form").reset();$("lib-dialog-title").textContent=game?"게임 정보 편집":"게임 등록";$("lib-file").disabled=!!game;$("lib-file").required=!game;$("lib-title").value=game?.title||"";$("lib-submit").textContent=game?"저장":"등록";updateDestination();$("lib-dialog").showModal();}
$("lib-add").onclick=()=>openDialog();
$("lib-cancel").onclick=()=>{if(!busy)$("lib-dialog").close();};
$("lib-dialog").addEventListener("cancel",e=>{if(busy)e.preventDefault();});
$("lib-file").onchange=()=>{const f=$("lib-file").files[0];if(f&&!$("lib-title").value)$("lib-title").value=f.name.replace(/\.[^.]+$/,"").slice(0,120);};
$("lib-search").oninput=render;$("lib-filter").onchange=render;
$("lib-form").addEventListener("submit",async e=>{e.preventDefault();if(busy||!metadataOK)return;const file=$("lib-file").files[0],title=$("lib-title").value.trim(),cover=$("lib-cover").files[0],cloudMode=!editing&&$("lib-destination").value==="cloud";if(!title)return;if(!editing&&(!file||!validName(file.name)||!file.size)){message("선택한 콘솔의 지원 디스크 파일을 선택하세요.",true);return;}
setBusy(true);$("lib-dialog").close();let created=null;try{if(cloudMode){await uploadCloud(file,title);return;}const image=cover?await coverData(cover):editing?.cover||"";if(editing){persist(local.map(g=>g.id===editing.id?{...g,title,cover:image}:g));message("게임 정보를 변경했습니다.");}else{if(!navigator.storage?.getDirectory)throw Error("이 브라우저는 OPFS 저장소를 지원하지 않습니다. 일회성 실행을 이용하세요.");try{await navigator.storage.persist();}catch{}const estimate=await navigator.storage.estimate().catch(()=>({}));if(Number.isFinite(estimate.quota)&&Number.isFinite(estimate.usage)&&estimate.quota-estimate.usage<file.size)throw Error("저장 공간이 부족합니다.");created=crypto.randomUUID();message("게임 파일을 이 기기에 저장 중…");await writeStream(created,file.stream(),file.size);persist([...local,{id:created,title,filename:file.name,size:file.size,cover:image,addedAt:Date.now()}]);created=null;message("게임 등록 완료. 이제부터 표지를 눌러 실행할 수 있습니다.");}}catch(e){if(created)await removeFile(created).catch(()=>{});message("등록 실패: "+e.message,true);}finally{editing=null;clearProgress();setBusy(false);storageInfo();}});
async function deleteGame(g){if(busy||!confirm(g.title+"의 등록 파일을 삭제할까요? 에뮬레이터 세이브는 삭제하지 않습니다."))return;setBusy(true);try{await removeFile(g.id);persist(local.filter(x=>x.id!==g.id));message("게임을 삭제했습니다.");}catch(e){message("삭제 실패: "+e.message,true);}finally{setBusy(false);storageInfo();}}
function cacheKey(g){return "cloud-"+g.id+"-"+g.version;}
async function deleteCache(g){if(busy)return;setBusy(true);try{await removeFile(cacheKey(g));message("클라우드 게임 캐시를 삭제했습니다.");}catch(e){message("캐시 삭제 실패: "+e.message,true);}finally{setBusy(false);storageInfo();}}
async function cloudFile(g){const key=cacheKey(g);try{const cached=await getFile(key,g.filename);if(cached.size>0&&(!g.size||cached.size===g.size))return cached;await removeFile(key);}catch(e){if(e.name!=="NotFoundError")throw e;}
message("클라우드 게임 데이터를 가져오는 중…");const response=await fetch(g.url,{credentials:"same-origin",cache:"no-store",redirect:"error"});if(!response.ok||!response.body)throw Error("서버 응답 "+response.status);const mime=(response.headers.get("content-type")||"").toLowerCase();if(mime.includes("text/html")||mime.includes("application/json"))throw Error("게임 파일 대신 로그인 또는 오류 페이지가 반환되었습니다.");const total=g.size||Number(response.headers.get("content-length"))||0;await writeStream(key,response.body,total);return getFile(key,g.filename);}
async function play(g){if(busy)return;if(!window.DolphinLite?.ready()){message("멀티스레드 준비 중이거나 브라우저에서 지원되지 않습니다. 아래 환경 상태를 확인하세요.",true);return;}setBusy(true);message("게임 파일 준비 중…");try{const file=g.source==="local"?await getFile(g.id,g.filename):await cloudFile(g);if(!file.size)throw Error("저장 파일이 비어 있습니다.");if(g.source==="local"&&file.size!==g.size)throw Error("저장 파일 크기가 달라졌습니다. 다시 등록하세요.");armed=statKey(g);
await window.DolphinLite.launch(file);message("게임 코어 부팅 승인 · 실제 구동은 게임별로 다릅니다.");}catch(e){armed=null;message("실행 준비 실패: "+e.message,true);}finally{clearProgress();setBusy(false);storageInfo();}}
async function catalogResponse(){
   const fallback=()=>Promise.resolve(Response.json({games:[]}));
   if(location.hostname.endsWith(".github.io"))return fallback();
   try{
     const response=await fetch("../api/library?platform="+PLATFORM,{cache:"no-store",credentials:"same-origin"});
     if(!(response.headers.get("content-type")||"").includes("application/json"))return fallback();
     if(response.status===401){message("클라우드 게임은 EMU HUB에서 로그인하면 표시됩니다.");return fallback();}
     if(response.status===503){message("클라우드 미연결 · 로컬 게임 등록은 사용 가능합니다.");return fallback();}
     return response;
   }catch{return fallback();}
 }
 async function loadCloud(){try{const response=await catalogResponse();if(!response.ok){const error=await response.json().catch(()=>({}));throw Error(error.error||"HTTP "+response.status);}const data=await response.json();if(!Array.isArray(data.games))throw Error("목록 형식 오류");const ids=new Set();cloud=data.games.flatMap(x=>{try{if(!x||typeof x.id!=="string"||!/^[a-zA-Z0-9_-]{1,64}$/.test(x.id)||ids.has(x.id)||typeof x.version!=="string"||!/^[a-zA-Z0-9_-]{1,64}$/.test(x.version)||typeof x.title!=="string"||typeof x.filename!=="string"||!validName(x.filename)||typeof x.url!=="string")return [];const url=new URL(x.url,location.href);if(url.protocol!=="https:"||url.username||url.password)return [];let cover="";if(typeof x.cover==="string"&&x.cover){const c=new URL(x.cover,location.href);if(c.protocol==="https:")cover=c.href;}ids.add(x.id);return [{id:x.id,version:x.version,title:x.title,filename:x.filename,url:url.href,size:Number.isSafeInteger(x.size)&&x.size>0?x.size:0,cover}];}catch{return [];}});render();return true;}catch(e){message("클라우드 목록 오류: "+e.message+" · 로컬 등록은 사용 가능합니다.",true);return false;}}

let pausedUpload=null;
const resumeControls=el("div","lib-upload-controls");
resumeControls.hidden=true;
const resumeButton=button("▶ 중단된 업로드 이어서",resumeCloudUpload,"lib-primary");
const discardButton=button("업로드 중단",discardCloudUpload);
resumeControls.append(resumeButton,discardButton);
$("lib-progress").after(resumeControls);
function syncUploadControls(){
 resumeControls.hidden=!pausedUpload||busy;
 resumeButton.disabled=discardButton.disabled=busy;
}
function updateDestination(){
 const cloudMode=!editing&&$("lib-destination").value==="cloud";
 $("lib-destination").disabled=!!editing;
 $("lib-destination-label").hidden=!!editing;
 $("lib-destination").hidden=!!editing;
 $("lib-cover").disabled=cloudMode;
 if(cloudMode)$("lib-cover").value="";
 $("lib-form-note").textContent=editing?"제목과 표지를 변경합니다. 기존 게임 파일은 유지됩니다.":cloudMode?"B2에 업로드해 로그인한 다른 기기에서도 실행할 수 있습니다. 표지는 로컬 등록만 지원합니다. 최대 8GiB · 완료까지 화면을 유지하세요.":"이 기기에 게임 파일을 저장합니다. 서버로 전송하지 않습니다.";
}
$("lib-destination").onchange=updateDestination;
async function uploadRequest(action,body,ticket,part,partSha){
 const url="/api/upload/"+action+"?platform="+PLATFORM+(part?"&part="+part:"");
 let res;
 try{res=await fetch(url,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{"Content-Type":body instanceof Blob?"application/octet-stream":"application/json",...(ticket?{"X-EMU-Upload":ticket}:{}),...(partSha?{"X-EMU-Part-Sha1":partSha}:{})},body:body instanceof Blob?body:JSON.stringify(body??{})});}
 catch{const e=Error("서버 연결 실패");e.retryable=true;throw e;}
 let raw="",data=null;
 try{raw=await res.text();data=JSON.parse(raw);}catch{}
 if(!res.ok||!data){
  const cfCode=raw.match(/\b(?:1101|1102|1103|1105|1027)\b/)?.[0];
  const ray=res.headers.get("CF-Ray");
  const detail=!data&&cfCode?" · Cloudflare "+cfCode:"";
  const rayDetail=!data&&ray&&/^[a-z0-9-]{1,50}$/i.test(ray)?" · Ray "+ray:"";
  const e=Error(data?.error||(res.status===404?"클라우드 업로드 기능이 아직 배포되지 않았습니다.":"서버 응답 "+res.status+detail+rayDetail));
  const permanent=["upload_unconfigured","upload_permissions","credentials_rejected","bucket_scope","bucket_mismatch","prefix","upload_ticket","upload_bad_request","upload_unauthorized","upload_cap_exceeded","upload_transaction_cap_exceeded","cap"];
  e.retryable=(res.status===408||res.status===425||res.status===429||res.status>=500)&&!permanent.includes(data?.code);
  const after=res.headers.get("Retry-After");
  if(after){const seconds=Number(after);e.retryAfter=Math.min(60000,Math.max(0,Number.isFinite(seconds)?seconds*1000:Date.parse(after)-Date.now()||0));}
  e.status=res.status;e.code=data?.code;throw e;
 }
 return data;
}
async function retryUpload(fn,label){
 let last;
 for(let i=0;i<6;i++){
  try{return await fn();}catch(e){
   last=e;if(!e.retryable||i===5)throw e;
   const wait=Math.max(e.retryAfter||0,2000*(2**i))+Math.floor(Math.random()*500);
   message(label+" · 일시 오류, "+Math.ceil(wait/1000)+"초 후 재시도 "+(i+1)+"/5");
   await new Promise(r=>setTimeout(r,wait));
  }
 }
 throw last;
}
async function sha1Slice(blob){
 const hash=await crypto.subtle.digest("SHA-1",await blob.arrayBuffer());
 return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,"0")).join("");
}
async function uploadCloud(file,title){
 if(pausedUpload)throw Error("중단된 클라우드 업로드를 이어서 진행하거나 중단한 다음 새 게임을 등록하세요.");
 if(location.hostname.endsWith(".github.io"))throw Error("Cloudflare Pages의 EMU HUB에서 클라우드 등록을 이용하세요.");
 if(file.size>8*1024*1024*1024)throw Error("파일은 최대 8GiB까지 등록할 수 있습니다.");
 message("B2 업로드 준비 중…");progress(0,file.size);
 // A start request creates a B2 file ID: do not blindly retry an ambiguous start.
 const start=await uploadRequest("start",{filename:file.name,title,size:file.size});
 if(typeof start.ticket!=="string"||![10*1024*1024,20*1024*1024].includes(start.partSize)||start.parts!==Math.ceil(file.size/start.partSize))throw Error("업로드 시작 응답 오류");
 await continueCloudUpload({file,title,start,sha:[],finishing:false});
}
async function continueCloudUpload(state){
 const {file,start,sha}=state,ticket=start.ticket;
 let stage="분할 업로드";
 try{
  progress(Math.min(file.size,sha.length*start.partSize),file.size);
  for(let i=sha.length+1;i<=start.parts;i++){
   stage="분할 "+i+"/"+start.parts;
   const offset=(i-1)*start.partSize,end=Math.min(file.size,offset+start.partSize);
   const label="클라우드 업로드 "+i+"/"+start.parts+" · "+Math.floor(offset/file.size*100)+"%";
   message(label);
   const blob=file.slice(offset,end,"application/octet-stream");
   const localSha=await sha1Slice(blob);
   const result=await retryUpload(()=>uploadRequest("part",blob,ticket,i,localSha),label);
   if(!result.ok||result.sha1!==localSha)throw Error("분할 업로드 검증 실패");
   sha.push(result.sha1);progress(end,file.size);
   message("클라우드 업로드 "+i+"/"+start.parts+" · "+Math.floor(end/file.size*100)+"%");
  }
  state.finishing=true;stage="B2 완료 확인";message("B2에서 파일을 합치고 검증하는 중…");
  const result=await retryUpload(()=>uploadRequest("finish",{sha1:sha},ticket),"B2 완료 확인");
  if(!result.ok)throw Error("업로드 완료 응답 오류");
 }catch(e){
  // Keep completed parts and the original File alive while this page remains open.
  // In particular, don't cancel an upload just because a temporary 503 persists.
  if(e.retryable||state.finishing){
   pausedUpload=state;syncUploadControls();
   throw Error(stage+" · "+e.message+" · 페이지를 닫지 말고 '중단된 업로드 이어서'를 이용하세요.");
  }
  pausedUpload=null;syncUploadControls();
  await uploadRequest("cancel",{},ticket).catch(()=>{});
  throw Error(stage+" · "+e.message);
 }
 pausedUpload=null;syncUploadControls();
 $("lib-filter").value="all";$("lib-search").value="";favoriteOnly=false;
 const refreshed=await loadCloud();
 message(refreshed?"클라우드 등록 완료. 다른 기기에서 로그인하면 같은 게임이 표시됩니다.":"B2 업로드 완료 · 목록을 불러오지 못했습니다. 페이지를 새로고침하세요.",!refreshed);
}
async function resumeCloudUpload(){
 if(busy||!pausedUpload)return;
 const state=pausedUpload;setBusy(true);
 try{await continueCloudUpload(state);}catch(e){message("클라우드 등록 실패: "+e.message,true);}
 finally{clearProgress();setBusy(false);storageInfo();}
}
async function discardCloudUpload(){
 if(busy||!pausedUpload||!confirm("중단된 업로드를 취소할까요? 이미 전송한 조각은 이어서 올릴 수 없습니다."))return;
 const state=pausedUpload;setBusy(true);
 try{
  if(state.finishing){
   pausedUpload=null;await loadCloud();
   message("업로드 재시도를 중단했습니다. 완료 여부는 클라우드 목록에서 확인하세요.");
  }else{
   await retryUpload(()=>uploadRequest("cancel",{},state.start.ticket),"B2 업로드 취소");
   pausedUpload=null;message("중단된 클라우드 업로드를 취소했습니다.");
  }
 }catch(e){message("취소 실패: "+e.message+" · 다시 시도하세요.",true);}
 finally{clearProgress();setBusy(false);storageInfo();}
}
async function copyToCloud(g){
 if(busy||!confirm(g.title+"을 B2 클라우드에 복사할까요? 기존 로컬 파일은 유지됩니다."))return;
 setBusy(true);
 try{const file=await getFile(g.id,g.filename);if(file.size!==g.size)throw Error("저장 파일의 크기가 달라졌습니다.");await uploadCloud(file,g.title);}catch(e){message("클라우드 등록 실패: "+e.message,true);}
 finally{clearProgress();setBusy(false);storageInfo();}
}

loadLocal();setupStatsUI();setupConsoleUI();render();storageInfo();loadCloud();
})();
