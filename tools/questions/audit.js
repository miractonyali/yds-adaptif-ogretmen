// Soru denetimi: yapı, yinelenme ve otomatik yakalanabilen anlam hataları. Anlam doğruluğunun son sözü insan denetimidir.
"use strict";
const stemKey=t=>String(t||"").normalize("NFKC").toLowerCase().replace(/_+|…/g," ___ ").replace(/[^\p{L}\p{N}\s_]/gu," ").replace(/\s+/g," ").trim();
const FILL=new Set(["vocabulary","grammar","completion","paragraph","dialogue"]);
const words=s=>stemKey(s).split(" ").filter(w=>w&&w!=="___");
function audit(questions,passages,{base=[],ERRORS={}}={}){
 const e=[],ids=new Set(base.map(q=>q.id)),stems=new Map(base.map(q=>[stemKey(q.q),q.id])),sets=[];
 for(const q of questions){
  const w=q.id+" «"+q.q.slice(0,50)+"»",bad=m=>e.push(`${w}: ${m}`);
  if(ids.has(q.id))bad("kimlik yineleniyor");ids.add(q.id);
  if(!Array.isArray(q.opts)||q.opts.length!==5||q.opts.some(o=>!o)||new Set(q.opts.map(o=>o.toLowerCase())).size!==5){bad("5 farklı şık yok");continue}
  if(!(Number.isInteger(q.ans)&&q.ans>=0&&q.ans<5)){bad("cevap anahtarı geçersiz");continue}
  for(const [k,n] of [["opts_tr","şık çevirisi"],["why","şık açıklaması"]])if(!Array.isArray(q[k])||q[k].length!==5||q[k].some(x=>!x||!x.trim()))bad(`eksik ${n}`);
  if(!q.tr&&q.qt!=="reading")bad("çeviri yok");
  if(!q.teach)bad("taktik yok");
  const doğru=q.why.map((x,i)=>/^Doğru\b/.test(x)?i:-1).filter(i=>i>=0);
  if(doğru.length!==1||doğru[0]!==q.ans)bad("açıklama ile anahtar uyuşmuyor");
  const gaps=(q.q.match(/_{3,}/g)||[]).length;
  if(FILL.has(q.qt)&&!gaps)bad("boşluk yok");
  if(q.pid){const p=passages[q.pid];if(!p||!p.text||!p.tr)bad("parça ya da çevirisi eksik");else if(q.qt==="cloze"&&!p.text.includes(`(${q.n})____`))bad("parçada boşluk numarası yok")}
  else{const k=stemKey(q.q);if(stems.has(k))bad("kök yineleniyor: "+stems.get(k));stems.set(k,q.id);
   if(q.qt!=="irrelevant"){const s=new Set(words(q.q+" "+q.opts[q.ans]));for(const [id,o] of sets){let n=0;for(const x of s)if(o.has(x))n++;if(n/(s.size+o.size-n)>.72)bad("çok benzer soru: "+id)}sets.push([q.id,s])}}
  // Doğru şık yerine konunca sözcük yinelenmesi (ör. "did the researchers the researchers") anahtar hatasıdır.
  const p=q.pid&&passages[q.pid],host=p?(q.qt==="cloze"?(p.text.match(new RegExp(`[^.;?!]*\\(${q.n}\\)____[^.;?!]*`))||[""])[0].replace(`(${q.n})____`,"____").replace(/\(\d\)____/g," § "):""):gaps?q.q:"";
  if(host){const parts=q.opts[q.ans].split(/\s*\/\s*/);let i=0;const full=host.replace(/_{3,}/g,()=>parts.length===gaps&&gaps>1?parts[i++]:q.opts[q.ans]);const t=full.toLowerCase().match(/[a-z']+|[.,;!?§]/g)||[];
   for(let n=1;n<=3;n++)for(let i=0;i+2*n<=t.length;i++)if(t.slice(i,i+n).join(" ")===t.slice(i+n,i+2*n).join(" ")&&/[a-z]/.test(t[i])&&!/^(had|that)$/.test(t[i]))bad("yerine konunca yineleme: "+t.slice(i,i+2*n).join(" "));
   const am=/\b(a|an) (?:_{3,})/i.exec(host);if(am&&gaps===1){const v=/^[aeiou]/i.test(q.opts[q.ans])&&!/^(uni|use|one|eu)/i.test(q.opts[q.ans]);if(v!==(am[1].toLowerCase()==="an"))bad("a/an doğru şıkla uyuşmuyor")}}
  if(q.traps)q.traps.forEach(t=>{if(t&&!ERRORS[t])bad("bilinmeyen tuzak etiketi "+t)});
  // Doğru şık uzunluğundan belli olmasın.
  const L=q.opts.map(o=>o.length),other=L.filter((_,i)=>i!==q.ans);if(L[q.ans]>40&&L[q.ans]>1.6*Math.max(...other))bad("doğru şık belirgin biçimde uzun")
 }
 const groups={};for(const q of questions)if(q.pid)(groups[q.pid]=groups[q.pid]||[]).push(q);
 for(const [pid,g] of Object.entries(groups)){const need=g[0].qt==="cloze"?5:4;if(g.length!==need||g.some((q,i)=>q.n!==i+1))e.push(`${passages[pid].title}: ${need} sıralı soru yok (${g.length})`)}
 return e
}
module.exports={audit,stemKey};
