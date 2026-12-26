# YDS ve YÖKDİL Adaptif Öğretmen

YDS, e-YDS, YÖKDİL ve genel akademik İngilizce için kalıcı kişisel çalışma uygulaması. Tek bir sınav tarihine bağlı değildir. Statik HTML/JS ve IndexedDB ile çalışır; sunucusu ve hesabı yoktur.

## Ne yapar?

- **Bugün:** 30, 60, 90, 120 veya 180 dakikalık planı her açılışta yeniden kurar; tekrar, yeni öğrenme ve karma soruyu dengeler.
- **Kelimeler:** CORE-1000. Görmek öğrenmek sayılmaz; "Sağlam" için bağımsız doğrular, farklı bağlam, 7 gün gecikmeli hatırlama, yazarak hatırlama ve güven gerekir.
- **Kelime katmanları:** çekirdeğin yanında sağlık, fen, sosyal, genişletilmiş ve kişisel liste.
- **Okuma:** parça, kendi özetin, sorular, ardından cümle çözümlemesi ve çeviri.
- **Soru bankası:** 11 YDS soru türü, 32 dilbilgisi modülü. Güncel sayılar: `docs/QUESTION_BANK.md`.
- **Deneme:** mini, karma, zayıf alan ve seçili sınavın resmî dağılımına göre 80 soru / 180 dakikalık tam deneme. Puan tahmindir, sınav sonucu garantisi değildir.

Uygulamanın içinde yapay zekâ çalışmaz. Uyarlama, cevap geçmişinden hesaplanan kurallarla yapılır; bankada bir konu bittiğinde `local-generator.js` elle yazılmış kalıplardan, her biri kendi anahtarını taşıyan alıştırma türetir.

## Kayıtların

İlerleme yalnız bu tarayıcıda durur; **bulut eşitlemesi yoktur**. Tarayıcı verilerini silersen kayıtlar da silinir. Otomatik günlük ve haftalık yedekler de aynı tarayıcıdadır. Buna karşı ara sıra **Yedek al** ile tam yedek indirebilirsin; başka cihazda **Ayarlar > İlerleme yedeği** ile aynı yerden devam edersin. Uygulama açılmıyorsa `recovery.html` kayıtları salt okunur gösterir ve indirir.

Uygulama bir kez açıldıktan sonra internet olmadan da çalışır (`sw.js` bir sürümü yalnız bütün dosyaları `version.json` özetleriyle eşleşince etkinleştirir).

Depolama: `docs/STORAGE.md`. Sürüm geri alma: `docs/ROLLBACK.md` (**düz `git revert` kullanmayın**).

## İçerik

Kaynaklar `tools/core1000/`, `tools/questions/` ve `tools/packs/` altındaki metin dosyalarıdır; `core1000.js`, `lex-forms.js` ve `bank-2027.js` bunlardan üretilir ve elle değiştirilmez.

```bash
node tools/core1000/build.js        # --check yalnız denetler
node tools/questions/build.js       # --check yalnız denetler
node tools/validate-content.js      # content-feed.json (veya verilen paketler)
node tools/build-packs.js           # content/manifest.json ve paketler; --check yalnız denetler
node tools/build-version.js         # her kod değişikliğinden sonra: betik özetleri ve version.json
```

Yeni içerik: `tools/packs/<paket>/` altında kaynak yazılır, `--sheet` ile anahtarsız kâğıt basılır, çözümler `--answers` ile kaydedilir; anahtarla uyuşmayan tek soru paketi durdurur. Uygulama paketi açılışta kendisi kurar. `.github/workflows/content.yml` bu denetimleri her PR'da, deploy'dan önce ve haftada bir çalıştırır; hata deploy'u durdurur.

## Testler (Release A ve sonrası)

Uygulama derleme gerektirmez; testler gerçek Chromium IndexedDB'si üzerinde Playwright ile çalışır.

```bash
npm ci
npx playwright install chromium firefox webkit
npx playwright test
```

- `tests/fixtures/synthetic_progress_v1.json`: migration ve değişmezlik testleri için uydurma ilerleme kaydı (`node tests/tools/make-synthetic-progress.js` üretir). Repoya gerçek ilerleme kaydı konmaz.
- `.github/workflows/test.yml` push ve PR'da çalışır; `pages.yml` deploy'dan önce aynı testleri çağırır, test geçmezse deploy olmaz.
- `tests/fixtures/synthetic_release_a.json`: gerçek Release A koduyla üretilmiş sentetik kayıt (`tests/tools/make-release-a-fixture.js`).
- `release-a` … `release-d`: aşama testleri. `smoke.spec.js` Firefox ve WebKit'te de çalışır.
- IndexedDB adı `yds19-adaptive-db` hiçbir sürümde değiştirilmez; `kv` store'u Release A'nın donmuş kopyasıdır.
