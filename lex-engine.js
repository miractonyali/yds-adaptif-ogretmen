/* CORE-1000 kelime motoru: durum hesabı, tekrar planı, görev üretimi ve cevap denetimi.
   Saf mantık: DOM, veritabanı ve genel durum yok. Tarayıcıda window.YDSLexEngine, Node'da require ile kullanılır. */
(function(root,factory){
 if(typeof module==="object"&&module.exports)module.exports=factory(require("./lex-forms.js"));
 else root.YDSLexEngine=factory(root.YDSLexForms)
})(typeof self!=="undefined"?self:this,function(F){
"use strict";
const STATUS=["Unseen","Exposed","Learning","Fragile","Reviewing","Solid","Lapsed"];
const STATUS_TR={Unseen:"Görülmedi",Exposed:"Karşılaşıldı",Learning:"Öğreniliyor",Fragile:"Kırılgan",Reviewing:"Tekrarda",Solid:"Sağlam",Lapsed:"Unutuldu"};
// Aynı oturum (0), sonra 1, 3, 7, 14, 21, 30 gün; oturmuş kelimeler 60 ve 90 günde bir bakım tekrarına girer.
const INTERVALS=[0,1,3,7,14,21,30,60,90];
const SAME_SESSION_GAP=5;
const DELAY_DAYS=7;
const SOLID_RULE={correct:3,contexts:2,days:2,activeRecall:1,confidence:2,window:3};
const TASKS={
 en_tr:{label:"İngilizce → Türkçe",kind:"meaning_recognition"},
 tr_en:{label:"Türkçe → İngilizce",kind:"form_recognition"},
 recall:{label:"Aktif hatırlama",kind:"active_recall",typed:true},
 colloc:{label:"Kalıp tamamlama",kind:"collocation_cloze"},
 cloze:{label:"Bağlam içinde boşluk",kind:"contextual_cloze"},
 syn:{label:"Yakın anlam ayırt etme",kind:"synonym_discrimination"},
 trans:{label:"Akademik cümle çevirisi",kind:"active_recall",typed:true},
 reading:{label:"Okuma bağlamı",kind:"reading_recognition"},
 family:{label:"Kelime ailesi",kind:"word_family"}};
const CAL={known:"Biliyorum",partly:"Kısmen",unknown:"Bilmiyorum",confused:"Karıştırıyorum"};
const DAY=86400000;
const dayDiff=(a,b)=>Math.round((Date.parse(b+"T00:00:00Z")-Date.parse(a+"T00:00:00Z"))/DAY);
const addDay=(d,n)=>new Date(Date.parse(d+"T00:00:00Z")+n*DAY).toISOString().slice(0,10);
const isActive=e=>e.assessmentKind==="active_recall";
const bareCtx=k=>/:word$/.test(String(k||""));

// ---------- Kanıt ve durum ----------
// evs: yalnızca bu kelimeyi gerçekten ölçen, geçerli review event'leri (zaman sırasında).
function evidence(evs,hist){
 const ok=[],seen=new Set(),contexts=new Set(),days=new Set();
 let active=0,lapseAt=-1,delayed=false,prevDay=hist&&hist.intro||null;
 evs.forEach((e,i)=>{
  const gap=Math.max(Number.isFinite(e.gapDays)?e.gapDays:0,0)||(prevDay?dayDiff(prevDay,e.day):0);
  if(e.ok&&e.mode==="Yeni"&&gap===0){} // kart az önce gösterildi: öğrenme adımı, bağımsız ölçüm değil
  else if(e.ok){
   const key=e.stemKey+"|"+e.day; // aynı bağlamın aynı gün tekrarı bağımsız ölçüm değildir
   if(!seen.has(key)){seen.add(key);ok.push(e)}
   if(!bareCtx(e.stemKey))contexts.add(e.stemKey);
   days.add(e.day);if(isActive(e))active++;
   if(gap>=DELAY_DAYS)delayed=true
  }else{
   if(gap>=3||(ok.length>=2&&days.size>=2))lapseAt=i;
   if(lapseAt===i)delayed=false // geciktirilmiş hatırlama başarısızsa önceki kanıt yeniden kazanılmalı
  }
  prevDay=e.day
 });
 const last=evs[evs.length-1]||null,recent=evs.slice(-SOLID_RULE.window),rated=recent.filter(e=>e.confidence!=null);
 const sinceLapse=lapseAt<0?[]:[...new Set(evs.slice(lapseAt+1).filter(e=>e.ok).map(e=>e.day))];
 return {events:evs.length,correct:ok.length,contexts:contexts.size,days:days.size,active,delayed,last,
  lastTwoOk:evs.length>0&&evs.slice(-2).every(e=>e.ok),
  confidenceComplete:recent.length>0&&rated.length===recent.length,
  confAvg:rated.length?rated.reduce((a,e)=>a+e.confidence,0)/rated.length:null,
  lapsed:lapseAt>=0&&sinceLapse.length<2}
}
function solidChecks(v){
 return [
  ["correct",v.correct>=SOLID_RULE.correct,`${Math.min(v.correct,SOLID_RULE.correct)}/${SOLID_RULE.correct} bağımsız doğru ölçüm`],
  ["contexts",v.contexts>=SOLID_RULE.contexts,`${Math.min(v.contexts,SOLID_RULE.contexts)}/${SOLID_RULE.contexts} farklı bağlam`],
  ["days",v.days>=SOLID_RULE.days,`${Math.min(v.days,SOLID_RULE.days)}/${SOLID_RULE.days} farklı gün`],
  ["delayed",v.delayed,"en az 7 gün aradan sonra doğru hatırlama"],
  ["active",v.active>=SOLID_RULE.activeRecall,"yazarak (aktif) hatırlama"],
  ["confidence",v.confidenceComplete&&v.confAvg>=SOLID_RULE.confidence&&!!v.last&&v.last.confidence>=2,"son ölçümlerde yeterli güven"],
  ["stable",v.lastTwoOk&&!v.lapsed,"son iki ölçüm doğru"]]
}
const isSolid=v=>solidChecks(v).every(c=>c[1]);
function statusOf(evs,hist,touched=false){
 if(!evs.length)return hist||touched?"Exposed":"Unseen";
 const v=evidence(evs,hist);
 if(isSolid(v))return "Solid";
 if(v.lapsed)return "Lapsed";
 if(v.correct===0)return "Learning";
 if(!v.last.ok||v.last.confidence===1)return "Fragile";
 if(v.correct>=2&&v.days>=2)return "Reviewing";
 return "Learning"
}

// ---------- Tekrar planı ----------
// Kayıt cevap başına bir kez ilerler; güven daha sonra aynı cevabın aralığını yeniden hesaplar, aşamayı değiştirmez.
function recordAttempt(hist,ok,day,{task,ctx,tick=0}={}){
 const h={stage:0,seen:0,ok:0,bad:0,...(hist||{})};
 const verified=h.cal==="known"&&h.ok+h.bad===0;
 h.seen++;ok?h.ok++:h.bad++;
 if(!ok){h.stage=0;if(h.cal==="known")h.cal="partly"}
 else if(verified)h.stage=3; // bildiğini söylediği kelimeyi doğruladı: daha seyrek sorulur, yine de SOLID değildir
 else if(h.lastOkDay!==day||h.stage===0)h.stage=Math.min(INTERVALS.length-1,h.stage+1);
 h.last=day;if(ok)h.lastOkDay=day;
 h.lastTask=task||null;h.lastCtx=ctx||null;h.tasks={...(h.tasks||{})};if(task)h.tasks[task]=(h.tasks[task]||0)+1;
 h.tick=tick;
 return h
}
function planDue(h,ok,confidence,day,examDay){
 if(!ok){h.due=day;h.after=(h.tick||0)+SAME_SESSION_GAP;return h}
 let d=INTERVALS[Math.min(h.stage,INTERVALS.length-1)];
 if(confidence===1)d=Math.max(1,Math.floor(d*.5));
 else if(confidence===3)d=Math.ceil(d*1.2);
 d=Math.max(1,d);
 if(examDay){const left=dayDiff(day,examDay);if(left>1&&d>=left){const spread=h.stage>=7?Math.min(14,Math.ceil(left/2)):2;d=Math.max(1,left-1-((h.stage*3+(h.seen||0))%spread))}} // uzun aralıklılar sınavdan önceki tek güne yığılmaz
 h.due=addDay(day,d);h.after=0;
 return h
}

// ---------- Havuz ----------
const tokens=s=>String(s||"").toLocaleLowerCase("tr").replace(/\([^)]*\)/g," ").split(/[^\p{L}]+/u).filter(x=>x.length>=4&&!/^(olan|etmek|olmak|bir|için|göre|yapmak|ilgili|daha|şey|şeyi)$/.test(x)).map(x=>x.slice(0,5));
// extra: CORE-1000 dışındaki katmanlar (layer alanlı) ve kişisel kelimeler. units her zaman yalnız CORE-1000'dir.
function create(core,rng=Math.random,extra=[]){
 const units=core.units,heads=new Set(units.map(u=>F.spellingKey(u.w))),more=[];
 for(const u of extra){const k=F.spellingKey(u.w);if(heads.has(k))continue;heads.add(k);more.push(u)}
 const all=[...units,...more],byId=new Map(all.map(u=>[u.id,u])),byForm=new Map(),byHead=new Map();
 const key=F.spellingKey;
 for(const u of all)byHead.set(key(u.w),u.id);
 for(const [w,id] of Object.entries(core.alias||{}))if(byId.has(id)&&!byHead.has(key(w)))byForm.set(key(w),id);
 for(const u of all)for(const f of Object.values(F.formsOf(u.w,u.pos))){const k=key(f);if(!byHead.has(k)&&!byForm.has(k))byForm.set(k,u.id)}
 const resolve=w=>{const k=key(w);return byHead.get(k)||byForm.get(k)||null};
 const meta=new Map(all.map(u=>[u.id,{gloss:new Set(tokens([u.m,...(u.alt||[])].join(" "))),rel:new Set([u.w,...(u.fam||[]),...(u.syn||[])].map(key))}]));
 const byPos={};for(const u of all.filter(u=>u.layer!=="personal"))(byPos[u.pos]=byPos[u.pos]||[]).push(u);
 const pick=a=>a[Math.floor(rng()*a.length)];
 const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
 function related(a,b){
  const x=meta.get(a.id),y=meta.get(b.id);
  if([...x.rel].some(k=>y.rel.has(k)))return true;
  return [...x.gloss].some(t=>y.gloss.has(t))
 }
 // Çeldiriciler: aynı tür, eş anlamlı/aile/ortak anlam yok, zorluk yakın. Karıştırılan kelimeler anlamca ayrıysa öne alınır.
 function distractors(u,n,{ok=()=>true}={}){
  let pool=byPos[u.pos].filter(x=>x.id!==u.id&&!related(u,x)&&ok(x));
  if(pool.length<n+4){const near={pv:["v"],phr:["pv","v"],prep:["conn","phr"],conn:["prep","adv"],adv:["conn","adj"]}[u.pos]||[];for(const p of near)pool=pool.concat((byPos[p]||[]).filter(x=>!related(u,x)&&ok(x)))}
  const conf=(u.conf||[]).map(resolve).filter(id=>id&&pool.some(x=>x.id===id)).map(id=>byId.get(id));
  const out=[...new Set(conf)].slice(0,2),ranked=shuffle(pool).sort((a,b)=>Math.abs(a.d-u.d)-Math.abs(b.d-u.d));
  for(const x of ranked){if(out.length>=n)break;if(!out.includes(x)&&!out.some(o=>related(o,x)))out.push(x)}
  return out.length===n?out:null
 }
 const gloss=u=>[u.m,...(u.alt||[])].join("; "); // bütün şıklar aynı biçimde: ana anlam + varsa diğer anlamlar
 const cap=(s,on)=>on?s.charAt(0).toUpperCase()+s.slice(1):s;
 function mc(u,correct,ds,render){
  const opts=[correct,...ds.map(render)];
  if(opts.some(x=>!x)||new Set(opts.map(x=>x.toLowerCase())).size!==5)return null;
  const order=shuffle([0,1,2,3,4]);
  return {opts:order.map(i=>opts[i]),ans:order.indexOf(0),optIds:order.map(i=>i?ds[i-1].id:u.id)}
 }
 const vowel=s=>/^[aeiou]/i.test(s);
 function gapOptions(u,ci){
  const [text,form,,slot]=u.c[ci],start=/^\s*___.*[.?!]$/.test(text),article=/\b(a|an) ___/i.exec(text);
  const formIn=x=>{const f=F.formsOf(x.w,x.pos);return f[slot]||null};
  const ds=distractors(u,4,{ok:x=>{
   const f=formIn(x);if(!f)return false;
   if(article&&(vowel(f)!==vowel(form)))return false;
   if(slot==="ed"&&F.IRREGULAR[x.w.split(" ")[0]])return false;
   if(slot==="pl"&&f===x.w)return false;
   if((u.pos==="adj"||u.pos==="n")&&x.w.includes(" ")!==u.w.includes(" "))return false;
   return true}});
  return ds&&mc(u,cap(form,start),ds,x=>cap(formIn(x),start))
 }
 const ctxName=i=>["p1","p2","s"][i];
 // Kişisel kelimenin bağlamı eksik olabilir; olmayan bağlam için görev üretilmez.
 const has=(u,i)=>!!(u.c&&u.c[i]);
 function build(id,task,ctx){
  const u=byId.get(id);if(!u)return null;
  const base={lexId:id,task,ctx:ctx||"word"};
  if(task==="en_tr"){const ds=distractors(u,4),o=ds&&mc(u,gloss(u),ds,gloss);return o&&{...base,ctx:"word",ask:"Bu kelimenin anlamı hangisi?",prompt:u.w,...o}}
  if(task==="tr_en"){const ds=distractors(u,4),o=ds&&mc(u,u.w,ds,x=>x.w);return o&&{...base,ctx:"word",ask:"Bu anlamı veren kelime hangisi?",prompt:gloss(u),...o}}
  if(task==="syn"){
   if(!(u.syn||[]).length)return null;const ds=distractors(u,4),o=ds&&mc(u,u.syn[0],ds,x=>x.w);
   return o&&{...base,ctx:"word",ask:"Anlamca en yakın seçenek hangisi?",prompt:u.w,...o}}
  // Aile sorusu kökü göstermez: anlamı hatırlayıp türemiş biçimi tanımak gerekir.
  if(task==="family"){
   if(!(u.fam||[]).length)return null;const ds=distractors(u,4,{ok:x=>(x.fam||[]).length&&!x.fam[0].includes(" ")}),o=ds&&mc(u,u.fam[0],ds,x=>x.fam[0]);
   return o&&{...base,ctx:"word",ask:"Bu anlamdaki kelimenin ailesinden olan hangisi?",prompt:gloss(u),...o}}
  if(task==="reading"){if(!has(u,2))return null;const ds=distractors(u,4),o=ds&&mc(u,gloss(u),ds,gloss),[t,f]=u.c[2];return o&&{...base,ctx:"s",ask:"Cümledeki koyu kelime ne anlama geliyor?",prompt:t.replace("___",`**${/^\s*___/.test(t)?cap(f,true):f}**`),...o}}
  if(task==="colloc"){const i=ctx==="p2"?1:0;if(!has(u,i))return null;const o=gapOptions(u,i);return o&&{...base,ctx:ctxName(i),ask:"Kalıbı tamamlayan kelime hangisi?",prompt:u.c[i][0],cue:u.c[i][2],...o}}
  if(task==="cloze"){if(!has(u,2))return null;const o=gapOptions(u,2);return o&&{...base,ctx:"s",ask:"Boşluğa hangi kelime gelir?",prompt:u.c[2][0],cue:"Aranan anlam: "+gloss(u),...o}}
  const hint=`${u.w.charAt(0)} ile başlıyor`+(u.w.includes(" ")?`, ${u.w.split(" ").length} kelime`:"");
  if(task==="recall"){const i=ctx==="p2"?1:0;if(!has(u,i))return i?null:{...base,ctx:"word",ask:"Kelimeyi yaz.",prompt:gloss(u),hint,typed:true,form:u.w};return {...base,ctx:ctxName(i),ask:"Kelimeyi yaz.",prompt:gloss(u),cue:`${u.c[i][0]} (${u.c[i][2]})`,hint,typed:true,form:u.c[i][1]}}
  if(task==="trans"&&!has(u,2))return null;
  if(task==="trans")return {...base,ctx:"s",ask:"Çeviriyi tamamlayan kelimeyi yaz.",prompt:u.c[2][2],cue:u.c[2][0],hint,typed:true,form:u.c[2][1]};
  return null
 }
 function distance1(a,b){
  if(Math.abs(a.length-b.length)>1)return false;
  let i=0;while(i<a.length&&i<b.length&&a[i]===b[i])i++;
  let j=0;while(j<a.length-i&&j<b.length-i&&a[a.length-1-j]===b[b.length-1-j])j++;
  const x=a.length-i-j,y=b.length-i-j;
  return x<=1&&y<=1||(x===2&&y===2&&a[i]===b[i+1]&&a[i+1]===b[i])
 }
 // Yazılı cevap: çekim ve US/UK yazımı kabul; tek harflik yazım hatası uzun kelimelerde kabul edilir ama işaretlenir.
 // Başka bir doğru eş anlamlı yazıldıysa puanlanmaz, yeniden denenir.
 function checkTyped(t,input){
  const u=byId.get(t.lexId),x=key(input).replace(/^to /,"");
  if(!x)return {ok:false,empty:true};
  const forms=new Set([...Object.values(F.formsOf(u.w,u.pos)),t.form].map(key));
  if(forms.has(x))return {ok:true,typo:false};
  const syn=(u.syn||[]).map(key);
  if(syn.includes(x)||(resolve(x)&&syn.includes(key(byId.get(resolve(x)).w))))return {ok:false,synonym:true};
  if(!resolve(x)&&u.w.length>=6&&[...forms].some(f=>distance1(f,x)))return {ok:true,typo:true};
  return {ok:false}
 }
 // Sıradaki biçim: SOLID için eksik kanıt türüne ve kelimenin aşamasına göre; son biçim ve son bağlam tekrarlanmaz.
 function chooseTask(id,hist,evs){
  const h=hist||{stage:0},v=evidence(evs||[],h),used=h.tasks||{};
  const first=(h.ok||0)+(h.bad||0)===0;
  let list;
  if(first)list=h.cal==="known"?[["recall","p1"],["trans","s"]]:[["en_tr"],["reading","s"],["tr_en"]];
  else if(h.lastOkDay===undefined||h.stage===0)list=[["reading","s"],["tr_en"],["colloc","p1"],["en_tr"]];
  else{
   list=[["colloc","p1"],["colloc","p2"],["cloze","s"],["syn"],["family"],["reading","s"]];
   const rec=[["recall","p1"],["recall","p2"],["trans","s"]];
   list=v.active<1||h.stage>=3?[...rec,...(h.stage>=3?list:[])]:[...list,...rec]
  }
  const score=([t,c])=>(t===h.lastTask?6:0)+(c&&c===h.lastCtx?3:0)+(used[t]||0)*2+rng();
  for(const [t,c] of [...list].sort((a,b)=>score(a)-score(b))){const task=build(id,t,c);if(task)return task}
  return build(id,"recall","p1")
 }

 // ---------- Seçim ----------
 const calOrder=(()=>{ // zorluk × tür katmanlarından dönüşümlü: ilk gruplar tüm havuzu temsil eder
  const g=new Map();for(const u of units){const k=u.d+"|"+u.pos;if(!g.has(k))g.set(k,[]);g.get(k).push(u)}
  const seeds=[...g.values()].map(a=>a.sort((x,y)=>hashOf(x.id)-hashOf(y.id))),out=[];
  const total=units.length;const idx=seeds.map(a=>a.map((u,i)=>[(i+.5)/a.length,u])).flat().sort((a,b)=>a[0]-b[0]||hashOf(a[1].id)-hashOf(b[1].id));
  for(let i=0;i<total;i++)out.push(idx[i][1].id);return out})();
 function hashOf(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return h>>>0}
 function calibrationBatch(hist,legacy=new Set(),n=8){
  const left=calOrder.filter(id=>!hist[id]||(!hist[id].cal&&!hist[id].seen&&!hist[id].intro));
  return [...left.filter(id=>legacy.has(id)),...left.filter(id=>!legacy.has(id))].slice(0,n)
 }
 function applyCalibration(hist,id,level,day,i=0){
  const h={stage:0,seen:0,ok:0,bad:0,...(hist||{})};
  h.cal=level;h.calDay=day;
  if(level==="known"&&!h.seen){h.due=addDay(day,1+(i%4));h.last=h.last||day} // beyan kanıt değildir: yakında yazılı doğrulama
  return h
 }
 const dueList=(hist,day,tick=0)=>Object.entries(hist).filter(([id,h])=>byId.has(id)&&h.due&&h.due<=day&&(!h.after||h.after<=tick||h.last!==day)).sort((a,b)=>{
  const rank=h=>(h[1].after&&h[1].last===day?0:1); // aynı oturum tekrarı önce
  return rank(a)-rank(b)||a[1].due.localeCompare(b[1].due)||(a[1].stage||0)-(b[1].stage||0)||hashOf(a[0])-hashOf(b[0])}).map(x=>x[0]);
 const CAL_PRIORITY={confused:4,unknown:3.5,partly:3};
 // Yeni kelime önceliği: kalibrasyon beyanı + genel İngilizce sıklığı (metinde karşılaşma olasılığı) + bankadaki varlığı.
 // Bu bir çalışma sırasıdır; YDS'de çıkma olasılığı iddiası değildir.
 // layers: CORE-1000'e ek olarak hangi katmanlardan yeni kelime alınacağı. Her dört yeni kelimeden biri ek katmandan gelir; çekirdek bitince hepsi.
 function newLayer(hist,layers){
  const n=Object.values(hist).filter(h=>h.intro).length,rank=u=>layers.indexOf(u.layer),free=more.filter(u=>layers.includes(u.layer)&&!(hist[u.id]&&(hist[u.id].seen||hist[u.id].intro)));
  return {turn:n%4===3,list:free.sort((a,b)=>rank(a)-rank(b)||hashOf(a.id)-hashOf(b.id)).map(u=>u.id)}
 }
 function newList(hist,{recentTopics=[]}={}){
  const score=u=>{const h=hist[u.id];return (h&&h.cal?CAL_PRIORITY[h.cal]||0:1)+(u.src==="bank"?.6:0)+(u.z?Math.max(0,1-Math.abs(u.z-4.1)/2):.5)-(recentTopics.includes(u.t)?.5:0)+hashOf(u.id)%100/400};
  return units.filter(u=>{const h=hist[u.id];return !h||(!h.seen&&!h.intro&&h.cal!=="known")}).map(u=>[score(u),u.id]).sort((a,b)=>b[0]-a[0]).map(x=>x[1])
 }
 function calibrationSummary(hist){
  const out={asked:0,known:0,partly:0,unknown:0,confused:0,byLevel:{}};
  for(const u of units){const h=hist[u.id];if(!h||!h.cal)continue;out.asked++;out[h.cal]++;const b=out.byLevel[u.d]=out.byLevel[u.d]||{asked:0,known:0};b.asked++;if(h.cal==="known")b.known++}
  return out
 }
 return {units,all,more,newLayer,byId,resolve,build,checkTyped,chooseTask,distractors,related,calibrationBatch,applyCalibration,calibrationSummary,dueList,newList,calOrder}
}
return {STATUS,STATUS_TR,TASKS,CAL,INTERVALS,SOLID_RULE,SAME_SESSION_GAP,evidence,solidChecks,isSolid,statusOf,recordAttempt,planDue,create,dayDiff,addDay}
});
