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
export async function onRequest({request,env}){
 const url=new URL(request.url), route=url.pathname.replace(/\/$/,""), method=request.method;
 try{
 if(route==="/api/status"&&method==="GET")return json({configured:!!env.GAMES&&secretOK(env),authenticated:await authenticated(request,env)});
 if(route==="/api/login"||route==="/api/logout"){
  if(method!=="POST")return json({error:"Method not allowed"},405);
  if(request.headers.get("Origin")!==url.origin)return json({error:"Origin denied"},403);
  if(route.endsWith("/logout"))return json({ok:true},200,{"Set-Cookie":cookieName+"=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0"});
  if(!env.GAMES||!secretOK(env))return json({error:"R2 또는 서버 비밀키 미설정"},503);
  if(Number(request.headers.get("Content-Length")||0)>4096)return json({error:"Invalid input"},400);
  const raw=await request.text();if(raw.length>4096)return json({error:"Invalid input"},400);
  let supplied;try{supplied=JSON.parse(raw).secret;}catch{return json({error:"Invalid input"},400);}
  if(typeof supplied!=="string"||!equal(await hash(supplied),await hash(env.HUB_SECRET)))return json({error:"접근 키가 올바르지 않습니다."},401);
  const body=Math.floor(Date.now()/1000+86400)+"."+crypto.randomUUID();const sig=await hmac(env.HUB_SECRET,"session:"+body);
  return json({ok:true},200,{"Set-Cookie":cookieName+"="+body+"."+sig+"; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=86400"});
 }
 if(!["/api/library","/api/rom"].includes(route))return json({error:"Not found"},404);
 if(method!=="GET")return json({error:"Method not allowed"},405);
 if(!env.GAMES||!secretOK(env))return json({error:"R2 미설정"},503);
 if(!await authenticated(request,env))return json({error:"로그인 필요"},401);
 const platform=url.searchParams.get("platform");if(!validPlatform(platform))return json({error:"Invalid platform"},400);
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
