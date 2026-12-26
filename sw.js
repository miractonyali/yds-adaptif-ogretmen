// Uygulama sürümü yöneticisi. IndexedDB'ye, localStorage'a ve ilerlemeye hiç dokunmaz.
// Kural: version.json önce ağdan okunur. Yeni sürümün BÜTÜN dosyaları indirilip SHA-256 özetleri doğrulanınca tek adımda etkinleşir;
// eksik veya bozuk indirmede son çalışan sürüm sunulmaya devam eder. Açık sayfa hiçbir zaman kendiliğinden yenilenmez.
"use strict";
const META="yds-meta-v1",PREFIX="yds-app-",ROOT=new URL("./",self.location).href,ACTIVE=ROOT+"__active-version";
const MANIFEST_WAIT=4000,STAGE_WAIT=15000;
const hex=b=>[...new Uint8Array(b)].map(v=>v.toString(16).padStart(2,"0")).join("");
const abs=f=>new URL(f,ROOT).href;
const wait=(ms,v)=>new Promise(r=>setTimeout(()=>r(v),ms));
const parts=v=>{const m=/^(\d+)\.(\d+)\.(\d+)(?:\.([A-Z]|\d+))?$/.exec(String(v||""));return m?[+m[1],+m[2],+m[3],m[4]===undefined?0:/\d/.test(m[4])?+m[4]:m[4].charCodeAt(0)-64]:null};
const older=(a,b)=>{const x=parts(a),y=parts(b);if(!x||!y)return false;for(let i=0;i<4;i++)if(x[i]!==y[i])return x[i]<y[i];return false};
const getActive=async()=>{const r=await (await caches.open(META)).match(ACTIVE);return r?r.json():null};
const setActive=async a=>(await caches.open(META)).put(ACTIVE,new Response(JSON.stringify(a),{headers:{"content-type":"application/json"}}));
async function fetchManifest(){
 const r=await fetch(ROOT+"version.json?ts="+Date.now(),{cache:"no-store"});if(!r.ok)throw new Error("version.json "+r.status);
 const m=await r.json();if(m.kind!=="YDS_APP_VERSION_V1"||!/^[0-9a-f]{16}$/.test(m.buildId)||!m.files||!m.files["./"])throw new Error("version.json geçersiz");return m
}
let staging=null; // aynı anda tek indirme
function stage(m){
 if(staging&&staging.id===m.buildId)return staging.job;
 const job=(async()=>{
  const name=PREFIX+m.buildId,c=await caches.open(name);
  try{
   await Promise.all(Object.entries(m.files).map(async([f,sum])=>{
    const url=abs(f),res=await fetch(url,{cache:"no-cache"});if(!res.ok)throw new Error(f+" "+res.status);
    const body=await res.arrayBuffer();if(hex(await crypto.subtle.digest("SHA-256",body))!==sum)throw new Error(f+" özeti tutmuyor");
    await c.put(url,new Response(body,{headers:{"content-type":res.headers.get("content-type")||"application/octet-stream"}}))
   }));
  }catch(e){const a=await getActive();if(!a||a.buildId!==m.buildId)await caches.delete(name);throw e}
  const prev=await getActive(),keep=[name,prev&&prev.buildId!==m.buildId?PREFIX+prev.buildId:null];
  await setActive({buildId:m.buildId,appVersion:m.appVersion,at:new Date().toISOString()});
  // Bir önceki sürüm, hâlâ açık olabilecek sayfalar için saklanır; daha eskiler silinir.
  for(const k of await caches.keys())if((k.startsWith(PREFIX)&&!keep.includes(k))||k.startsWith("yds-static-"))await caches.delete(k);
  return true
 })();
 staging={id:m.buildId,job};job.catch(()=>{}).then(()=>{staging=null});return job
}
// Yeni sürüm varsa indirir. Eski kopya sunan bir ağ düğümü uygulamayı geriye götüremez.
async function update(){
 const m=await fetchManifest(),a=await getActive();
 if(a&&(a.buildId===m.buildId||older(m.appVersion,a.appVersion)))return {status:"current",appVersion:a.appVersion};
 await stage(m);await tell({type:"app-update-ready",appVersion:m.appVersion,buildId:m.buildId});return {status:"updated",appVersion:m.appVersion}
}
const tell=async msg=>{for(const c of await self.clients.matchAll({type:"window"}))c.postMessage(msg)};
self.addEventListener("install",e=>e.waitUntil((async()=>{await stage(await fetchManifest());await self.skipWaiting()})()));
self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));
self.addEventListener("message",e=>{if(e.data&&e.data.type==="check-update"){const p=update().catch(x=>({status:"failed",error:String(x&&x.message||x)}));e.waitUntil(p.then(r=>e.source&&e.source.postMessage({type:"app-update-status",...r})))}});
async function fromCache(url){
 const a=await getActive();if(a){const hit=await (await caches.open(PREFIX+a.buildId)).match(url);if(hit)return hit}
 for(const k of (await caches.keys()).filter(k=>k.startsWith(PREFIX))){const hit=await (await caches.open(k)).match(url);if(hit)return hit} // ?v= özeti sayesinde yanlış sürüm eşleşemez
 return null
}
async function openApp(e){
 const before=await getActive();
 const job=update();e.waitUntil(job.catch(()=>{}));
 if(!before){const res=await Promise.race([job.then(()=>fromCache(ROOT)).catch(()=>null),wait(MANIFEST_WAIT,null)]);return res||fetch(e.request)}
 // Bildirim kısa sürede gelmezse çalışan sürüm açılır; indirme arkada tamamlanır ve sonraki açılışta kullanılır.
 const quick=await Promise.race([fetchManifest().catch(()=>null),wait(MANIFEST_WAIT,null)]);
 if(quick&&quick.buildId!==before.buildId&&!older(quick.appVersion,before.appVersion))await Promise.race([job.catch(()=>{}),wait(STAGE_WAIT)]);
 return await fromCache(ROOT)||fetch(e.request)
}
self.addEventListener("fetch",e=>{
 const r=e.request,url=new URL(r.url);
 if(r.method!=="GET"||url.origin!==self.location.origin||!r.url.startsWith(ROOT))return;
 const path=r.url.slice(ROOT.length).split(/[?#]/)[0];
 if(r.mode==="navigate"&&(path===""||path==="index.html"))return e.respondWith(openApp(e));
 if(/^[a-z0-9-]+\.js$/.test(path)&&url.searchParams.get("v"))return e.respondWith(fromCache(r.url).then(h=>h||fetch(r)));
 if(path==="recovery.html"||path==="gizlilik.html"||path==="manifest.webmanifest")return e.respondWith(fetch(r).then(x=>x.ok?x:Promise.reject(new Error(x.status))).catch(async()=>await fromCache(abs(path))||Response.error()));
 // version.json, içerik bildirimi ve paketler her zaman ağdan okunur; çevrimdışıyken uygulama kurulu içerikle sürer.
});
