# Soru kaynak biçimi

`q-*.txt` dosyaları `node tools/questions/build.js` ile `bank-2027.js` olur. Denetimden geçmeyen tek bir soru varsa çıktı yazılmaz.

- `@tür|modül|konu|zorluk`: sonraki soruların başlığı. Türler ve modüller `teacher-engine.js` ile `grammar-modules.js` içindedir; konu harfleri `core1000.js` içindedir.
- `@@cloze|konu|başlık|zorluk` veya `@@reading|…`: parça. Sonraki satır İngilizce metin (`(1)____`), `=` satırı Türkçesi.
- `? kök`, `= Türkçesi`, `+ doğru şık | Türkçesi | açıklama`, `- yanlış şık | Türkçesi | açıklama #tuzak`, `! taktik`.
- Cloze sorusu: `? numara|modül ya da -|cümlenin Türkçesi`.
- Kelime kısaltması: `~ doğru | yanlış; yanlış; yanlış; yanlış`. Anlamlar CORE-1000'den gelir; sözlükte yoksa `word:anlam` yazılır.
- `retired.txt`: gömülü bankanın elle denetiminde ayrılan sorular ve nedenleri.
