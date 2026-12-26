// Soru kaynak metni okuyucusu. Banka (build.js) ve içerik paketleri (tools/build-packs.js) aynı biçimi kullanır: README.md.
"use strict";
const fs=require("fs"),path=require("path"),ROOT=path.join(__dirname,"..","..");
globalThis.window=globalThis.window||globalThis;require(path.join(ROOT,"core1000.js"));
const LEX=require(path.join(ROOT,"lex-engine.js")).create(window.YDS_CORE1000),G=require(path.join(ROOT,"grammar-modules.js"));
const {stemKey}=require("./audit.js"),TOPICS=window.YDS_CORE1000.topics;
const TYPE_LABEL={vocabulary:"Kelime",grammar:"Grammar",cloze:"Cloze Test",completion:"Cümle Tamamlama",en_tr:"Çeviri – EN→TR",tr_en:"Çeviri – TR→EN",reading:"Okuma",dialogue:"Karşılıklı Konuşma",restatement:"Yakın Anlam – Cümle",paragraph:"Paragraf Tamamlama",irrelevant:"Anlam Bütünlüğünü Bozan"};
const hash=s=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return h>>>0};
function parseSources(dir,files){
const errors=[],questions=[],passages={};
const fail=(w,m)=>errors.push(`${w}: ${m}`);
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
for(const f of files){
 let ctx=null,b=null,start=0;const flush=()=>{if(b)push(ctx,b,`${f}:${start}`);b=null};
 fs.readFileSync(path.join(dir,f),"utf8").split("\n").forEach((line,li)=>{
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
return {errors,questions,passages,missing}
}
module.exports={parseSources,TYPE_LABEL,hash};
