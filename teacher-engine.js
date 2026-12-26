/* Öğretmen motoru: soru sınıflandırma, hata türü, ustalık ölçümü, günlük plan ve sınav kurgusu.
   Saf mantık: DOM, veritabanı ve genel durum yok. */
(function(root,factory){const m=factory();if(typeof module==="object"&&module.exports)module.exports=m;else root.YDSTeacher=m})(typeof self!=="undefined"?self:this,function(){
"use strict";
const TYPES={
 vocabulary:{label:"Kelime",exam:6,min:.8},
 grammar:{label:"Dilbilgisi",exam:10,min:1},
 cloze:{label:"Cloze Test",exam:10,min:1.2,group:5},
 completion:{label:"Cümle Tamamlama",exam:10,min:1.5},
 en_tr:{label:"Çeviri EN→TR",exam:3,min:1.8},
 tr_en:{label:"Çeviri TR→EN",exam:3,min:1.8},
 reading:{label:"Okuma",exam:20,min:2.2,group:4},
 dialogue:{label:"Diyalog Tamamlama",exam:5,min:1.8},
 restatement:{label:"Yakın Anlamlı Cümle",exam:4,min:1.8},
 paragraph:{label:"Paragraf Tamamlama",exam:4,min:2},
 irrelevant:{label:"Anlamı Bozan Cümle",exam:5,min:1.8}};
const EXAM_TOTAL=80,EXAM_MINUTES=180;
const PRIORITY_TYPES=["cloze","grammar","completion"]; // başlangıç önceliği; performans verisi geldikçe ağırlık düşer
function typeIdOf(q){
 if(q.qt&&TYPES[q.qt])return q.qt;
 const t=String(q.type||"").toLowerCase();
 if(/kelime/.test(t))return "vocabulary";
 if(/en→tr/.test(t))return "en_tr";
 if(/tr→en/.test(t))return "tr_en";
 if(/yakın anlam/.test(t))return "restatement";
 if(/cümle tamamlama/.test(t))return "completion";
 if(/paragraf tamamlama/.test(t))return "paragraph";
 if(/bozan/.test(t))return "irrelevant";
 if(/karşılıklı/.test(t))return "dialogue";
 if(/okuma/.test(t))return "reading";
 return "grammar"
}
// Eski etiketleri modüllere bağlar. Sıra önemlidir: özel olan önce.
const MODULE_RULES=[
 [/mixed conditional/,"mixed-conditionals"],[/conditional|\bunless\b|provided|if not/,"conditionals"],
 [/modal perfect|have v3/,"modal-perfect"],[/modals|\bmight\b/,"modals"],
 [/past perfect|by the time/,"tense-past-perfect"],[/future perfect|future/,"tense-future"],[/present perfect/,"tense-present-perfect"],[/past simple/,"tense-past"],
 [/passive/,"passive"],[/^participle$/,"participle"],[/participle clause|reduced relative|participle/,"reduced-relative"],
 [/relative|which \/|whose/,"relative"],[/noun clause|whether|indirect|^what$/,"noun-clauses"],
 [/inversion/,"inversion"],[/verb pattern|gerund|infinitive|avoid|decide to|enable/,"gerund-infinitive"],
 [/quantif|fewer/,"quantifiers"],[/comparison|the more/,"comparison"],[/used to/,"used-to"],
 [/dependent prep|attribute to|depend on|preposition/,"dependent-prepositions"],
 [/so that|in order to|purpose/,"conj-purpose"],[/because|due to|therefore|consequently|cause/,"conj-cause-result"],
 [/although|despite|however|nevertheless|whereas|contrast/,"conj-contrast"],[/during|while|time clauses/,"adverbial-clauses"]];
function moduleIdOf(q){
 if(q.mod)return q.mod;
 if(typeIdOf(q)!=="grammar"&&typeIdOf(q)!=="completion")return null;
 const g=String(q.grammar||"").toLowerCase(),r=MODULE_RULES.find(([re])=>re.test(g));
 return r?r[1]:null
}
const isConnectorModule=m=>/^conj-|adverbial/.test(m||""),isTenseModule=m=>/^tense-/.test(m||"");

// ---------- Hata türü ----------
const ERRORS={vocab:"Kelime eksiği",grammar:"Dilbilgisi eksiği",connector:"Bağlaç karışıklığı",tense:"Zaman (tense) karışıklığı",translation:"Çeviri hatası",
 context:"Bağlamı yanlış anlama",trap:"Çeldirici tuzağı",reading:"Okuduğunu anlama",careless:"Dikkatsizlik",time:"Süre baskısı"};
// Otomatik tahmin; kullanıcı ekranda düzeltebilir. trap: seçilen şık için yazarın verdiği tuzak etiketi.
function classifyError(q,{selected=null,confidence=null,ms=null,moduleOk=null,timed=false}={}){
 const type=typeIdOf(q),mod=moduleIdOf(q),fast=(TYPES[type].min||1)*60000*.2;
 if(timed&&ms!=null&&ms<fast)return "time";
 if(moduleOk&&moduleOk.answered>=5&&moduleOk.correct/moduleOk.answered>=.85&&ms!=null&&ms<fast*1.5)return "careless";
 const tag=(q.traps||[])[selected];if(tag&&ERRORS[tag])return tag;
 if(type==="vocabulary")return "vocab";
 if(isConnectorModule(mod))return "connector";
 if(isTenseModule(mod))return "tense";
 if(type==="grammar"||type==="cloze"&&mod)return "grammar";
 if(type==="cloze")return "vocab";
 if(type==="en_tr"||type==="tr_en")return "translation";
 if(type==="reading")return "reading";
 if(confidence===3)return "trap";
 return "context"
}

// ---------- Ustalık ölçümü ----------
// Tek seferlik doğruluk değil: bağımsız sorular, farklı günler ve son performans.
function measure(evs){
 const seen=new Map();for(const e of evs)seen.set(e.stemKey,e); // aynı sorunun son hâli
 const u=[...seen.values()],recent=u.slice(-10),ok=u.filter(e=>e.ok).length,rok=recent.filter(e=>e.ok).length;
 const days=new Set(u.filter(e=>e.ok).map(e=>e.day)).size,acc=u.length?ok/u.length:null,racc=recent.length?rok/recent.length:null;
 const level=!u.length?"none":u.length<4?"measuring":racc>=.85&&u.length>=8&&days>=2?"strong":racc>=.65?"developing":"weak";
 return {answered:u.length,correct:ok,acc,recentAcc:racc,days,level}
}
const LEVEL_TR={none:"Ölçülmedi",measuring:"Ölçülüyor",weak:"Zayıf",developing:"Gelişiyor",strong:"Güçlü"};
// Beta(…) yumuşatması: az veriyle aşırı sonuca gitmez.
const weakness=(m,prior=.5)=>1-((m.correct+prior*4)/(m.answered+4));

// ---------- Günlük plan ----------
const PLAN_MINUTES=[30,60,90,120,180];
/* in: {minutes,daysLeft,core:{due,uncalibrated,newAvailable,solid},dueQuestions,weakModules:[id],weakTypes:[id],recentAcc,recentMinutes,openErrors,
   mode: foundation|development|exam|maintenance, newShare: sınav yakınlığı politikasından gelen pay, mixedLabel}. daysLeft null ise tarihli sınav yoktur. */
function buildPlan(p){
 const M=p.minutes,left=p.daysLeft==null?-1:p.daysLeft,noDate=p.daysLeft==null,mode=p.mode||null,last24=left>=0&&left<=1,lastWeek=left>=0&&left<=7;
 const LEX=.55,NEW=1.1,CAL=.7; // dakika/görev
 const blocks=[];
 const add=(id,label,n,min,extra={})=>{n=Math.round(n);if(n>0)blocks.push({id,label,n,min:Math.max(1,Math.round(n*min)),done:0,...extra})};
 if(last24){
  add("lexReview","Vadesi gelen kelimeler",Math.min(p.core.due,Math.round(M*.35/LEX)),LEX);
  add("errors","Hata özeti",p.openErrors?1:0,5);
  add("qReview","Hafif soru tekrarı",Math.min(p.dueQuestions,Math.round(M*.25/1.2)),1.2);
  return {blocks,total:blocks.reduce((a,b)=>a+b.min,0),reason:"Son 24 saat: yalnızca hafif tekrar ve hata özeti. Yeni konu yok."}
 }
 // Birikmiş tekrar tek başına oturumu dolduramaz: kelime tekrarı en çok %30, soru tekrarı en çok %15.
 const lexCap=M*.30/LEX,lexDue=Math.min(p.core.due,lexCap);add("lexReview","Kelime tekrarı",lexDue,LEX);
 const tired=p.recentMinutes!=null&&p.recentMinutes>=150,low=p.recentAcc!=null&&p.recentAcc<.6;
 let newShare=p.newShare!=null?p.newShare:left<0?.12:lastWeek?.03:left<=14?.10:.14;
 if(p.newShare==null&&mode==="foundation")newShare=.17;
 if(p.core.due>2*lexCap)newShare*=.4;else if(p.core.due>lexCap)newShare*=.7;
 if(low||tired)newShare*=.7;
 const calShare=lastWeek?0:p.core.uncalibrated>0?.07:0;
 add("calibration","Hızlı kelime kalibrasyonu",Math.min(Math.ceil(p.core.uncalibrated/8),Math.max(calShare?1:0,M*calShare/CAL)),CAL);
 add("lexNew","Yeni kelime",Math.min(p.core.newAvailable+(p.core.layerNew||0),M*newShare/NEW),NEW);
 add("qReview","Soru tekrarı",Math.min(p.dueQuestions,M*.15/1.2),1.2);
 let rest=M-blocks.reduce((a,b)=>a+b.min,0);
 const mods=(p.weakModules||[]).slice(0,M>=90?2:1),types=(p.weakTypes||[]).slice(0,M>=90?3:2);
 // Okuma, uzun oturumlarda zayıf türler arasında olmasa da düzenli yer alır.
 if(M>=90&&!lastWeek&&(mode==="development"||mode==="maintenance")&&(p.weakTypes||[]).includes("reading")&&!types.includes("reading"))types[types.length-1]="reading";
 const gShare=lastWeek?.2:mode==="foundation"?.4:mode==="exam"?.26:mode==="maintenance"?.22:.32;
 mods.forEach((m,i)=>add("grammar",(p.names&&p.names[m])||m,Math.min(Math.max(3,rest*gShare/mods.length/1.2),p.supply?Math.max(3,p.supply[m]||0):99),1.2,{focus:m}));
 const tMin=rest*.38;
 types.forEach(t=>{const T=TYPES[t],per=T.min,g=T.group||1;add("type",T.label,Math.max(g>1?g:2,Math.round(tMin/types.length/per/g)*g),per,{focus:t})});
 rest=M-blocks.reduce((a,b)=>a+b.min,0);
 if(rest>=2)add("mixed",p.mixedLabel||"Karma YDS",rest/1.4,1.4);
 const why=[];
 if(lastWeek)why.push("son hafta: yeni konu azaltıldı, tekrar ve deneme öne alındı");
 else if(!noDate&&left>=0)why.push(`sınava ${left} gün`+(p.bandLabel?`, ${p.bandLabel}`:""));
 if(p.modeWhy)why.push(p.modeWhy);
 if(p.core.due>lexCap)why.push(`birikmiş ${p.core.due} kelimenin ${Math.round(lexDue)} tanesi bugün, kalanı sonraki günlere bölündü`);
 if(low)why.push("son günlerde doğruluk düşük: yeni kelime azaltıldı");
 if(tired)why.push("dünkü çalışma uzundu: yük hafifletildi");
 return {blocks,total:blocks.reduce((a,b)=>a+b.min,0),reason:why.join("; ")}
}
// Blokları tek tek görevlere, birbirine karıştırarak (interleaving) dizer. Grup soruları (paragraf) bölünmez.
function sequence(blocks){
 const lanes=blocks.filter(b=>b.n>0).map((b,bi)=>{const g=b.id==="type"&&TYPES[b.focus].group||1,chunk=g>1?g:b.id==="grammar"?3:b.id==="lexReview"?4:b.id==="lexNew"?2:1;
  const parts=[];for(let i=0;i<b.n;i+=chunk)parts.push(Math.min(chunk,b.n-i));return {bi:blocks.indexOf(b),parts,total:parts.length}});
 const out=[],slots=[];
 lanes.forEach((l,li)=>l.parts.forEach((n,i)=>slots.push([(i+.5)/l.total,li,l.bi,n])));
 slots.sort((a,b)=>a[0]-b[0]||a[1]-b[1]).forEach(([, ,bi,n])=>{for(let i=0;i<n;i++)out.push(bi)});
 return out
}

// ---------- Sınav ----------
const shuffleWith=(a,rng)=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const EXAM_ORDER=["vocabulary","grammar","cloze","completion","en_tr","tr_en","reading","dialogue","restatement","paragraph","irrelevant"];
const MINI={vocabulary:2,grammar:3,cloze:5,completion:2,en_tr:1,tr_en:1,reading:4,dialogue:1,restatement:1,paragraph:1,irrelevant:1};
const MIXED={vocabulary:4,grammar:6,cloze:5,completion:5,en_tr:2,tr_en:2,reading:8,dialogue:2,restatement:2,paragraph:2,irrelevant:2};
const YOK_MINI={vocabulary:2,grammar:4,cloze:5,completion:3,en_tr:2,tr_en:2,paragraph:1,irrelevant:1,reading:3};
const YOK_MIXED={vocabulary:3,grammar:7,cloze:5,completion:5,en_tr:3,tr_en:3,paragraph:3,irrelevant:3,reading:9};
/* questions: seçilebilir sorular; seenOf(q): daha önce görülme sayısı. Görülmemiş sorular önce kullanılır.
   profile: exam-profiles.js kaydı (dağılım, süre, okuma grubu). domainOf(q): soru profilin alanına uygunsa true.
   mode "type": tek tür (typeId); mode "domain": yalnızca domainOf'a uyan sorular. */
function buildExam(questions,{mode="full",seenOf=()=>0,weakTypes=[],rng=Math.random,profile=null,domainOf=null,typeId=null}={}){
 const dist=profile?profile.questionDistribution:Object.fromEntries(EXAM_ORDER.map(t=>[t,TYPES[t].exam])),order=profile?Object.keys(dist):EXAM_ORDER;
 const total=profile?profile.totalQuestions:EXAM_TOTAL,duration=profile?profile.duration:EXAM_MINUTES,ydsLike="dialogue" in dist;
 const groupOf=t=>t==="reading"&&profile?profile.readingGroup:TYPES[t].group||1;
 if(mode==="domain"&&domainOf)questions=questions.filter(domainOf);
 const by={};for(const q of questions)(by[typeIdOf(q)]=by[typeIdOf(q)]||[]).push(q);
 const want={};
 if(mode==="full")Object.assign(want,dist);
 else if(mode==="mini")Object.assign(want,ydsLike?MINI:YOK_MINI);
 else if(mode==="mixed")Object.assign(want,ydsLike?MIXED:YOK_MIXED);
 else if(mode==="type"&&TYPES[typeId])want[typeId]=groupOf(typeId)>1?groupOf(typeId)*(typeId==="reading"?3:2):12;
 else if(mode==="domain")Object.assign(want,{vocabulary:4,grammar:5,cloze:5,completion:3,en_tr:2,tr_en:2,reading:groupOf("reading")});
 else{const ts=(weakTypes.length?weakTypes:PRIORITY_TYPES).filter(t=>t in dist).slice(0,3);for(const t of ts){const g=groupOf(t);want[t]=g>1?g*(g===5?1:2):7}}
 const ids=[],missing={},cost=q=>seenOf(q)*2+(domainOf&&!domainOf(q)?1:0); // önce görülmemiş, sonra alana uygun
 for(const t of mode==="type"?[typeId]:order){
  const n=want[t]||0;if(!n)continue;
  const g=groupOf(t);let got=[];
  const rank=a=>shuffleWith(a,rng).sort((x,y)=>cost(x)-cost(y));
  if(g>1){
   const groups=new Map();for(const q of by[t]||[])if(q.pid){if(!groups.has(q.pid))groups.set(q.pid,[]);groups.get(q.pid).push(q)}
   const full=[...groups.values()].filter(a=>a.length>=g).map(a=>({a:a.sort((x,y)=>x.n-y.n).slice(0,g),s:a.reduce((s,q)=>s+cost(q),0)/a.length}));
   for(const x of shuffleWith(full,rng).sort((x,y)=>x.s-y.s)){if(got.length+g>n)break;got.push(...x.a)}
  }else{
   const mods=new Map();
   for(const q of rank(by[t]||[])){if(got.length>=n)break;const m=t==="grammar"?moduleIdOf(q):null;if(m&&(mods.get(m)||0)>=(n>=10?1:2))continue;if(m)mods.set(m,(mods.get(m)||0)+1);got.push(q)}
   if(got.length<n)for(const q of rank(by[t]||[])){if(got.length>=n)break;if(!got.includes(q))got.push(q)}
  }
  if(got.length<n)missing[t]=n-got.length;
  ids.push(...got.map(q=>q.id))
 }
 const byId=new Map(questions.map(q=>[q.id,q])),picked=ids.map(id=>byId.get(id));
 const minutes=mode==="full"?duration:Math.max(10,Math.round(ids.length*duration/total));
 return {mode,ids,minutes,missing,complete:!Object.keys(missing).length,seen:picked.filter(q=>seenOf(q)>0).length,inDomain:domainOf?picked.filter(domainOf).length:null}
}
/* answers: {qId:{sel,ms,flag}}. YDS ve YÖKDİL'de yanlış doğruyu götürmez; puan = doğru sayısı x (100/80). Boş bırakılanlar yanlış sayılmaz ama puan da getirmez. */
function scoreExam(exam,lookup){
 const rows=exam.ids.map(id=>{const q=lookup(id),a=(exam.answers||{})[id]||{};return {id,q,sel:a.sel??null,ms:a.ms||0,ok:!!q&&a.sel===q.ans,blank:a.sel==null}}).filter(r=>r.q);
 const correct=rows.filter(r=>r.ok).length,blank=rows.filter(r=>r.blank).length,wrong=rows.length-correct-blank;
 const group=f=>{const m={};for(const r of rows){const k=f(r);if(!k)continue;const o=m[k]=m[k]||{n:0,ok:0,ms:0};o.n++;if(r.ok)o.ok++;o.ms+=r.ms}return m};
 const byType=group(r=>typeIdOf(r.q)),byModule=group(r=>moduleIdOf(r.q)),errors={};
 for(const r of rows)if(!r.ok){const k=r.blank?"time":classifyError(r.q,{selected:r.sel,ms:r.ms,timed:true});errors[k]=(errors[k]||0)+1}
 const pct=rows.length?correct/rows.length:0,margin=rows.length?Math.round(100*1.28*Math.sqrt(Math.max(pct*(1-pct),.02)/rows.length)):null;
 const slow=Object.entries(byType).filter(([t,o])=>o.ms/o.n>TYPES[t].min*60000*1.5).map(x=>x[0]);
 return {total:rows.length,correct,wrong,blank,score:Math.round(pct*1000)/10,range:margin==null?null:[Math.max(0,Math.round(pct*100)-margin),Math.min(100,Math.round(pct*100)+margin)],
  byType,byModule,errors,slow,ms:rows.reduce((a,r)=>a+r.ms,0),wrongIds:rows.filter(r=>!r.ok).map(r=>r.id)}
}
return {TYPES,EXAM_TOTAL,EXAM_MINUTES,EXAM_ORDER,PRIORITY_TYPES,PLAN_MINUTES,ERRORS,LEVEL_TR,typeIdOf,moduleIdOf,classifyError,measure,weakness,buildPlan,sequence,buildExam,scoreExam}
});
