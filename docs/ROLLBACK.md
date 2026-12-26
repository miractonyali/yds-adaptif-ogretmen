# Release B'den geri dönüş

Release B veritabanını v2'ye yükseltir. **`git revert` ile Release A'ya dönmeyin:** eski kod v2 veritabanını açamaz. `DB_VERSION` ve store adlarını değiştirerek Release A'yı v2 üzerinde yazdırmak da yasaktır; revision kontrolünü ve state + reviews bütünlüğünü atlar.

Geri dönüş, `recovery.html` sayfasını ana sayfa yapmaktır. Sayfa salt okunurdur; `index.html` ile ortak kodu yoktur, veritabanına ve localStorage'a yazmaz. Kayıtları gösterir, tam yedek ve ham döküm indirir.

1. Yeni bir branch'te `cp recovery.html index.html`.
2. PR aç, deploy et. Kullanıcı verisi olduğu gibi kalır.
3. Hata düzeltilince normal `index.html`'i daha yeni bir `APP_VERSION` ile yayınla. Uygulama aynı v2 veritabanıyla devam eder; veritabanı sürümü hiçbir zaman düşürülmez.

`recovery.html` her sürümle birlikte yayınlanır; uygulama açılmıyorsa doğrudan `/recovery.html` adresinden de kullanılabilir.
