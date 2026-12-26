# YDS 19 Aralık – Adaptif Öğretmen (Ücretsiz PWA)

Bu paket Replit kullanmaz. Statik HTML/CSS/JS + IndexedDB ile çalışır.

## En sağlam ücretsiz kullanım: GitHub Pages

1. GitHub'da yeni bir **public** repository oluşturun (ör. `yds-ogretmen`).
2. Bu ZIP içindeki dosyaların tamamını repository köküne yükleyin.
3. Repository > **Settings > Pages**.
4. Source olarak **Deploy from a branch**, branch olarak `main`, klasör olarak `/ (root)` seçin.
5. GitHub'ın verdiği `https://...github.io/.../` adresini açın.
6. Telefonda veya masaüstünde tarayıcı menüsünden uygulamayı ana ekrana / uygulamalar arasına ekleyebilirsiniz.

Bu sabit URL'de:
- ilerleme IndexedDB'de kalır,
- aynı cihaz/tarayıcıda kapatıp açınca kaldığınız ders/soru/açıklama aşamasından devam eder,
- `content-feed.json` güncellendiğinde açılışta yeni içeriği birleştirebilir.

## Neden önceki ChatGPT HTML önizlemesinden daha sağlam?

ChatGPT sandbox önizleme URL'leri izole/geçici origin kullanabilir. GitHub Pages tek ve sabit origin verdiği için IndexedDB aynı siteye bağlı kalır.

## Yedek

Uygulamada **Yedek al** ile tam yedek (ilerleme, cevap geçmişi, kurulu içerik paketleri) indirin. Başka cihazda veya tarayıcı verisi silindiğinde **Ayarlar > İlerleme yedeği** ile geri yüklenir. Uygulama açılmıyorsa `/recovery.html` kayıtları salt okunur gösterir ve indirir.

Depolama mimarisi: `docs/STORAGE.md`. Sürüm geri alma: `docs/ROLLBACK.md` (**düz `git revert` kullanmayın**).

## Çalışma planı

- Standart gün: **90 dk**
  - 15 dk spaced review
  - 25 dk odak grammar/kelime
  - 35 dk karma YDS
  - 15 dk yanlış + aktif hatırlama
- Çok yoğun/nöbet günü: **45 dk**
- Haftada 1 uzun gün: **150 dk**
- Son 4 gün: yeni içerik minimum, yanlış/tekrar/hız maksimum
- Sınav günü: 10–15 dk hafif warm-up

## Bulut senkronizasyonu

Bu sürüm aynı cihaz/tarayıcıda kalıcıdır. Birden fazla cihaz arasında otomatik senkronizasyon istenirse ileride ücretsiz Supabase katmanı eklenebilir.

## Testler (Release A ve sonrası)

Uygulama derleme gerektirmez; testler gerçek Chromium IndexedDB'si üzerinde Playwright ile çalışır.

```bash
npm ci
npx playwright install chromium firefox webkit
npx playwright test
```

- `tests/fixtures/golden_progress_2026-12-20.json`: migration ve invariant testleri için gerçek ilerleme örneği.
- `.github/workflows/test.yml` push ve PR'da çalışır; `pages.yml` deploy'dan önce aynı testleri çağırır, test geçmezse deploy olmaz.
- `tests/fixtures/synthetic_release_a.json`: gerçek Release A koduyla üretilmiş sentetik kayıt (`tests/tools/make-release-a-fixture.js`).
- `smoke.spec.js` Firefox ve WebKit'te de çalışır.
- IndexedDB adı `yds19-adaptive-db` hiçbir sürümde değiştirilmez; `kv` store'u Release A'nın donmuş kopyasıdır.
