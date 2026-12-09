# Yol haritası: geliştirme → kapalı beta → açılış

Bu belge üç şeyi toplar:
- projenin şu an elinde ne olduğu,
- benzer işlerden ve araştırmadan çıkan dersler,
- sıradaki işlerin öneri listesi ve karar bekleyen sorular.

Sıra şöyle:
1. Şimdi: geliştirme. Dünyayı büyütüyoruz.
2. Sonra: kapalı beta. Arkadaşlar eklenir, her şey denenir.
3. En son: açılış. Videolar yayımlanır, site herkese açılır.

---

## 1. Şu an elimizde ne var?

**Dünya**
- 3D harita, piksel görünüm ve günün saatine göre ışık.
- Yalnızca Kutada açık; diğer adalar "?" ile kapalı.
- Kar ve bulut gölgeleri var.

**Kahramanlar**
- Üç kahraman var: Kaya (@mhellingtr), Tunce (@egetunce) ve Alev Hatun (@bintas).
- İstanbul saatine bağlı bir günleri var:
  - odun keserler, toplarlar, avlanırlar,
  - talim ederler,
  - ateş başında otururlar, gece uyurlar.
- Yetenekleri talim meydanında kuklalar üzerinde gösterilir.

**Takipçiler**
- Yorumla obaya katılım:
  - YouTube'dan otomatik çekiliyor, diğer platformlardan dosyayla alınıyor.
  - "ad: …" yazan kahraman adını kendisi seçiyor.
- Nadirlik kademeleri, rozetler ve yerlere ad koyma oylaması var.
- Kendini arama ve paylaşım kartı var.

**İçerik**
- Reel Stüdyosu: günlük bölüm şablonu var, 3D yetenek sahneleriyle birlikte.
- Video planı yazılı: `docs/video-plani.md`.

**Uykudakiler**
- Akın Günü (boss savaşı) kodu duruyor ama sitede kapalı.
- Hikâye kadrosu (Dede Toygar ve diğerleri) kodda bekliyor.

**Eksik ya da sorunlu**
- Cloudflare son push'u yayına almadı; derleme kaydına bakılmalı.
- Sitede ölçüm (kaç kişi geldi, ne kadar kaldı) yok.
- Hata bildirimi yok.
- Kişisel veri metni ve "haritadan çıkmak istiyorum" yolu yok.

---

## 2. Araştırmadan çıkanlar

**Topluluk oyunları**
- İzleyicinin oyunu etkilediği yapımlara "seyirci katılımlı oyun" deniyor. Araştırmalar, izleyicinin etkisinin görünür ve
  anlamlı olmasının önemini vurguluyor ([Seering ve ark. 2017](https://josephseering.github.io/papers/Seering_etal_2017_Audience_Participation_Games.pdf)).
- Ayrıca izleyiciye geri bildirim gecikmeden gitmeli ([Glickman ve ark. 2018](https://josephseering.github.io/papers/Glickman_etal_2018_Design_Challenges.pdf)).
  Bizdeki karşılığı: yorum yapan, adının haritada çıktığını görmeli.
- [Dungeon Pet](https://devpost.com/software/dungeon-pet) adlı Reddit oyunu sınırsız oyu denemiş: merak kaybolmuş.
  Kişi başı günde bir oya geçmişler, amaçları da insanları her gün "topluluk ne yaptı" diye geri getirmek. Bizim
  "günün kararı" yapımızla aynı fikir.
- Okurların hikâyeye ortak karar verdiği eski bir örnek: [The Archer's Flight](https://grandtextauto.soe.ucsc.edu/2005/07/22/city-of-if/).
  Her bölüm bir karar noktasıyla bitiyormuş. Bizdeki "düğüm" kartı bunun karşılığı.

**Kısa video**
- Kaynakların ortak noktası şöyle ([CapCut rehberi](https://www.capcut.com/create/short-form-video-hooks-first-3-second-patterns)):
  - ilk 3 saniyede izleme sebebi verilmeli,
  - 3–5. saniyede vaat gelmeli, sonunda kısa bir çağrı olmalı,
  - videoya altyazı gömülmeli.
- Bir kaynak, izlenmelerin çoğunun ses kapalı başladığını söylüyor
  ([Hook Engineering](https://dev.to/bulkdl/hook-engineering-the-science-of-the-first-3-seconds-in-short-form-video-2026-2jp9)).
- Bu kaynaklar daha çok pazarlama yazısı; rakamlar kesin değil, yön verici. Reel Stüdyosu zaten kelime kelime altyazı
  basıyor.
- TikTok bir videoyu önce az kişiye gösterir. Yorum ve beğeni oranı, tekrar izlenme ve izlenen saniye yüksekse daha
  geniş kitleye açar ([Game Developer](https://www.gamedeveloper.com/game-platforms/from-400-to-20-000-wishlists-with-1-video-how-tiktok-can-make-your-game-go-viral)).
  "Yorum yaz, katıl" kuralımız bu yüzden doğrudan erişimi de büyütür.

**Kapalı beta**
- Önce hedef belirlenir: ne öğrenmek istiyoruz?
- Geri bildirimde sayısal sorular ile açık sorular birlikte sorulur.
- Hatalar sürüm numarasıyla birlikte kaydedilir.
- Katılanlara geri dönüş yapılır, yoksa ilgi söner.
- Başarı katılımcı sayısıyla değil, gelen geri bildirimin kalitesiyle ölçülür.

Kaynaklar: [Wayline](https://www.wayline.io/blog/best-practices-game-beta-tests-quality-polish),
[Bugnet](https://bugnet.io/blog/how-to-run-a-closed-beta-for-your-game),
[firstlook](https://firstlook.gg/blog/how-to-playtest-your-game).

**Ölçüm**
- Cloudflare Web Analytics ücretsiz ve çerezsiz; site zaten Cloudflare'de.
- Eleştirisi: verisi kısa süre tutuluyor ve örneklemli ([Plausible karşılaştırması](https://ingest.plausible.io/vs-cloudflare-web-analytics)).
- Plausible daha sağlam ama ücretli ya da kendin barındırırsın.
- Beta için Cloudflare yeter. Açılışta, gerekirse kendi küçük sayaçlarımızı ekleriz: "kendini buldu", "kartını paylaştı".

**Kişisel veri (KVKK)**
- Açık rıza "belirli konuya ilişkin, bilgilendirmeye dayanan, özgür iradeyle verilen" rızadır
  ([KVKK Kurul kararı](https://www.kvkk.gov.tr/Icerik/7143/2021-989)).
- Kurul, kişinin adının izinsiz kamuya açık paylaşıldığı bir olayda verinin imhasına karar vermiş
  ([2022/386](https://www.kvkk.gov.tr/Icerik/7562/2022-386)).
- Bizdeki karşılığı:
  - yorumla katılan kişi rızasını yorumuyla veriyor; bunu yazılı kurala bağlamalıyız (aydınlatma metni);
  - "haritadan çık" talebi kolay olmalı;
  - içe aktarılan takipçi listesinde, yorum yapmamış kişiler için ayrıca düşünmeliyiz.
- Bu bir hukuk görüşü değil. Açılıştan önce bir uzmana göstermek iyi olur.

---

## 3. Öneri listesi

Etki: kullanıcıya ve videoya katkısı. Emek: kabaca iş günü.

### A. Kapalı betadan önce yapılması gerekenler

| İş | Ne kazandırır | Emek |
|---|---|---|
| **Yayın hattını onar** | Cloudflare derlemesi neden durdu bulunur; her push yine kendiliğinden yayına çıkar | 0,5 |
| **Ölçüm ve hata kaydı** | Cloudflare Web Analytics; sayfadaki hatalar küçük bir uç noktaya düşer (kimin olduğu yazılmaz) | 1 |
| **Gizlilik ve çıkış yolu** | Aydınlatma metni sayfası, "haritadan çık" isteği (panelde tek tıkla siler), "ad:" adlarında küfür süzgeci | 1–1,5 |
| **Telefon turu** | iPhone 13 videosuna göre açılış hızı, dokunma, yazı boyları ve çekmece düzeltilir | 1–2 |

### B. Kapalı beta paketi

Karar: ayrı bir paket yok. Site aynı kalır; bağlantı sosyal medya yerine yalnızca seçilen arkadaşlara gönderilir.

Şimdilik rafta duran fikirler (açılışta yeniden bakılır):
- kurucu rozeti,
- beta bandı,
- dikey hikâye kartı,
- kişisel `?k=` bağlantısı.

### C. Dünyayı büyütmek (videolara malzeme)

| İş | Ne kazandırır | Emek |
|---|---|---|
| **Günün olayı** | Her gün tohumla seçilen küçük bir olay: kuzey ışıkları, gezgin tüccar, kurt sürüsü izi, buzdan sandık, göçmen kuşlar. Haritada görünür, Dede anlatır. Her güne bir video sahnesi ve her gün geri gelmek için bir sebep | 2–3 |
| **Oba büyümesi** | Takipçi sayısı eşikleri yeni yapılar açar: ikinci ocak, demirci, gözcü kulesi, köprü. Topluluk büyüdükçe köy de görünür biçimde büyür | 2–3 |
| **Ada açılışı** | "?" adalardan biri bir eşikte açılır; sis dağılır, köprü kurulur, kısa bir sinematik oynar. Bölüm finali gibi | 2 |
| **Yoldaşların günlük hayatı** | Takipçiler obanın etrafında küçük işler yapar: odun taşır, nöbet tutar, ateşe toplanır. "Meslek" sistemi değil, yalnızca görüntü; harita kalabalık ve canlı görünür | 2 |
| **Ayaz düşmanı** | Tekrar eden bir kötü (Ayaz Beyi) ve onun buz yaratıkları. Akın Günü kodu uyanır; kahramanlar talimde gösterdikleri yeteneklerle savaşır. Video planındaki "düşman" ayağı | 4–6 |
| **Ses ve müzik** | Gece-gündüz ortam sesi, yetenek sesleri. Videoda da işe yarar | 1–2 |

### D. Açılıştan sonra (topluluk varken anlamlı)

- **Yorum otomasyonu:** Instagram ve TikTok yorumlarını içe almak. Bugün YouTube otomatik, diğerleri dosyayla geliyor.
- **Odun ve kaynak sayacı:** Beğeni ve yorumlar obanın kaynaklarını doldurur, kaynaklar yapı açar. Daha önce "şimdi
  değil" demiştin; açılıştan sonra konuşalım.
- **Takipçi sınıf ve kıyafet seçimi:** Yorumdaki komutlarla, "ad:" gibi.
- **Haftalık özet:** O haftanın en çok yorum yapanları, yeni gelenler, açılan yerler.

---

## 4. Kapalı beta nasıl yürür?

1. **Hedefler.** Dört şeyi öğrenmek istiyoruz:
   - insanlar kendini buluyor mu,
   - telefonda akıcı mı,
   - ilk 30 saniyede ne anlaşılıyor,
   - ertesi gün geri geliyorlar mı.
2. **Kişiler.** 10–25 arkadaş. Çoğu telefonda, iki üçü bilgisayarda.
3. **Ekleme.** Yönetim panelinden takipçi olarak eklenirler. Sitenin bağlantısı onlara elden gönderilir.
4. **Süre.** 1–2 hafta. Ortada bir kez küçük bir güncelleme yayımlanır; "dediğiniz şu düzeldi" diye haber verilir.
5. **Geri bildirim yüz yüze alınır.** Konuşurken sorulacaklar:
   - Kendini buldun mu? Ne kadar sürdü?
   - Telefonda takılan bir şey oldu mu?
   - En çok ne hoşuna gitti?
   - Neyi anlamadın?
   - Arkadaşına gösterir miydin?
   Mümkünse telefonu elindeyken izlenir: ilk nereye dokunuyor, nerede duraksıyor.
6. **Ölçülecekler.**
   - ziyaret sayısı,
   - ortalama kalış süresi,
   - telefon / bilgisayar oranı,
   - hata sayısı,
   - ertesi gün dönenler.
7. **Bitirince.** Gelenler toparlanır, en önemli üç düzeltme yapılır. Sonra video sırası başlar
   (`docs/yayina-giris.md`).

---

## 5. Açılış (videolar)

- Hazırlık:
  - Reel Stüdyosu ile ilk 7 bölüm önceden hazırlanır, elde stok olsun.
  - Her bölüm ilk 2 saniyede olayla açılır, altyazı gömülü gelir.
  - Sonda tek kural söylenir: "yorum yaz, yarın haritadasın".
- Aynı video TikTok, Instagram ve YouTube Shorts'a gider. Yorumlar her platformdan toplanır; YouTube otomatik,
  diğerleri dosyayla.
- İlk hafta her gün bir bölüm yayımlanır.
- Ölçülecekler:
  - yorum / izlenme oranı,
  - siteye gelen,
  - kendini bulan.
- Profil bağlantısı haritaya gider. Paylaşım kartı ve hikâye kartı takipçinin kendi reklamı olur.

---

## 6. Kararlar (30 Kasım 2026)

**Betadan önce dünyaya girenler (C bölümü)**
- Yoldaşların günlük hayatı
- Oba büyümesi (eşiklerde yeni yapılar, sonra ilk ada açılışı)
- Ses ve müzik

**Diğer kararlar**
- Ayaz düşmanı açılıştan sonra gelir.
- "Günün olayı" şimdilik rafta.
- Beta paketi yok; bağlantı yalnızca seçilen arkadaşlara gider.
- Geri bildirim yüz yüze alınır, form yok.

**Önerilen sıra**
1. **Yayın hattını onar.** Arkadaşlara bağlantı gitmeden önce site güncel olmalı.
2. **Yoldaşların günlük hayatı.** Betadaki arkadaşlar kendini bulunca bir işin başında görür; en çok bu sevindirir.
3. **Oba büyümesi.** Arkadaşlar eklendikçe ilk eşikler aşılır; köy gözlerinin önünde büyür.
4. **Ses ve müzik.**
5. **Betadan hemen önce:**
   - ölçüm ve hata kaydı,
   - gizlilik metni ve "haritadan çık" yolu,
   - telefon turu.

**Açık soru:** Beta kaç kişi olacak, hangi tarihte başlayacak?

## 7. Yapılanlar

**Yoldaşların günlük hayatı (30 Kasım 2026)**
- Haritaya eklenen her takipçi Kutada'daki yoldaş kampında yaşar: gece yatağında uyur, sabah işine gider, öğlen
  ateş başında yer, akşam sohbet eder.
- İş sınıftan ve nadirlikten gelir; nadirlik yükseldikçe iş büyür. Örnek: Sıradan Kalkaneri odun taşır, Efsanevi
  Kalkaneri talim gösterisi yapar.
- Nitelikler işe yansır. Yönetim panelinden takipçinin nitelikleri elle verilebilir.

**Av sahneleri**
- mhellingtr her gün tarihine göre geyik, tavşan ya da kuş avlar; her türün kendi kurgusu var.
- Nadir Okyeliler sabah tavşan tuzağı kurar, öğleden sonra kontrol eder.

**Av vakti (her gün 15:30–16:50)**
- Bütün okçu yoldaşlar (Okyeliler) av borusuyla çayırın kampa bakan kıyısında toplanır, sonra çayırın çevresine
  dağılıp pusuda bekler.
- Her hayvana bir bölük çıkar. Bölüğün başında nadirliğe göre bir avcı olur: efsanevi geyik, destansı kuş, nadir ve
  sıradan tavşan avlar. Yanında en çok iki yoldaş bulunur; birlikte sinsi yürür, birlikte diz çöker, birlikte atar.
- Sürünün boynuzlu başı ve mhellingtr'nin avı dışında çayırdaki bütün hayvanlar avlanır. Avlar av vaktine yayılır:
  her birkaç dakikada bir bölük avdadır.
- Avlanan geyik ve tavşanların yerine 18:40'tan sonra yenileri ormandan çayıra gelir. Kuşlar ertesi sabah sürüyle
  döner.
- Bölüklere sığmayan okçular baştan sona çayırın çevresinde bekler.

**Okçunun yayı**
- Yay elde kılıç gibi sallanmaz. Okçu yürürken, çalışırken ve otururken yay sırtında çapraz asılı durur; yalnızca
  avda, pusuda ve nişanda eldedir.
- Nişan gerçek okçu duruşunda kurulur: yay kolu hedefe uzanır, yay dik durur, gövde yan döner. Ok sadaktan alınıp
  yaya yerleşir, kiriş çenenin altına çekilirken iki ucundan V çizerek gerilir.
- mhellingtr ve okçu yoldaşlar aynı şekilde tutar.

**Sesler ve şerit**
- Av ve kamp sesleri eklendi. Av vakti av borusuyla başlar.
- "Şu an" şeridi (kimin ne yaptığını yazan yazılar) telefon kaydından sonra kaldırıldı: ekranı kalabalıklaştırıyordu.

**Telefon ekranı (30 Kasım 2026, ilk telefon kaydından sonra)**
- Kayıtta telefon saniyede 50–60 kare çiziyordu; sorun hız değil, kalabalıktı.
- Üst arayüz tek sıra: arama, filtre ve Dünya/Harita düğmeleri yan yana, yalnızca simge. Sınıf sayaçları yalnızca
  geniş ekranda.
- Sağda yalnızca ses ve pusula kalır; yakınlaştırma ve döndürme iki parmakla yapılır.
- Altta tek sıra: lejant simgesi, Oba · Kapı · Kutada ve kısa saat.
- Dünyadaki yer adlarının alt satırları ("adını sen koy", "yeni yoldaşlar buradan gelir", "3 kahraman") telefonda
  gizli; adlar kalır.

**Oba büyümesi (30 Kasım 2026)**
- Haritadaki takipçi sayısı eşikleri geçtikçe Kutada'da yeni yapılar kurulur. Kadro ve kahramanlar sayılmaz.

  | Takipçi | Yapı | Yoldaşlara getirdiği iş |
  |---|---|---|
  | 5 | Gözcü kulesi | destansı Kalkaneri merdivenden çıkıp tepede nöbet tutar |
  | 10 | Demirci ocağı | iki nadir Kalkaneri öğleden sonra örste demir döver, körük basar |
  | 15 | İkinci ocak | kampın yarısı ikinci ateşin çevresinde yatar ve akşamı orada geçirir |
  | 25 | Keçe çadırlar | herkes gece çadırında uyur |
  | 35 | Kadim Kemer onarımı | dört sıradan Kalkaneri köprü başında kalas taşır ve çakar; köprü her yeni takipçiyle uzar |
  | 50 | Pusluada hazır | yönetim panelinde "Pusluada'yı aç" düğmesi belirir |

- Sıradaki yapının yeri kazıklı bir arsa olarak görünür, yakından adı yazar.
- Yeni açılan yapı ilk 24 saat "yapımda" görünür: iskele, kalas yığını ve çekiç sallayan kurucular. Açılış anını
  takipçi listesi kaydedilirken panel `world.json`'a yazar.
- Pusluada panelden açılınca her ziyaretçi açılış sinemasını bir kez izler (14 gün boyunca): Kadim Kemer'in son
  taşı oturur, kara bulutlar ve karartı dağılır, Dede Toygar'ın kartı gelir.
- Yeni sesler: örs ve çekiç. "Obaya katıl" sayfasında obanın kaç yoldaş olduğu ve sıradaki yapı yazar.

**Geliştirmede deneme:** `?yoldas=25` adrese eklenince haritaya geçici deneme yoldaşları gelir (gerçek veriye
dokunmaz). `?av=geyik` günün avını seçer. `?buyume=30` obayı 30 takipçili sayar, `?buyume=30,simdi` son yapıyı az
önce açılmış (yapımda) gösterir. `?acilis=pusluada` Pusluada'yı açılmış sayıp açılış sinemasını oynatır.
