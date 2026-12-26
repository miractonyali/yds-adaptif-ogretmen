// Yeni soru bankasını kaynak metinlerden üretir ve denetler: node tools/questions/build.js [--check]
// Kaynak biçimi: tools/questions/README.md. Herhangi bir soru denetimden geçmezse dosya yazılmaz (yayına çıkamaz).
"use strict";
const fs=require("fs"),path=require("path"),ROOT=path.join(__dirname,"..","..");
globalThis.window=globalThis;require(path.join(ROOT,"core1000.js"));
const T=require(path.join(ROOT,"teacher-engine.js")),G=require(path.join(ROOT,"grammar-modules.js"));
const {audit,stemKey}=require("./audit.js"),{parseSources}=require("./parse.js");
const VERSION="2027.1.1";
function baseContent(){const line=fs.readFileSync(path.join(ROOT,"index.html"),"utf8").split("\n").find(l=>l.includes("window.YDS_CONTENT="));
 const s=line.slice(line.indexOf("window.YDS_CONTENT=")+19).replace(/<\/script>.*$/,"").replace(/;\s*$/,"");return JSON.parse(s)}
const base=baseContent();
const files=fs.readdirSync(__dirname).filter(f=>/^q-.*\.txt$/.test(f)).sort();
const {errors,questions,passages,missing}=parseSources(__dirname,files),fail=(w,m)=>errors.push(`${w}: ${m}`);
const retired={},baseIds=new Map(base.questions.map(q=>[q.id,q])),byStem=new Map();
for(const q of base.questions){const k=stemKey(q.q);if(!byStem.has(k))byStem.set(k,[]);byStem.get(k).push(q.id)}
for(const l of fs.readFileSync(path.join(__dirname,"retired.txt"),"utf8").split("\n")){if(!l.trim()||l[0]==="#")continue;const [kind,ids,reason]=l.split("|");
 for(const id of ids.split(",")){const q=baseIds.get(id);if(!q){fail("retired.txt",`${id} yok`);continue}for(const x of byStem.get(stemKey(q.q)))retired[x]={kind,reason}}}
const active=base.questions.filter(q=>!retired[q.id]);
errors.push(...audit(questions,passages,{base:active,ERRORS:T.ERRORS}));
const uniq=a=>new Set(a.map(q=>(q.pid?q.pid+"#"+q.n:"")+stemKey(q.q))).size;
const stat={yeni:questions.length,gomulu_kullanilabilir:uniq(active),gomulu_ayrilan:uniq(base.questions)-uniq(active),toplam:questions.length+uniq(active)};
const all=[...active.filter((q,i,a)=>a.findIndex(x=>stemKey(x.q)===stemKey(q.q))===i),...questions],count=f=>{const m={};for(const q of all){const k=f(q);if(k)m[k]=(m[k]||0)+1}return m};
if(errors.length){console.error(errors.slice(0,60).join("\n")+`\n${errors.length} hata`);if(!process.argv.includes("--stat"))process.exit(1)}
// Bilinen baskı hataları: yalnızca yazım; kök anahtarı değişmediği için geçmiş kayıtlar bağlı kalır.
const fixes={};for(const q of active){const x=q.q.replace(/^(Over the last several years, )([A-Z])/,(m,a,b)=>a+b.toLowerCase());if(x!==q.q)fixes[q.id]=x}
const out=`/* Üretilmiş dosya: tools/questions/build.js. Elle düzenleme. */\nwindow.YDS_BANK_2027=${JSON.stringify({version:VERSION,questions,passages,retired,fixes})};\n`;
const file=path.join(ROOT,"bank-2027.js"),report=["# Soru bankası raporu","","Bu dosya `node tools/questions/build.js` tarafından üretilir.","","| | Soru |","|---|---:|",`| Gömülü bankadan kullanılan (benzersiz kök) | ${stat.gomulu_kullanilabilir} |`,`| Denetimde ayrılan gömülü soru (benzersiz kök) | ${stat.gomulu_ayrilan} |`,`| Yeni özgün soru | ${stat.yeni} |`,`| **Toplam kullanılabilir** | **${stat.toplam}** |`,"","## Türlere göre","",...Object.entries(count(T.typeIdOf)).sort((a,b)=>b[1]-a[1]).map(([k,n])=>`- ${T.TYPES[k].label}: ${n}`),"","## Dilbilgisi modülüne göre (cloze ve cümle tamamlama dahil)","",...G.modules.map(m=>`- ${m.title}: ${count(T.moduleIdOf)[m.id]||0}`),"","## Konuya göre","",...Object.entries(count(q=>q.topic)).sort((a,b)=>b[1]-a[1]).map(([k,n])=>`- ${k}: ${n}`),"","## Ayrılan gömülü sorular","",...fs.readFileSync(path.join(__dirname,"retired.txt"),"utf8").split("\n").filter(l=>l&&l[0]!=="#").map(l=>{const [k,i,r]=l.split("|");return `- ${k==="key"?"Anahtar hatası":"Kalite"}: ${i.split(",").join(", ")}: ${r}`}),""].join("\n");
if(process.argv.includes("--check")){for(const [p,c] of [[file,out],[path.join(ROOT,"docs/QUESTION_BANK.md"),report]])if(!fs.existsSync(p)||fs.readFileSync(p,"utf8")!==c){console.error(p+" güncel değil; build.js çalıştır.");process.exit(1)}}
else if(!errors.length){fs.writeFileSync(file,out);fs.writeFileSync(path.join(ROOT,"docs/QUESTION_BANK.md"),report)}
if(missing.size)console.log([...missing].join(" "));
console.log(JSON.stringify(stat),JSON.stringify(count(T.typeIdOf)));if(process.argv.includes("--mods"))console.log(JSON.stringify(count(T.moduleIdOf)),JSON.stringify(count(q=>q.topic)));
