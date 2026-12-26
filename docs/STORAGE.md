# Depolama mimarisi (DB v2)

IndexedDB `yds19-adaptive-db` (ad değişmez), sürüm 2.

| Store | Anahtar | Rol |
|---|---|---|
| `state` | `"current"` | Güncel çalışma durumu. `stateRevision` her commit'te +1; `checkpointEpoch` import/geri yükleme/sıfırlamada yenilenir. |
| `reviews` | `id`; index: `by_day`, `by_qId`, `by_stemKey`, `by_conceptKey` | **Cevap geçmişinin tek doğruluk kaynağı.** Bir cevap = bir event. |
| `content` | `id` (`active`, `pack:<id>@<sürüm>`) | Kurulu paketler ve manifest. Gömülü `YDS_CONTENT` kopyalanmaz. |
| `backups` | `id`; index: `by_kind` | Tam checkpoint'ler (state + reviews). `pinned` olanlar otomatik silinmez. |
| `kv` | Release A | v1'in donmuş kopyası. Release B yazmaz, silmez. |

`state.reviewLog` en fazla 100 event'lik uyumluluk aynasıdır. localStorage aynası bu yüzden **tam geçmiş değildir**; `state.reviewCount` ile eksiklik saptanır.

## Kurallar

- Tüm yazımlar `commitState` (işlem) veya `commitCheckpoint` (tüm kaydın değişmesi) üzerinden geçer. Commit sınırı `tx.oncomplete`'tir; RAM ancak ondan sonra değişir.
- Her commit, aynı transaction içinde `stateRevision`'ı kontrol eder. Görev işlemleri ayrıca `attemptId` / `reviewEventId` ile doğrulanır.
- Event'te cevaptan sonra yalnız `confidence` değişir. Aynı ID altında farklı içerik `id_conflict` olur, kanıt sayılmaz, özgün kopyalar yedekte kalır.
- State ve reviews her zaman aynı checkpoint'e aittir; farklı checkpoint'ler birleştirilmez.
- Sayfa gizlenirken veya kapanırken kayıt yapılmaz.

## Öğrenme kanıtı

`isEvidence(e)`: `legacy` değil, `qualityStatus === "ok"` ve soru geçersiz listesinde değil.

| Alan | Anlam |
|---|---|
| `words` | Kelime tekrar aralığı için kullanılan ham liste (scheduling) |
| `incidentalLexicalExposure` | Soruda görülen ama ölçülmeyen kelimeler. **Mastery kanıtı değildir.** |
| `assessedLexicalTargets` | Sorunun gerçekten ölçtüğü kelime. Eski event'lerde boş kalır. |
| `assessmentKind` | `grammar`, `contextual_cloze`, `meaning_recognition`, `reading_recognition`, `other`; kelime görevlerinde ayrıca `form_recognition`, `active_recall`, `collocation_cloze`, `synonym_discrimination`. |
| `enriched` | Migration'da içerikten türetilen alanların adları |

### Release C alanları

Veritabanı sürümü değişmedi (v2). Aşağıdakiler `state` içinde eklenen alanlardır; eksik olmaları hata değildir, açılışta boş değerle tamamlanır.

| Alan | Anlam |
|---|---|
| `lexHistory` | CORE-1000 birimi başına tekrar planı ve kalibrasyon. **Durum burada saklanmaz**, `reviews` içinden hesaplanır. |
| `lexCurrent`, `calib`, `activity` | Yarım kalan kelime görevi, kalibrasyon grubu ve ekrandaki etkinlik |
| `session`, `planMinutes` | Bugünkü görev kuyruğu ve seçilen süre |
| `exam`, `exams` | Süren deneme ve biten denemelerin özeti |
| `lessonLog` | Dilbilgisi modülünün en son ne zaman gösterildiği |

### Uzun vadeli sürümün alanları

Yine yalnız `state` içinde eklenen alanlardır; veritabanı sürümü değişmedi.

| Alan | Anlam |
|---|---|
| `goals`, `activeGoalId`, `examProfile`, `studyMode` | Sınav hedefleri, seçili profil ve çalışma modu. Değişmeleri öğrenme kayıtlarına dokunmaz. |
| `personalVocab`, `readingNotes` | Kişisel kelimeler ve okuma özetleri |
| `reports` | Soruda hata bildirimleri. Açık bildirimdeki sorunun cevapları kanıt sayılmaz; event silinmez. |
| `localQuestions` | Türetilmiş alıştırmaların kimliği ve günü. Sorunun kendisi kimlikten yeniden kurulur; bu yüzden yayımlanmış bir `lg_…` kimliğinin içeriği değiştirilmemelidir. |

Otomatik yedekler `backups` içinde `daily` (7), `weekly` (4) ve `preupdate` türleridir; yer azsa atlanır ve Kayıt sağlığı bölümünde yazar.

"Sağlam" kuralı (`lex-engine.js`, `solidChecks`): en az 3 bağımsız doğru, 2 bağlam, 2 gün, en az 7 gün aradan sonra doğru, 1 yazarak hatırlama, son 3 ölçümün hepsinde güven işareti ve ortalaması en az 2, son iki ölçüm doğru. Kalibrasyon ve soruda geçme kanıt sayılmaz.

## `rebuildQuestionStatsFromReviews(events, {baseline})` (tasarım; uygulanmadı)

`qHistory` ve `wordHistory` türetilmiş scheduling cache'idir. İleride event'ler `ts, id` sırasıyla `recordQuestionAttempt` ve `planQuestionInterval` kurallarından geçirilerek yeniden üretilebilir.

- Release A öncesi cevapların event'i yoktur. `baseline`, migration'ın tam kaynak yedeğindeki `qHistory` eksi o yedekteki event'lerin katkısı olmalıdır; aksi halde eski geçmiş silinir.
- Fonksiyon saf olmalı, state'e yazmamalı ve önce fark raporu üretmelidir.
- Farklı checkpoint'leri birleştirme özelliği ancak bu fonksiyon doğrulandıktan sonra açılabilir.

## Yeni içerik paketi

```json
{"kind":"YDS_CONTENT_PACK_V2","packId":"ornek","version":"2027.1.5.1","createdAt":"…","questions":[],"vocab":[],"lessons":[],"requires":{"minAppVersion":"2026.12.25.C"}}
```
Sürüm `YYYY.M.D[.n]` olarak ayrıştırılır. Tek hatalı veya çelişen soru paketin tamamını reddettirir; birebir tekrarlar atlanır. Yayınlanmış bir `packId` + `version` içeriği değiştirilemez. Yeni bir deploy'daki temel içerik kurulu paketle çelişirse iki taraf da seçimden çıkar ve "Kayıt sağlığı"nda görünür.

## Açık görevin durumu

| Durum | Koşul | Davranış |
|---|---|---|
| `UNINITIALIZED` | `current.qId` yok | `ensureCurrentQuestion()` görevi transaction ile seçer; RAM ancak `tx.oncomplete` sonrası değişir |
| `RESOLVED` | soru bulundu, içeriği kayıtla uyuşuyor | kaldığı yerden devam |
| `UNRESOLVED` | soru bulunamadı veya kayıtlı kopyayla çelişiyor | engellenir, hiçbir şey yazılmaz |
| `QUARANTINED` | soru geçersiz veya içerik çelişkisinde | engellenir, hiçbir şey yazılmaz; kopya bunu aşamaz |

- Sıra: yüklü içerik (geri alınmış paketlerin arşivi dahil), sonra `current.snapshot`. İkisi farklıysa (`q`, `opts`, `ans`) görev engellenir.
- `current.snapshot` artık soru her açıldığında yazılır. Kopyası olmayan eski kayıtta içerik değişikliği yalnız şık sırası ve kayıtlı cevaptan anlaşılabilir.
- `skippedTasks[]` (en fazla 200): kullanıcının açıkça atladığı engelli görev; `qId`, `attemptId`, `at`, `reason`, `state`, `task`, `snapshot`. Cevap, event, sayaç veya kanıt üretmez. Eski `quarantineLog` olduğu gibi kalır.
- Kanıt kuralı: event kaydı `ok` olsa da sorusu şu anda geçersiz veya karantinadaysa kanıt sayılmaz (`isEvidence`). Event değiştirilmez; çelişki çözülürse yeniden sayılır.

## Google Drive yedeği

- `drive-backup.js`, yalnız `drive.file` izniyle çalışır ve Drive'dan dosya silmez. Erişim anahtarı bellekte kalır; `localStorage["yds19-drive-v1"]` bağlantı durumunu, son yedeğin zamanını ve sırasını, bu tarayıcının rastgele kimliğini ve kapatılan önerileri tutar.
- Yüklenen dosya "Tam yedek" ile aynı biçimdedir (`YDS19_PROGRESS_V2`). Tarayıcı başına günde bir dosya; bir cihaz başka cihazın dosyasını güncellemez. Kayıt gerilemişse veya başka bir kayda aitse yeni dosya açılır. Boş kayıt, dolu yedek varken yüklenmez.
- Geri yükleme, elle içe aktarmayla aynı denetimden, onaydan ve ön yedekten geçer.
- Otomatik yedek: izin açıkken her kayıttan en geç iki dakika sonra, oturum sonunda ve sayfa gizlenirken denenir. Hata sürerse aralık en çok 32 dakikaya çıkar.
- Google izni yaklaşık bir saat geçerlidir ve sayfa yenilenince düşer. "Bugünkü çalışmaya başla" dokunuşu izni yeniler (reddedilirse o sayfada bir daha sorulmaz); çalışırken dolarsa üstte "Drive yedeğini sürdür" görünür. Dokunuş olmadan pencere açılmaz.
- Kaldığın yerden devam (`pickResume`): bu cihaz boşsa en son çalışılan kaydın en ileri yedeği, doluysa yalnız başka cihazdaki daha ileri yedek önerilir. Kendiliğinden değiştirme yoktur. Yedekte olmayan yerel cevap varsa ayrıca onay istenir; iki kayıt birleştirilmez.

## Ortak müfredat

- Çalışma planı tek müfredattır (`exam-profiles.js`: `COMMON`, `CURRICULUM`). Ünite konumu kaydedilmez, cevap geçmişinden hesaplanır (`curriculumStatus`).
- `state.goals[].profile` yalnız sınav tarihi ve tam deneme biçimi içindir. Eski `yokdil_science`, `yokdil_social` ve `academic` değerleri okunur, yeni hedefte seçilemez. `state.examProfile` artık kullanılmaz.
- `session.kind` farklıysa günün planı yeniden kurulur; cevaplar ve sayaçlar değişmez.
