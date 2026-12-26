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
require("../core1000.js");const CORE=window.YDS_CORE1000,F=require("../lex-forms.js"),LAYERS=["extended","health","science","social"];
// Ek katman kelimeleri: çekirdekle ve birbiriyle çakışmaz, üç farklı çevirili bağlam ve her görev için yeterli bilgi taşır.
function checkUnits(units,prior=[]){
 const e=[],seen=new Map();for(const u of [...CORE.units,...prior])for(const f of Object.values(F.formsOf(u.w,u.pos)))seen.set(F.spellingKey(f),u.w);
 for(const u of units){
  const bad=m=>e.push(`${u.w}: ${m}`);if(!LAYERS.includes(u.layer))bad("katman geçersiz");if(!CORE.pos[u.pos])bad("tür geçersiz");if(!u.m)bad("anlam yok");if(!CORE.topics[u.t])bad("konu geçersiz");
  const k=F.spellingKey(u.w);if(seen.has(k))bad("zaten var: "+seen.get(k));for(const f of Object.values(F.formsOf(u.w,u.pos)))seen.set(F.spellingKey(f),u.w);
  if(!Array.isArray(u.c)||u.c.length!==3||new Set(u.c.map(c=>c[0].toLowerCase())).size!==3){bad("3 farklı bağlam yok");continue}
  for(const c of u.c){if(!c[0].includes("___")||!c[1]||!c[2])bad("bağlam eksik");if(F.slotOf(u.w,u.pos,c[1])!==c[3])bad("bağlam biçimi yanlış: "+c[1]);const am=/\b(a|an) ___/i.exec(c[0]);if(am&&/^[aeiou]/i.test(c[1])&&!/^(uni|use|ubi|eu)/i.test(c[1])!==(am[1].toLowerCase()==="an"))bad("a/an uyuşmuyor: "+c[0])}
 }
 return e
}
function checkGuides(guides,passages){const e=[];for(const [pid,g] of Object.entries(guides)){const p=passages[pid]||BANK.passages[pid];if(!p){e.push(`${pid}: kılavuzun parçası yok`);continue}
 if(!g.main||!Array.isArray(g.points)||g.points.length<2)e.push(`${p.title}: ana fikir veya destek noktaları eksik`);for(const f of g.focus||[])if(!p.text.includes(f.s)||!f.note)e.push(`${p.title}: incelenen cümle parçada yok: ${String(f.s).slice(0,40)}`)}return e}
function validate(p,{prior={questions:[],units:[],version:null}}={}){
 if(!p||typeof p!=="object"||Array.isArray(p))return ["paket bir JSON nesnesi değil"];
 const e=[],v=version(p.version);if(!v)e.push("sürüm biçimi hatalı: "+p.version);
 for(const k of ["questions","vocab","lessons"])if(!Array.isArray(p[k]))e.push(k+" dizisi yok");
 if(e.length)return e;
 if(!p.questions.length&&!p.vocab.length&&!p.lessons.length&&!(p.units||[]).length&&!Object.keys(p.retire||{}).length)return [];// boş akış: yeni içerik yok
 if(p.kind!=="YDS_CONTENT_PACK_V2")e.push("kind YDS_CONTENT_PACK_V2 olmalı");
 if(!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(String(p.packId||"")))e.push("packId geçersiz");
 if(![BASE.version,BANK.version,prior.version].every(x=>!version(x)||newer(v,version(x))))e.push(`sürüm (${p.version}) yayındaki içerikten yeni değil`);
 const bad=p.questions.find(q=>!q||typeof q.id!=="string"||typeof q.q!=="string"||!q.qt);if(bad)return [...e,"id, q veya qt alanı eksik soru var"];
 e.push(...audit(p.questions,p.passages||{},{base:[...BASE.questions,...BANK.questions,...prior.questions].filter(q=>!q.pid),ERRORS}));
 for(const w of p.vocab)if(!w||!(w.word||w[0])||!(w.meaning||w[1]))e.push("kelimesi veya anlamı eksik vocab kaydı");
 for(const l of p.lessons)if(!l||!l.key||!l.title||!Array.isArray(l.rules))e.push("hatalı ders kaydı");
 e.push(...checkUnits(p.units||[],prior.units),...checkGuides(p.guides||{},p.passages||{}));
 for(const [id,x] of Object.entries(p.retire||{}))if(!["key","quality"].includes(x.kind)||!x.reason||![...BASE.questions,...BANK.questions,...prior.questions].some(q=>q.id===id))e.push(`${id}: geçersiz ayırma kaydı`);
 // Kendiliğinden kurulan paketler: kalite durumu ve anahtarsız çözüm zorunlu.
 if(p.qa){if(!["approved","published"].includes(p.qa.status))e.push("anlam denetimi tamamlanmamış: "+p.qa.status);for(const q of p.questions)if((p.qa.solved||{})[q.id]!==q.ans)e.push(`${q.id}: anahtarsız çözüm anahtarla uyuşmuyor`)}
 return e
}
module.exports={validate,stemKey,checkUnits,checkGuides};
if(require.main===module){
 const files=process.argv.slice(2);let fail=0;
 for(const f of files.length?files:[path.join(ROOT,"content-feed.json")]){
  let e;try{e=validate(JSON.parse(fs.readFileSync(f,"utf8")))}catch(x){e=[x.message]}
  console.log(`${path.basename(f)}: ${e.length?"RED":"GEÇTİ"}`);e.forEach(x=>console.log("  "+x));fail+=e.length
 }
 process.exit(fail?1:0)
}
