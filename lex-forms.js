/* Kelime biçimleri: çekim üretimi ve eşleme. Hem tarayıcıda hem Node'da çalışır; durum tutmaz. */
(function(root,factory){const m=factory();if(typeof module==="object"&&module.exports)module.exports=m;else root.YDSLexForms=m})(typeof self!=="undefined"?self:this,function(){
"use strict";
// [geçmiş, ortaç]
const IRREGULAR={arise:["arose","arisen"],bear:["bore","borne"],break:["broke","broken"],bring:["brought","brought"],come:["came","come"],deal:["dealt","dealt"],draw:["drew","drawn"],
 forbid:["forbade","forbidden"],foresee:["foresaw","foreseen"],gain:["gained","gained"],get:["got","got"],give:["gave","given"],keep:["kept","kept"],lead:["led","led"],make:["made","made"],meet:["met","met"],
 overcome:["overcame","overcome"],pay:["paid","paid"],rise:["rose","risen"],seek:["sought","sought"],set:["set","set"],shrink:["shrank","shrunk"],spread:["spread","spread"],take:["took","taken"],
 undergo:["underwent","undergone"],underlie:["underlay","underlain"],undertake:["undertook","undertaken"],withdraw:["withdrew","withdrawn"],withstand:["withstood","withstood"],prove:["proved","proven"],
 begin:["began","begun"],build:["built","built"],buy:["bought","bought"],catch:["caught","caught"],choose:["chose","chosen"],cost:["cost","cost"],cut:["cut","cut"],drive:["drove","driven"],fall:["fell","fallen"],feed:["fed","fed"],feel:["felt","felt"],find:["found","found"],freeze:["froze","frozen"],go:["went","gone"],grow:["grew","grown"],hide:["hid","hidden"],hit:["hit","hit"],hold:["held","held"],know:["knew","known"],leave:["left","left"],lend:["lent","lent"],lose:["lost","lost"],mean:["meant","meant"],put:["put","put"],run:["ran","run"],see:["saw","seen"],sell:["sold","sold"],send:["sent","sent"],show:["showed","shown"],speak:["spoke","spoken"],spend:["spent","spent"],stand:["stood","stood"],steal:["stole","stolen"],swear:["swore","sworn"],teach:["taught","taught"],tell:["told","told"],think:["thought","thought"],throw:["threw","thrown"],understand:["understood","understood"],wear:["wore","worn"],win:["won","won"],write:["wrote","written"]};
const DOUBLING=new Set("begin,admit,commit,compel,confer,occur,refer,omit,submit,transfer,incur,stem,permit,emit,infer,rid,transmit".split(","));
const NO_DOUBLE_L="fulfil";
const IRREGULAR_PLURAL={criterion:"criteria",phenomenon:"phenomena",species:"species",means:"means",remains:"remains",crisis:"crises",hypothesis:"hypotheses",basis:"bases",livestock:"livestock",wildlife:"wildlife"};
const VOWEL=/[aeiou]/;
function verbForms(w){
 const irr=IRREGULAR[w],y=/[^aeiou]y$/.test(w),e=/e$/.test(w)&&!/(ee|oe|ye)$/.test(w),dbl=DOUBLING.has(w)||/^[^aeiou]*[aeiou][bdgklmnprt]$/.test(w)?w.slice(-1):w===NO_DOUBLE_L?"l":"";
 const s=y?w.slice(0,-1)+"ies":/(s|x|z|ch|sh|o)$/.test(w)?w+"es":w+"s";
 const ed=y?w.slice(0,-1)+"ied":/e$/.test(w)?w+"d":w+dbl+"ed";
 const ing=/ie$/.test(w)?w.slice(0,-2)+"ying":e?w.slice(0,-1)+"ing":w+dbl+"ing";
 return {base:w,s,ed:irr?irr[0]:ed,en:irr?irr[1]:ed,ing}
}
function nounForms(w){const p=IRREGULAR_PLURAL[w];return {base:w,pl:p||(/[^aeiou]y$/.test(w)?w.slice(0,-1)+"ies":/(s|x|z|ch|sh)$/.test(w)?w+"es":w+"s")}}
const PHRASE_VERB=/^(come|gain|get|keep|pay|play|take|bear) /;
function formsOf(head,pos){
 const parts=head.split(" "),first=parts[0],rest=parts.length>1?" "+parts.slice(1).join(" "):"";
 const app=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,v+rest]));
 if(head==="be bound to")return {base:"be bound to",s:"is bound to",ed:"was bound to",en:"been bound to",ing:"being bound to",part:"bound to"};
 if(pos==="v"||pos==="pv"||(pos==="phr"&&PHRASE_VERB.test(head)))return app(verbForms(first));
 if(pos==="n"&&!rest)return nounForms(head);
 return {base:head}
}
// Amerikan/İngiliz yazım farkları aynı kelime sayılır.
function spellingKey(x){return String(x||"").normalize("NFKC").toLowerCase().replace(/[’']/g,"'").replace(/\s+/g," ").trim()
 .replace(/is(e|es|ed|ing|ation|ations)\b/g,"iz$1").replace(/yse(s|d)?\b/g,"yze$1").replace(/ysing\b/g,"yzing").replace(/our(s|ed|ing|able|ite|al|ite)?\b/g,"or$1").replace(/fulfill/g,"fulfil").replace(/artefact/g,"artifact").replace(/judgement/g,"judgment").replace(/towards\b/g,"toward")}
function slotOf(head,pos,form){
 const f=formsOf(head,pos),x=form.toLowerCase();
 for(const [k,v] of Object.entries(f))if(v.toLowerCase()===x)return k;
 return null
}
return {IRREGULAR,formsOf,spellingKey,slotOf,VOWEL}
});
