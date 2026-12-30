# Hareket Rehberi

3D karakterin spor hareketlerini gösterdiği, her yönden döndürülebilen rehber. İnternet, sunucu ve kütüphane gerekmez.

`dist/index.html` dosyasını çift tıklayarak aç. Kısa bir açılış ekranından sonra her gün bir kez iki şey sorar: bugün nasıl hissediyorsun, ağrın var mı. Rutini bu cevaplara göre yazar. İlk açılışta ayrıca aletli mi aletsiz mi (27 aletsiz, 26 aletli hareket var), hedefin ne ve ne kadar deneyimlisin diye sorar.

- **Açılış ekranı**: küçük resimler hazırlanırken modelin kasları ayaktan başa renklenir. Dokununca beklemeden geçer.
- **Günlük soru**: enerjik, iyi, stresli, yorgun ya da hasta. Seçince model o hâli alır. Ağrıyan yer listeden ya da modele dokunarak seçilir. "Bugün sorma" ile geçilebilir, "Cevabımı değiştir" ile gün içinde değiştirilebilir.
- **Bugün**: önceki günlere, hedefe ve seviyeye bakıp günün rutinini önerir. Isınmayla başlatır, set set yaptırır, esnemeyle bitirir. Her setin tekrarı ve kilosu kaydedilir. "Rutini düzenle" günün listesini değiştirir, "Kendi rutinlerin" kendi listelerini saklar.
- **Modelle birlikte say**: model tekrarları yapar, uygulama yüksek sesle sayar, hedefe gelince dinlenmeye geçer. Sonraki set kendiliğinden başlar.
- **Hareketler**: bütün hareketler, 6 ısınma ve 12 esneme. Arama, kas bölgesi ve favorilerle süzülür. Hareketin sayfasında gelişim grafiği vardır. Sık yapılan bir hataya dokununca model yanlışını gösterir, "Doğru" ve "Yanlış" düğmeleriyle karşılaştırılır.
- **Geçmiş**: haftalık hedef, son 8 hafta, rozetler, son 7 günde çalışan kaslar ve kayıtlı setler. Eski bir antrenman "Bunu bugün yap" ile yeniden açılır.
- **Ayarlar** (sağ üstteki düğme): hedef, seviye, haftada kaç gün, hassas yerler (boyun, omuz, el bileği, bel, diz, ayak bileği), erkek ya da kadın model, ısınma ve esneme, sesli yönlendirme, uyarı sesleri, yedek.

Kayıtlar yalnız bu cihazda, tarayıcının yerel deposunda durur. Tarayıcı verisi silinirse kayıtlar da silinir. Ayarlardaki "Yedeği kopyala" bütün kayıtları bir metin olarak verir. "Yedeği yükle" bu metni eldeki kayıtlara ekler, hiçbir şeyi silmez.

Sesli yönlendirme cihazın kendi Türkçe sesini kullanır. Cihazda Türkçe ses yoksa yerine kısa tonlar çalar.

## Dosyalar

| Dosya | Ne işe yarar |
|---|---|
| `data/exercises.json` | Hareket veritabanı: anlatım, hatalar, çalışan kaslar, animasyon |
| `data/mobility.json` | Isınma ve esneme hareketleri, aynı biçimde |
| `data/mistakes.json` | Sık hataların modeldeki yanlış duruşları |
| `data/moods.json` | Günlük soruda modelin aldığı duruşlar: enerjik, iyi, stresli, yorgun, hasta |
| `data/muscles.json` | Kasların ve bölgelerin Türkçe adları |
| `data/body-m.json`, `data/body-f.json` | Erkek ve kadın 3D vücut (araçla üretilir, elle düzenlenmez) |
| `src/mesh.js` | Sıkıştırılmış vücut verisini açar |
| `src/pose.js` | Animasyon verisini iskelet duruşuna çevirir |
| `src/viewer.js` | 3D görüntüleyici, menüden bağımsızdır |
| `src/routine.js` | Rutini, set ve tekrarı seçen, gelişimi hesaplayan kurallar. Ekrandan bağımsızdır |
| `src/sound.js` | Uyarı tonları ve sesli yönlendirme |
| `src/app.js`, `src/style.css`, `src/index.html` | Menü ve ekranlar |
| `build.ps1` | Hepsini `dist/index.html` içinde birleştirir |

`data` veya `src` içinde bir şey değiştirince:

```powershell
.\build.ps1
```

Vücudun şekli `tools/BodyGen.cs` içindedir. Onu değiştirince önce şunu çalıştır, sonra `build.ps1`:

```powershell
.\tools\build-body.ps1
```

## Rutin nasıl seçiliyor

- Dün çalışan kaslar en az bir gün dinlendirilir, en uzun süredir boş kalan bölge öne alınır.
- Üç gün üst üste çalışılınca hafif gün ya da dinlenme önerilir. Hafif günün ertesinde normal rutine dönülür.
- Kayıt yoksa ya da yalnız dinlenme varsa tüm vücut önerilir.
- Enerjik günde bir hareket ve birer set eklenir, tempolu hareketler öne çıkar. Yorgun günde ikisi de azalır, dinlenme uzar, "İleri" ve tempolu hareketler çıkmaz. Stresli günde dinlenme uzar, esneme çoğalır.
- Hasta ya da ağrısı güçlü olana antrenman yazılmaz, dinlenme ve gerekirse doktor önerilir. İstenirse rutin yine de açılır.
- Ağrıyan yeri zorlayan hareketler o gün rutine girmez. Eklemler `strains` alanından, kaslar ise 0,5 ve üstü çalışma oranından anlaşılır.
- İki gün üst üste çalışan biri yorgunsa hafif gün önerilir.
- Hedef set, tekrar ve dinlenmeyi, seviye ise bunlara ek olarak hareket sayısını ve zorluğunu değiştirir. Başlangıç seviyesinde "İleri" hareket çıkmaz.
- Favoriler rutine daha sık girer.
- Hassas seçilen bir yeri zorlayan hareketler rutine girmez. Bir bölge için iki uygun hareket kalmazsa o bölge o gün önerilmez.
- Isınma ve esneme, günün kaslarına göre dörder hareket olarak seçilir. Rutine, kas yüküne ve geçmişe sayılmaz.
- Geçen sefer bütün setler tamamlandıysa dambılda 1 kg, barda 2,5 kg, kettlebell'de 4 kg artış önerilir. Artış kendiliğinden yapılmaz.
- Bölgeler `GROUPS`, toparlanma payı `FADE`, hedefler `GOALS`, seviyeler `LEVELS`, günün hissi `FEELS`, ağrıyan yerler `PLACES`, kilo adımı `STEP` içindedir.

## Yeni hareket eklemek

`data/exercises.json` içindeki benzer bir hareketi kopyala, `id` değerini değiştir ve düzenle. Menü, küçük resim ve filtreler kendiliğinden oluşur.

- `equipment`: `none` aletsiz listesine, `dumbbell`, `barbell`, `kettlebell`, `bench` ve `pullup` aletli listesine girer.
- `muscles`: kas ve çalışma oranı (0-1). 0,3 civarı sarı, 0,6 turuncu, 1 kırmızı görünür.
- `dose`: "Formda kal" hedefi ve orta seviye için set ve tekrar. Diğerleri bundan hesaplanır. Örneğin `{ "sets": 3, "reps": 12 }`. Süreli harekette `seconds`, iki taraf ayrı yapılıyorsa `"side": true` yaz.
- `strains`: hareketin zorladığı yerler: `boyun`, `omuz`, `bilek`, `bel`, `diz`, `ayak`. Ağrıyan ya da hassas seçilen yer buradan bulunur.
- `pulse`: tempolu, nabzı yükselten hareketlerde `true` yazılır. Yorgun günde çıkmaz, enerjik günde öne alınır.
- `phases`: ekranda çıkan nefes ve yön yazıları. `t`, hareketin 0-1 arası anıdır.
- `motion.count`: bir döngüde kaç tekrar sayılacağı (yazılmazsa 1). `"side": true` olan harekette sol ve sağ birlikte bir tekrar sayılır.
- `motion.base`: hareket boyunca değişmeyen duruş. `motion.keys`: anahtar anlar.
- Ölçüler metre, açılar derecedir. Y yukarı, Z karakterin önü, X karakterin soludur.

| Alan | Anlamı |
|---|---|
| `pelvis` | Kalçanın yeri (ayakta yaklaşık `[0, 0.915, 0]`) |
| `pitch`, `spine`, `head` | Kalçanın eğimi, omurganın bükülmesi, başın eğimi |
| `foot`, `footPitch`, `footYaw` | Ayak ucunun yeri, topuğun kalkması, ayağın dışa dönmesi |
| `hand`, `elbow`, `knee` | Bileğin yeri, dirseğin ve dizin baktığı yön |
| `fingers`, `palm`, `curl` | Parmak yönü, avuç yönü, parmakların kapanması |
| `armMode: "fk"`, `aim`, `flex` | Kolu hedef yerine açıyla yönetmek için |
| `legMode: "fk"`, `legAim`, `legFlex`, `ankle` | Bacağı hedef yerine açıyla yönetmek için |
| `handSpace` | `chest` veya `head`: el, dünyaya göre değil göğse ya da başa göre durur |
| `twist`, `roll`, `lean`, `shrug` | Gövdenin dönmesi, kalçanın yana yatması, belden yana eğilme, omuzların kalkması |
| `props` | `mat`, `mat-side`, `dumbbells`, `dumbbell-one`, `barbell`, `kettlebell`, `bench`, `bench-back`, `bench-front`, `pullup-bar` |

`bench-back` sehpayı enine arkaya, `bench-front` öne koyar. Uzaklığını `motion.bench` söyler (`base` içinde değil, `motion` içinde).

Sol taraf yazılır, sağ taraf aynalanır. Sağı ayrı yazmak için sonuna `R` ekle (`footR`). Yalnız sol taraf oynayacaksa sağın sabit değerini `base` içine yaz.

Isınma ve esneme hareketleri `data/mobility.json` içindedir. Farkları: `"kind": "isinma"` ya da `"esneme"` yazılır, `dose` saniyedir, `motion.swap` kaç döngüde bir taraf değişeceğini söyler.

Bir hatayı modelde göstermek için `data/mistakes.json` içine hareketin `id` değeriyle bir liste yaz. Sırası `mistakes` listesiyle aynıdır, gösterilmeyecek olan `null` olur. `deep` en zorlu ana, `all` bütün anlara, `at` numarası verilen anlara, `base` sabit duruşa uygulanır. `duration` hızı, `yaw` bakış açısını değiştirir.

Kontrol için `tools/check.js` içeriğini tarayıcı konsoluna yapıştır. Her hareketi ve her yanlış duruşu iki modelle de dener. `reach` 0,015'in altında, `lowest` da -0,01'in üstünde olmalı. Yanlış duruşlarda 0,035'e, burpee'de ellerin yere indiği anda 0,06'ya kadar çıkabilir. `maxStep` hızlı ya da ayağın yerden kalktığı hareketlerde büyür.

## Uygulamaya bağlamak

`dist/index.html` dosyasını uygulamanın içine koy ve bir WebView'de aç.

- `index.html#squat` doğrudan hareketi açar.
- `index.html#bugun`, `#hareketler` ve `#gecmis` menü ekranlarını açar.
- `index.html#aletsiz` ve `index.html#aletli` soruyu atlayıp listeyi açar.
- `index.html#isinma` ve `index.html#esneme` ısınma ve esneme listesini açar.
- `index.html?splash=0` açılış ekranını atlar. Uygulamanın kendi açılış ekranı varsa bunu kullan.
- `index.html?embed=1#squat` yalnız 3D sahneyi ve oynatma düğmelerini gösterir. Menüyü kendi uygulaman çizer.
- `index.html?embed=1&controls=0#squat` yalnız 3D sahneyi gösterir.
- Adrese `body=f` eklenirse kadın model gelir: `index.html?embed=1&body=f#squat`.

React Native örneği (`react-native-webview`):

```jsx
<WebView
  ref={web}
  source={{ uri: htmlUri + '?embed=1#squat' }}
  onMessage={e => console.log(JSON.parse(e.nativeEvent.data))}
/>

// Komut göndermek
web.current.injectJavaScript(`HareketRehberi.command('open', { id: 'deadlift' }); true;`);
```

Flutter'da `HareketHost` adlı bir JavaScript kanalı ekle ve aynı komutu `runJavaScript` ile çalıştır.

| Komut | Veri |
|---|---|
| `open` | `{ id: "squat" }` |
| `home`, `play`, `pause` | yok (`home` Bugün ekranına döner) |
| `history` | `{ value: [{ date: "2026-12-28", group: "bacak", mode: "aletli", ex: ["barbell-squat"], sets: { "barbell-squat": [[8, 40], [8, 40]] } }] }` geçmişi bununla değiştirir. Her set `[tekrar ya da saniye, kg]` biçimindedir, `sets` yazılmayabilir. Kişinin kendi rutini `group: "serbest"` ve `title` ile gelir |
| `profile` | `{ value: { goal: "kas", level: "orta", days: 4, body: "f" } }`. Hedefler `form`, `kas`, `kondisyon`; seviyeler `yeni`, `orta`, `ileri`; gün 2-6; model `m` ya da `f`; hassas yerler `sore: ["diz"]`. Gönderilince hedef ve seviye sorulmaz |
| `check` | `{ value: { feel: "yorgun", places: ["diz"], strong: false } }` günlük cevabı verir, soru sorulmaz. His: `enerjik`, `iyi`, `stresli`, `yorgun`, `hasta`. Yerler: `boyun`, `omuz`, `gogus`, `sirt`, `kol`, `bilek`, `bel`, `karin`, `kalca`, `bacak`, `diz`, `ayak`. `strong` güçlü ağrı demektir |
| `equipment` | `{ value: "aletsiz" }` veya `{ value: "aletli" }` |
| `seek` | `{ value: 0.5 }` |
| `speed` | `{ value: 0.5 }` |
| `view` | `{ value: "front" }` (`side`, `back`, `top`) |
| `rotate` | `{ value: true }` |

Uygulamaya gelen olaylar: `ready`, `open`, `phase`, `muscle`, `home`, `workout`, `profile`, `check`. Antrenman bitince gelen `workout` olayındaki `entry` kaydını kendi veritabanında sakla, açılışta `history` komutuyla geri gönder. Ayarlar değişince gelen `profile` için de aynısını yap.

Bir web sayfasında `iframe` kullanıyorsan aynı komutlar `postMessage({ target: 'hareket-rehberi', command: 'open', id: 'squat' }, '*')` ile gönderilir.

React Native ve Flutter bağlantısı henüz gerçek bir uygulamada denenmedi. Komutlar tarayıcıda denendi.
