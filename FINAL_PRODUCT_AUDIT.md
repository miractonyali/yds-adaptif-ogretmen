# FINAL_PRODUCT_AUDIT

Tarih: 26 Aralık 2026. Uygulama sürümü `2026.12.25.C`, içerik `2027.1.1`. **Production'a çıkmadı**; ChatGPT'nin nihai denetimi bekleniyor.

## 1–3. Adresler

- Production: https://miractonyali.github.io/yds-adaptif-ogretmen/ (şu an Release A, `f501974`)
- Release B: https://github.com/miractonyali/yds-adaptif-ogretmen/pull/2 (`348fdfd`)
- Nihai ürün: https://github.com/miractonyali/yds-adaptif-ogretmen/pull/3 (Release B dalının üstünde; önce PR 2, sonra bu birleşir)

| Commit | İçerik |
|---|---|
| `b196ed7` | CORE-1000: 1.000 birimlik kelime verisi, üretici ve denetim raporu |
| `3001a5a` | Soru bankası: 792 yeni özgün soru, 32 dilbilgisi modülü, mevcut bankanın denetimi |
| `3606e98` | Kelime ve öğretmen motorları: SOLID kuralı, tekrar planı, günlük plan, deneme puanlama |
| `e55b6a6` | Arayüz: günlük plan, CORE-1000 çalışması, kalibrasyon, deneme sınavı, hata sınıfı, yeni hedef tarih |
| `d18711a` | Çevrimdışı açılış, yayın öncesi içerik doğrulaması ve belgeler |
| `8c036c8` | Release C testleri; eski testlerin beklentileri yeni bankaya göre |
| `e925eb1` | Soru sayısı az modüllere 25 yeni soru; plan bloğu konunun sorusundan uzun olamaz |
| `6028b77` | Nihai denetim raporu ve NGSL/NAWL karşılaştırması |
| `f01f59a` | Telafi düzeltmesi: her yanlışın kapanabilir bir telafisi olur |
| `800aabf` | Belirsiz 9 soru ayrıldı, belirsiz kökler yeniden yazıldı; gerçek ilerleme kaydı depodan çıkarıldı, sentetik kayıt kullanılıyor |

## 4. Tamamlanan özellikler

| Alan | Durum |
|---|---|
| Kalıcı hafıza, migration, kurtarma, tam yedek, çok sekme | Release B; bu PR'da aynı kurallar yeni alanlar için de geçerli |
| CORE-1000, 7 durum, SOLID kuralı, 8 ölçüm biçimi | Tamam |
| Hızlı kalibrasyon | Tamam. Beyan yalnız tekrar sıklığını etkiler, ustalık vermez |
| 32 dilbilgisi modülü, 11 tür stratejisi | Tamam |
| Günlük plan (30/60/90/180 dk), hata sınıfı (10), hedefli telafi | Tamam |
| Mini, karma, zayıf alan ve tam deneme | Tamam |
| Çevrimdışı açılış | Tamam (`sw.js`) |
| Sınavdan sonra yeni hedef tarih | Tamam |
| İçerik doğrulama hattı | Tamam; içerik **üretmez** |
| Çalışma anında soru üretimi | **Kapalı** (madde 14) |

## 5. CORE-1000

1.000 benzersiz birim, çakışma 0. Eski havuzdan 426 birebir, 80 aile üzerinden; 494 yeni. Birebir olmayan eski kelimelerden 250'si yedekte durur, silinmedi. Ayrıntı ve birleştirme listesi: `docs/CORE1000.md`.

Birimleri ve çevirileri Claude yazdı ve gözden geçirdi; **bağımsız bir dilci denetlemedi**. Sıklık alanı genel İngilizcedir (wordfreq). Tek kelimelik 876 birimin 675'i NGSL veya NAWL listesinde bulundu (NAWL: 123), 201'i ikisinde de yok. AWL (Coxhead) üyeliği doğrulanamadı ve iddia edilmiyor. ÖSYM sıklığı iddiası yok.

## 6 ve 8. Gerçek soru sayısı ve dağılım

**1.221 kullanılabilir soru:** 820 yeni, 401 gömülü. Gömülü bankadaki 491 benzersiz sorudan 90'ı ayrıldı: bir bölümünde cevap anahtarı yanlıştı ya da iki doğru şık vardı, kalanı şablon kopyasıydı. Liste ve nedenler: `docs/QUESTION_BANK.md`.

| Tür | Soru | Tam denemede |
|---|---:|---:|
| Dilbilgisi | 362 | 10 |
| Kelime | 242 | 6 |
| Cloze (30 parça) | 150 | 10 |
| Okuma (20 yeni parça + 10 tek soru) | 90 | 20 |
| Cümle tamamlama | 76 | 10 |
| Çeviri EN→TR | 59 | 3 |
| Çeviri TR→EN | 57 | 3 |
| Yakın anlam | 50 | 4 |
| Paragraf tamamlama | 46 | 4 |
| Diyalog | 46 | 5 |
| Anlamı bozan cümle | 43 | 5 |

Soru sayısı (80), süre (180 dk) ve yanlışın doğruyu götürmemesi [ÖSYM 2026 e-YDS kılavuzundan](https://dokuman.osym.gov.tr/pdfdokuman/2026/e-YDS/bkilavuz14042026.pdf) alındı. Tür dağılımı ÖSYM belgesinden değil, iki hazırlık sitesinden: [bilgenc.com](https://www.bilgenc.com/yds-konulari/), [sinavtime.com](https://sinavtime.com/yds-konulari-ve-soru-dagilimi).

**Anahtarsız çözüm (26 Aralık).** 1.226 soru, cevap anahtarı ve açıklamalar gizli, şıklar karışık olarak yeniden okunup çözüldü: 1.224'ü anahtarla aynı çıktı. İki farktan biri gerçekten iki cevaplı bir soruydu ve düzeltildi, diğeri çözerken yapılan harf hatasıydı. Okurken ikinci bir şıkkı da savunulabilir görülen 9 gömülü soru ayrıldı, 6 yeni soru yeniden yazıldı, 3 yeni soru eklendi (bu 9 metin ayrıca anahtarsız çözülmedi). Çözen, soruları yazan modelle aynıdır; bu yüzden bu adım **bağımsız denetim yerine geçmez**.

Yanlış anahtarlı gömülü sorulara verilmiş eski cevaplar silinmez, sayaçları korunur, ama ustalık kanıtı sayılmaz.

## 7. Dilbilgisi kapsamı

Direktifteki 26 başlığın hepsi 32 modülde karşılanır. Her modülde anlatım, kural, ipucu, karıştırılanlar, doğru ve yanlış örnek ve **en az 8 soru** vardır. 8–9 soruluk modüller: geniş zaman, geçmiş zaman, zaman uyumu, modallar, ekleme bağlaçları, devrik yapı, ortaçlar, belirteçler, zamirler, özne–fiil uyumu, paralel yapı, ettirgen, used to. Bunlarda yoğun çalışma aynı soruya erken döndürebilir.

## 9. Ustalık algoritması

Durum saklanmaz; her seferinde `reviews` içindeki geçerli cevaplardan hesaplanır (`lex-engine.js`). **Sağlam** için hepsi gerekir:

1. En az 3 bağımsız doğru (aynı bağlam aynı gün bir kez; kart gösterildikten hemen sonraki doğru sayılmaz)
2. En az 2 bağlam ve en az 2 gün
3. En az 7 gün aradan sonra doğru hatırlama
4. En az 1 yazarak hatırlama
5. Son 3 ölçümün hepsinde güven işareti; ortalama ve son değer en az 2/3
6. Son iki ölçüm doğru

Geciken hatırlamada yanlış, durumu "Unutuldu"ya düşürür ve 7 gün koşulu yeniden kazanılır. Soruda geçen kelime ve kalibrasyon beyanı kanıt değildir. Aralıklar: aynı oturum, 1, 3, 7, 14, 21, 30 gün; hata, güven ve sınav tarihine göre ayarlanır.

## 10–12. Kayıt, migration, yedek

Mimari: `docs/STORAGE.md`. Veritabanı adı `yds19-adaptive-db`, sürüm 2; bu PR sürümü değiştirmez, yalnız `state` içine alan ekler.

- **Migration:** Release A kaydı ve Release A koduyla üretilmiş sentetik kayıt otomatik testte kayıpsız açılıyor. Senin tarayıcındaki gerçek kayıtla **denenmedi**.
- **Yedek:** tam yedek; kelime, plan, kalibrasyon ve denemeyi boş bir tarayıcıya aynen taşıyor. Eski yedekler de açılıyor. Kurtarma sayfası yeni alanları da kapsıyor.
- **Sınır:** bulut eşitlemesi yoktur. Tarayıcı verisi silinirse kayıt da silinir; tek çare indirilmiş yedektir.

## 13. İçerik güncelleme

Paket önce şema, yinelenme, cevap anahtarı ve sürüm denetiminden geçer, sonra kalıcı kurulur; geri alınabilir. Tek hatalı soru paketin tamamını reddettirir. `content.yml` aynı denetimi PR'da, deploy'dan önce ve (main'e girince) haftada bir yapar. Otomatik denetim **dilsel doğruluğu kanıtlamaz**; anlam denetimi insana kalır. Yeni soru için dışarıda çalışan bir yapay zekâ servisi gerekir; kurulmadı.

## 14. Dinamik soru anlam denetimi

Eski motorun ortak anahtarlı 40 kökünden 19'u hatalı (`docs/DYNAMIC_VARIANT_AUDIT.md`). Motor **kapalı**, ürettiği sorular seçilemez ve kanıt sayılmaz. Yeni soruların her biri kendi şık, anahtar, açıklama ve çevirisini taşır.

## 15. Test matrisi

Kod sürümü `800aabf` (sonraki commit yalnız bu raporu günceller). GitHub Actions: aynı kodda iki çalıştırmanın ikisi de 159/159 geçti (Chromium 155, Firefox 2, WebKit 2). Açık FAIL yok.

Daha önceki bir sürümde (`6028b77`) C-ERR-01 bir çalıştırmada düştü. Neden gerçek bir hataydı: aynı kavramdan başka sorusu olmayan yanlışların telafisi hiç kapanamıyordu. Artık kelime CORE-1000 tekrarına girer, diğerleri aynı modül veya türden soruyla kapanır (C-ERR-03).

| Gereksinim | Test | Sonuç |
|---|---|---|
| Release A testleri | `release-a.spec.js` | PASS |
| Release B P0 (atomiklik, migration, kurtarma, çok sekme, paket geri alma) | `release-b.spec.js` | PASS |
| 1.000 benzersiz birim, yinelenme, kelime ailesi | C-LEX-01, 02 | PASS |
| Maruz kalma ustalık değildir | C-MAS-03, 04, 05 | PASS |
| Gecikmeli hatırlama, SOLID koşulları | C-MAS-01, 02 | PASS |
| Güvenin çift sayılmaması | C-ATM-01, B-REV-03 | PASS |
| Yanlış cevap telafisi | C-ERR-01, 02, 03 | PASS |
| Aynı soruyu tekrarlamama | `release-a.spec.js` | PASS |
| Her sorunun kendi anahtarı; dinamik motor kapalı | C-BANK-02, 04 | PASS (yapısal; dil denetimi değil) |
| 11 tür erişilebilir | C-BANK-04 | PASS |
| Günlük plan, birikmiş tekrar | C-PLAN-01…08 | PASS |
| Sınav tarihi geçişi | C-DATE-01 | PASS |
| Deneme puanı, 80 soru, süre, reload | C-EXAM-01…04 | PASS |
| Tam yedek, kurtarma sayfası | C-BAK-01, C-RB-01, B-BACK | PASS |
| Hatalı içerik paketinin reddi | C-FEED-01, B-CON-02 | PASS |
| Çevrimdışı açılış | C-OFF-01, 02 | PASS (Chromium) |
| Mobil yerleşim (360 px) | C-UI-01 | PASS (Chromium) |
| Firefox ve WebKit | `smoke.spec.js` | PASS (yalnız kısa testler) |
| Gerçek iPhone Safari, gerçek Android | — | **NOT RUN** |
| Miraç'ın tarayıcısındaki gerçek kayıtla migration | — | **NOT RUN** |
| Bağımsız dil denetimi | — | **NOT RUN** |
| Production'da kontrol | — | **NOT RUN** (birleştirilmedi) |

## 16. Bilinen eksikler

1. Sorular ve kelimeler bağımsız bir dilci tarafından denetlenmedi. ChatGPT denetiminde rastgele örnekleme öneriyorum.
2. AWL (Coxhead) üyeliği doğrulanmadı; resmî sayfa otomatik indirmeye kapalı. NAWL karşılaştırması yapıldı.
3. Sınava 21 gün var. SOLID en az 7 gün istediği için 1.000 kelimenin tamamı sınavdan önce Sağlam **olamaz**. Sistem kalibrasyonla bilinenleri seyrekleştirir.
4. Tahmini puan yalnız bu bankadaki doğru oranıdır; gerçek YDS puanıyla karşılaştırılmadı.
5. Okuma sorusu 90: tekrarsız yaklaşık 4 tam deneme çıkar. Sonrasında parçalar yinelenir.
6. Hata nedeni kuralla tahmin edilir; ekranda elle düzeltilebilir.
7. Gerçek ilerleme kaydı (`golden_progress`) ve uygulamaya gömülü tanı sınavı sonuçları bu dalda kaldırıldı; testler uydurma kayıt kullanır. Eski commit'lerde herkese açık kalmaya devam ederler. Oradan da silmek için geçmişi yeniden yazmak gerekir; bu Miraç'ın onayına bağlı.

### Kabul soruları (§22)

| Soru | Yanıt |
|---|---|
| Kaldığı yerden devam, güncellemede ilerleme korunması | Evet (test edildi; gerçek tarayıcı kaydı hariç) |
| 1.000 birimi gerçekten öğretiyor mu? | Öğretme ve ölçme düzeni 1.000 birimin hepsinde çalışıyor. Öğrenme sonucu ancak kullanımla görülür |
| Öğrenme ve maruz kalma ayrımı | Evet |
| Yanlışları hatırlama ve buna göre öğretim | Evet |
| Farklı bağlamda ölçme | Evet; 8–9 soruluk modüllerde sınırlı |
| Bütün soru türleri, dilbilgisi eksikleri | Evet |
| Hatalı soruların engellenmesi | Bilinenler engelli; bağımsız dil denetimi yapılmadı |
| Günlük planın uyarlanması | Evet |
| Güvenli içerik güncelleme | Evet |
| Başka cihazda tam yedekle devam | Evet |
| Deneme ölçümü | Evet; puan tahmindir |

## 17. Kısa kullanım kılavuzu

1. **Bugün**'de süreni seç (90 dk önerilir) ve başla. Uygulama görevleri tek tek verir.
2. İlk günlerde kalibrasyonu dürüstçe doldur; bildiğin kelimeler seyrekleşir.
3. Her cevaptan sonra **güveni** işaretle. Güven yoksa kelime Sağlam olmaz.
4. Haftada bir tam deneme çöz. Son hafta plan kendiliğinden tekrar ve denemeye döner.
5. Uygulamayı tek sekmede kullan ve haftada bir **Yedek al**.

## 18. ChatGPT denetimi için dosyalar

- Kelime: `docs/CORE1000.md`, `tools/core1000/*.txt`, `lex-engine.js`
- Soru: `docs/QUESTION_BANK.md`, `tools/questions/q-*.txt`, `tools/questions/retired.txt`, `tools/questions/audit.js`
- Öğretmen: `teacher-engine.js`, `grammar-modules.js`
- Kayıt: `index.html`, `docs/STORAGE.md`, `docs/ROLLBACK.md`, `recovery.html`, `sw.js`
- Test: `tests/release-a.spec.js`, `release-b.spec.js`, `release-c.spec.js`, `smoke.spec.js`, `.github/workflows/`
