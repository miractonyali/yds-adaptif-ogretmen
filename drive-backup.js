// Google Drive yedeği. Yalnız kullanıcının izniyle ve "drive.file" kapsamıyla çalışır: uygulama Drive'da sadece kendi oluşturduğu dosyaları görür.
// Erişim anahtarı yalnız bellekte tutulur; hiçbir yere yazılmaz. Bu dosya ilerleme kaydına dokunmaz ve Drive'dan dosya silmez.
"use strict";
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.YDS_DRIVE=api})(typeof self!=="undefined"?self:this,function(){
const SCOPE="https://www.googleapis.com/auth/drive.file",GIS="https://accounts.google.com/gsi/client";
const API="https://www.googleapis.com/drive/v3/files",UPLOAD="https://www.googleapis.com/upload/drive/v3/files";
const FIELDS="id,name,size,modifiedTime,sha256Checksum,appProperties",TAG="yds-progress";
class DriveError extends Error{constructor(code,message){super(message);this.name="DriveError";this.code=code}}

// Yüklenecek kayıt ile Drive'daki yedeklere bakıp ne yapılacağına karar verir.
// Boş veya geriye düşmüş bir kayıt, dolu bir yedeğin üzerine asla yazılmaz.
function planUpload(files,{day,lineage,reviews}){
 const count=f=>Number((f.appProperties||{}).reviews)||0,best=files.reduce((m,f)=>Math.max(m,count(f)),0);
 if(!reviews&&best)return {action:"refuse",best};
 const same=files.find(f=>(f.appProperties||{}).day===day&&f.appProperties.lineage===lineage&&count(f)<=reviews);
 if(same)return {action:"update",id:same.id,name:same.name};
 const taken=files.some(f=>(f.appProperties||{}).day===day);
 return {action:"create",name:`YDS_yedek_${day}${taken?"_"+Date.now().toString(36):""}.json`}
}
async function sha256(text){return [...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text)))].map(b=>b.toString(16).padStart(2,"0")).join("")}

function create({clientId}){
 let token=null,expires=0,gis=null,client=null,pending=null;
 const hasToken=()=>!!token&&Date.now()<expires;
 function load(){
  return gis=gis||new Promise((res,rej)=>{
   const s=document.createElement("script");s.src=GIS;s.async=true;
   s.onload=res;s.onerror=()=>{gis=null;s.remove();rej(new DriveError("offline","Google'a ulaşılamadı. İnternet bağlantını kontrol et."))};
   document.head.append(s)
  })
 }
 // Kullanıcının dokunuşuyla çağrılmalı; aksi halde tarayıcı izin penceresini engeller.
 async function authorize(){
  if(hasToken())return;
  await load();
  if(pending)pending.reject(new DriveError("cancelled","Önceki izin isteği iptal edildi."));
  return new Promise((resolve,reject)=>{
   pending={resolve,reject};
   client=client||google.accounts.oauth2.initTokenClient({client_id:clientId,scope:SCOPE,
    callback:r=>{const p=pending;pending=null;if(!p)return;
     if(r.error||!r.access_token)return p.reject(new DriveError("denied","Google izni verilmedi."));
     if(!google.accounts.oauth2.hasGrantedAllScopes(r,SCOPE))return p.reject(new DriveError("denied","Drive izni işaretlenmedi. Yeniden bağlanıp izin kutusunu işaretle."));
     token=r.access_token;expires=Date.now()+(Number(r.expires_in)||0)*1000-60000;p.resolve()},
    error_callback:e=>{const p=pending;pending=null;if(p)p.reject(e&&e.type==="popup_failed_to_open"?new DriveError("popup","Tarayıcı Google penceresini engelledi. Düğmeye bir kez daha bas veya açılır pencereye izin ver."):new DriveError("cancelled","Google penceresi kapatıldı; bağlantı yapılmadı."))}});
   client.requestAccessToken()
  })
 }
 async function call(url,opt={}){
  if(!hasToken())throw new DriveError("auth","Google izninin süresi doldu.");
  let r;try{r=await fetch(url,{...opt,headers:{...(opt.headers||{}),authorization:"Bearer "+token}})}catch(e){throw new DriveError("offline","Drive'a ulaşılamadı. İnternet bağlantını kontrol et.")}
  if(r.status===401){token=null;throw new DriveError("auth","Google izninin süresi doldu.")}
  if(!r.ok){let reason="";try{reason=(await r.json()).error.errors[0].reason}catch(e){}
   throw new DriveError(reason||String(r.status),reason==="storageQuotaExceeded"?"Drive'da yer kalmadı.":reason==="accessNotConfigured"?"Google projesinde Drive API açık değil.":`Drive isteği başarısız oldu (${r.status}).`)}
  return r
 }
 async function list(){
  const out=[];let page="";
  do{const q=new URLSearchParams({q:`trashed=false and appProperties has { key='kind' and value='${TAG}' }`,fields:`nextPageToken,files(${FIELDS})`,orderBy:"modifiedTime desc",pageSize:"100",...(page?{pageToken:page}:{})});
   const j=await (await call(`${API}?${q}`)).json();out.push(...(j.files||[]));page=j.nextPageToken}while(page);
  return out
 }
 async function upload(text,meta){
  const plan=planUpload(await list(),meta);
  if(plan.action==="refuse")throw new DriveError("empty",`Bu tarayıcıdaki kayıt boş, Drive'da ise ${plan.best} cevaplı bir yedek var. Boş kayıt yüklenmedi; önce Drive'daki yedeği geri yükle.`);
  const info={name:plan.name,mimeType:"application/json",appProperties:{kind:TAG,day:meta.day,lineage:meta.lineage,reviews:String(meta.reviews)}};
  const b="yds"+crypto.randomUUID(),body=`--${b}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(info)}\r\n--${b}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${text}\r\n--${b}--`;
  const url=`${UPLOAD}${plan.action==="update"?"/"+encodeURIComponent(plan.id):""}?uploadType=multipart&fields=${FIELDS}`;
  const f=await (await call(url,{method:plan.action==="update"?"PATCH":"POST",headers:{"content-type":`multipart/related; boundary=${b}`},body})).json();
  // Yükleme ancak Drive'daki dosyanın özeti gönderilenle aynıysa başarılı sayılır.
  const back=f.sha256Checksum||await sha256(await download(f.id));
  if(back!==await sha256(text))throw new DriveError("verify","Drive'daki dosya doğrulanamadı; yedek alınmış sayılmadı.");
  return f
 }
 const download=async id=>(await call(`${API}/${encodeURIComponent(id)}?alt=media`)).text();
 async function disconnect(){const t=token;token=null;expires=0;if(t&&typeof google!=="undefined")await new Promise(r=>{google.accounts.oauth2.revoke(t,r);setTimeout(r,3000)})}
 return {load,authorize,hasToken,list,upload,download,disconnect}
}
return {create,planUpload,DriveError,SCOPE}
});
