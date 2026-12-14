const cookieName="emu_hub_session";
const enc=new TextEncoder();
const allowed={nds:/\.(nds|zip)$/i,psp:/\.(iso|cso|pbp)$/i};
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
const provider=env=>driveConfig(env)?"drive":env.GAMES?"r2":null;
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

export async function onRequest({request,env}){
 const url=new URL(request.url), route=url.pathname.replace(/\/$/,""), method=request.method;
 try{
 if(route==="/api/status"&&method==="GET")return json({configured:!!provider(env)&&secretOK(env),provider:provider(env),authenticated:await authenticated(request,env)});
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
 if(!["/api/library","/api/rom"].includes(route))return json({error:"Not found"},404);
 if(method!=="GET")return json({error:"Method not allowed"},405);
 if(!provider(env)||!secretOK(env))return json({error:"클라우드 미설정"},503);
 if(!await authenticated(request,env))return json({error:"로그인 필요"},401);
 const platform=url.searchParams.get("platform");if(!validPlatform(platform))return json({error:"Invalid platform"},400);
 if(provider(env)==="drive")return await driveApi(env,url,route,platform);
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
 }catch{return json({error:"서버 요청 실패"},500);}
}
