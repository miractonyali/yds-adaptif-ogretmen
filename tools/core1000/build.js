#!/usr/bin/env node
// CORE-1000 kaynak dosyalarını doğrular, 858'lik eski havuzla karşılaştırır ve core1000.js ile docs/CORE1000.md üretir.
// Kullanım: node tools/core1000/build.js [--check]   (--check: üretilen dosyalar güncel mi diye bakar, yazmaz)
const fs=require("fs"),path=require("path"),F=require("../../lex-forms.js");
const DIR=__dirname,ROOT=path.join(DIR,"../..");
const read=f=>fs.readFileSync(path.join(DIR,f),"utf8").trim().split("\n");
const errors=[],err=m=>errors.push(m);
const TOPICS={S:"Sağlık-Tıp",C:"Çevre-Doğa",B:"Bilim-Teknoloji",E:"Eğitim",K:"Ekonomi",T:"Sosyal Bilimler",H:"Tarih-Arkeoloji",N:"Enerji",G:"Tarım-Gıda",P:"Psikoloji",A:"Kültür-Sanat",D:"Demografi-Şehirleşme"};
const POS={v:"fiil",pv:"phrasal/edatlı fiil",n:"isim",adj:"sıfat",adv:"zarf",conn:"bağlaç/geçiş",prep:"edat",phr:"kalıp"};
const slug=w=>"lx_"+w.toLowerCase().replace(/[^a-z0-9]+/g,"_");
const zipf=JSON.parse(fs.readFileSync(path.join(DIR,"zipf.json"),"utf8"));
const meta=new Map();
for(const f of ["meta-1.txt","meta-2.txt"])for(const l of read(f)){const i=l.indexOf("="),p=l.slice(i+1).split("/");const k=l.slice(0,i);if(p.length!==4)err(`meta biçimi: ${l}`);if(meta.has(k))err(`meta tekrarı: ${k}`);meta.set(k,p.map(x=>x?x.split(",").map(y=>y.trim()).filter(Boolean):[]))}
const units=[];
const LETTER=/\{([^}]+)\}/;
function context(raw,tr,u,label){
 let m=raw.match(LETTER),form,text;
 if(m){form=m[1];text=raw.replace(LETTER,"___");if(raw.replace(LETTER,"").includes("{"))text=text.replace(/[{}]/g,"")}
 else{form=u.w;text=raw.replace("~","___");if(/^___s\b/.test(text)||/ ___s\b/.test(text)){form=F.formsOf(u.w,u.pos).pl||u.w+"s";text=text.replace("___s","___")}}
 if(!/___/.test(text))err(`${u.w}: ${label} boşluk yok`);
 let slot=F.slotOf(u.w,u.pos,form);
 if(!slot)err(`${u.w}: ${label} biçim tanınmadı "${form}"`);
 if(!tr||!tr.trim())err(`${u.w}: ${label} çeviri yok`);
 return [text,form,(tr||"").trim(),slot]
}
for(const f of fs.readdirSync(DIR).filter(f=>/^0\d-.*\.txt$/.test(f)).sort())for(const l of read(f)){
 const p=l.split("|");if(p.length!==8){err(`sütun sayısı ${p.length}: ${l.slice(0,60)}`);continue}
 const [w,pos,gloss,c1,c2,en,tr,topic]=p,u={id:slug(w),w,pos};
 if(!POS[pos])err(`${w}: pos ${pos}`);if(!TOPICS[topic])err(`${w}: konu ${topic}`);
 // "a; b" ayrı anlamlar, "a, b" aynı anlamın karşılıkları
 const senses=gloss.replace(/, (?=[^()]*\))/g,"\u0001").split(";").map(s=>s.trim().replace(/\u0001/g,", "));
 u.m=senses[0];if(senses.length>1)u.alt=senses.slice(1);
 const kv=c=>{const i=c.lastIndexOf("=");return [c.slice(0,i),c.slice(i+1)]};
 u.c=[context(...kv(c1),u,"kalıp 1"),context(...kv(c2),u,"kalıp 2"),context(en,tr,u,"cümle")];
 const mt=meta.get(w);if(!mt){err(`${w}: meta yok`);continue}
 u.fam=mt[0];u.syn=mt[1];u.ant=mt[2];u.conf=mt[3];
 u.t=topic;const z=zipf[w];u.z=z??null;u.d=z===undefined?2:z>=4.6?1:z>=3.6?2:3;
 units.push(u)
}
for(const k of meta.keys())if(!units.some(u=>u.w===k))err(`fazla meta: ${k}`);
// ---- benzersizlik: biçim, yazım ve lexId düzeyinde
if(units.length!==1000)err(`birim sayısı ${units.length}, 1000 olmalı`);
// Ayrı anlamlı sözlük girdileri: remains (kalıntılar, isim), compelling (ikna edici, sıfat).
const HOMOGRAPHS=new Set(["remains","compelling"]);
const ids=new Set(),forms=new Map();
for(const u of units){if(ids.has(u.id))err(`lexId tekrarı ${u.id}`);ids.add(u.id);
 for(const f of new Set(Object.values(F.formsOf(u.w,u.pos)).map(F.spellingKey))){if(forms.has(f)&&!HOMOGRAPHS.has(f))err(`çekim çakışması "${f}": ${forms.get(f)} / ${u.w}`);else forms.set(f,u.w)}}
for(const u of units)if(new Set(u.c.map(c=>F.spellingKey(c[0]))).size!==3)err(`${u.w}: üç bağlam birbirinden farklı değil`);
// ---- eski 858 havuz
const html=fs.readFileSync(path.join(ROOT,"index.html"),"utf8"),i=html.indexOf("window.YDS_CONTENT="),C=JSON.parse(html.slice(i+19,html.indexOf("</script>",i)).trim().replace(/;$/,""));
const byForm=new Map(),byFam=new Map(),byLead=new Map();
for(const u of units)if(/ (to|of|with|from|for|on|in)$/.test(u.w)&&["pv","adj"].includes(u.pos)&&u.w.split(" ").length===2)for(const f of Object.values(F.formsOf(u.w.split(" ")[0],u.pos==="pv"?"v":"adj")))byLead.set(F.spellingKey(f),u);
for(const u of units){for(const f of Object.values(F.formsOf(u.w,u.pos)))byForm.set(F.spellingKey(f),u);for(const f of u.fam){const k=F.spellingKey(f);if(!byFam.has(k))byFam.set(k,u)}}
const MANUAL={"attributable":"attributable to","adherence":"adhere to","consumer confidence":"consumer","be associated with":"associate","be exposed to":"expose","be prone to":"prone to","be subject to":"subject to","in the short term":"in the long run",
 "enrolment":null,"initially":"initial","encouraged":"encourage","insufficient":"sufficient","considerable extent":"extent","to a large extent":"extent","in the absence of":"absence","in contrast to":"in contrast","result from":"result in","in the light of":null,"emitted":"emission","role":"play a role in","rely heavily on":"rely on","draw attention to":"pay attention to","draw a distinction":"distinguish","draw a conclusion":"conclude","achievements":"achieve","continent":null};
const pool=C.vocab.map(v=>{
 const k=F.spellingKey(v.word);let u,why;
 if(k in MANUAL){u=MANUAL[k]&&units.find(x=>x.w===MANUAL[k]);why=u?"aile/kalıp":"";}
 else if(byForm.has(k)){u=byForm.get(k);why=k===F.spellingKey(u.w)?"aynı":"çekim/yazım"}
 else if(byFam.has(k)){u=byFam.get(k);why="kelime ailesi"}
 else if(byLead.has(k)){u=byLead.get(k);why="aile/kalıp"}
 else if(k.includes(" ")){for(const part of k.split(" ")){if(byForm.has(part)&&["v","n","adj"].includes(byForm.get(part).pos)){u=byForm.get(part);why="kalıbın çekirdeği";break}}}
 return {word:v.word,meaning:v.meaning,to:u?u.id:null,why:u?why:"yedek"}
});
const direct=new Set(pool.filter(p=>p.to&&p.why==="aynı").map(p=>p.to)),linked=new Set(pool.filter(p=>p.to).map(p=>p.to));
for(const u of units)u.src=direct.has(u.id)?"bank":linked.has(u.id)?"bank-family":"added";
// Eski kelime anahtarı → lexId. Öğrenme kanıtı aktarmaz; yalnızca kalibrasyonda öncelik ve eşleme içindir.
const alias={};for(const p of pool)if(p.to&&p.why!=="aynı"&&p.why!=="kalıbın çekirdeği")alias[F.spellingKey(p.word)]=p.to;
for(const [k,v] of Object.entries({emission:"lx_emission",emitted:"lx_emission",settlements:"lx_settlement",qualifications:"lx_qualification",remains:"lx_remains",artifact:"lx_artefact",evidence:"lx_evidence"}))alias[F.spellingKey(k)]=v;
const reserve=pool.filter(p=>!p.to);
const KEEP=["dispel","render","resilient","entrenched","impede","curb","foster","infer","offset","plausible","replicate","confound","attributable to","sustain","retain"];
for(const k of KEEP)if(!units.some(u=>u.w===k))err(`korunması istenen kelime yok: ${k}`);
if(errors.length){console.error(errors.join("\n"));console.error(`${errors.length} hata`);process.exit(1)}
const VERSION="2027.1.1";
const out=`/* Otomatik üretildi: node tools/core1000/build.js — elle düzenleme. Kaynak: tools/core1000/*.txt */\nwindow.YDS_CORE1000=${JSON.stringify({version:VERSION,topics:TOPICS,pos:POS,alias,reserve:reserve.map(r=>r.word),units})};\n`;
const count=(f)=>units.reduce((m,u)=>{const k=f(u);m[k]=(m[k]||0)+1;return m},{});
const tbl=(o,h)=>`| ${h} | Adet |\n|---|---:|\n`+Object.entries(o).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`| ${k} | ${v} |`).join("\n");
const whyCount=pool.reduce((m,p)=>{m[p.why]=(m[p.why]||0)+1;return m},{});
const md=`# CORE-1000 denetim raporu

Bu dosyayı \`node tools/core1000/build.js\` üretir. Sayılar kaynak dosyalardan hesaplanır.

- Birim: **${units.length}** benzersiz lexId. Çekim ve İngiliz/Amerikan yazımı düzeyinde çakışma: 0.
- Her birimde: Türkçe anlam, en az iki kalıp, bir cümle, çeviriler, kelime ailesi, eş/zıt anlam, karıştırılanlar (varsa), zorluk, konu.
- Eski havuzda birebir bulunan: ${count(u=>u.src).bank}. Eski havuzdaki bir biçim veya aileden gelen: ${count(u=>u.src)["bank-family"]||0}. Yeni eklenen: ${count(u=>u.src).added}.

## Kaynak ve sınırlar

- Birim seçimi, kalıplar, cümleler ve çeviriler bu proje için özgün yazıldı ve Claude tarafından gözden geçirildi. Bağımsız bir dilci denetiminden geçmedi.
- \`z\` alanı, wordfreq paketinin **genel** İngilizce Zipf sıklığıdır (Speer, 2022; yalnız tek kelimeler). Akademik derlem veya ÖSYM sıklığı **değildir**. Zorluk bu değerden türetilir: ≥4,6 kolay, 3,6–4,6 orta, <3,6 zor; çok kelimeliler orta sayılır.
- Tek kelimelik 876 birim 26 Aralık 2026'da [NGSL ve NAWL 1.2](https://www.newgeneralservicelist.com/) ile karşılaştırıldı: 552'si genel listede (NGSL), 123'ü akademik listede (NAWL), 201'i ikisinde de yok (ör. *mitigate*, *curb*, *offset*). NAWL'daki 959 kelimenin 836'sı burada değildir. AWL (Coxhead) üyeliği işaretlenmedi: resmî sayfa otomatik indirmeye kapalı. "ÖSYM'de çıkma sıklığı" iddiası yoktur.

## Dağılım

${tbl(count(u=>POS[u.pos]),"Tür")}

${tbl(count(u=>TOPICS[u.t]),"Cümle konusu")}

${tbl(count(u=>["","kolay","orta","zor"][u.d]),"Zorluk")}

## Eski ${pool.length} birimlik havuz

| Karar | Adet |
|---|---:|
| Çekirdekte aynı birim | ${whyCount["aynı"]||0} |
| Çekim/yazım farkı, birleştirildi | ${whyCount["çekim/yazım"]||0} |
| Aynı kelime ailesi, birleştirildi | ${(whyCount["kelime ailesi"]||0)+(whyCount["aile/kalıp"]||0)} |
| Çekirdek bir kelimenin kalıbı | ${whyCount["kalıbın çekirdeği"]||0} |
| Yedek (silinmedi, uygulamada kalır) | ${whyCount["yedek"]||0} |

### Birleştirilenler

${pool.filter(p=>p.to&&p.why!=="aynı").map(p=>`${p.word} → ${units.find(u=>u.id===p.to).w}`).join("; ")}

### Yedek

${reserve.map(r=>r.word).join(", ")}
`;
const targets=[[path.join(ROOT,"core1000.js"),out],[path.join(ROOT,"docs/CORE1000.md"),md]];
if(process.argv.includes("--check")){const stale=targets.filter(([f,c])=>!fs.existsSync(f)||fs.readFileSync(f,"utf8")!==c);if(stale.length){console.error("Güncel değil: "+stale.map(x=>x[0]).join(", "));process.exit(1)}}
else for(const [f,c] of targets)fs.writeFileSync(f,c);
console.log(`${units.length} birim, ${Buffer.byteLength(out)} bayt; havuz:`,whyCount,"kaynak:",count(u=>u.src));
