// Çevrimdışı açılış. Kural: önce ağ, ağ yoksa son başarılı kopya. Böylece çevrimiçiyken hiçbir zaman eski sürüm gösterilmez.
// Yalnız statik dosyaları önbelleğe alır; IndexedDB'ye, localStorage'a ve ilerlemeye hiç dokunmaz.
"use strict";
const CACHE="yds-static-v1",SHELL=["./","manifest.webmanifest","recovery.html"];
const put=async(req,res)=>{
 if(!res||!res.ok||res.type!=="basic")return;
 const c=await caches.open(CACHE),url=new URL(req.url||req,self.location);await c.put(url.href,res);
 // Aynı dosyanın eski ?v= kopyaları birikmesin.
 if(url.search)for(const k of await c.keys()){const u=new URL(k.url);if(u.pathname===url.pathname&&u.href!==url.href)await c.delete(k)}
};
const load=async u=>{const url=new URL(u,self.location).href,res=await fetch(url,{cache:"no-cache"});if(!res.ok)throw new Error(url+" "+res.status);await put(url,res.clone());return res};
self.addEventListener("install",e=>e.waitUntil((async()=>{
 const html=await (await load(SHELL[0])).text();
 await Promise.all([...SHELL.slice(1),...[...html.matchAll(/<script src="([^"]+)"/g)].map(m=>m[1])].map(load));
 await self.skipWaiting()
})()));
self.addEventListener("activate",e=>e.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith("yds-static-")&&k!==CACHE)await caches.delete(k);
 await self.clients.claim()
})()));
self.addEventListener("fetch",e=>{
 const r=e.request,url=new URL(r.url);
 if(r.method!=="GET"||url.origin!==self.location.origin||url.pathname.endsWith("/content-feed.json"))return;
 e.respondWith((async()=>{
  try{const res=await fetch(r);const copy=res.clone();e.waitUntil(put(r,copy).catch(()=>{}));return res}
  catch(err){
   const c=await caches.open(CACHE);let hit=await c.match(r.url);
   if(!hit&&r.mode==="navigate"&&!url.pathname.endsWith("/recovery.html"))hit=await c.match(new URL("./",self.location).href);
   if(hit)return hit;throw err
  }
 })())
});
