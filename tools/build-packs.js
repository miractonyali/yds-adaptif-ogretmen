// İçerik paketlerini kaynak metinlerden üretir ve denetler: node tools/build-packs.js [--check | --sheet <paket>]
// Kaynak: tools/packs/<paket>/ { pack.json, q-*.txt (tools/questions/README.md biçimi), units.txt, guides.txt, retire.json, solved.json }.
// solved.json: soruların anahtarı görülmeden yapılan çözümü. Anahtarla uyuşmayan veya çözülmemiş tek soru paketi durdurur.
"use strict";
const fs=require("fs"),path=require("path"),crypto=require("crypto"),ROOT=path.join(__dirname,"..");
const F=require("../lex-forms.js"),{parseSources}=require("./questions/parse.js"),{validate,checkUnits,checkGuides}=require("./validate-content.js");
const BANK=window.YDS_BANK_2027;
const TOPICS=window.YDS_CORE1000.topics;
const stable=x=>Array.isArray(x)?"["+x.map(v=>stable(v===undefined?null:v)).join(",")+"]":x&&typeof x==="object"?"{"+Object.keys(x).filter(k=>x[k]!==undefined).sort().map(k=>JSON.stringify(k)+":"+stable(x[k])).join(",")+"}":JSON.stringify(x);
const checksum=x=>"sha256:"+crypto.createHash("sha256").update(stable(x)).digest("hex");
const list=s=>(s||"").split(",").map(x=>x.trim()).filter(Boolean);
function readUnits(file){
 if(!fs.existsSync(file))return [];
 const out=[];let u=null;
 fs.readFileSync(file,"utf8").split("\n").forEach((l,i)=>{
  if(!l.trim()||l.startsWith("//"))return;const at=m=>{throw new Error(`${path.basename(file)}:${i+1}: ${m}`)};
  if(l[0]!==">"){const p=l.split("|").map(x=>x.trim());if(p.length!==10)at("10 sütun olmalı");
   const [layer,t,w,pos,gloss,fam,syn,ant,conf,d]=p,senses=gloss.split(";").map(x=>x.trim());
   u={id:"lx_"+w.toLowerCase().replace(/[^a-z0-9]+/g,"_"),w,pos,m:senses[0],...(senses.length>1?{alt:senses.slice(1)}:{}),c:[],fam:list(fam).filter(x=>x!==w),syn:list(syn),ant:list(ant),conf:list(conf),t,d:Number(d),layer,src:"pack"};
   if(!TOPICS[t])at("bilinmeyen konu "+t);out.push(u);return}
  const [text,tr]=l.slice(1).split("|").map(x=>x.trim()),m=/\{([^}]+)\}/.exec(text);if(!m)at("boşluk yok");
  const slot=F.slotOf(u.w,u.pos,m[1]);if(!slot)at(`"${m[1]}" biçimi ${u.w} için tanınmadı`);
  u.c.push([text.replace(m[0],"___"),m[1],tr,slot])
 });return out
}
function readGuides(file){
 if(!fs.existsSync(file))return {};
 const out={};let g=null;
 fs.readFileSync(file,"utf8").split("\n").forEach((l,i)=>{
  if(!l.trim()||l.startsWith("//"))return;const v=l.slice(1).trim();
  if(l[0]==="#")g=out[v]={main:"",points:[],focus:[]};
  else if(l[0]==="=")g.main=v;else if(l[0]==="-")g.points.push(v);
  else if(l[0]===">"){const k=v.indexOf(" | ");if(k<0)throw new Error(`guides.txt:${i+1}: açıklama yok`);g.focus.push({s:v.slice(0,k).trim(),note:v.slice(k+3).trim()})}
  else throw new Error(`guides.txt:${i+1}: tanınmayan satır`)
 });return out
}
const json=f=>fs.existsSync(f)?JSON.parse(fs.readFileSync(f,"utf8")):undefined;
function buildPack(name){
 const dir=path.join(__dirname,"packs",name),meta=json(path.join(dir,"pack.json")),q=parseSources(dir,fs.readdirSync(dir).filter(f=>/^q-.*\.txt$/.test(f)).sort()),units=readUnits(path.join(dir,"units.txt"));
 // Kılavuzlar okunabilirlik için parça başlığıyla yazılır, pakette parça kimliğine bağlanır.
 const byTitle=Object.fromEntries(Object.entries({...BANK.passages,...q.passages}).filter(([,p])=>p.type==="reading").map(([id,p])=>[p.title,id])),guides=readGuides(path.join(dir,"guides.txt")),retire=json(path.join(dir,"retire.json"));
 const errors=[...q.errors],g={};for(const [t,x] of Object.entries(guides)){if(!byTitle[t])errors.push(`kılavuzun parçası yok: ${t}`);else g[byTitle[t]]=x}
 const solved=json(path.join(dir,"solved.json"))||{};
 const pack={kind:"YDS_CONTENT_PACK_V2",packId:meta.packId,version:meta.version,title:meta.title,requires:{minAppVersion:meta.minAppVersion},qa:{status:meta.qa,reviewedAt:meta.reviewedAt,method:meta.method,solved},
  questions:q.questions,passages:q.passages,vocab:[],lessons:[],units,guides:g,...(retire?{retire}:{})};
 return {meta,pack,errors}
}
const letters="ABCDE";
function sheetOrder(id){return [0,1,2,3,4].map(i=>[crypto.createHash("md5").update("sheet2"+id+i).digest("hex"),i]).sort().map(x=>x[1])}
if(require.main===module){
 const args=process.argv.slice(2),names=fs.readdirSync(path.join(__dirname,"packs")).sort();
 if(args[0]==="--sheet"){ // anahtarsız çözüm kâğıdı: şıklar yeniden karıştırılır, cevap ve açıklama yazılmaz
  const {pack}=buildPack(args[1]);let last=null;pack.questions.forEach((q,i)=>{if(q.pid&&q.pid!==last)console.log("\n["+pack.passages[q.pid].text+"]");last=q.pid;console.log(`${i+1}. ${q.q}\n   ${(q.qt==="irrelevant"?[0,1,2,3,4]:sheetOrder(q.id)).map((o,k)=>letters[k]+") "+q.opts[o]).join("  ")}`)});process.exit(0)}
 if(args[0]==="--answers"){ // node tools/build-packs.js --answers <paket> ABCDE...
  const {pack}=buildPack(args[1]),a=args[2],out={},bad=[];pack.questions.forEach((q,i)=>{const o=q.qt==="irrelevant"?[0,1,2,3,4]:sheetOrder(q.id);out[q.id]=o[letters.indexOf(a[i])];if(out[q.id]!==q.ans)bad.push(i+1)});
  if(a.length!==pack.questions.length){console.error("cevap sayısı uymuyor");process.exit(1)}
  fs.writeFileSync(path.join(__dirname,"packs",args[1],"solved.json"),JSON.stringify(out,null,1)+"\n");console.log("uyuşmayan:",bad.join(",")||"yok");process.exit(0)}
 const files={},entries=[],prior={questions:[],units:[],version:null};let fail=0;
 for(const b of names.map(n=>({n,...buildPack(n)})).sort((a,b)=>a.meta.version.localeCompare(b.meta.version,"en",{numeric:true}))){
  const e=[...b.errors,...validate(b.pack,{prior})];console.log(`${b.meta.packId} ${b.meta.version}: ${e.length?"RED":"GEÇTİ"} (${b.pack.questions.length} soru, ${b.pack.units.length} kelime, ${Object.keys(b.pack.guides).length} okuma kılavuzu)`);e.slice(0,30).forEach(x=>console.log("  "+x));fail+=e.length;
  const url=`content/packs/${b.meta.packId}-${b.meta.version}.json`;files[url]=JSON.stringify(b.pack)+"\n";
  entries.push({packId:b.meta.packId,version:b.meta.version,title:b.meta.title,url,checksum:checksum(b.pack),minAppVersion:b.meta.minAppVersion,qa:b.meta.qa,counts:{questions:b.pack.questions.length,units:b.pack.units.length,guides:Object.keys(b.pack.guides).length}});
  prior.questions.push(...b.pack.questions);prior.units.push(...b.pack.units);prior.version=b.meta.version
 }
 if(fail)process.exit(1);
 files["content/manifest.json"]=JSON.stringify({kind:"YDS_CONTENT_MANIFEST_V1",packs:entries},null,1)+"\n";
 for(const [f,c] of Object.entries(files)){const p=path.join(ROOT,f);if(args.includes("--check")){if(!fs.existsSync(p)||fs.readFileSync(p,"utf8")!==c){console.error("HATA: güncel değil: "+f+". Çalıştır: node tools/build-packs.js");process.exit(1)}}else{fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,c)}}
}
module.exports={buildPack,checksum};
