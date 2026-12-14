// Scope: PSP page only. Provide cross-origin isolation for threaded WASM.
self.addEventListener("install",event=>event.waitUntil(self.skipWaiting()));
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
self.addEventListener("fetch",event=>{
  const req=event.request;
  if(req.cache==="only-if-cached"&&req.mode!=="same-origin")return;
  if(!/^https?:$/.test(new URL(req.url).protocol))return;
  event.respondWith((async()=>{
    const response=await fetch(req.mode==="no-cors"?new Request(req,{credentials:"omit"}):req);
    if(response.type==="opaque"||response.type==="opaqueredirect"||response.status===0)return response;
    const headers=new Headers(response.headers);
    headers.set("Cross-Origin-Opener-Policy","same-origin");
    headers.set("Cross-Origin-Embedder-Policy","credentialless");
    if(new URL(req.url).origin===self.location.origin)headers.set("Cross-Origin-Resource-Policy","same-origin");
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  })());
});
