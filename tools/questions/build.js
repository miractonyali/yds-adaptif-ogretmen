// Yeni soru bankasını kaynak metinlerden üretir ve denetler: node tools/questions/build.js [--check]
// Kaynak biçimi: tools/questions/README.md. Herhangi bir soru denetimden geçmezse dosya yazılmaz (yayına çıkamaz).
"use strict";
const fs=require("fs"),path=require("path"),ROOT=path.join(__dirname,"..","..");
globalThis.window=globalThis;require(path.join(ROOT,"core1000.js"));
const LEX=require(path.join(ROOT,"lex-engine.js")).create(globalThis.YDS_CORE1000),T=require(path.join(ROOT,"teacher-engine.js")),G=require(path.join(ROOT,"grammar-modules.js"));
const {audit,stemKey}=require("./audit.js");
const VERSION="2027.1.1",TOPICS=globalThis.YDS_CORE1000.topics;
const TYPE_LABEL={vocabulary:"Kelime",grammar:"Grammar",cloze:"Cloze Test",completion:"Cümle Tamamlama",en_tr:"Çeviri – EN→TR",tr_en:"Çeviri – TR→EN",reading:"Okuma",dialogue:"Karşılıklı Konuşma",restatement:"Yakın Anlam – Cümle",paragraph:"Paragraf Tamamlama",irrelevant:"Anlam Bütünlüğünü Bozan"};
const hash=s=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return h>>>0};
const errors=[],questions=[],passages={};
const fail=(w,m)=>errors.push(`${w}: ${m}`);
function baseContent(){const line=fs.readFileSync(path.join(ROOT,"index.html"),"utf8").split("\n").find(l=>l.includes("window.YDS_CONTENT="));
 const s=line.slice(line.indexOf("window.YDS_CONTENT=")+19).replace(/<\/script>.*$/,"").replace(/;\s*$/,"");return JSON.parse(s)}
const base=baseContent();
const GLOSS=new Map(fs.readFileSync(path.join(__dirname,"glossary.txt"),"utf8").split("\n").filter(l=>l.includes("=")).map(l=>l.split("=").map(x=>x.trim()))),missing=new Set();
const TIPS=new Map(fs.readFileSync(path.join(__dirname,"tips.txt"),"utf8").split("\n").filter(l=>l.includes("=")).map(l=>[l.slice(0,l.indexOf("=")).trim(),l.slice(l.indexOf("=")+1).trim()]));
const split=(s,n)=>{const a=s.split("|").map(x=>x.trim());return a.length>=n?a:[...a,...Array(n-a.length).fill("")]};
// Kelime şıkkı: anlam CORE-1000 biriminden ya da "word:anlam" yazımından gelir; açıklama buradan kurulur.
function vocabOption(raw,where){
 const i=raw.indexOf(":"),w=(i<0?raw:raw.slice(0,i)).trim();let tr=i<0?null:raw.slice(i+1).trim();
 if(!tr){const id=LEX.resolve(w);tr=GLOSS.get(w.toLowerCase())||(id&&LEX.byId.get(id).m);if(!tr){fail(where,`"${w}" sözlükte yok, anlamı yazılmalı`);missing.add(w.toLowerCase());tr="?"}}
 return {o:w,tr}
}
function push(ctx,b,where){
 const type=ctx.type,vocab=type==="vocabulary"||ctx.shorthand;
 let opts=[];
 if(b.short){const c=vocabOption(b.short[0],where);opts=[{...c,ok:true},...b.short[1].map(x=>vocabOption(x,where))];
  opts=opts.map(x=>({...x,why:x.ok?`Doğru: "${x.o}" (${x.tr}) boşluğun anlamına ve eşdizimine uyar.`:`"${x.o}" = ${x.tr}; bu bağlama uymaz.`}))}
 else opts=b.opts;
 opts=opts.map(o=>o.ok&&!/^Doğru/.test(o.why)?{...o,why:"Doğru: "+o.why}:o);
 if(b.short&&!b.teach&&TIPS.has(opts[0].o.toLowerCase()))b.teach=TIPS.get(opts[0].o.toLowerCase())+".";
 if(b.short&&!b.teach){const id=LEX.resolve(opts[0].o),u=id&&LEX.byId.get(id);if(u)b.teach=`Kalıbıyla öğren: ${u.c[0][0].replace("___",u.c[0][1])} (${u.c[0][2]}).`}
 if(opts.length!==5)return fail(where,`${opts.length} şık var, 5 olmalı`);
 const seed=hash((ctx.pid||"")+b.q);
 let order=type==="irrelevant"?[0,1,2,3,4]:[0,1,2,3,4];
 if(type!=="irrelevant"){const target=questions.length%5,rest=order.slice(1);for(let i=rest.length-1;i>0;i--){const j=(seed>>>(i*3))%(i+1);[rest[i],rest[j]]=[rest[j],rest[i]]}
  const okIdx=opts.findIndex(o=>o.ok),bad=rest.map(i=>i).concat(0).filter(i=>i!==okIdx).slice(0,4);order=[...bad];order.splice(target,0,okIdx)}
 opts=order.map(i=>opts[i]);
 const mod=b.mod||ctx.mod||null;
 if(mod&&!G.modules.some(m=>m.id===mod))fail(where,`bilinmeyen modül ${mod}`);
 if(!TOPICS[ctx.topic])fail(where,`bilinmeyen konu ${ctx.topic}`);
 const title=mod?G.modules.find(m=>m.id===mod)?.title:TYPE_LABEL[type],q={id:"y27_"+hash((ctx.pid?ctx.pid+"#"+b.n+" ":"")+stemKey(b.q)).toString(36),qt:type,type:TYPE_LABEL[type]+(type==="grammar"?" – "+title:""),grammar:title,topic:TOPICS[ctx.topic],d:Number(ctx.d)||2,
  q:b.q,tr:b.tr||(type==="en_tr"?(opts.find(o=>o.ok)||{}).o:type==="tr_en"?b.q:"")||"",opts:opts.map(o=>o.o),opts_tr:opts.map(o=>o.tr||o.o),ans:opts.findIndex(o=>o.ok),why:opts.map(o=>o.why),teach:b.teach||""};
 if(mod)q.mod=mod;
 if(ctx.pid){q.pid=ctx.pid;q.n=b.n}
 const traps=opts.map(o=>o.trap||null);if(traps.some(Boolean))q.traps=traps;
 const words=(q.pid?"":q.q+" ").concat(q.opts[q.ans]).match(/[A-Za-z][A-Za-z-]+/g)||[];
 q.old=[...new Set(words.map(w=>LEX.resolve(w.toLowerCase())).filter(id=>id&&!/^(prep|conn)$/.test(LEX.byId.get(id).pos)))].map(id=>LEX.byId.get(id)).filter(u=>type!=="en_tr").sort((a,b)=>b.d-a.d).slice(0,2).map(u=>u.w);q.new=[];
 questions.push(q)
}
const files=fs.readdirSync(__dirname).filter(f=>/^q-.*\.txt$/.test(f)).sort();
for(const f of files){
 let ctx=null,b=null,start=0;const flush=()=>{if(b)push(ctx,b,`${f}:${start}`);b=null};
 fs.readFileSync(path.join(__dirname,f),"utf8").split("\n").forEach((line,li)=>{
  const w=`${f}:${li+1}`,s=line.trim();if(!s||s.startsWith("//"))return;
  if(s.startsWith("@@")){flush();const [type,topic,title,d]=split(s.slice(2),4),pid="p_"+hash(title).toString(36);ctx={type,topic,pid,d,n:0};if(passages[pid])fail(w,"aynı başlıklı iki parça");passages[pid]={title,text:"",tr:"",topic:TOPICS[topic],type};return}
  if(s[0]==="@"){flush();const [type,mod,topic,d]=split(s.slice(1),4);ctx={type,mod:mod||null,topic,d};return}
  if(s[0]==="?"){flush();start=li+1;const body=s.slice(1).trim();
   if(ctx.pid&&ctx.type==="cloze"){const [n,mod,tr]=split(body,3);b={n:Number(n),mod:mod==="-"?null:mod,q:`Parçadaki (${n}) numaralı boşluğa hangisi gelmelidir?`,tr,opts:[]}}
   else b={n:ctx.pid?++ctx.n:undefined,q:body.replace(/\\n/g,"\n"),opts:[]};return}
  if(s[0]==="="){const x=s.slice(1).trim();if(b)b.tr=x.replace(/\\n/g,"\n");else passages[ctx.pid].tr=x;return}
  if(s[0]==="!"){b.teach=s.slice(1).trim();return}
  if(s[0]==="~"){const [ok,rest]=split(s.slice(1),2);b.short=[ok,rest.split(";").map(x=>x.trim())];return}
  if(s[0]==="+"||s[0]==="-"){const p=s.slice(1).split("|").map(x=>x.trim());if(ctx.type==="en_tr"||ctx.type==="irrelevant")p.splice(1,0,p[0]);
   const m=/#(\w+)$/.exec(p[2]||"");b.opts.push({o:p[0],tr:p[1],why:(p[2]||"").replace(/\s*#\w+$/,""),ok:s[0]==="+",trap:m?m[1]:null});return}
  if(ctx.pid&&!b&&!passages[ctx.pid].text){passages[ctx.pid].text=s;return}
  fail(w,"anlaşılmayan satır: "+s.slice(0,60))
 });flush()
}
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
