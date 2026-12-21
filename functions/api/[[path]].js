const cookieName="emu_hub_session";
const enc=new TextEncoder();
const allowed={nds:/\.(nds|zip)$/i,psp:/\.(iso|cso|pbp)$/i,gc:/\.(iso|gcm|rvz)$/i,wii:/\.(iso|rvz|wbfs)$/i};
const validPlatform=p=>Object.hasOwn(allowed,p);
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");
const hash=async s=>hex(await crypto.subtle.digest("SHA-256",enc.encode(s)));
const json=(data,status=200,extra={})=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff",...extra}});
const secretOK=env=>typeof env.HUB_SECRET==="string"&&env.HUB_SECRET.length>=32;
async function hmac(secret,value){const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return hex(await crypto.subtle.sign("HMAC",key,enc.encode(value)));}
function equal(a,b){if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;}
async function authenticated(request,env){if(!secretOK(env))return false;const value=(request.headers.get("Cookie")||"").split(";").map(s=>s.trim()).find(s=>s.startsWith(cookieName+"="))?.slice(cookieName.length+1)||"";const [expiry,nonce,sig,...rest]=value.split(".");if(rest.length||!/^\d{10}$/.test(expiry||"")||!/^[a-f0-9-]{36}$/.test(nonce||"")||!/^[a-f0-9]{64}$/.test(sig||""))return false;const now=Math.floor(Date.now()/1000);if(Number(expiry)<=now||Number(expiry)>now+86400)return false;return equal(sig,await hmac(env.HUB_SECRET,"session:"+expiry+"."+nonce));}
function validKey(platform,key){return validPlatform(platform)&&typeof key==="string"&&key.startsWith(platform+"/")&&key.length<=1024&&!key.includes("\\")&&!key.split("/").some(x=>x===".."||x==="."||!x)&&allowed[platform].test(key);}

const driveId=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,200}$/.test(x);
const folder=(env,p)=>p==="psp"?env.DRIVE_PSP_FOLDER:env.DRIVE_NDS_FOLDER;
function driveConfig(env){
  try{
    const k=JSON.parse(env.DRIVE_SERVICE_ACCOUNT_JSON||"");
    return k.type==="service_account"&&typeof k.client_email==="string"&&typeof k.private_key==="string"&&k.private_key.includes("BEGIN PRIVATE KEY")&&driveId(env.DRIVE_PSP_FOLDER)&&driveId(env.DRIVE_NDS_FOLDER)?k:null;
  }catch{return null;}
}
const provider=env=>b2Configured(env)?"b2":driveConfig(env)?"drive":env.GAMES?"r2":null;
const b64url=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const jwtPart=x=>b64url(enc.encode(JSON.stringify(x)));
let tokenCache=null;
async function driveToken(k){
  const cacheKey=await hash(k.client_email+":"+k.private_key);
  const now=Math.floor(Date.now()/1000);
  if(tokenCache?.key===cacheKey&&tokenCache.exp>now+60)return tokenCache.token;
  const pem=k.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"");
  const key=await crypto.subtle.importKey("pkcs8",Uint8Array.from(atob(pem),c=>c.charCodeAt(0)),{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
  const audience="https://oauth2.googleapis.com/token";
  const unsigned=jwtPart({alg:"RS256",typ:"JWT"})+"."+jwtPart({iss:k.client_email,scope:"https://www.googleapis.com/auth/drive.readonly",aud:audience,iat:now,exp:now+3600});
  const assertion=unsigned+"."+b64url(await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,enc.encode(unsigned)));
  const response=await fetch(audience,{method:"POST",body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion}),redirect:"error"});
  if(!response.ok)throw new Error("Drive token failed");
  const data=await response.json();
  if(typeof data.access_token!=="string")throw new Error("Drive token missing");
  tokenCache={key:cacheKey,token:data.access_token,exp:now+Math.min(3600,Number(data.expires_in)||0)};
  return data.access_token;
}
const fields="id,name,size,version,md5Checksum,modifiedTime,parents,trashed,mimeType,capabilities(canDownload)";
const driveVersion=async f=>(await hash([f.id,f.version,f.md5Checksum,f.modifiedTime,f.size].join(":"))).slice(0,32);
function validDriveFile(f,p,folderId){
  return driveId(f?.id)&&typeof f.name==="string"&&allowed[p].test(f.name)&&!f.trashed&&Array.isArray(f.parents)&&f.parents.includes(folderId)&&Number.isSafeInteger(Number(f.size))&&Number(f.size)>0&&typeof f.mimeType==="string"&&!f.mimeType.startsWith("application/vnd.google-apps.")&&f.capabilities?.canDownload===true;
}
async function driveRequest(token,path,params){
  const u=new URL("https://www.googleapis.com/drive/v3/files"+path);
  for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);
  return fetch(u,{headers:{Authorization:"Bearer "+token},redirect:"error"});
}
async function driveApi(env,url,route,p){
  const config=driveConfig(env),folderId=folder(env,p);
  const token=await driveToken(config);
  if(route==="/api/library"){
    let pageToken="",games=[];
    do{
      const params={q:"'"+folderId+"' in parents and trashed = false",fields:"nextPageToken,files("+fields+")",pageSize:"1000",supportsAllDrives:"true",includeItemsFromAllDrives:"true"};
      if(pageToken)params.pageToken=pageToken;
      const response=await driveRequest(token,"",params);
      if(!response.ok)return json({error:"Drive 목록 접근 실패 ("+response.status+"). 폴더 공유 및 API 활성화를 확인하세요."},502);
      const data=await response.json();
      for(const f of data.files||[]){
        if(!validDriveFile(f,p,folderId))continue;
        const id=(await hash("drive:"+f.id)).slice(0,32),version=await driveVersion(f);
        games.push({id,version,title:f.name.replace(/\.[^.]+$/,""),filename:f.name,size:Number(f.size),url:"/api/rom?platform="+p+"&key="+encodeURIComponent(f.id)+"&version="+version});
      }
      pageToken=data.nextPageToken||"";
    }while(pageToken);
    return json({games});
  }
  const id=url.searchParams.get("key");
  if(!driveId(id))return json({error:"Invalid key"},400);
  const meta=await driveRequest(token,"/"+encodeURIComponent(id),{fields,supportsAllDrives:"true"});
  if(!meta.ok)return json({error:"파일을 읽을 수 없습니다."},meta.status===404?404:502);
  const f=await meta.json();
  if(!validDriveFile(f,p,folderId))return json({error:"허용된 게임 폴더의 파일이 아닙니다."},403);
  if(url.searchParams.get("version")!==await driveVersion(f))return json({error:"파일이 변경되었습니다. 라이브러리를 새로고침하세요."},409);
  const response=await driveRequest(token,"/"+encodeURIComponent(id),{alt:"media",supportsAllDrives:"true"});
  if(!response.ok||!response.body)return json({error:"Drive 다운로드 실패 ("+response.status+")"},502);
  return new Response(response.body,{headers:{"Content-Type":"application/octet-stream","Content-Length":String(f.size),"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Cross-Origin-Resource-Policy":"same-origin"}});
}


const b2Configured=env=>[env.B2_KEY_ID,env.B2_APPLICATION_KEY,env.B2_BUCKET_ID].every(x=>typeof x==="string"&&x.trim().length>0);
function b2Origin(value){
  const u=new URL(value);
  if(u.protocol!=="https:"||!u.hostname.endsWith(".backblazeb2.com")||u.username||u.password||u.port||u.pathname!=="/"||u.search||u.hash)throw Error("Invalid B2 endpoint");
  return u.origin;
}
class B2AuthError extends Error {
 constructor(code,message){super(message);this.code=code;}
}
function b2AuthHeader(env){
 const id=env.B2_KEY_ID.trim(),key=env.B2_APPLICATION_KEY.trim();
 if(id===key)throw new B2AuthError("duplicate_keys","B2_KEY_ID와 B2_APPLICATION_KEY에 동일한 값이 저장되어 있습니다.");
 if(/^["\']|["\']$/.test(key))throw new B2AuthError("key_quotes","B2_APPLICATION_KEY에 따옴표가 포함되어 있습니다.");
 if(!/^[A-Za-z0-9_-]+$/.test(id)||!/^[\x21-\x7e]+$/.test(key)||key.includes(":"))throw new B2AuthError("key_format","B2 키에 공백, 한글 또는 불필요한 문자가 있습니다. 발급된 keyID와 applicationKey 값만 입력하세요.");
 return "Basic "+btoa(id+":"+key);
}
async function b2AuthFetch(authorization){
 let url=new URL("https://api.backblazeb2.com/b2api/v4/b2_authorize_account");
 for(let hop=0;hop<4;hop++){
   let response;
   for(let attempt=0;attempt<2;attempt++){
     try{response=await fetch(url.href,{method:"GET",headers:{Authorization:authorization,Accept:"application/json"},redirect:"manual",signal:AbortSignal.timeout(10000),cache:"no-store"});break;}
     catch(e){if(attempt===1){const timeout=e?.name==="TimeoutError"||e?.name==="AbortError";throw new B2AuthError(timeout?"network_timeout":"network_fetch",timeout?"B2 인증 서버 응답 시간 초과":"Cloudflare에서 B2 인증 요청 실패 (fetch).");}}
   }
   if(![301,302,303,307,308].includes(response.status))return response;
   let next;try{next=new URL(response.headers.get("Location")||"",url);}catch{}
   if(response.body)await response.body.cancel().catch(()=>{});
   if(!next||next.protocol!=="https:"||!/^api[0-9]*\.backblazeb2\.com$/.test(next.hostname)||next.port||next.username||next.password||next.pathname!=="/b2api/v4/b2_authorize_account"||next.search||next.hash)throw new B2AuthError("redirect_denied","B2 인증 서버의 리디렉션 주소가 허용 범위를 벗어났습니다.");
   if(next.href===url.href)throw new B2AuthError("redirect_loop","B2 인증 서버 리디렉션이 반복됩니다.");
   url=next;
 }
 throw new B2AuthError("redirect_loop","B2 인증 서버 리디렉션 횟수 초과");
}
async function b2Authorize(env,write=false){
  const authorization=b2AuthHeader(write?{B2_KEY_ID:env.B2_UPLOAD_KEY_ID,B2_APPLICATION_KEY:env.B2_UPLOAD_APPLICATION_KEY}:env);
  const response=await b2AuthFetch(authorization);
  if(!response.ok){
    const body=await response.json().catch(()=>({}));
    if(response.status===401){
      if(body?.code==="unsupported")throw new B2AuthError("api_unsupported","B2가 현재 Native API v4와 키의 호환성을 거부했습니다.");
      if(body?.code==="unauthorized")throw new B2AuthError("credentials_rejected","B2가 실제 인증 키 쌍을 거부했습니다. Production 변수와 최신 배포를 확인하세요.");
      throw new B2AuthError("auth_401_unknown","B2 인증 HTTP 401: 공식 오류 코드가 없는 응답입니다.");
    }
    if(response.status===403&&body.code==="transaction_cap_exceeded")throw new B2AuthError("cap","B2 무료 요청 한도 초과. Caps & Alerts를 확인하세요.");
    throw new B2AuthError("upstream","B2 인증 서버 응답 오류 (HTTP "+response.status+").");
  }
  const data=await response.json(),api=data.apiInfo?.storageApi,permissions=api?.allowed;
  if(!permissions||!Array.isArray(permissions.capabilities))throw new B2AuthError("schema","B2 인증 응답 형식을 확인할 수 없습니다.");
  if(!Array.isArray(permissions.buckets)||permissions.buckets.length!==1)throw new B2AuthError("bucket_scope","B2 키가 단일 버킷으로 제한되지 않았습니다. 해당 버킷 전용 키를 생성하세요.");
  if(permissions.buckets[0]?.id!==env.B2_BUCKET_ID.trim())throw new B2AuthError("bucket_mismatch","B2_BUCKET_ID와 Application Key에 지정한 버킷이 일치하지 않습니다.");
  if(permissions.namePrefix)throw new B2AuthError("prefix","B2 Application Key의 File name prefix를 비워야 합니다.");
  if(write){
    // B2's browser-created Write Only key may bundle file deletion and bucket
    // metadata permissions. Permit those on the *already validated single bucket*
    // only; never allow account administration, bucket deletion, or governance bypass.
    // The upload API exposes only explicitly allowlisted upload operations below.
    const uploadCapabilities=new Set(["writeFiles","deleteFiles","writeBucketEncryption","writeBucketLifecycleRules","writeBucketLogging","writeBucketNotifications","writeBucketReplications"]);
    if(!permissions.capabilities.includes("writeFiles"))throw new B2AuthError("upload_permissions","B2 업로드 키에 writeFiles 권한이 없습니다. 해당 버킷의 Write Only 키를 확인하세요.");
    const denied=permissions.capabilities.filter(c=>typeof c!=="string"||(/^(write|delete|bypass)/.test(c)&&!uploadCapabilities.has(c)));
    if(denied.length){
      const names=denied.filter(c=>typeof c==="string"&&/^[A-Za-z0-9_]{1,80}$/.test(c)).slice(0,12).join(", ");
      throw new B2AuthError("upload_permissions","B2 업로드 키에 허용되지 않는 관리 권한이 있습니다"+(names?" ("+names+")":"")+". 해당 버킷의 Write Only 키를 사용하세요.");
    }
  }else{
    if(!permissions.capabilities.includes("listFiles")||!permissions.capabilities.includes("readFiles"))throw new B2AuthError("missing_permissions","B2 키에 파일 목록 및 읽기 권한이 필요합니다.");
    if(permissions.capabilities.some(c=>/^(write|delete|bypass)/.test(c)))throw new B2AuthError("write_permissions","B2 키에 쓰기 또는 삭제 권한이 있습니다. Read Only 키를 생성하세요.");
  }
  if(typeof data.authorizationToken!=="string"||!data.authorizationToken)throw new B2AuthError("token","B2 인증 토큰이 누락되었습니다.");
  try{return {apiUrl:b2Origin(api.apiUrl),downloadUrl:b2Origin(api.downloadUrl),token:data.authorizationToken,bucket:env.B2_BUCKET_ID.trim()};}
  catch{throw new B2AuthError("endpoint","B2 API 서버 주소를 검증하지 못했습니다.");}
}
// Use the same Workers-compatible transport as the successful authorize call.
async function b2StorageFetch(url,init,stage){
  const u=new URL(url);
  let response;
  for(let attempt=0;attempt<2;attempt++){
    try{
      response=await fetch(u.href,{...init,redirect:"manual",...(stage==="download"?{}:{signal:AbortSignal.timeout(10000)}),cache:"no-store"});
      break;
    }catch(e){
      if(attempt===1){
        const timeout=e?.name==="TimeoutError"||e?.name==="AbortError";
        throw new B2AuthError(stage+(timeout?"_timeout":"_network"),"B2 인증 성공 · "+stage+" 요청 "+(timeout?"시간 초과":"연결 실패")+" ("+u.hostname+")");
      }
    }
  }
  if([301,302,303,307,308].includes(response.status)){
    // Never forward an account token to an unverified redirect destination.
    if(response.body)await response.body.cancel().catch(()=>{});
    throw new B2AuthError(stage+"_redirect","B2 인증 성공 · "+stage+" 서버 리디렉션 (HTTP "+response.status+", "+u.hostname+")");
  }
  return response;
}
async function b2List(auth,params){
  const u=new URL(auth.apiUrl+"/b2api/v4/b2_list_file_names");
  for(const [k,v] of Object.entries({bucketId:auth.bucket,...params}))u.searchParams.set(k,String(v));
  const response=await b2StorageFetch(u.href,{method:"GET",headers:{Authorization:auth.token,Accept:"application/json"}},"list");
  if(!response.ok){const data=await response.json().catch(()=>({}));const code=["bad_request","unauthorized","bad_auth_token","expired_auth_token","transaction_cap_exceeded","unsupported"].includes(data?.code)?data.code:"unknown";throw new B2AuthError("list_"+code,"B2 인증 성공 · 파일 목록 요청 실패 (HTTP "+response.status+", "+code+")");}
  try{return await response.json();}catch{throw new B2AuthError("list_schema","B2 인증 성공 · 파일 목록 응답 해석 실패");}
}
function validB2File(f,p,bucket){
  return f?.bucketId===bucket&&f.action==="upload"&&validKey(p,f.fileName)&&typeof f.fileId==="string"&&f.fileId.length>0&&Number.isSafeInteger(f.contentLength)&&f.contentLength>0;
}
const b2Version=async f=>(await hash("b2:"+f.fileId+":"+f.contentLength)).slice(0,32);
async function b2Api(env,url,route,p){
  let auth;
  try{auth=await b2Authorize(env);}catch(e){return json(e instanceof B2AuthError?{error:e.message,code:e.code}:{error:"B2 인증 응답 처리 실패",code:"unexpected"},502);}
  if(route==="/api/library"){
    let next="",games=[],pages=0;
    do{
      if(++pages>40)return json({error:"B2 목록이 너무 큽니다."},502);
      const data=await b2List(auth,{prefix:p+"/",maxFileCount:1000,...(next?{startFileName:next}:{})});
      for(const f of data.files||[]){
        if(!validB2File(f,p,auth.bucket))continue;
        const filename=f.fileName.split("/").pop(),id=(await hash("b2:"+auth.bucket+":"+f.fileName)).slice(0,32),version=await b2Version(f);
        games.push({id,version,title:typeof f.fileInfo?.title==="string"&&f.fileInfo.title.length<=120&&f.fileInfo.title.trim()?f.fileInfo.title:filename.replace(/\.[^.]+$/,""),filename,size:f.contentLength,url:"/api/rom?platform="+p+"&key="+encodeURIComponent(f.fileName)+"&version="+version});
      }
      const previous=next;next=data.nextFileName||"";
      if(next&&next===previous)throw Error("B2 pagination error");
    }while(next);
    return json({games});
  }
  const key=url.searchParams.get("key");
  if(!validKey(p,key))return json({error:"Invalid key"},400);
  const data=await b2List(auth,{prefix:key,startFileName:key,maxFileCount:1});
  const f=data.files?.[0];
  if(!validB2File(f,p,auth.bucket)||f.fileName!==key)return json({error:"Not found"},404);
  if(url.searchParams.get("version")!==await b2Version(f))return json({error:"파일이 변경되었습니다. 라이브러리를 새로고침하세요."},409);
  const download=new URL(auth.downloadUrl+"/b2api/v4/b2_download_file_by_id");
  download.searchParams.set("fileId",f.fileId);
  const response=await b2StorageFetch(download.href,{method:"GET",headers:{Authorization:auth.token,"Accept-Encoding":"identity"}},"download");
  if(!response.ok||!response.body)return json({error:"B2 다운로드 실패 ("+response.status+")"},502);
  if(response.headers.get("X-Bz-File-Id")!==f.fileId||Number(response.headers.get("Content-Length"))!==f.contentLength||!["","identity"].includes((response.headers.get("Content-Encoding")||"").toLowerCase())){
    await response.body.cancel();return json({error:"B2 파일 응답 정보 불일치"},502);
  }
  return new Response(response.body,{headers:{"Content-Type":"application/octet-stream","Content-Length":String(f.contentLength),"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Cross-Origin-Resource-Policy":"same-origin"}});
}

// Keep the read-only catalog key separate from the bucket-scoped upload key.
// The browser sends only bounded parts and receives no B2 credentials or upload URLs.
const UPLOAD_PART=10*1024*1024,LEGACY_UPLOAD_PART=20*1024*1024,UPLOAD_MAX=8*1024*1024*1024;
const b2UploadConfigured=env=>b2Configured(env)&&[env.B2_UPLOAD_KEY_ID,env.B2_UPLOAD_APPLICATION_KEY].every(x=>typeof x==="string"&&x.trim())&&env.B2_UPLOAD_KEY_ID.trim()!==env.B2_KEY_ID.trim();
class UploadError extends Error{
 constructor(status,code,message){super(message);this.status=status;this.code=code;}
}
const uploadFail=(status,code,message)=>{throw new UploadError(status,code,message);};
const sessionCookie=r=>(r.headers.get("Cookie")||"").split(";").map(s=>s.trim()).find(s=>s.startsWith(cookieName+"="))||"";
const uploadName=(p,n)=>typeof n==="string"&&n.length<=240&&n.trim()===n&&!/[\/\\\x00-\x1f\x7f]/.test(n)&&validKey(p,p+"/"+n)&&enc.encode(n).length<=600;
const uploadTitle=t=>typeof t==="string"&&t.trim().length>0&&t.length<=120&&!/[\x00-\x1f\x7f]/.test(t);
const partCount=(size,partSize=UPLOAD_PART)=>Math.ceil(size/partSize);
const expectedPart=(s,n)=>Math.min(s.partSize,s.size-(n-1)*s.partSize);
async function readBounded(request,max,exact=false){
 const declared=request.headers.get("Content-Length");
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>max||(exact&&Number(declared)!==max)))uploadFail(413,"upload_size","요청 데이터 크기가 올바르지 않습니다.");
 const reader=request.body?.getReader();
 if(!reader)uploadFail(400,"upload_body","데이터가 없습니다.");
 const bytes=new Uint8Array(max);let offset=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;if(offset+value.byteLength>max){await reader.cancel();uploadFail(413,"upload_size","요청 크기 제한을 초과했습니다.");}bytes.set(value,offset);offset+=value.byteLength;}
 }finally{reader.releaseLock();}
 if(exact&&offset!==max)uploadFail(400,"upload_size","분할 파일의 실제 크기가 다릅니다.");
 return bytes.subarray(0,offset);
}
async function uploadJson(request){
 const bytes=await readBounded(request,65536);
 try{return JSON.parse(new TextDecoder().decode(bytes));}catch{uploadFail(400,"upload_json","잘못된 업로드 요청입니다.");}
}
async function uploadTicket(s,request,env){
 const value=b64url(enc.encode(JSON.stringify(s)));
 return value+"."+await hmac(env.HUB_SECRET,"upload:"+sessionCookie(request)+":"+value);
}
async function verifyUploadTicket(request,env,p){
 const token=request.headers.get("X-EMU-Upload")||"";
 const [value,sig,...extra]=token.split(".");
 if(extra.length||token.length>8192||!/^[A-Za-z0-9_-]+$/.test(value||"")||!/^[a-f0-9]{64}$/.test(sig||"")||!equal(sig,await hmac(env.HUB_SECRET,"upload:"+sessionCookie(request)+":"+value)))uploadFail(403,"upload_ticket","업로드 세션이 유효하지 않습니다. 다시 등록하세요.");
 let s;
 try{s=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(value.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0))));}catch{uploadFail(403,"upload_ticket","업로드 세션을 읽을 수 없습니다.");}
 if(s&&s.partSize===undefined)s.partSize=LEGACY_UPLOAD_PART; // v1/v2 ticket compatibility
 if(s?.p!==p||s.bucket!==env.B2_BUCKET_ID.trim()||s.exp<=Date.now()||!validKey(p,s.key)||!Number.isSafeInteger(s.size)||s.size<1||s.size>UPLOAD_MAX||!uploadTitle(s.title)||typeof s.fileId!=="string"||![UPLOAD_PART,LEGACY_UPLOAD_PART].includes(s.partSize)||(partCount(s.size,s.partSize)>1)!==!!s.fileId)uploadFail(403,"upload_ticket","업로드 세션이 만료되었거나 유효하지 않습니다.");
 return s;
}
async function uploadRequest(url,init,stage){
 const u=new URL(url);
 if(u.protocol!=="https:"||!(u.hostname.endsWith(".backblazeb2.com")||/^pod-[a-z0-9-]+\.backblaze\.com$/.test(u.hostname))||u.username||u.password||u.port||u.hash)uploadFail(502,"upload_endpoint","B2 업로드 서버 주소가 올바르지 않습니다.");
 let response;
 try{response=await fetch(u.href,{...init,redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(180000)});}catch{uploadFail(502,"upload_network","B2 "+stage+" 연결 실패. 잠시 후 재시도하세요.");}
 const data=await response.json().catch(()=>null);
 if(!response.ok){
  const code=typeof data?.code==="string"&&/^[a-z0-9_]{1,50}$/.test(data.code)?data.code:"unknown";
  uploadFail(response.status===429?429:response.status===403&&code==="transaction_cap_exceeded"?403:502,"upload_"+code,"B2 "+stage+" 실패 (HTTP "+response.status+", "+code+")");
 }
 if(!data||typeof data!=="object")uploadFail(502,"upload_schema","B2 "+stage+" 응답 형식 오류");
 return data;
}
async function uploadCall(auth,operation,body){
 if(!["b2_start_large_file","b2_get_upload_url","b2_get_upload_part_url","b2_list_parts","b2_finish_large_file","b2_cancel_large_file"].includes(operation))uploadFail(403,"upload_operation","허용되지 않는 업로드 작업입니다.");
 const url=new URL(auth.apiUrl+"/b2api/v4/"+operation);
 const headers={Authorization:auth.token,Accept:"application/json"};
 if(["b2_get_upload_url","b2_get_upload_part_url","b2_list_parts"].includes(operation)){
  for(const [key,value] of Object.entries(body))url.searchParams.set(key,String(value));
  return uploadRequest(url.href,{method:"GET",headers},operation);
 }
 return uploadRequest(url.href,{method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify(body)},operation);
}
function uploadComplete(f,s){
 return validB2File(f,s.p,s.bucket)&&f.fileName===s.key&&f.contentLength===s.size&&(!s.fileId||f.fileId===s.fileId);
}
async function findUploaded(env,s){
 const readAuth=await b2Authorize(env);
 const result=await b2List(readAuth,{prefix:s.key,startFileName:s.key,maxFileCount:1});
 return result.files?.find(f=>uploadComplete(f,s))||null;
}
async function uploadApi(request,env,url,route){
 if(request.method!=="POST")return json({error:"Method not allowed"},405);
 if(request.headers.get("Origin")!==url.origin)return json({error:"Origin denied"},403);
 if(!await authenticated(request,env))return json({error:"로그인 필요",code:"login_required"},401);
 if(!b2UploadConfigured(env))return json({error:"B2 업로드 전용 키가 설정되지 않았습니다.",code:"upload_unconfigured"},503);
 const p=url.searchParams.get("platform");
 if(!validPlatform(p))return json({error:"Invalid platform"},400);
 if(!["/api/upload/start","/api/upload/part","/api/upload/finish","/api/upload/cancel"].includes(route))return json({error:"Not found"},404);
 if(route.endsWith("/start")){
  const data=await uploadJson(request),{filename,size,title}=data||{};
  if(!uploadName(p,filename)||!uploadTitle(title)||!Number.isSafeInteger(size)||size<1||size>UPLOAD_MAX)return json({error:"지원하는 게임 파일 및 제목을 확인하세요. 최대 8GiB입니다."},400);
  // UUID folder preserves the original ROM filename and prevents collisions with existing games.
  const auth=await b2Authorize(env,true);
  await b2Authorize(env); // ensure the read-only catalog can also access the bucket
  const s={p,bucket:auth.bucket,key:p+"/"+crypto.randomUUID()+"/"+filename,title,size,partSize:UPLOAD_PART,fileId:"",exp:Date.now()+6*3600000};
  if(partCount(size)>1){
   const result=await uploadCall(auth,"b2_start_large_file",{bucketId:s.bucket,fileName:s.key,contentType:"application/octet-stream",fileInfo:{title}});
   if(typeof result.fileId!=="string"||!result.fileId||result.fileName!==s.key||result.bucketId!==s.bucket)uploadFail(502,"upload_start_schema","B2 대용량 파일 시작 응답 오류");
   s.fileId=result.fileId;
  }
  return json({ticket:await uploadTicket(s,request,env),partSize:UPLOAD_PART,parts:partCount(size)});
 }
 const s=await verifyUploadTicket(request,env,p);
 if(route.endsWith("/cancel")){
  if(s.fileId){
   const auth=await b2Authorize(env,true);
   await uploadCall(auth,"b2_cancel_large_file",{fileId:s.fileId});
  }
  return json({ok:true});
 }
 if(route.endsWith("/part")){
  const n=Number(url.searchParams.get("part"));
  if(!Number.isInteger(n)||n<1||n>partCount(s.size,s.partSize))return json({error:"잘못된 분할 번호"},400);
  const expected=expectedPart(s,n);
  const declared=request.headers.get("Content-Length");
  if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)!==expected))uploadFail(413,"upload_size","분할 파일 크기가 올바르지 않습니다.");
  const clientSha=request.headers.get("X-EMU-Part-Sha1");
  if(clientSha!==null&&!/^[a-f0-9]{40}$/.test(clientSha))uploadFail(400,"upload_sha1","분할 파일 체크섬이 올바르지 않습니다.");
  // Modern clients hash the slice locally. Backblaze verifies the SHA-1 against
  // the actual uploaded data; FixedLengthStream enforces exact bytes without
  // copying or hashing a large buffer in the Workers CPU budget.
  const streamMode=!!clientSha&&typeof FixedLengthStream==="function";
  if(!request.body)uploadFail(400,"upload_body","분할 데이터가 없습니다.");
  const bytes=streamMode?null:await readBounded(request,expected,true);
  const sha1=streamMode?clientSha:hex(await crypto.subtle.digest("SHA-1",bytes));
  if(clientSha&&clientSha!==sha1)uploadFail(400,"upload_sha1","분할 데이터 체크섬 불일치");
  // A retry of the final small-file request must not create another version.
  if(!s.fileId){const done=await findUploaded(env,s);if(done){if(done.contentSha1!==sha1)uploadFail(409,"upload_conflict","이미 등록된 파일과 데이터가 다릅니다.");return json({ok:true,sha1,completed:true});}}
  const auth=await b2Authorize(env,true);
  const target=s.fileId?await uploadCall(auth,"b2_get_upload_part_url",{fileId:s.fileId}):await uploadCall(auth,"b2_get_upload_url",{bucketId:s.bucket});
  if(typeof target.uploadUrl!=="string"||typeof target.authorizationToken!=="string"||(s.fileId?target.fileId!==s.fileId:target.bucketId!==s.bucket))uploadFail(502,"upload_url","B2 업로드 주소 응답 오류");
  const headers={Authorization:target.authorizationToken,"Content-Type":"application/octet-stream","Content-Length":String(expected),"X-Bz-Content-Sha1":sha1};
  if(s.fileId)headers["X-Bz-Part-Number"]=String(n);
  else{headers["X-Bz-File-Name"]=encodeURIComponent(s.key);headers["X-Bz-Info-title"]=encodeURIComponent(s.title);}
  let result;
  if(streamMode){
   const fixed=new FixedLengthStream(expected);
   const pipeAbort=new AbortController();
   const pumping=request.body.pipeTo(fixed.writable,{signal:pipeAbort.signal});
   pumping.catch(()=>{}); // handle early upstream rejection without an unhandled promise
   try{
    result=await uploadRequest(target.uploadUrl,{method:"POST",headers,body:fixed.readable},s.fileId?"분할 업로드":"파일 업로드");
    await pumping;
   }catch(e){
    pipeAbort.abort();
    if(e instanceof UploadError)throw e;
    uploadFail(502,"upload_stream","분할 데이터 전송 실패. 다시 시도하세요.");
   }
  }else{
   result=await uploadRequest(target.uploadUrl,{method:"POST",headers,body:bytes},s.fileId?"분할 업로드":"파일 업로드");
  }
  if(typeof result.contentLength==="string"&&/^\d+$/.test(result.contentLength))result.contentLength=Number(result.contentLength);
  if(result.contentSha1!==sha1||result.contentLength!==expected||(s.fileId?(result.fileId!==s.fileId||result.partNumber!==n):!uploadComplete(result,s)))uploadFail(502,"upload_integrity","B2 업로드 데이터 검증 실패");
  return json({ok:true,sha1,completed:!s.fileId});
 }
 if(route.endsWith("/finish")){
  const data=await uploadJson(request),sha=data?.sha1;
  if(!Array.isArray(sha)||sha.length!==partCount(s.size,s.partSize)||sha.some(x=>typeof x!=="string"||!/^[a-f0-9]{40}$/.test(x)))return json({error:"분할 파일 체크섬이 올바르지 않습니다."},400);
  const existing=await findUploaded(env,s);
  if(existing){
   if(!s.fileId&&existing.contentSha1!==sha[0])uploadFail(409,"upload_conflict","이미 등록된 파일과 데이터가 다릅니다.");
   return json({ok:true});
  }
  if(!s.fileId)uploadFail(409,"upload_incomplete","파일 업로드가 완료되지 않았습니다.");
  const auth=await b2Authorize(env,true);
  const listed=await uploadCall(auth,"b2_list_parts",{fileId:s.fileId,startPartNumber:1,maxPartCount:1000});
  if(listed.nextPartNumber||!Array.isArray(listed.parts)||listed.parts.length!==sha.length||listed.parts.some((part,i)=>part.partNumber!==i+1||part.contentLength!==expectedPart(s,i+1)||part.contentSha1!==sha[i]))uploadFail(409,"upload_incomplete","업로드된 분할 파일이 누락되었거나 일치하지 않습니다.");
  const done=await uploadCall(auth,"b2_finish_large_file",{fileId:s.fileId,partSha1Array:sha});
  if(!uploadComplete(done,s))uploadFail(502,"upload_integrity","완성된 B2 파일 정보 검증 실패");
  return json({ok:true});
 }
}

export async function onRequest({request,env}){
 const url=new URL(request.url), route=url.pathname.replace(/\/$/,""), method=request.method;
 try{
 if(route==="/api/status"&&method==="GET"){
  const present=name=>typeof env[name]==="string"&&env[name].trim().length>0;
  return json({configured:!!provider(env)&&secretOK(env),provider:provider(env),authenticated:await authenticated(request,env),uploadConfigured:b2UploadConfigured(env)&&secretOK(env),diagnostics:{revision:"b2-multipart-upload-v4-dolphin",B2_UPLOAD_KEY_ID:present("B2_UPLOAD_KEY_ID"),B2_UPLOAD_APPLICATION_KEY:present("B2_UPLOAD_APPLICATION_KEY"),B2_BUCKET_ID:present("B2_BUCKET_ID"),B2_KEY_ID:present("B2_KEY_ID"),B2_APPLICATION_KEY:present("B2_APPLICATION_KEY"),HUB_SECRET:present("HUB_SECRET"),HUB_SECRET_minimum_length:secretOK(env),legacy_application_id_present:present("B2_APPLICATION_ID")}});
 }
 if(route==="/api/login"||route==="/api/logout"){
  if(method!=="POST")return json({error:"Method not allowed"},405);
  if(request.headers.get("Origin")!==url.origin)return json({error:"Origin denied"},403);
  if(route.endsWith("/logout"))return json({ok:true},200,{"Set-Cookie":cookieName+"=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0"});
  if(!provider(env)||!secretOK(env))return json({error:"클라우드 또는 서버 비밀키 미설정"},503);
  if(Number(request.headers.get("Content-Length")||0)>4096)return json({error:"Invalid input"},400);
  const raw=await request.text();if(raw.length>4096)return json({error:"Invalid input"},400);
  let supplied;try{supplied=JSON.parse(raw).secret;}catch{return json({error:"Invalid input"},400);}
  if(typeof supplied!=="string"||!equal(await hash(supplied),await hash(env.HUB_SECRET)))return json({error:"접근 키가 올바르지 않습니다."},401);
  const body=Math.floor(Date.now()/1000+86400)+"."+crypto.randomUUID();const sig=await hmac(env.HUB_SECRET,"session:"+body);
  return json({ok:true},200,{"Set-Cookie":cookieName+"="+body+"."+sig+"; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=86400"});
 }
 if(route.startsWith("/api/upload/"))return await uploadApi(request,env,url,route);
 if(!["/api/library","/api/rom"].includes(route))return json({error:"Not found"},404);
 if(method!=="GET")return json({error:"Method not allowed"},405);
 if(!provider(env)||!secretOK(env))return json({error:"클라우드 미설정"},503);
 if(!await authenticated(request,env))return json({error:"로그인 필요"},401);
 const platform=url.searchParams.get("platform");if(!validPlatform(platform))return json({error:"Invalid platform"},400);
 if(provider(env)==="b2")return await b2Api(env,url,route,platform);
 if(provider(env)==="drive"){if(!["nds","psp"].includes(platform))return json({error:"GameCube/Wii는 B2 또는 R2 저장소가 필요합니다."},503);return await driveApi(env,url,route,platform);}
 if(route==="/api/library"){
  let cursor,games=[];do{
   const page=await env.GAMES.list({prefix:platform+"/",cursor,limit:1000});
   for(const o of page.objects){if(!validKey(platform,o.key)||o.size<=0)continue;const filename=o.key.split("/").pop();
    const id=(await hash(o.key)).slice(0,32),version=(await hash(o.etag+":"+o.size)).slice(0,32);
    games.push({id,version,title:filename.replace(/\.[^.]+$/,""),filename,size:o.size,url:"/api/rom?platform="+platform+"&key="+encodeURIComponent(o.key)+"&version="+version});
   }
   cursor=page.truncated?page.cursor:undefined;
  }while(cursor);
  return json({games});
 }
 const key=url.searchParams.get("key");if(!validKey(platform,key))return json({error:"Invalid key"},400);
 const head=await env.GAMES.head(key);if(!head)return json({error:"Not found"},404);
 if(url.searchParams.get("version")!==(await hash(head.etag+":"+head.size)).slice(0,32))return json({error:"파일이 변경되었습니다. 라이브러리를 새로고침하세요."},409);
 const object=await env.GAMES.get(key,{onlyIf:{etagMatches:head.etag}});
 if(!object||!object.body)return json({error:"파일이 변경되었습니다."},409);
 return new Response(object.body,{headers:{"Content-Type":"application/octet-stream","Content-Length":String(object.size),"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Cross-Origin-Resource-Policy":"same-origin","ETag":object.httpEtag}});
 }catch(e){return e instanceof UploadError?json({error:e.message,code:e.code},e.status):e instanceof B2AuthError?json({error:e.message,code:e.code},502):json({error:"서버 요청 실패",code:"unexpected_server"},500);}
}

