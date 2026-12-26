# Nihai üretim raporu

26 Aralık 2026. Durumlar: WORKING, CONFIGURATION REQUIRED, NOT IMPLEMENTED, FAILED. "WORKING", özelliğin bu dalda çalıştığı ve testinin geçtiği anlamına gelir; **hiçbiri henüz yayında değildir**.

**Sonuç:** P0 ve P1 kodu tamamlandı ve denetime hazır. Bulut eşitlemesi ve yapay zekâ ile üretim yapılmadı. Yayın, ChatGPT'nin onayını ve MİRAÇ'ın birleştirme isteğini bekliyor.

| # | Başlık | Durum | Bilgi |
|---|---|---|---|
| 1 | Production URL | WORKING | https://miractonyali.github.io/yds-adaptif-ogretmen/ (adres değişmez; şu an Release A yayında) |
| 2 | AppVersion | WORKING | `2026.12.26.G` |
| 3 | ContentVersion | WORKING | Gömülü `2026.11.22.2`, banka `2027.1.1`, ilk otomatik paket `2027.1.10` |
| 4 | PR ve commit | WORKING | FINAL RELEASE 1.0: PR 2 main'e birleşti (`a49d547`). PR 3, PR 4'ün içeriğini de (sınav profilleri, içerik paketleri, güncelleme) taşır ve tek seferde birleştirilir. Açık görev kuralları: docs/STORAGE.md. |
| 5 | Soru sayısı | WORKING | **1.245** kullanılabilir (1.221 banka + 24 paket). 90 eski soru ayrıldı. 297 türetilmiş alıştırma bu sayıya dahil değildir. |
| 6 | CORE-1000 | WORKING | Tam 1.000 benzersiz birim; çekimler ayrı sayılmaz (`tools/core1000/build.js --check`) |
| 7 | Extended vocabulary | WORKING | Altyapı çalışıyor, içerik başlangıç düzeyinde: 43 kelime (sağlık 22, fen 7, sosyal 6, genişletilmiş 8) ve kişisel liste |
| 8 | Dilbilgisi | WORKING | 32 modül |
| 9 | Sınav profilleri | WORKING | YDS, e-YDS, YÖKDİL Sağlık, Fen, Sosyal, genel akademik; çoklu hedef, tarihsiz çalışma |
| 10 | Soru türü dağılımları | WORKING | Aşağıda |
| 11 | Resmî kaynaklar | WORKING | Aşağıda |
| 12 | Kayıt ve migration | WORKING | IndexedDB v2, tek transaction, revision ve attemptId denetimi (`docs/STORAGE.md`) |
| 13 | Otomatik yedek | WORKING | 7 günlük, 4 haftalık; güncelleme, paket, içe aktarma ve geri yükleme öncesi |
| 14 | Otomatik uygulama güncellemesi | WORKING | Bütün dosyaların özeti tutmadan yeni sürüm açılmaz; açık soru yarıda kesilmez |
| 15 | Otomatik içerik güncellemesi | WORKING | Bildirim, bütünlük kodu, kalite durumu, anahtarsız çözüm, yedek, tek transaction |
| 16 | Yerel soru türetme | WORKING | 9 kalıp, 15 sahne, 297 çeşit; 8 dilbilgisi modülü; günde en çok 20 |
| 17 | Yapay zekâ ile üretim | NOT IMPLEMENTED | Sunucu, API anahtarı ve bütçe kararı gerekir. Uygulama bunu Kayıt sağlığı bölümünde açıkça yazar. |
| 18 | Bulut eşitlemesi | NOT IMPLEMENTED | Hesap ve sağlayıcı kararı gerekir. Uygulama "Yerel kayıt aktif — bulut eşitlemesi henüz kurulmadı." yazar. |

## Dağılımlar (80 soru, 180 dakika, yanlış doğruyu götürmez)

| Tür | YDS, e-YDS | YÖKDİL (üç alan) |
|---|---|---|
| Kelime / dilbilgisi | 6 / 10 | 6 / 14 * |
| Cloze | 10 | 10 |
| Cümle tamamlama | 10 | 11 |
| EN→TR / TR→EN | 3 / 3 | 6 / 6 |
| Okuma | 20 (5 × 4) | 15 (5 × 3) |
| Diyalog / yakın anlam | 5 / 4 | yok |
| Paragraf / anlamı bozan | 4 / 5 | 6 / 6 |

\* ÖSYM kitapçığında 1–20 tek bölümdür. 6/14 ayrımı ÖSYM'den değil, hazırlık yayınlarından alınmıştır.

Kaynaklar (26.12.2026'da okundu; bağlantılar `exam-profiles.js` içinde): YDS 2026/1 kılavuzu, YÖKDİL 2026/2 kılavuzu, YÖKDİL 2026/1 Sağlık, Fen ve Sosyal testleri, e-YDS 2015/3 kitapçığı. YDS tür dağılımı 2015 kitapçığından gelir; kılavuzlar tür dağılımı vermez.

Bankadaki sorular: dilbilgisi 362, kelime 242, cloze 150, okuma 102, cümle tamamlama 78, EN→TR 61, TR→EN 59, yakın anlam 50, paragraf 49, diyalog 46, anlamı bozan 46.

## İçerik kalitesi

- Banka ve paket soruları, anahtar gizlenerek yeniden çözüldü. **Çözen, soruları yazan yapay zekâ modelinin kendisidir**; bu bir tutarlılık denetimidir, bağımsız uzman onayı değildir.
- Türetilmiş her alıştırma kendi anahtarını, çevirisini ve gerekçelerini taşır. Ayrı bir çözücü anahtarı görmeden aynı tek cevabı bulamazsa soru kullanılmaz. Çözücü de kural temellidir; dilin doğallığını ölçmez. Eski `dyn_*` üretimi kapalıdır.
- "Soruda hata bildir" soruyu hemen seçimden çıkarır, cevaplarını ölçümden düşer, geçmişi silmez.

## 19. Test matrisi

Yerelde Chromium. Firefox ve WebKit yalnız GitHub Actions'ta çalışır; güncel sonuç PR'ın kontrollerindedir.

| Alan | Testler | Sonuç |
|---|---|---|
| Kayıt, migration, çok sekme, geri yükleme | `release-a`, `release-b`, C-RB | PASS |
| Kelime, dilbilgisi, plan, deneme | `release-c` | PASS |
| Profil ve hedef geçişleri | D-EX-01…07, D-MODE-01 | PASS |
| Otomatik yedek | D-BAK-01…03 | PASS |
| Uygulama güncellemesi | D-UPD-01…03 | PASS |
| İçerik paketi, bildirim, geri alma | D-CON-01…03, B-CON | PASS |
| Katmanlar ve kişisel kelime | D-LAY-01…03 | PASS |
| Yerel türetme | D-GEN-01…03 | PASS |
| Okuma, özet, etiketler, anahtar sızıntısı | D-READ-01, D-DASH-01, D-META-01, D-SEC-01 | PASS |
| Bulut (kimlik, eşitleme, çakışma) | — | NOT RUN (yapılmadı) |
| Yapay zekâ sağlayıcı hatası ve bütçe | — | NOT RUN (yapılmadı) |
| Gerçek iPhone ve Android | — | NOT RUN |
| MİRAÇ'ın tarayıcısındaki gerçek kayıtla geçiş | — | NOT RUN |
| Yayındaki adreste duman testi | — | NOT RUN (birleştirilmedi) |

## 20. Bilinen eksikler

1. Kayıtlar tek tarayıcıdadır. Tarayıcı verisi silinirse otomatik yedekler de gider.
2. İkinci tam YÖKDİL denemesinde bazı sorular yinelenir: paragraf ve anlamı bozan türlerinde sağlık sorusu azdır. Uygulama görülmüş soru sayısını yazar.
3. Türetilmiş alıştırmalar yalnız dilbilgisi ölçer; okuma, cloze ve kelime için türetme yoktur.
4. AWL ve bağımsız dil uzmanı karşılaştırması yapılmadı.
5. Yeni içerik kendiliğinden kurulur, ama kendiliğinden **yazılmaz**: yeni paketi birinin hazırlaması ve yayımlaması gerekir.
6. Eski gerçek ilerleme kaydı güncel dosyalardan çıkarıldı, ancak herkese açık Git geçmişinde duruyor. Silmek geçmişi yeniden yazmayı ve MİRAÇ'ın onayını gerektirir.

## 21. Kullanıcıdan gereken kurulum

Temel kullanım için yok. Bulut için sağlayıcı hesabı, yapay zekâ üretimi için sunucu, API anahtarı ve aylık bütçe kararı gerekir.

## 22. Kullanım

1. Aynı adresi aç, **Bugün** sekmesinde süreni seç, **Bugünkü çalışmaya başla**.
2. Sınav profilini aynı ekrandan değiştir; ilerleme ortak kalır.
3. Uzun metin için **Okuma**, sınav provası için **Deneme**.
4. Şüpheli soruda **Soruda hata bildir**.
5. Tarayıcıyı değiştirmeden veya verileri silmeden önce **Yedek al**.

## 23. ChatGPT denetimi

Aday hazır. Öncelikli bakılacak yerler: `sw.js` ile `version.json` (sürüm geçişi), `syncManifest` ve `validatePackQa` (paket kapısı), `local-generator.js` (anahtar doğruluğu), `EX.rollover` (sınav günü geçişi), `isReported` ile `isEvidence` (bildirilen sorunun etkisi).
