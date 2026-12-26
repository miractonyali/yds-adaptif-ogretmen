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
| `assessmentKind` | `grammar`, `contextual_cloze`, `meaning_recognition`, `reading_recognition`, `other`. `active_recall` ve `collocation` Release C'ye ayrılmıştır. |
| `enriched` | Migration'da içerikten türetilen alanların adları |

## `rebuildQuestionStatsFromReviews(events, {baseline})` (tasarım; uygulanmadı)

`qHistory` ve `wordHistory` türetilmiş scheduling cache'idir. İleride event'ler `ts, id` sırasıyla `recordQuestionAttempt` ve `planQuestionInterval` kurallarından geçirilerek yeniden üretilebilir.

- Release A öncesi cevapların event'i yoktur. `baseline`, migration'ın tam kaynak yedeğindeki `qHistory` eksi o yedekteki event'lerin katkısı olmalıdır; aksi halde eski geçmiş silinir.
- Fonksiyon saf olmalı, state'e yazmamalı ve önce fark raporu üretmelidir.
- Farklı checkpoint'leri birleştirme özelliği ancak bu fonksiyon doğrulandıktan sonra açılabilir.

## Yeni içerik paketi

```json
{"kind":"YDS_CONTENT_PACK_V2","packId":"ornek","version":"2027.1.5.1","createdAt":"…","questions":[],"vocab":[],"lessons":[],"requires":{"minAppVersion":"2026.12.24.B"}}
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
