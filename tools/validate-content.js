// Yayın öncesi içerik kapısı: node tools/validate-content.js [paket.json ...]
// Parametresiz çağrıda content-feed.json denetlenir. Hatalı paket 1 koduyla çıkar; test.yml bunu deploy'dan önce çalıştırır.
"use strict";
const fs=require("fs"),path=require("path"),ROOT=path.join(__dirname,"..");
const {audit,stemKey}=require("./questions/audit.js"),{ERRORS}=require("../teacher-engine.js");
globalThis.window=globalThis.window||globalThis;require("../bank-2027.js");const BANK=window.YDS_BANK_2027;
const line=fs.readFileSync(path.join(ROOT,"index.html"),"utf8").split("\n").find(l=>l.includes("window.YDS_CONTENT="));
const BASE=JSON.parse(line.slice(line.indexOf("window.YDS_CONTENT=")+19).replace(/<\/script>.*$/,"").replace(/;\s*$/,""));
const version=v=>/^\d{4}\.\d{1,2}\.\d{1,2}(\.\d+)?$/.test(String(v))?String(v).split(".").map(Number):null;
const newer=(a,b)=>{for(let i=0;i<4;i++){const d=(a[i]||0)-(b[i]||0);if(d)return d>0}return false};
function validate(p){
 if(!p||typeof p!=="object"||Array.isArray(p))return ["paket bir JSON nesnesi değil"];
 const e=[],v=version(p.version);if(!v)e.push("sürüm biçimi hatalı: "+p.version);
 for(const k of ["questions","vocab","lessons"])if(!Array.isArray(p[k]))e.push(k+" dizisi yok");
 if(e.length)return e;
 if(!p.questions.length&&!p.vocab.length&&!p.lessons.length)return [];// boş akış: yeni içerik yok
 if(p.kind!=="YDS_CONTENT_PACK_V2")e.push("kind YDS_CONTENT_PACK_V2 olmalı");
 if(!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(String(p.packId||"")))e.push("packId geçersiz");
 if(![BASE.version,BANK.version].every(x=>!version(x)||newer(v,version(x))))e.push(`sürüm (${p.version}) yayındaki içerikten yeni değil`);
 const bad=p.questions.find(q=>!q||typeof q.id!=="string"||typeof q.q!=="string"||!q.qt);if(bad)return [...e,"id, q veya qt alanı eksik soru var"];
 e.push(...audit(p.questions,p.passages||{},{base:[...BASE.questions,...BANK.questions].filter(q=>!q.pid),ERRORS}));
 for(const w of p.vocab)if(!w||!(w.word||w[0])||!(w.meaning||w[1]))e.push("kelimesi veya anlamı eksik vocab kaydı");
 for(const l of p.lessons)if(!l||!l.key||!l.title||!Array.isArray(l.rules))e.push("hatalı ders kaydı");
 return e
}
module.exports={validate,stemKey};
if(require.main===module){
 const files=process.argv.slice(2);let fail=0;
 for(const f of files.length?files:[path.join(ROOT,"content-feed.json")]){
  let e;try{e=validate(JSON.parse(fs.readFileSync(f,"utf8")))}catch(x){e=[x.message]}
  console.log(`${path.basename(f)}: ${e.length?"RED":"GEÇTİ"}`);e.forEach(x=>console.log("  "+x));fail+=e.length
 }
 process.exit(fail?1:0)
}
