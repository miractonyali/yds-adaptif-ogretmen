/* Sınav profilleri, sınav hedefleri ve çalışma modu. Saf mantık: DOM, veritabanı ve genel durum yok.
   Biçim değişirse yalnızca bu dosyadaki yapılandırma güncellenir; öğrenci modeli bütün profillerde ortaktır. */
(function(root,factory){const m=factory();if(typeof module==="object"&&module.exports)module.exports=m;else root.YDSExams=m})(typeof self!=="undefined"?self:this,function(){
"use strict";
const DOMAINS={
 health:{label:"Sağlık bilimleri",topics:["Sağlık-Tıp","Psikoloji"],core:["Sağlık-Tıp"]},
 science:{label:"Fen bilimleri",topics:["Bilim-Teknoloji","Çevre-Doğa","Enerji","Tarım-Gıda","Tarım"],core:["Bilim-Teknoloji","Çevre-Doğa","Enerji","Tarım-Gıda","Tarım"]},
 social:{label:"Sosyal bilimler",topics:["Sosyal Bilimler","Ekonomi","Eğitim","Tarih-Arkeoloji","Psikoloji","Kültür-Sanat","Demografi-Şehirleşme"],core:["Sosyal Bilimler","Ekonomi","Eğitim","Tarih-Arkeoloji","Kültür-Sanat","Demografi-Şehirleşme","Psikoloji"]}};
// Dağılım ÖSYM'nin yayımladığı soru kitapçıklarının bölüm yönergelerinden okundu (soru numarası aralıkları).
const YDS_DIST={vocabulary:6,grammar:10,cloze:10,completion:10,en_tr:3,tr_en:3,reading:20,dialogue:5,restatement:4,paragraph:4,irrelevant:5};
const YOKDIL_DIST={vocabulary:6,grammar:14,cloze:10,completion:11,en_tr:6,tr_en:6,paragraph:6,irrelevant:6,reading:15};
const SCORING={wrongPenalty:false,maxScore:100,rule:"Yanlış cevap puanı düşürmez; 80 sorunun her biri 1,25 puan kabul edilir."};
const YDS_BOOK={title:"ÖSYM e-YDS 2015/3 İngilizce soru kitapçığı (bölüm yönergeleri)",url:"https://www.osym.gov.tr/Eklenti/6,eyds201503internetkitapcigipdf.pdf"};
const YOK_GUIDE={title:"ÖSYM YÖKDİL 2026/2 kılavuzu",url:"https://dokuman.osym.gov.tr/pdfdokuman/2026/YOKDIL-2/kilavuz_ykdl2d16062026.pdf"};
const YOK_NOTE="1–20. sorular kitapçıkta tek bölümdür; 6 kelime ve 14 dilbilgisi ayrımı ÖSYM belgesinde yazmaz, hazırlık yayınlarından alınmıştır.";
const yok=(domain,label,title,url)=>({examType:"YÖKDİL",examDomain:domain,label,questionDistribution:YOKDIL_DIST,readingGroup:3,duration:180,totalQuestions:80,scoringRules:SCORING,targetScore:80,
 officialSource:[YOK_GUIDE,{title,url}],verifiedAt:"2026-12-26",note:YOK_NOTE});
const PROFILES={
 eyds:{examType:"e-YDS",examDomain:"general",label:"e-YDS İngilizce",questionDistribution:YDS_DIST,readingGroup:4,duration:180,totalQuestions:80,scoringRules:SCORING,targetScore:80,
  officialSource:[YDS_BOOK],verifiedAt:"2026-12-26",note:"Süre güncel kılavuzdan (180 dakika); 2015 kitapçığında 150 dakikaydı."},
 yds:{examType:"YDS",examDomain:"general",label:"YDS İngilizce",questionDistribution:YDS_DIST,readingGroup:4,duration:180,totalQuestions:80,scoringRules:SCORING,targetScore:80,
  officialSource:[{title:"ÖSYM YDS 2026/1 kılavuzu",url:"https://dokuman.osym.gov.tr/pdfdokuman/2026/YDS-1/kilavuz_yd1d18022026.pdf"},YDS_BOOK],verifiedAt:"2026-12-26",note:"Kılavuz tür dağılımı vermez; dağılım yayımlanmış kitapçığın yönergelerinden alındı."},
 yokdil_health:yok("health","YÖKDİL Sağlık Bilimleri","ÖSYM YÖKDİL 2026/1 İngilizce Sağlık Bilimleri testi","https://dokuman.osym.gov.tr/pdfdokuman/2026/YOKDIL-1/ingsaglik08032026.pdf"),
 yokdil_science:yok("science","YÖKDİL Fen Bilimleri","ÖSYM YÖKDİL 2026/1 İngilizce Fen Bilimleri testi","https://dokuman.osym.gov.tr/pdfdokuman/2026/YOKDIL-1/ing_fenbil08032026.pdf"),
 yokdil_social:yok("social","YÖKDİL Sosyal Bilimler","ÖSYM YÖKDİL 2026/1 İngilizce Sosyal Bilimler testi","https://dokuman.osym.gov.tr/pdfdokuman/2026/YOKDIL-1/ingsosbil08032026.pdf"),
 academic:{examType:null,examDomain:"general",label:"Genel akademik İngilizce",questionDistribution:YDS_DIST,readingGroup:4,duration:180,totalQuestions:80,scoringRules:SCORING,targetScore:80,officialSource:[],verifiedAt:null,note:"Bir sınava bağlı değildir. Uzun deneme YDS biçimini kullanır."}};
for(const [id,p] of Object.entries(PROFILES)){p.id=id;p.questionTypes=Object.keys(p.questionDistribution)}
// Eski kayıtlardaki hedefler okunabilsin diye tanımlı kalan, artık seçilemeyen profiller.
const RETIRED=["yokdil_science","yokdil_social","academic"];
const SELECTABLE=Object.fromEntries(Object.entries(PROFILES).filter(([id])=>!RETIRED.includes(id)));

// ---------- Ortak müfredat: YÖKDİL Sağlık, e-YDS ve YDS ----------
// Sınavların türleri büyük ölçüde aynıdır; dağılım iki biçimin ortalamasıdır ve yalnız çalışma ağırlığı için kullanılır (tam denemeler gerçek biçimi kullanır).
const blend=(a,b)=>Object.fromEntries([...new Set([...Object.keys(a),...Object.keys(b)])].map(t=>[t,((a[t]||0)+(b[t]||0))/2]));
const COMMON={id:"common",examType:null,examDomain:"health",label:"YÖKDİL Sağlık, e-YDS ve YDS",questionDistribution:blend(YDS_DIST,YOKDIL_DIST),readingGroup:4,duration:180,totalQuestions:80,scoringRules:SCORING,targetScore:80,officialSource:[],verifiedAt:"2026-12-26",note:""};
COMMON.questionTypes=Object.keys(COMMON.questionDistribution);
const U=(title,modules,types)=>({title,modules,types});
const CURRICULUM=[
 U("Temel zamanlar",["tense-present","tense-past"],["completion"]),
 U("Perfect zamanlar",["tense-present-perfect","tense-past-perfect"],["cloze"]),
 U("Gelecek zaman ve zaman uyumu",["tense-future","tense-agreement"],["en_tr"]),
 U("Özne–fiil uyumu ve used to",["sv-agreement","used-to"],["tr_en"]),
 U("Zıtlık, neden ve sonuç bağlaçları",["conj-contrast","conj-cause-result"],["paragraph"]),
 U("Amaç ve ekleme bağlaçları",["conj-purpose","conj-addition"],["irrelevant"]),
 U("Zarf ve isim cümlecikleri",["adverbial-clauses","noun-clauses"],["reading"]),
 U("Edilgen ve ettirgen yapılar",["passive","causative"],["restatement"]),
 U("Modallar",["modals","modal-perfect"],["dialogue"]),
 U("Koşul cümleleri",["conditionals","mixed-conditionals"],["cloze"]),
 U("Sıfat cümlecikleri",["relative","reduced-relative"],["completion"]),
 U("Ortaçlar, gerund ve infinitive",["participle","gerund-infinitive"],["reading"]),
 U("Nicelik sözcükleri ve belirteçler",["quantifiers","determiners"],["en_tr"]),
 U("Karşılaştırma ve zamirler",["comparison","pronouns"],["tr_en"]),
 U("Edatlar",["prepositions","dependent-prepositions"],["paragraph"]),
 U("Devrik ve paralel yapılar",["inversion","parallel"],["irrelevant"])];
const UNIT_NEED=5,UNIT_MAX=12;
/* Konum ayrıca kaydedilmez; cevap geçmişinden hesaplanır. measureOf(kind,id) → {answered,recentAcc}; available(id) → konudaki soru sayısı.
   Konu, yeterli farklı soru doğru oranla çözülünce biter. Zorlanılan konu müfredatı kilitlemez: 12 sorudan sonra geçilir, zayıf alan ve tekrar planı sürdürür. */
function curriculumStatus(measureOf,available=()=>Infinity){
 const units=CURRICULUM.map((u,i)=>{
  const parts=u.modules.map(id=>{const m=measureOf(id),need=Math.min(UNIT_NEED,Math.max(1,available(id)));
   return {id,answered:m.answered,need,done:m.answered>=UNIT_MAX||m.answered>=need&&m.recentAcc>=.6||m.answered>=available(id)&&m.answered>0}});
  return {...u,n:i+1,parts,done:parts.every(x=>x.done)}});
 return {units,total:units.length,done:units.filter(u=>u.done).length,current:units.find(u=>!u.done)||null}
}
const profileOf=id=>PROFILES[id]||PROFILES.academic;
const inDomain=(topic,domain)=>domain==="general"||!DOMAINS[domain]||DOMAINS[domain].topics.includes(topic);
const domainsOf=topic=>Object.keys(DOMAINS).filter(d=>DOMAINS[d].topics.includes(topic));

// ÖSYM 2027 takvimi. Tarihi doğrulanamayan sınavlar (e-YÖKDİL oturumları gibi) listeye yazılmaz; kullanıcı kendisi girebilir.
const CALENDAR_SOURCE="https://dokuman.osym.gov.tr/web/2026/10/osym-2027-yili-sinav-takvimi-7d09wi-28090734.pdf";
const CALENDAR=[
 {id:"eyds-2027-1-en",profiles:["eyds"],name:"e-YDS 2027/1 İngilizce",date:"2027-01-16",applicationStart:"2027-01-04",applicationEnd:"2027-01-07",resultDate:"2027-01-16"},
 {id:"yokdil-2027-1",profiles:["yokdil_health","yokdil_science","yokdil_social"],name:"YÖKDİL 2027/1",date:"2027-02-28",applicationStart:"2027-01-12",applicationEnd:"2027-01-20",resultDate:null},
 {id:"yds-2027-1",profiles:["yds"],name:"YDS 2027/1",date:"2027-03-28",applicationStart:"2027-02-03",applicationEnd:"2027-02-11",resultDate:"2027-04-21"},
 {id:"yokdil-2027-2",profiles:["yokdil_health","yokdil_science","yokdil_social"],name:"YÖKDİL 2027/2",date:"2027-07-25",applicationStart:"2027-06-08",applicationEnd:"2027-06-16",resultDate:null},
 {id:"yds-2027-2",profiles:["yds"],name:"YDS 2027/2",date:"2027-11-21",applicationStart:"2027-10-05",applicationEnd:"2027-10-13",resultDate:"2027-12-10"}];

// ---------- Hedefler ----------
const STATUS={Planned:"Planlandı",Active:"Etkin",Completed:"Tamamlandı",Postponed:"Ertelendi",Cancelled:"İptal edildi",Archived:"Arşivlendi"};
const OPEN=["Planned","Active","Postponed"];
const dayOf=x=>x?String(x).slice(0,10):null;
const profileFromName=n=>{n=String(n||"").toLocaleLowerCase("tr");if(/y[öo]kd[iı]l/.test(n))return /fen/.test(n)?"yokdil_science":/sosyal/.test(n)?"yokdil_social":"yokdil_health";if(/e-yds/.test(n))return "eyds";return /yds/.test(n)?"yds":"eyds"};
// Eski kayıtta hedef listesi yoktur: tek hedef ve geçmişi kayıpsız hedeflere çevrilir.
function goalsFromLegacy(s,activeName){
 const goals=(s.examHistory||[]).map((h,i)=>({id:String(h.id||"old-"+i)+"#"+i,profile:profileFromName(h.name),name:h.name||"Önceki hedef",date:dayOf(h.examDate),applicationStart:h.applicationStart||null,applicationEnd:h.applicationEnd||null,resultDate:dayOf(h.resultDate),
  targetScore:h.targetScore??null,priority:3,result:h.scoreResult??null,status:h.scoreResult!=null?"Completed":"Archived",createdAt:h.archivedAt||null}));
 const id=s.activeExamId||"goal-1",name=s.examName||activeName;
 if(s.examDate)goals.push({id,profile:profileFromName(name),name,date:dayOf(s.examDate),applicationStart:s.applicationStart||null,applicationEnd:s.applicationEnd||null,resultDate:dayOf(s.resultDate),
  targetScore:s.targetScore??80,priority:1,result:s.scoreResult??null,status:"Active",createdAt:s.createdAt||null});
 return {goals,activeGoalId:s.examDate?id:null}
}
function validateGoal(g,today){
 const e=[];if(!PROFILES[g.profile])e.push("Sınav türü seç.");
 for(const [k,t] of [["date","Sınav tarihi"],["applicationStart","Başvuru başlangıcı"],["applicationEnd","Başvuru bitişi"]])if(g[k]&&!(/^\d{4}-\d\d-\d\d$/.test(g[k])&&!isNaN(Date.parse(g[k]))))e.push(t+" geçersiz.");
 if(g.date&&today&&["Planned","Active"].includes(g.status)&&g.date<today)e.push("Bugünden sonraki bir sınav tarihi seç ya da tarihi boş bırak.");
 if(!(g.targetScore>=1&&g.targetScore<=100))e.push("Hedef puan 1–100 arası olmalı.");
 if(g.result!=null&&!(g.result>=0&&g.result<=100))e.push("Sonuç 0–100 arası olmalı.");
 if(!STATUS[g.status])e.push("Hedef durumu geçersiz.");
 return e
}
const byPriority=(a,b)=>(a.priority||9)-(b.priority||9)||String(a.date||"9999").localeCompare(String(b.date||"9999"));
// Günü geçen hedef arşivlenir, sıradaki öncelikli hedef etkinleşir. Öğrenme kayıtlarına dokunmaz.
function rollover(goals,activeId,today){
 let changed=false;
 const out=goals.map(g=>{if(["Planned","Active"].includes(g.status)&&g.date&&g.date<today){changed=true;return {...g,status:g.result!=null?"Completed":"Archived",passed:true}}return g});
 let act=out.find(g=>g.id===activeId&&g.status==="Active")||null;
 if(!act&&(changed||activeId)){const next=out.filter(g=>g.status==="Planned"||g.status==="Active").sort(byPriority)[0]||null;if(next){next.status="Active";act=next}changed=true}
 return {goals:out,activeGoalId:act?act.id:null,changed:changed||(act?act.id:null)!==(activeId||null)}
}
function activate(goals,id){return goals.map(g=>g.id===id?{...g,status:"Active"}:g.status==="Active"?{...g,status:"Planned"}:g)}

// ---------- Çalışma modu ve sınav yakınlığı ----------
const MODES={foundation:{label:"Temel",goal:"Temel eksikler, CORE-1000 ve dilbilgisi"},development:{label:"Gelişim",goal:"Yeni kelime, karma dilbilgisi, cloze, okuma ve çeviri"},
 exam:{label:"Sınava hazırlık",goal:"Sınav biçimine uygun sorular, süreli çalışma ve deneme"},maintenance:{label:"Koruma",goal:"Seyrek tekrar, akademik okuma ve dönemsel deneme"}};
// Başlangıç politikası. newShare: planın yeni kelimeye ayrılan payı; examEvery: kaç günde bir deneme önerilir.
const BANDS=[
 {id:"last24",max:1,label:"son 24 saat: yalnızca hafif tekrar",newShare:0,examEvery:null},
 {id:"last7",max:7,label:"son hafta: yeni konu azaltıldı, tekrar ve deneme öne alındı",newShare:.03,examEvery:3},
 {id:"d14",max:14,label:"deneme ve süre yönetimi",newShare:.07,examEvery:4},
 {id:"d30",max:30,label:"hedefli eksik kapatma",newShare:.10,examEvery:7},
 {id:"d60",max:60,label:"karma öğrenme ve düzenli deneme",newShare:.14,examEvery:10},
 {id:"far",max:Infinity,label:"temel gelişim ve kelime genişletme",newShare:.17,examEvery:21}];
const bandOf=days=>days==null||days<0?null:BANDS.find(b=>days<=b.max);
/* in: {days, override, answered, recentAcc, solid, calibrated, weakModules} */
function studyMode({days=null,override=null,answered=0,recentAcc=null,solid=0,weakModules=0}={}){
 if(MODES[override])return {id:override,auto:false,why:"senin seçimin"};
 if(days!=null&&days>=0&&days<=30)return {id:"exam",auto:true,why:`sınava ${days} gün var`};
 if(solid>=700&&recentAcc!=null&&recentAcc>=.8&&weakModules<=4)return {id:"maintenance",auto:true,why:"çekirdek kelimelerin çoğu sağlam ve son doğruluk yüksek"};
 if(answered<150||recentAcc!=null&&recentAcc<.55)return {id:"foundation",auto:true,why:answered<150?"henüz az ölçüm var":"son doğruluk düşük"};
 return {id:"development",auto:true,why:"temel ölçümler tamam"}
}
const examDue=(days,lastExamGap,mode)=>{const b=bandOf(days),every=b?b.examEvery:mode==="maintenance"?30:mode==="foundation"?null:21;return every!=null&&(lastExamGap==null||lastExamGap>=every)};
return {PROFILES,SELECTABLE,COMMON,CURRICULUM,curriculumStatus,DOMAINS,CALENDAR,CALENDAR_SOURCE,STATUS,OPEN,MODES,BANDS,profileOf,inDomain,domainsOf,profileFromName,goalsFromLegacy,validateGoal,rollover,activate,byPriority,bandOf,studyMode,examDue}
});
