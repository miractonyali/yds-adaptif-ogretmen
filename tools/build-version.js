// Yayın bildirimi: node tools/build-version.js [--check]
// Her betiğin adresini kendi içeriğinin özetine bağlar (?v=özet + integrity) ve version.json'u üretir.
// Böylece eski HTML ile yeni JavaScript birlikte çalışamaz; servis çalışanı bir sürümü ancak bütün dosyaları doğrulanınca etkinleştirir.
"use strict";
const fs=require("fs"),path=require("path"),crypto=require("crypto"),ROOT=path.join(__dirname,"..");
const read=f=>fs.readFileSync(path.join(ROOT,f)),sha=(b,enc)=>crypto.createHash("sha256").update(b).digest(enc);
const STATIC=["manifest.webmanifest","recovery.html","gizlilik.html"];
function build(){
 const files={};
 const html=read("index.html").toString().replace(/<script src="([a-z0-9-]+\.js)[^>]*><\/script>/g,(_,f)=>{
  const b=read(f),v=sha(b,"hex").slice(0,12);files[`${f}?v=${v}`]=sha(b,"hex");return `<script src="${f}?v=${v}" integrity="sha256-${sha(b,"base64")}"></script>`});
 files["./"]=sha(html,"hex");for(const f of STATIC)files[f]=sha(read(f),"hex");
 const app=/const APP_VERSION="([^"]+)"/.exec(html)[1];
 const buildId=sha(Object.entries(files).sort((a,b)=>a[0]<b[0]?-1:1).map(x=>x.join(" ")).join("\n"),"hex").slice(0,16);
 return {html,json:JSON.stringify({kind:"YDS_APP_VERSION_V1",appVersion:app,buildId,files},null,1)+"\n"}
}
module.exports={build};
if(require.main===module){
 const {html,json}=build(),check=process.argv.includes("--check");
 const same=read("index.html").toString()===html&&fs.existsSync(path.join(ROOT,"version.json"))&&read("version.json").toString()===json;
 if(check){console.log(same?"version.json güncel":"HATA: version.json veya betik özetleri eski. Çalıştır: node tools/build-version.js");process.exit(same?0:1)}
 if(!same){fs.writeFileSync(path.join(ROOT,"index.html"),html);fs.writeFileSync(path.join(ROOT,"version.json"),json)}
 console.log(json.split("\n").slice(2,4).join(" "))
}
