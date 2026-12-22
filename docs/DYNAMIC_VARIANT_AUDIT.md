# DYNAMIC_VARIANT_AUDIT

Tarih: 21 Aralık 2026 · Denetleyen: Claude (manuel semantik denetim) · Kaynak: `index.html` içindeki `variantFamilies` (15 aile, 40 stem)

Yöntem: Her stem, ailenin ortak `opts[ans]` cevabıyla dolduruldu ve dilbilgisi, anlam ve verilen Türkçe çeviriyle uyum açısından okundu. Bir stem'in ortak cevapla doğru ve tek doğru cümle üretmemesi **FAIL** sayıldı. Yapısal kontroller (5 benzersiz seçenek, ans 0–4, opts_tr/why uzunluğu 5) ayrıca otomatik testte koşuyor ve 40 stem'in hepsi yapısal olarak geçiyor; yani hatalar yapısal değil, **cevap anahtarı/semantik**.

**Karar kuralı:** Bu tabloda tek bir FAIL bile kaldıkça `DYNAMIC_GENERATION_ENABLED` false kalır. `tests/release-a.spec.js` bu dosyayı okuyup bunu zorlar.

| Aile | Stem | Grammar | Ortak cevap | Doldurulmuş cümle | Gerekçe | Doğru olması gereken | Sonuç |
|---|---|---|---|---|---|---|---|
| 0 | 0 | although / despite | Although | **Although** renewable energy is becoming cheaper, storage remains necessary in systems with highly variable output. | Although + tam cümle; zıtlık/kabul ilişkisi doğru. | — | PASS |
| 0 | 1 | although / despite | Although | **Although** the intervention was costly, it produced substantial long-term benefits. | Although + tam cümle; maliyet ↔ fayda zıtlığı doğru. | — | PASS |
| 1 | 0 | because / because of | because of | Investment remained weak **because of** persistent uncertainty about future demand. | because of + isim grubu (persistent uncertainty). | — | PASS |
| 1 | 1 | because / because of | because of | Several species declined **because of** rapid habitat loss. | because of + isim grubu (rapid habitat loss). | — | PASS |
| 2 | 0 | present perfect | have developed | Over the last several years, researchers **have developed** increasingly rigorous methods for external validation. | over the last several years → present perfect; develop methods doğal collocation. | — | PASS |
| 2 | 1 | present perfect | have developed | Since 2020, many institutions **have developed** digital tools into routine workflows. | Zaman doğru ama fiil yanlış: 'develop digital tools into workflows' anlamsız; Türkçesi 'entegre etmiştir'. Doğru: have integrated. | have integrated | FAIL |
| 3 | 0 | unless / if not | the expected benefit may remain limited | Unless adherence improves, **the expected benefit may remain limited**. | Unless + koşul; 'beklenen fayda sınırlı kalabilir' mantıksal olarak tutarlı. | — | PASS |
| 3 | 1 | unless / if not | the expected benefit may remain limited | Unless structural barriers are addressed, **the expected benefit may remain limited**. | Unless + koşul; genel sonuç cümlesi bağlama uyuyor. | — | PASS |
| 4 | 0 | so that / in order to | so that | The central bank raised interest rates **so that** inflationary pressure could be contained. | so that + özne + could (amaç). | — | PASS |
| 4 | 1 | so that / in order to | so that | Researchers published the protocol **so that** other teams could replicate the analysis. | so that + özne + could (amaç). | — | PASS |
| 5 | 0 | modal perfect | may have developed | The sudden deterioration suggests that the patient **may have developed** an unrecognized complication. | may have V3 = geçmişe dair olasılık; develop a complication doğal. | — | PASS |
| 5 | 1 | modal perfect | may have developed | The discrepancy is too large to ignore; an error **may have developed** during preprocessing. | 'an error may have developed' yanlış fiil; Türkçesi 'oluşmuş olmalı' (must have). Doğru: must have occurred. | must have occurred | FAIL |
| 5 | 2 | modal perfect | may have developed | The result was not replicated, so the original finding **may have developed** sample-specific. | 'the finding may have developed sample-specific' dilbilgisel değil. Doğru: may have been. | may have been | FAIL |
| 6 | 0 | relative clauses | whose | Communities **whose** access to education is limited may experience lower social mobility. | whose + isim (access); iyelik ilişkisi. | — | PASS |
| 6 | 1 | relative clauses | whose | Researchers **whose** findings were replicated independently gained greater confidence in the result. | whose + isim (findings). | — | PASS |
| 6 | 2 | relative clauses | whose | Regions **whose** rainfall is highly variable often rely on irrigation. | whose + isim (rainfall). | — | PASS |
| 7 | 0 | noun clauses / indirect questions | why | Researchers are trying to determine **why** the model fails in external populations. | determine why + özne + fiil (dolaylı soru, düz sıra). | — | PASS |
| 7 | 1 | noun clauses / indirect questions | why | It remains unclear **why** the association is causal. | Anlam 'nedensel olup olmadığı'; doğru: whether. 'why' nedenselliği önvarsayar; seçeneklerde whether yok. | whether | FAIL |
| 7 | 2 | noun clauses / indirect questions | why | The study examined **why** students retained more information. | Türkçesi 'nasıl' (how); seçeneklerde yalnızca 'how does' var (yanlış sıra). Paylaşılan cevap 'why' anlamı bozuyor. | how | FAIL |
| 8 | 0 | participle / reduced relative clause | exposed | Species **exposed** to rapid habitat loss are especially vulnerable. | exposed to = maruz kalan (pasif kısaltılmış relative). | — | PASS |
| 8 | 1 | participle / reduced relative clause | exposed | Models **exposed** on narrow datasets may perform poorly elsewhere. | Pasif participle doğru tür ama fiil yanlış: modeller 'eğitilir'. Doğru: trained. | trained | FAIL |
| 8 | 2 | participle / reduced relative clause | exposed | Artifacts **exposed** during the excavation were catalogued immediately. | Türkçesi 'bulunan'; 'exposed' farklı fiil. Doğru: found / uncovered. | found | FAIL |
| 9 | 0 | quantifiers | fewer | **fewer** households were able to save money than in the previous year. | fewer + sayılabilir çoğul (households) + than. | — | PASS |
| 9 | 1 | quantifiers | fewer | There is **fewer** freshwater available after several years of drought. | freshwater sayılamaz: less. | less | FAIL |
| 9 | 2 | quantifiers | fewer | Only **fewer** participants reported strong opposition. | 'Only fewer participants' dilbilgisel değil; doğru: only a few (seçeneklerde yok). | a few | FAIL |
| 10 | 0 | negative adverbial inversion | do | Rarely **do** students retain new vocabulary after a single exposure. | Rarely + do + çoğul özne + V1 (inversion). | — | PASS |
| 10 | 1 | negative adverbial inversion | do | Only after repeated practice **do** the pattern become automatic. | Özne tekil (the pattern) ve Türkçe geniş zaman: does. 'do the pattern' yanlış. | does | FAIL |
| 10 | 2 | negative adverbial inversion | do | Never before **do** such a rapid change been observed. | been observed → has (present perfect inversion). | has | FAIL |
| 11 | 0 | verb patterns / reporting verbs | testing | The authors recommended **testing** the model on an independent dataset. | recommend + V-ing. | — | PASS |
| 11 | 1 | verb patterns / reporting verbs | testing | The guideline advises clinicians **testing** renal function regularly. | advise + nesne + to V: to monitor. 'testing' hem kalıp hem fiil olarak yanlış. | to monitor | FAIL |
| 11 | 2 | verb patterns / reporting verbs | testing | Researchers avoided **testing** causal conclusions from cross-sectional data. | avoid + V-ing doğru kalıp ama fiil yanlış: draw conclusions → drawing. | drawing | FAIL |
| 12 | 0 | comparison / so-such / too-enough | so | The task was **so** difficult that many students could not finish it. | so + sıfat + that. | — | PASS |
| 12 | 1 | comparison / so-such / too-enough | so | It was **so** a rare complication that only a few cases had been reported. | such + a + (sıfat) + isim + that → such. | such | FAIL |
| 12 | 2 | comparison / so-such / too-enough | so | The sample was not large **so** to support the analysis. | not large enough to → enough. | enough | FAIL |
| 13 | 0 | dependent prepositions / collocations | with | The outcome was strongly associated **with** treatment adherence. | associated with. | — | PASS |
| 13 | 1 | dependent prepositions / collocations | with | The model relies heavily **with** high-quality input data. | rely on. | on | FAIL |
| 13 | 2 | dependent prepositions / collocations | with | The decline was attributed **with** weaker consumer demand. | attributed to. | to | FAIL |
| 14 | 0 | future perfect | will have expanded | By 2030, many countries **will have expanded** renewable capacity substantially. | By 2030 + will have V3; expand capacity doğal. | — | PASS |
| 14 | 1 | future perfect | will have expanded | By the end of the project, the team **will have expanded** all external validation steps. | Zaman doğru ama fiil yanlış: adımlar 'tamamlanır'. Doğru: will have completed. | will have completed | FAIL |
| 14 | 2 | future perfect | will have expanded | By next June, students **will have expanded** every major grammar module twice. | Zaman doğru ama fiil yanlış: modül 'tamamlanır/tekrar edilir'. Doğru: will have completed. | will have completed | FAIL |

**Özet:** 40 stem · **21 PASS** · **19 FAIL**. 15 ailenin 10'unda en az bir FAIL var.

## Statik bankayla birebir aynı olan dinamik stemler

40 dinamik stem'in 10'u, statik bankadaki bir sorunun stem'iyle birebir aynı. Statik sorular kendi doğru cevaplarını taşıyor; dinamik ailenin ortak cevabı bunların 6'sında statik cevapla çelişiyor. Bu, yukarıdaki FAIL kararlarını bağımsız olarak doğruluyor. Release A'da `generateVariant` zaten statik bir stem'i üretmeyi reddediyordu; artık motor tamamen kapalı.

| Aile/stem | Statik ID | Statik doğru cevap | Dinamik ortak cevap | Çelişki |
|---|---|---|---|---|
| 4/0 → g048 | g048 | so that | so that | hayır |
| 8/0 → mix40_005 | mix40_005 | exposed | exposed | hayır |
| 8/1 → exp2_0083 | exp2_0083 | trained | exposed | EVET |
| 8/2 → exp2_0086 | exp2_0086 | found | exposed | EVET |
| 11/0 → exp2_0074 | exp2_0074 | testing | testing | hayır |
| 11/1 → exp2_0075 | exp2_0075 | to monitor | testing | EVET |
| 11/2 → exp2_0078 | exp2_0078 | drawing | testing | EVET |
| 12/1 → exp2_0098 | exp2_0098 | such | so | EVET |
| 13/0 → exp2_0121 | exp2_0121 | with | with | hayır |
| 13/1 → exp2_0122 | exp2_0122 | on | with | EVET |

## Mevcut kayıttaki dinamik sorular (fixture)

| ID | Aile/stem | Sonuç | Not |
|---|---|---|---|
| dyn_jxq4of | 0/0 | PASS | |
| dyn_gu08sb | 1/0 | PASS | |
| dyn_15kwkk6 | 2/0 | PASS | |
| dyn_jifega | 14/2 | FAIL | Kullanıcı bu soruyu 2 kez "doğru" çözdü; cevap anahtarı ('will have expanded') anlamca yanlış. Soru silinmedi, seçimden çıkarıldı. |

## Release C/D için
Her stem kendi `opts/ans/opts_tr/why/teach` verisini taşıyan `items[]` modeline geçilmeli. Aile düzeyindeki ortak cevap ancak her stem için ayrı ayrı doğrulanmışsa kullanılabilir. Yeniden açmadan önce bu tablo yeniden üretilmeli ve FAIL sayısı 0 olmalı.
