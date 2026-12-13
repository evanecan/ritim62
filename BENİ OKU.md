# Ritim62

YouTube Music için Spotify tarzı masaüstü oynatıcı (Ahenk tasarımı).

## Hemen kullan
`Kurulum\Ritim62-Kurulum-1.0.0.exe` ile kur (masaüstü ve Başlat menüsü kısayolu ekler)
ya da `Kurulum\Ritim62-Tasinabilir-1.0.0.exe` dosyasına çift tıkla, kurulum gerekmez.
Windows "bilinmeyen yayımcı" uyarısı verirse: **Ek bilgi → Yine de çalıştır**.

İlk açılışta **Ayarlar → Giriş yap → Chrome eklentisiyle bağlan** de:
1. Chrome'da `chrome://extensions` aç, sağ üstten **Geliştirici modu**nu aç.
2. **Paketlenmemiş öğe yükle** → Ritim62'nin gösterdiği klasörü seç
   (ya da bu projedeki `Chrome Eklentisi` klasörünü).
3. Chrome'da music.youtube.com'a girişli ol, yapboz simgesinden **Ritim62 Bağlayıcı → Ritim62'ye bağla**.
Kitaplığın, beğenilerin, çalma listelerin ve Premium varsa reklamsız dinleme açılır.
Eklenti yalnızca sen düğmeye bastığında ve yalnızca bu bilgisayardaki Ritim62'ye gönderir.

## Özellikler
- 3D kapak akışı, çalan şarkının renginde değişen arka plan ışığı
- Şarkı / Video geçişi: Şarkı modunda yalnızca ses çalar, kapak görünür; Video modunda klip oynar
- Çalarken parlayan 48 bantlı ekolayzır animasyonu
- Giriş yapılan hesap (ad, e-posta, fotoğraf) yan menüde ve Ayarlar'da görünür
- 10 bantlı ekolayzır (Düz, Bas+, Vokal, Rock, Akustik, Elektronik, Özel), 3D uzamsal ses, ses normalleştirme
- Mini oynatıcı (her zaman üstte aç/kapat, ana pencere açılınca kendiliğinden kapanır; ana pencere küçültülünce sağ altta açılır), sistem tepsisi, pencere kapanınca arka planda çalma
- Medya tuşları ve kısayollar (Ayarlar sayfasında liste var), Windows ile başlatma

## Reklamsız dinleme hakkında
Reklamsız dinleme ve video, YouTube hesabında **YouTube Premium** varsa geçerlidir.
Ritim62 reklam engelleyici içermez.

## Kaynaktan çalıştırma / yeniden derleme
Node.js 22+ gerekir.
```
npm install
npm start          # geliştirme modunda aç
npm run dist       # dist klasörüne taşınabilir exe üretir
cd build && makensis kurulum.nsi   # dist\Ritim62-Kurulum-1.0.0.exe kurulum programını üretir
```

## Dosyalar
- `src/main.js` – ana süreç: pencereler, tepsi, kısayollar, YouTube.js ile veri
- `src/preload-ytm.js` – YouTube Music sayfasındaki köprü: çalma kontrolü, ekolayzır (Web Audio)
- `src/renderer/` – Ahenk arayüzü ve mini oynatıcı

Hazırlayan: CANER62
