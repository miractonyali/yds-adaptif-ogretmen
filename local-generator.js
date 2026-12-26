/* Yerel soru türetme: elle yazılmış sahneler × dilbilgisi çerçeveleri. Yapay zekâ veya ağ kullanmaz.
   Her çeşit kendi cevap anahtarını, seçeneklerini, çevirisini ve açıklamasını taşır; hiçbir anahtar başka soruyla paylaşılmaz.
   Üretici anahtarı kurar, solve() anahtarı görmeden yalnız cümledeki işaretten çözer; ikisi uyuşmazsa soru kullanılmaz. */
(function(root,factory){const m=factory();if(typeof module==="object"&&module.exports)module.exports=m;else root.YDSLocal=m})(typeof self!=="undefined"?self:this,function(){
"use strict";
// s: özne, pl: özne çoğul, v: fiil [yalın, -s, V2, V3, -ing], o: nesne, opl: nesne çoğul (edilgende özne), if: gerçekleşmemiş sonuç
// ind: Türkçede belirtisiz nesne (zarf nesneden önce gelir). no: bu sahnede anlamca doğal olmayan çeşitler (elle okunarak ayıklandı).
// tr: özne, nesne (belirtme), nesne (yalın), eylem kökü, edilgen kök, sonuç
const SCENES=[
 {id:"hospital",topic:"Sağlık-Tıp",no:["third_1"],s:"the hospital",v:["halve","halves","halved","halved","halving"],o:"waiting times",opl:1,if:"far fewer patients would have complained",tr:["hastane","bekleme sürelerini","bekleme süreleri","yarıya indir","yarıya indiril","çok daha az hasta yakınırdı"]},
 {id:"genes",topic:"Sağlık-Tıp",no:["managed_1","gerund_1"],s:"the researchers",pl:1,v:["identify","identifies","identified","identified","identifying"],o:"three genes linked to the disease",opl:1,if:"a treatment would have been developed sooner",tr:["araştırmacılar","hastalıkla bağlantılı üç geni","hastalıkla bağlantılı üç gen","belirle","belirlen","bir tedavi daha önce geliştirilirdi"]},
 {id:"vaccine",topic:"Sağlık-Tıp",s:"the ministry",v:["expand","expands","expanded","expanded","expanding"],o:"the vaccination programme",if:"fewer children would have fallen ill",tr:["bakanlık","aşılama programını","aşılama programı","genişlet","genişletil","daha az çocuk hastalanırdı"]},
 {id:"clinic",topic:"Sağlık-Tıp",s:"the clinic",v:["replace","replaces","replaced","replaced","replacing"],o:"the outdated scanners",opl:1,if:"several delays would have been avoided",tr:["klinik","eskimiş tarayıcıları","eskimiş tarayıcılar","yenile","yenilen","birkaç gecikme önlenirdi"]},
 {id:"dam",topic:"Bilim-Teknoloji",s:"the engineers",pl:1,v:["strengthen","strengthens","strengthened","strengthened","strengthening"],o:"the old dam",if:"the flood would have caused less damage",tr:["mühendisler","eski barajı","eski baraj","güçlendir","güçlendiril","sel daha az zarar verirdi"]},
 {id:"ocean",topic:"Bilim-Teknoloji",s:"the team",v:["map","maps","mapped","mapped","mapping"],o:"the ocean floor around the island",if:"the wreck would have been found sooner",tr:["ekip","adanın çevresindeki okyanus tabanını","adanın çevresindeki okyanus tabanı","haritala","haritalan","batık daha önce bulunurdu"]},
 {id:"trees",topic:"Çevre-Doğa",ind:1,s:"the city council",v:["plant","plants","planted","planted","planting"],o:"ten thousand trees",opl:1,if:"the summers would have been cooler",tr:["belediye","on bin ağaç","on bin ağaç","dik","dikil","yazlar daha serin geçerdi"]},
 {id:"factory",topic:"Çevre-Doğa",s:"the factory",v:["reduce","reduces","reduced","reduced","reducing"],o:"carbon emissions",opl:1,if:"it would have avoided a large fine",tr:["fabrika","karbon salımını","karbon salımı","azalt","azaltıl","büyük bir cezadan kurtulurdu"]},
 {id:"reforms",topic:"Ekonomi",s:"the government",v:["introduce","introduces","introduced","introduced","introducing"],o:"several tax reforms",opl:1,if:"the economy would have recovered faster",tr:["hükûmet","birkaç vergi reformunu","birkaç vergi reformu","hayata geçir","hayata geçiril","ekonomi daha hızlı toparlanırdı"]},
 {id:"site",topic:"Tarih-Arkeoloji",s:"the archaeologists",pl:1,v:["excavate","excavates","excavated","excavated","excavating"],o:"the northern part of the site",if:"the mosaics would have been saved",tr:["arkeologlar","alanın kuzey bölümünü","alanın kuzey bölümü","kaz","kazıl","mozaikler kurtarılırdı"]},
 {id:"museum",topic:"Tarih-Arkeoloji",s:"the museum",v:["restore","restores","restored","restored","restoring"],o:"hundreds of manuscripts",opl:1,if:"fewer pages would have been lost",tr:["müze","yüzlerce el yazmasını","yüzlerce el yazması","onar","onarıl","daha az sayfa kaybolurdu"]},
 {id:"centres",topic:"Eğitim",ind:1,s:"the university",v:["open","opens","opened","opened","opening"],o:"two new research centres",opl:1,if:"more students would have stayed in the region",tr:["üniversite","iki yeni araştırma merkezi","iki yeni araştırma merkezi","aç","açıl","bölgede daha çok öğrenci kalırdı"]},
 {id:"reading",topic:"Eğitim",s:"the school",v:["change","changes","changed","changed","changing"],o:"the reading programme",if:"the pupils would have made better progress",tr:["okul","okuma programını","okuma programı","değiştir","değiştiril","öğrenciler daha iyi ilerlerdi"]},
 {id:"bank",topic:"Ekonomi",s:"the bank",v:["simplify","simplifies","simplified","simplified","simplifying"],o:"the application process",if:"more small firms would have applied",tr:["banka","başvuru sürecini","başvuru süreci","sadeleştir","sadeleştiril","daha çok küçük şirket başvururdu"]},
 {id:"mines",topic:"Sosyal Bilimler",s:"the authorities",pl:1,v:["close","closes","closed","closed","closing"],o:"several old mines",opl:1,if:"the accident would have been prevented",tr:["yetkililer","birkaç eski madeni","birkaç eski maden","kapat","kapatıl","kaza önlenirdi"]}];
// Türkçe ekler: son ünlüye göre uyum, sert ünsüzden sonra t.
const last=s=>{const m=s.match(/[aeıioöuü](?=[^aeıioöuü]*$)/);return m?m[0]:"e"};
const I=s=>({a:"ı",ı:"ı",o:"u",u:"u",e:"i",i:"i",ö:"ü",ü:"ü"})[last(s)],A=s=>"aıou".includes(last(s))?"a":"e",D=s=>/[fstkçşhp]$/.test(s)?"t":"d";
const past=s=>s+D(s)+I(s),mis=s=>s+"m"+I(s)+"ş",TRS={past,perf:s=>{const m=mis(s);return m+"t"+I(m)+"r"},plup:s=>{const m=mis(s);return m+"t"+I(m)},futp:s=>mis(s)+" olacak",iff:s=>mis(s)+" olsaydı",acc:s=>s+"m"+A(s)+"y"+(A(s)==="a"?"ı":"i"),dat:s=>s+"m"+A(s)+"y"+A(s)};
const Cap=s=>s.replace(/^./,c=>c==="i"?"İ":c.toUpperCase()),CapE=s=>s[0].toUpperCase()+s.slice(1);
const be=pl=>pl?"were":"was",hv=pl=>pl?"have":"has",pres=c=>c.pl?c.v[0]:c.v[1];
const J=(...a)=>a.join(" "),objAdv=(c,adv)=>c.ind?J(adv,c.tr[1]):J(c.tr[1],adv);
/* Çerçeve: mod (ders), t (zaman çeşitleri [İngilizce, Türkçe]), make(c,t) → {q,tr,right,wrong:[[seçenek, neden yanlış, hata türü]…4],why,teach}.
   Kimi dilbilgisi kitabında kabul edilebilecek ikinci seçenekler bilerek çeldirici yapılmaz (notlar satırların yanında). */
const FRAMES={
 // since: "has/have" sayı uyumu çeldirici değil; topluluk adları İngiliz İngilizcesinde çoğul fiil de alır (the team have …)
 since:{mod:"tense-present-perfect",label:"Present Perfect",t:[["Since 2015","2015'ten bu yana"],["Over the past five years","Son beş yılda"],["So far this year","Bu yıl şimdiye kadar"]],
  make:(c,t)=>({q:`${t[0]}, ${c.s} ______ ${c.o}.`,tr:Cap(J(t[1],c.tr[0],c.tr[1],TRS.perf(c.tr[3])))+".",right:J(hv(c.pl),c.v[3]),
   wrong:[t[0].startsWith("Since")?[c.v[2],"Past Simple kapanmış bir zaman ister; buradaki süre bugüne kadar uzanıyor.","tense"]:[pres(c),"Geniş zaman, bugüne kadar uzanan bir sürede tamamlananı anlatmaz.","tense"],[J("will",c.v[0]),"Gelecek zaman, bugüne kadar uzanan süreyle uyuşmaz.","tense"],[J("will have",c.v[3]),"Future Perfect gelecekteki bir sınır noktası ister (by 2030 gibi).","tense"],[J(hv(c.pl),"been",c.v[3]),"Edilgen yapı nesne almaz; özne işi yapan taraf.","grammar"]],
   why:`Doğru: "${t[0]}" geçmişten bugüne uzanan bir süredir → have/has + V3.`,teach:"since, over the past …, so far → Present Perfect."})},
 finished:{mod:"tense-past",label:"Past Simple",t:[["In 2018","2018'de"],["Two years ago","İki yıl önce"],["Last year","Geçen yıl"]],
  make:(c,t)=>({q:`${t[0]}, ${c.s} ______ ${c.o}.`,tr:Cap(J(t[1],c.tr[0],c.tr[1],past(c.tr[3])))+".",right:c.v[2],
   wrong:[[J(hv(c.pl),c.v[3]),"Present Perfect kapanmış zaman ifadesiyle kullanılmaz.","tense"],[pres(c),"Geniş zaman, bitmiş tek bir olayı anlatmaz.","tense"],[J("will",c.v[0]),"Zaman ifadesi geçmişi gösteriyor.","tense"],[J(be(c.pl),c.v[3]),"Edilgen yapı nesne almaz; özne işi yapan taraf.","grammar"]],
   why:`Doğru: "${t[0]}" kapanmış bir geçmiş zamandır → Past Simple.`,teach:"in + geçmiş yıl, … ago, last … → Past Simple; Present Perfect olmaz."})},
 futperf:{mod:"tense-future",label:"Future Perfect",t:[["By 2040","2040'a kadar"],["By the end of next year","Gelecek yılın sonuna kadar"]], // "will + V" çeldirici değil: by ile kullanımı tartışmalı
  make:(c,t)=>({q:`${t[0]}, ${c.s} ______ ${c.o}.`,tr:Cap(J(t[1],c.tr[0],c.tr[1],TRS.futp(c.tr[3])))+".",right:J("will have",c.v[3]),
   wrong:[[J(hv(c.pl),c.v[3]),"Present Perfect bugüne kadar olanı anlatır; sınır noktası gelecekte.","tense"],[J("had",c.v[3]),"Past Perfect geçmişteki bir noktadan öncesini anlatır.","tense"],[c.v[2],"Geçmiş zaman, gelecekteki sınırla uyuşmaz.","tense"],[J("will have been",c.v[3]),"Edilgen yapı nesne almaz; özne işi yapan taraf.","grammar"]],
   why:`Doğru: "${t[0]}" gelecekte bir sınır koyar; iş o ana kadar bitmiş olacak → will have + V3.`,teach:"by + gelecek zaman → will have + V3."})},
 pastperf:{mod:"tense-past-perfect",label:"Past Perfect",t:[["By the end of 2012","2012'nin sonuna gelindiğinde"],["By the time the year ended","Yıl sona erdiğinde"]], // yalın V2 çeldirici değil: gündelik dilde görülebilir
  make:(c,t)=>({q:`${t[0]}, ${c.s} ______ ${c.o}.`,tr:Cap(J(t[1],c.tr[0],c.tr[1],TRS.plup(c.tr[3])))+".",right:J("had",c.v[3]),
   wrong:[[J(hv(c.pl),c.v[3]),"Present Perfect geçmişteki bir sınır noktasıyla kullanılmaz.","tense"],[J("will have",c.v[3]),"Future Perfect gelecekteki bir sınır ister; buradaki sınır geçmişte.","tense"],[pres(c),"Geniş zaman, geçmişteki bir sınırdan önce biten işi anlatmaz.","tense"],[J("had been",c.v[3]),"Edilgen yapı nesne almaz; özne işi yapan taraf.","grammar"]],
   why:`Doğru: "${t[0]}" geçmişte bir sınır koyar; iş ondan önce bitmişti → had + V3.`,teach:"by + geçmiş nokta → had + V3."})},
 passive:{mod:"passive",label:"Passive Voice",t:[["in 2018","2018'de"],["last year","geçen yıl"]],
  make:(c,t)=>({q:`${CapE(c.o)} ______ by ${c.s} ${t[0]}.`,tr:Cap(J(c.tr[2],t[1],c.tr[0],"tarafından",past(c.tr[4])))+".",right:J(be(c.opl),c.v[3]),
   wrong:[[c.v[2],"Etken yapı: özne işi yapan değil, işten etkilenen taraf.","grammar"],[J(hv(c.opl),"been",c.v[3]),"Edilgen, ama Present Perfect kapanmış zaman ifadesiyle kullanılmaz.","tense"],[J("will be",c.v[3]),"Edilgen, ama zaman ifadesi geçmişi gösteriyor.","tense"],[J(be(c.opl),c.v[4]),"Etken sürme yapısı; \"by + yapan\" edilgen ister.","grammar"]],
   why:`Doğru: işi yapan "by ${c.s}" ile verilmiş ve zaman geçmişte → ${be(c.opl)} + V3.`,teach:"Nesne özne olunca fiil edilgen olur: be + V3; zamanı be taşır."})},
 third:{mod:"conditionals",label:"Third Conditional",t:[["earlier","daha önce"],["in time","zamanında"]], // yalın V2 çeldirici değil: karma koşulda tartışılabilir
  make:(c,t)=>({q:`If ${c.s} ______ ${c.o} ${t[0]}, ${c.if}.`,tr:Cap(J(c.tr[0],objAdv(c,t[1]),TRS.iff(c.tr[3])))+`, ${c.tr[5]}.`,right:J("had",c.v[3]),
   wrong:[[J("would have",c.v[3]),"would have + V3 sonuç cümlesinde olur, if'li cümlede değil.","grammar"],[J(hv(c.pl),c.v[3]),"Sonuç would have + V3 olduğu için koşul geçmişe ait olmalı.","tense"],[pres(c),"Present Simple Type 1 koşuludur; sonuç will isterdi.","tense"],[J("will",c.v[0]),"if'li koşul cümlesinde will kullanılmaz.","grammar"]],
   why:"Doğru: sonuç would have + V3 → geçmişte gerçekleşmemiş koşul: if + had + V3.",teach:"Type 3: if + had V3, would have V3."})},
 inversion:{mod:"inversion",label:"Inversion (devrik yapı)",t:[["Only after years of preparation","ancak yıllar süren bir hazırlıktan sonra"],["Only after receiving extra funding","ancak ek kaynak aldıktan sonra"]], // "has + özne + V3" de doğru olabilir, bu yüzden çeldirici değil
  make:(c,t)=>({q:`${t[0]} ______ ${c.o}.`,tr:Cap(J(c.tr[0],objAdv(c,t[1]),past(c.tr[3])))+".",right:J("did",c.s,c.v[0]),
   wrong:[[J(c.s,c.v[2]),"Only after … başa gelince ana cümle devrik olmalı.","grammar"],[J("did",c.s,c.v[2]),"did geçmişi zaten taşır; fiil yalın kalır.","grammar"],[J(c.s,"did",c.v[0]),"Yardımcı fiil özneden önce gelmeli.","grammar"],[J(c.v[2],c.s),"Ana fiil tek başına öne geçemez; yardımcı fiil gerekir.","grammar"]],
   why:"Doğru: cümle \"Only after …\" ile başladığı için yardımcı fiil özneden önce gelir: did + özne + yalın fiil.",teach:"Only after/when/by … başta → ana cümlede devrik yapı."})},
 gerund:{mod:"gerund-infinitive",label:"Edat + V-ing",t:[["succeeded in","başardı","acc"],["is committed to","kararlı","dat"]],
  make:(c,t)=>({q:`${CapE(c.s)} ${t[0].replace(/^is/,c.pl?"are":"is")} ______ ${c.o}.`,tr:Cap(J(c.tr[0],c.tr[1],TRS[t[2]](c.tr[3]),t[1]))+".",right:c.v[4],
   wrong:[[c.v[0],"Edattan sonra yalın fiil gelmez.","grammar"],[J("to",c.v[0]),"Edattan sonra to + fiil gelmez.","grammar"],[c.v[2],"Edattan sonra çekimli fiil gelmez.","grammar"],[J("being",c.v[3]),"Edilgen yapı nesne almaz; işi yapan özne.","grammar"]],
   why:`Doğru: "${t[0].split(" ").pop()}" burada edattır → V-ing.`,teach:"Edat + V-ing: succeed in, be committed to, look forward to."})},
 managed:{mod:"gerund-infinitive",label:"Fiil + to + V",t:[["managed","başardı","acc"],["finally agreed","sonunda kabul etti","acc"]],
  make:(c,t)=>({q:`${CapE(c.s)} ${t[0]} ______ ${c.o}.`,tr:Cap(J(c.tr[0],...(t[1].startsWith("sonunda ")?["sonunda"]:[]),c.tr[1],TRS.acc(c.tr[3]),t[1].replace("sonunda ","")))+".",right:J("to",c.v[0]),
   wrong:[[c.v[4],`${t[0].split(" ").pop()} V-ing değil, to + yalın fiil alır.`,"grammar"],[c.v[0],"to eksik.","grammar"],[J("to",c.v[4]),"to burada mastar ekidir; ardından yalın fiil gelir.","grammar"],[J("to be",c.v[3]),"Edilgen yapı nesne almaz; işi yapan özne.","grammar"]],
   why:`Doğru: ${t[0].split(" ").pop()} + to + yalın fiil.`,teach:"manage, agree, decide, fail, refuse → to + V."})}};
// Şıkkın yapısını adlandırır; cevap sonrası açıklamada çeviri yerine gösterilir.
const NAMES=[[/^will have been/,"will have been + V3 (edilgen)"],[/^will have/,"will have + V3"],[/^will be/,"will be + V3 (edilgen)"],[/^will/,"will + yalın fiil"],[/^would have/,"would have + V3"],[/^(has|have) been/,"has/have been + V3 (edilgen)"],[/^(has|have)/,"has/have + V3"],[/^had been/,"had been + V3 (edilgen)"],[/^had/,"had + V3"],[/^(was|were) \S+ing$/,"was/were + V-ing"],[/^(was|were)/,"was/were + V3 (edilgen)"],[/^to be/,"to be + V3 (edilgen)"],[/^to \S+ing$/,"to + V-ing"],[/^to/,"to + yalın fiil"],[/^being/,"being + V3 (edilgen)"],[/^did the .*ed$/,"did + özne + V2"],[/^did the/,"did + özne + yalın fiil"],[/^the .* did /,"özne + did + yalın fiil"],[/^the /,"özne + V2"],[/ the /,"V2 + özne"],[/ing$/,"V-ing"],[/ed$/,"V2"],[/s$/,"yalın fiil + -s"]];
const nameOf=o=>(NAMES.find(([re])=>re.test(o))||[0,"yalın fiil"])[1];
const hash=s=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return h>>>0};
function build(f,c,ti){
 const F=FRAMES[f],x=F.make(c,F.t[ti]),id=`lg_${f}_${c.id}_${ti}`,items=[[x.right,x.why,null],...x.wrong].map((o,i)=>[hash(id+i),o]).sort((a,b)=>a[0]-b[0]).map(y=>y[1]);
 return {id,qt:"grammar",type:"Grammar – "+F.label,grammar:F.label,topic:c.topic,d:2,q:x.q,tr:x.tr,opts:items.map(o=>o[0]),opts_tr:items.map(o=>nameOf(o[0])),ans:items.findIndex(o=>o[2]===null),why:items.map(o=>o[1]),teach:x.teach,mod:F.mod,traps:items.map(o=>o[2]),old:[],new:[],tier:"local",family:f}
}
// Bağımsız çözücü: anahtarı ve üretici verisini görmez; işaret + biçim kurallarıyla uygun seçenekleri döndürür.
const NOTV=/^(will|had|has|have|was|were|did|to|being)\b/;
function solve(q){
 const s=q.q,after=s.split("______")[1]||"",pick=re=>q.opts.map((o,i)=>re.test(o)?i:-1).filter(i=>i>=0);
 const subj=(/^[^,]*, (.+?) ______/.exec(s)||[])[1]||"",plural=/(researchers|engineers|archaeologists|authorities)$/.test(subj);
 if(/^Only after/.test(s))return q.opts.map((o,i)=>{const m=/^did the (.+) (\S+)$/.exec(o);return m&&!/ed$/.test(m[2])?i:-1}).filter(i=>i>=0);
 if(/^If .*would have/.test(s))return pick(/^had (?!been)/);
 if(/ by the .+ (in 2018|last year)\.$/.test(after))return pick(/^(was|were) \S+(?<!ing)$/);
 if(/ (in|committed to) ______/.test(s))return pick(/^(?!being |to )\S+ing$/);
 if(/ (managed|agreed) ______/.test(s))return pick(/^to (?!be )\S+(?<!ing)$/);
 if(/^(Since|Over the past|So far)/.test(s))return pick(plural?/^have \S+$/:/^has \S+$/);
 if(/^(In 2018|Two years ago|Last year),/.test(s))return q.opts.map((o,i)=>!NOTV.test(o)&&/ed$/.test(o)?i:-1).filter(i=>i>=0);
 if(/^By (2040|the end of next year)/.test(s))return pick(/^will have (?!been )\S+$/);
 if(/^By (the end of 2012|the time the year ended)/.test(s))return pick(/^had (?!been )\S+$/);
 return []
}
function verify(q){
 const e=[],a=solve(q);if(new Set(q.opts.map(o=>o.toLowerCase())).size!==5)e.push("seçenekler benzersiz değil");
 if(a.length!==1)e.push("çözücü tek cevap bulamadı: "+a.length);else if(a[0]!==q.ans)e.push("çözücü anahtarla uyuşmuyor");
 if((q.q.match(/______/g)||[]).length!==1||!/^[A-Z].*\.$/.test(q.q)||/undefined|null| {2}/.test(q.q+q.tr+q.why.join()))e.push("metin bozuk");
 if(!/^[A-ZÇĞİÖŞÜ0-9].*\.$/.test(q.tr))e.push("çeviri eksik");return e
}
const all=[];for(const f of Object.keys(FRAMES))for(const c of SCENES)FRAMES[f].t.forEach((_,i)=>{if(!(c.no||[]).includes(f+"_"+i))all.push(build(f,c,i))});
const active=all.filter(q=>!verify(q).length),byId=new Map(active.map(q=>[q.id,q]));
const DAILY_LIMIT=20;
// used: daha önce türetilmiş kimlikler. En az kullanılmış sahne ve çerçeve öne alınır.
function next(mod,used,rng=Math.random){
 const n=(k,i)=>used.filter(id=>id.split("_")[i]===k).length;let best=null,bs=1e9;
 for(const q of active){if(q.mod!==mod||used.includes(q.id))continue;const [,f,c]=q.id.split("_"),s=n(c,2)*3+n(f,1)+rng();if(s<bs){bs=s;best=q}}
 return best
}
const modules=[...new Set(active.map(q=>q.mod))];
return {SCENES,FRAMES,all,active,get:id=>byId.get(id)||null,next,solve,verify,modules,DAILY_LIMIT}
});
