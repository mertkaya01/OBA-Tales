# Görsel geliştirme rehberi

Haritayı ve karakterleri daha net, daha güzel yapmak için kolaydan zora dört yol var. Hepsini kendin yapabilirsin;
her değişiklikten sonra `npm run dev` açıkken tarayıcı sayfayı kendiliğinden yeniler.

| Seviye | Ne yaparsın | Gereken |
|---|---|---|
| 1 | Hazır ayarların sayısını değiştir (netlik, renk, boyut) | Yalnızca VS Code |
| 2 | Kodla çizilmiş 3D karakter parçalarını değiştir, yenisini ekle | Biraz kod okuma |
| 3 | 2D portreleri ve boss resimlerini değiştir | Birkaç sayı ya da harf ızgarası düzenleme |
| 4 | Kendi 3D modellerini Blender'da yap | Blender kiti (modeller/), yükleyici hazır |

Deneme adresleri: `/?saat=21` (gece), `/?saat=12` (öğle), `/?boss=ayazkurt` (başka boss'un meydanı, yalnızca
geliştirmede), `/?stres` (5000 kişi, performans denemesi).

---

## Seviye 1: hazır ayarlar

Dosyayı aç, sayıyı değiştir, kaydet. Beğenmezsen eski sayıya dön.

| Ne | Dosya | Şu an | Ne olur |
|---|---|---|---|
| **Piksel netliği (site)** | `src/world3d/renderQuality.ts` → `renderLevels` | telefonda dünya pikseli 1 CSS pikseli, masaüstünde 2; yavaş cihazda kendiliğinden bir kademe düşer | **En etkili ayar.** Piksel boyu cihazın gerçek pikseline tam sayıyla oturur (`devicePixelSize`): telefonda, Retina'da ve %125 ölçekli ekranda da her piksel keskin, eşit bir kare. Karşılaştırmak için adrese `?netlik=yuksek`, `orta` ya da `dusuk` ekle |
| Reel Stüdyosu netliği | Stüdyoda "Videonun netliği" (`src/studio/episodeStore.ts` → `QUALITIES`) | Net: dünya 360 × 640 | Çok net 540 × 960, Piksel 180 × 320. Her dünya pikseli videoda tam kare (3 × 3) |
| **Renk basamağı** | `src/world3d/PixelPipeline.tsx` → `levels = 24` | 24 (eskiden 16) | Titreme (dither) gölgede ve koyu tonlarda tam, aydınlık düz yüzeylerde hafif: çimen kumlu görünmez, video temiz sıkışır. Güç: `DITHER` (1). 16: daha "retro" |
| Mürekkep kontur | `src/world3d/PixelPipeline.tsx` → `uInkStrength.value = 0.3 + 0.55 * …` ve `INK_TINT` | 0,3 → 0,85; renk 0,6 | İkinci sayıyı küçült: konturlar incelir. `INK_TINT` 0: sabit mor-siyah mürekkep, 1: nesnenin kendi renginin koyusu (daha yumuşak, renkli kenar) |
| Renk canlılığı | `src/world3d/living/sky.ts` → `saturation` değerleri | 1,12 (gündüz) | 1,25: daha canlı, 1,0: doğal |
| **Renk tonu** | `src/world3d/living/grade.ts` → `colorGradeAt` | gölgeler serin mavi, aydınlıklar hafif sıcak; altın saatte (≈06:30, 18:15) turuncu-mor; gece derin mavi | Tonlar parlaklığı değiştirmez, yalnızca rengi kaydırır. Güçleri `shadowStrength` / `highlightStrength` |
| Temas gölgesi | `src/world3d/PixelPipeline.tsx` → `OCCLUSION_NEAR` / `OCCLUSION_FAR` | 0,22 / 0,08 | Çadırın, ağacın, karakterin dibini koyulaştırır. 0: kapalı; 0,35 üstü kirli görünür |
| Üst kenar ışığı | `src/world3d/PixelPipeline.tsx` → `RIM_NEAR` / `RIM_FAR` | 0,55 / 0,1 | Nesnelerin üst kenarındaki ince ışık (piksel çizim hissi). 0: kapalı |
| Bulut gölgeleri | `src/world3d/PixelPipeline.tsx` → `CLOUD_SHADE` | 0,13 (gündüz; gece söner, karda azalır) | Dünyaya bağlı, rüzgârla kayan lekeler. Boyu ve hızı `pixelPost.ts` → `w.xz / 380.0`, `uTime * vec2(...)` |
| Gece parlaması | `src/world3d/living/grade.ts` → `glow` ve `pixelPost.ts` → `uGlow * 0.11` | gece 1, gündüz 0 | Ateş, Kut Kapısı, çadır ve fener ışıklarının çevresindeki ışıltı. 0,11'i büyütürsen hale büyür |
| **Karakter boyu** | `src/world3d/characters/instanceData.ts` → `CHARACTER_SIZE` | 1,8, herkes aynı boyda (takipçi, kadro, özel kahraman; nadirlik boyla değil aura ve kıyafetle anlaşılır) | 2,0: daha da iri. Büyütürsen `src/world3d/living/raid.ts` → `COLUMN_SPACING` (4,9) ve `ROW_SPACING` (5,8) sayılarını da aynı oranda büyüt, yoksa akın safında karakterler birbirine girer |
| Ağaç boyu | `src/world3d/Nature.tsx` → `TREE_SIZE` | 1,35 | Küçültürsen karakterler öne çıkar |
| **Portre yetenekleri** | `src/game/fx/fxCatalog.ts` → `signatureSkill`, `shieldSize`; efektler `src/game/fx/oba/` | Kalkan 1 → 1,4 | Çekmecedeki portreye dokununca oynar. Kalkaneri'nin kalkanı nadirlik (+0,08) ve rozetle (+0,03) büyür. Kahramanlara özel: egetunce lavanta kalkanı ve Gün Kılıcı, mhellingtr Gök Gürültüsü (kararma + yıldırım; zamanlama `darkness`), Alev Hatun Bin Taş Ocağı. Yeni kahramana yetenek: `signatureSkill` içine bir `case` |
| **Oba çadırları** | `src/content/sites.ts` → `YURT_SIZE`, `MIN_RING`, `YURT_GAP` | 2,5 · 38 · 10 | Çadırlar ateşin çevresinde eşit aralıklı bir halkadır, kapıları ocağa bakar, renkler halka boyunca sırayla döner. `YURT_SIZE` çadır boyu; `MIN_RING` halkanın en küçük yarıçapı (avlu genişliği); `YURT_GAP` iki çadır arasındaki boşluk. Patikalar halkanın dışında biter, obanın zemini halkanın dışına kadar düzlenir. Değiştirince `npm test` çalıştır: her obanın tam halka olduğunu denetler |
| Arazi ayrıntısı | `src/world3d/terrainGeometry.ts` → `MESH_STEP` | 5 | 3: tepeler daha yumuşak ve ayrıntılı (daha çok üçgen) |
| En yakın yakınlaşma | `src/world3d/worldScale.ts` → `MAX_WORLD_ZOOM` | 22 | 30: sokak seviyesine daha çok inilir |
| Kamera eğimi | `src/world3d/worldScale.ts` → `MAX_TILT` | 0,92 radyan | Büyütürsen yakında daha yandan bakar |
| Arazi ve deniz renkleri | `src/game/palette.ts` → `TERRAIN_COLORS` | `grassLow: "#6f9a5a"` vb. | Herhangi bir renk kodu (`#rrggbb`) |
| Sınıf ve nadirlik renkleri | `src/game/palette.ts` → `CLASS_CLOTH`, `RARITY_COLORS` | | Karakterlerin kıyafet renkleri buradan gelir |
| Gece ve gündüz ışığı | `src/world3d/living/sky.ts` → `NIGHT` ve `KEYS` | | Gecenin aydınlığı: `lightIntensity` ve `hemiIntensity` |

Piksel boyu 2, renk basamağı 16 ve karakter boyu 1,8 uygulandı (5000 karakterde kare süresi 1–2 ms).

### Harita ayarları

Dünya 3200 × 2240 birim: ortada Kutada (Kut Kapısı), batıda 5 bölgeli ana ada, doğuda Pusluada ve 8 yabani ada.
Arazi her açılışta `world.json` → `seed` tohumundan arka planda üretilir (aynı tohum hep aynı adaları verir).

| Ne | Dosya | Ne olur |
|---|---|---|
| **Adaların şekli** | `src/content/regions.ts` (bölgeler), `src/content/islands.ts` (yabani adalar) → `polygon` noktaları | Noktaları taşı: ada büyür, küçülür, şekil değiştirir. Kıyı bu çizginin çevresinde kendiliğinden dalgalanır |
| Yeni yabani ada | `src/content/islands.ts` | Yeni bir kayıt ekle (arazi türü: `buzul`, `orman`, `kayalik`, `yuksek_ada`…). Kimliğini `src/types/world.ts` → `PLACE_IDS` ve `src/content/places.ts` listesine de yaz |
| **Farklı bir harita** | `public/data/world.json` → `seed` | Başka bir sayı yaz: aynı adalar ama bambaşka kıyılar, dağlar ve nehirler |
| Koy derinliği, burun boyu | `src/game/terrain.ts` → `COAST_IN` (95), `COAST_OUT` (44) | Büyüt: daha girintili çıkıntılı kıyı. `PROTECT_DEPTH` (55) bölge kenarından içeride kıyının asla giremeyeceği derinlik |
| Nehir sayısı | `src/game/terrain.ts` → `RIVER_MIN_FLOW` | 900. Küçült (600): daha çok, daha uzun nehir. Büyüt (1400): daha az |
| Doğal göller | `src/game/terrain.ts` → `LAKE_DEPTH`, `LAKE_MIN_CELLS` | Küçült: dağlarda daha çok küçük göl |
| Kazılmış göller | `src/content/sites.ts` → `BASINS` | Ayna Göl ve Yeşilsırt gölü. Yeni çukur ekle: orada göl oluşur |
| **Obalar** | `src/content/sites.ts` → `VILLAGES` | 14 oba: yer, çadır sayısı, sancak rengi, at ağılı. Takipçiler kendi bölgelerinin obalarına yerleşir (`npm run data:gen` sonrası) |
| Anıtlar | `src/content/sites.ts` → `MONUMENTS` | Ata Heykeli, Balbal Yolu, Yazıtlı Taşlar, Kartal Anıtı, Dilek Ağacı, gözcü kuleleri, Üçkardeş Feneri, batık gemi, donmuş şelale. Şekilleri `src/world3d/Settlements.tsx` içinde |
| Akın meydanları | `src/content/sites.ts` → `RAID_GROUNDS` | Düz, ağaçsız ve nehirsiz tutulur (`npm test` denetler) |
| **Kut Kapısı** | Konum: `src/content/sites.ts` → `LANDMARKS.kutKapisi`; görünüm: `src/world3d/Portal.tsx` | Girdabın renkleri `VORTEX_FRAGMENT` içindeki `gold`, `ice`, `violet`; varış halkasının sıklığı `PULSE_PERIOD` (5 sn) |
| Yelkenliler | `src/content/sites.ts` → `SEA_ROUTES` | Elips biçimli deniz yolları: merkez, genişlik, tekne sayısı, hız. Yol açık suda kalmalı (`npm test` denetler) |
| Kıyı dalgaları | `src/world3d/shaders/ocean.ts` → `bands` ve `foam` | `shore * 5.0`: dalga sıklığı, `uTime * 0.22`: hızı |
| Çayır otları ve çiçekler | `src/world3d/layout.ts` → `scatterTufts`, `src/world3d/Details.tsx` → `TUFT_ZOOM` | Yoğunluk, çiçek oranı ve renkler; otlar yalnızca yakınlaşınca çizilir |
| Yer adları | `src/content/places.ts` | Ad konmamış yerlerin haritacı adı. Takipçinin koyduğu ad `world.json` → `namedPlaces` içine yazılır |
| Deniz ve harita renkleri | `src/game/palette.ts` → `shoal`, `shelf`, `shelfDeep`, `openSea`, `river`, `lake`, `trail`… | Sığlık şeritleri, nehirler, göller, patikalar |
| 2D harita tarama çizgileri | `src/game/terrainPaint.ts` → "Harita üslubu" bölümü | Yalnızca Leaflet haritasında; 3D dokusu sade kalır |

Değişiklikten sonra `npm test` çalıştır: meydanların, obaların ve yapıların karada ve kuru kaldığını, patikaların her
obaya ulaştığını denetler. Bölge ya da oba konumu değiştiyse `npm run data:gen` ile takipçileri yeniden yerleştir.

---

## Seviye 2: 3D karakter parçaları

Bütün takipçiler `src/world3d/characters/characterKit.ts` dosyasındaki parçalardan kurulur. Her parça basit bir
geometrik şekildir; yaklaşık 60 parça tanımlı, her karakter kendine uyanları taşır.

**Bugün bir karakterde neler var:**
- **Gövde:** çizmeli bacaklar, yakalı kaftan (yaka nadirlik renginde), kemer ve altın toka, etek bandı (destansı ve efsanevide altın), kollar ve eller, atkı.
- **Yüz:** göz, kaş, burun; bıyık, kısa ya da uzun sakal.
- **Saç:** kısa, uzun, topuz; perçem ya da omuzlara inen örgüler.
- **Başlık:** tolga (miğfer; destansı ve efsanevide tüylü), ak börk, kürk kalpak, keçe külah; efsanevide başlık yoksa altın taç.
- **Kalkaneri:** yarı öne dönük yuvarlak kalkan (kabara ve çember), balta ya da kılıç, kürk yaka, omuzluk.
- **Okyeli:** tüylü başlık, gözlük, fildişi yay ve kiriş, sırtta okluk ve oklar.
- **Ocakcan:** sırt davulu, elde fener, bazılarında kopuz, yumuşak pelerin.
- **Nadirlik:** destansı ve efsanevide uzun pelerin ve madalyon; efsanevide pelerinde parlayan runlar.
- **Kadro:** Baturay tüylü tolgalı ve kılıçlı; Dede Toygar uzun sakallı ve parlayan taşlı asalı.

**Kim neyi takar:** `kitChoice` takipçinin kimliğinden başlık, sakal, perçem, örgü, silah ve kopuz seçer. Aynı takipçi hep
aynı görünür, iki takipçi neredeyse hiç aynı olmaz. Oranları değiştirmek için `kitChoice` içindeki sayılara bak
(ör. Kalkaneride `hatRoll < 3 ? "tolga"`: onda üçü tolgalı). Kadronun görünüşü `CAST_KIT` içinde.

**Hareket:** `legs: true` parçalar yürürken kalçadan, `arms: true` parçalar (kollar ve elde tutulan her şey) omuzdan
sallanır; akın meydanında Oba Narası'nda kollar havaya kalkar. Yeni bir eşyayı karakterin eline vereceksen `arms: true`
yaz, kolla birlikte oynar.

**Koordinatlar:**
- Karakterin ayak tabanı `(0, 0, 0)` noktasında, yüzü `+z` yönünde (kameraya doğru).
- Boyu yaklaşık 4,4 birim: bacaklar 0–1, gövde 1–2,75, kafa 2,95–3,95. Omuz eklemi `(±0,82, 2,62)`, eller `y = 1,43`.
- `x` sağa, `y` yukarı.

**Şekil yardımcıları:**

```ts
box(genişlik, yükseklik, derinlik, { at: [x, y, z], rx, ry, rz })   // kutu, rx/ry/rz = döndürme (radyan)
cylinder(üstYarıçap, altYarıçap, yükseklik, kenarSayısı, { at: [...] })
cone(yarıçap, yükseklik, kenarSayısı, { at: [...] })
ico(yarıçap, { at: [...] })                                          // yuvarlak taş, düğme gibi
pair(g, y, d, x, y, z)                                               // sağ-sol eş parça (göz, kaş, omuzluk)
merge(parça1, parça2, …)                                             // birden çok şekli tek parça yap
```

**Örnek: Okyelilere kemerde bıçak eklemek**

1. Geometriyi tanımla (Okyeli bölümüne):
   ```ts
   const KNIFE = merge(box(0.1, 0.6, 0.05, { at: [-0.75, 1.45, 0.6], rz: 0.3 }), box(0.14, 0.22, 0.12, { at: [-0.68, 1.75, 0.6], rz: 0.3 }));
   ```
2. `PARTS` listesine ekle:
   ```ts
   { id: "bicak", geometry: KNIFE, applies: isClass("okyeli"), color: (l) => l.colors.M, detail: true },
   ```

**Parça ayarları:**
- `applies`: kimde görünür. Sınıfa, nadirliğe, saça ya da `kitChoice` seçimlerine göre (`has((k) => k.hat === "bork")`).
- `color`: rengi. `l.colors.X` harfleri 2D portredeki renk yuvalarıdır; listesi `src/game/sprites/composeSprite.ts` → `resolveLook` içinde.
- Uzaklık kademesi: `core: true` en uzaktan bile çizilir, işaretsiz parçalar orta mesafeden, `detail: true` yalnızca yakından.
  Eşikler `src/world3d/FollowerInstances.tsx` → `SILHOUETTE_ZOOM` (1,1) ve `DETAIL_ZOOM` (2,4).
- `glow: true`: kendi ışığıyla parlar. `shadow: true`: gölge düşürür. `legs` / `arms`: bacakla ya da kolla birlikte hareket eder.

Yeni bir şey eklemek yerine var olanı değiştirmek istersen, mesela kafayı büyütmek için:
`const HEAD = box(1.1, 1.0, 1.0, …)` satırındaki sayıları değiştir.

**Kontrol:** `npm test` çalıştır. `characterKit.test.ts`, parçaların karakterin sınırları içinde kaldığını denetler.

Boss'lar `src/world3d/living/bossModels.tsx` (Karaçay, Ayazkurt, Kışgölgesi Han) ve
`src/world3d/living/RaidGround.tsx` (Buzkıran Tekgöz) içinde. Aynı yöntemle kurulmuşlar, React bileşeni olarak:
`<mesh position={[x, y, z]}><boxGeometry args={[g, y, d]} /></mesh>`.

---

### Takipçi modelleri

Takipçiler artık sınıflarının hazır modelini giyiyor: Kalkaneri savaşçı, Okyeli okçu, Ocakcan büyücü.
- Sıradan, nadir ve destansı kademelerin her birinin kendi modeli var. Ten ve saç rengi kişiye özgü.
- Kaynak dosyalar `modeller/kaynak/takipciler/` içinde; kodu `npm run model:takipciler` üretir.
- Yukarıda anlatılan kodla kurulan kit artık yalnızca hikâye kadrosunda kullanılıyor.

Ayrıntılar [modeller/README.md](../modeller/README.md) içinde.

### Özel kahramanlar ve Ulu, Göksel kademeleri

Efsanevinin üstünde iki kademe var. Takipçiler bunlara ulaşamaz, yalnızca özel kahramanlara elle verilir.

| Kademe | Unvan | Renk | Kimde |
|---|---|---|---|
| Ulu | Alp | Güneş altını | egetunce (Kalkaneri, "Gün Kılıçlı Alp") |
| Göksel | Gökeri | Yıldız ışığı | mhellingtr (Okyeli, "Yıldızların Okçusu"), obanın en güçlüsü |

Üçüncü özel kahraman Alev Hatun (@bintas; Ocakcan, Efsanevi, "Bin Taşlı Ocağın Kızı", alev aurası). Kullanıcının alev kadını modelini giyer:
- Model `modeller/kaynak/efsanevi-alev-kadini.obj` dosyasında.
- Kod geometrisi `models/alevKadini.ts` içinde. Renkleri modeldeki gibi.

- **Kayıtlar:** `src/content/cast.ts` (rol `hero`). Her kahramanın kendi bilgileri var:
  - unvan ve hikâye
  - 4 özel yetenek (`specialAbilities`)
  - elle verilmiş nitelikler (`attributes`)
- **Nitelikler:** Güç, Çeviklik, Dayanıklılık ve Kut (`src/lib/attributes.ts`).
  - Herkesin nitelikleri sınıfından, nadirliğinden ve kimliğinden türer, tavan 99'dur.
  - Özel kahramanlar tavanı aşar ve yalnızca kendilerine ait bir nitelik taşır: Gün Işığı ya da Yıldız Işığı.
- **3D görünüş:** `characterKit.ts` → `HERO_KITS`. Parçalar `egetunce-*` ve `mhellingtr-*` adını taşır; Blender kitinde
  `COL_11_egetunce`, `COL_12_mhellingtr` ve `COL_13_BinTas` gruplarındadır.
- **2D portre:** `pixelMaps.ts` → `HERO_LAYERS`. Renkler `composeSprite.ts` → `CAST_LOOKS` içinde.
- **Yetenek gösterileri (3D):** Çekmecedeki her yeteneğin yanında "Göster" düğmesi var. Kamera obanın yanındaki talim
  meydanına bakar; kahraman şeridine koşar (çok uzaktaysa Kut ışığında kaybolup şeridinde belirir), yeteneğini
  kuklalar üzerinde dener, sonra işine döner. Stüdyoda aynısı "Kahraman yeteneğini dünyada kullanır" sahne efektiyle
  videoya girer.
  - Talim meydanı: `src/world3d/story/training.ts` (şeritler, kuklaların yeri, kukla tepkileri),
    `TrainingGround.tsx` (zemin, çit, sancaklar, kuklalar, okçuluk hedefi, buz taşı). Yeri araziye göre bulunur
    (`kutadaSites.ts` → `training`).
  - Kuklalar vuruşta tabanından sallanır, ateşte alev alıp duman çıkarır ve kararır, oklar gövdeye ya da hedefe
    saplanıp bir süre kalır.
  - Yetenekler `src/world3d/story/combat.ts` → `SPECS`: klip dizisi, efektlerin anı ve yeri, isabetler, atılma.
  - Efektler `src/world3d/story/SkillFx.tsx`: Gün Kılıcı'nın ışık yolu (üstündeki kuklaları yakar), Lavanta
    Kalkanı'nın kalkan biçimli duvarı (buz taşının mermilerini geri sektirir), darbe halkası, gökten inen ışık,
    yıldız oku, takımyıldız (yerde hedef halkalarıyla), yıldızlı kubbe, alev kanatları, kor halkası, kutup yıldızı.
  - egetunce'nin kılıcı savrulurken arkasında beyazdan lavantaya dönen bir iz kalır (`swordTrail.ts`). Gün Kılıcı'nda
    başının üstünde dönen bir güneş çarkı doğar; mhellingtr gerdiği okun önünde yıldız mührü açar.
  - Boş vakitte: akşamüstü egetunce ile Alev Hatun, avdan sonra mhellingtr talim meydanında ısınıp yeteneklerini sırayla
    kuklalara dener (`daySchedule.ts` → `train`, `DRILLS`); herkes aynı anı görür. Ateş başında egetunce kılıcının
    bakımını yapar, mhellingtr gece yıldızları gösterir, Alev Hatun ocağın başında alev dansı eder.
  - Gündüz de çok parlak efektler birkaç dünya pikseli hale bırakır (`PixelPipeline.tsx` → `DAY_GLOW`; eşik yüksek,
    güneşli kar ya da beyaz çadır parlamaz).
  - Renkler kahramanın kendi rampasından (`fxCatalog.ts` → `RAMPS`: gunes, lavanta, yildiz, alev); gündüz de
    seçilsin diye yol, alev ve kılıç izinde düz renkli bir kat var.
  - Vuruşlarda ekran birkaç piksel sarsılır (`screenShake.ts`); hareket azaltma açıkken sarsılmaz.
  - Denemek için geliştirme sunucusunda konsoldan: `__kbLiving.perform("egetunce", "gun-kilici")`
- **Haritadaki yer:** İkisi de Kut Kapısı'nın önünde nöbet tutar ve yerinden ayrılmaz. Yeni takipçiler onların 16 birim
  yakınına konmaz (`nearHero`).

## Seviye 3: 2D resimler

**Kart, kadro ve çekmece portreleri:** `src/world3d/characters/portrait3d.ts`

- Karakterin oyundaki 3D modelinden, tam boy çizilir: şapka, hale, yay ve kılıç dahil her şey kadraja sığar.
- Piksel değildir: ekranın çözünürlüğünde ve onun iki katında çizilip yumuşakça küçültülür; ince koyu dış çizgi ve
  ayak altında yumuşak gölge vardır.
- Ayarlar dosyanın başında: kamera açısı `YAW` / `PITCH`, dış çizgi `OUTLINE_WIDTH`, kadraj payı `MARGIN`; ışıklar
  hemen altında (yarım küre ışığı, sıcak ana ışık `key`, soğuk kenar ışığı `rim`).
- Çekmecedeki canlı portrede karakter pürüzsüz, aura ve yetenek efektleri piksel kalır (`src/pixi/LivePortrait.tsx`).
- WebGL yoksa aşağıdaki piksel portreler görünür.

**Piksel portreler (WebGL yoksa) ve harita pinleri:** `src/game/sprites/pixelMaps.ts`

- Her karakter 16 × 20 piksellik katmanlardan oluşur.
- Her satır 16 harflik bir metin: `.` boş, harf de bir renk yuvası (`s` ten, `h` saç, `c` kıyafet, `k` kemer, `o` kontur…).
- Katmanlar üst üste biner: gövde, saç, sınıf ekipmanı (`CLASS_LAYERS`), nadirlik süsleri (`RARITY_LAYERS`).

Bir harfi değiştirince o piksel değişir. 2D harita pinleri (ve WebGL'siz kartlar) anında güncellenir.

**Boss resimleri (sezon sayfası, akın provası):** `src/game/fx/bossSprites.ts`
- `PixelCanvas` ile kodla çizilir: `rect`, `ellipse` (üç tonlu ışık), `tri`, `disc`, `line`; sonunda `outline()` mürekkep kontur ekler.
- Her boss'un bir de sakin hâli var (`calm`).

**Akın Günü ("Akını izle"):** `src/world3d/living/raidDay.ts`
- "Akını izle" denince meydanda 42 saniyelik, videoya hazır bir akın döner ve kendiliğinden başa sarar:
  Toplanma → Oba Narası → Kalkan Duvarı (Kalkaneriler) → Buz Oku yağmuru (Okyeliler) → Ocak ışığı (Ocakcanlar) →
  Omuz omuza (son hamle) → boss sakinleşir ve bölümün rozeti ekranda yazar.
- Perde süreleri, başlıklar ve alt yazılar: `RAID_ACTS` (`{boss}` boss'un adı, `{n}` akıncı sayısı olur).
- Öfke çubuğunun iniş eğrisi: `RAGE` (saniye, öfke çiftleri).
- Ekranda adı geçen takipçilerin cümleleri: `LINES` ("@{h} çekirdeği vurdu!"). Her turda o sınıftan başka kişiler seçilir.
- Sahnedeki hamlelerin zamanı (ok yağmuru sıklığı, son parlama): `src/world3d/living/RaidBattle.tsx`.
- Ekrandaki gösterge (Öfke çubuğu, perde başlığı, anılan adlar): `src/world3d/living/RaidDayHud.tsx`.
- Sesler: alttaki şeritteki **Ses** düğmesi davul ve kopuz müziğini, akının nara, kalkan, ok, ocak, patlama ve zafer
  seslerini açar. Hangi saniyede hangi sesin çalacağı `src/audio/raidCues.ts`, seslerin kendisi `src/audio/obaSound.ts`
  içinde (hepsi kodla üretilir, ses dosyası yok). Müziğin ezgisi `MELODY`, davul düzeni `DRUM` (aksak 9/8), makam `HICAZ`.

**İlk oba turu:** `src/content/tour.ts`
- Siteye ilk gelene Dede Toygar anlatır (haritada değil, portresiyle); kamera Kutada → Kut Kapısı → Konuk obası →
  karanlıktaki adalar arasında uçar.
- Metinler `TOUR_STEPS` içinde. Tur bir kez kendiliğinden açılır; Lejant'taki **Tanıtım turunu izle** ya da üstteki
  **Hikâye · 1. gün** düğmesi yeniden açar.
- Herkese yeniden göstermek istersen `TOUR_SEEN_KEY` sonundaki sürümü artır (`v2` → `v3`).

**Karartı ve "?" işaretleri:** `src/game/visibility.ts`
- Hikâyede açık olmayan bölge ve adalar koyu bir silüet olur; üstlerindeki ağaç, oba, köprü ve etiketler çizilmez.
- Karartının rengi `src/game/terrainPaint.ts` → `VEIL_COLOR`, gücü `src/world3d/shaders/fog.ts` → `uFogStrength`.
- Her kesintisiz karartılı kara parçasına tek "?" konur (ana ada beş bölge olsa da tek işaret); ipucu metni
  `src/content/story.ts` → `HIDDEN_LAND_HINT`.

**Geliş sineması:** `src/world3d/story/arrival.ts`
- Yönetim panelinden bir kahraman getirilince sitede bir kez oynar: Kut Kapısı parlar, ışık küresi kahramanın
  obasına iner, "… geldi!" kartı çıkar. Zamanlama `arrivalAt`; küre ve sütun `ArrivalEffect.tsx`; kart
  `ArrivalCinematic.tsx`.
- Geliştirmede yeniden izlemek için adresin sonuna `?gelis=mhellingtr` ekle.

**İskeletli kahramanlar:** `src/world3d/story/AnimatedHero.tsx`
- Kaya (@mhellingtr), Tunce (@egetunce) ve Alev Hatun (@bintas) Blender'da iskeletlenip canlandırıldı (`public/models/kahraman-<kimlik>.glb`).
  Hattın tamamı `modeller/README.md` → "Kahramanların iskeleti ve animasyonları".
- Klip hızları (adım uzunluğu): `src/world3d/story/heroMotion.ts`.
- Takipçiler eskisi gibi kalabalık çiziminde (binlercesi ≈ 25 çizim); iskelet yalnızca kahramanlarda.

**Gün düzeni (İstanbul saatine bağlı):** `src/world3d/story/daySchedule.ts`

| Saat | Kaya (@mhellingtr) | Tunce (@egetunce) | Alev Hatun (@bintas) |
|---|---|---|---|
| 01–05 | çadırında uyur | uyur | uyur (04:48'de kalkar, ocağı yakar) |
| 05–07 | çadırdan çıkar, gerinir, derede yüz yıkar, kahvaltı | aynı | ocak, yüz yıkama, kazan |
| 07–12 | odunu istife taşır | ağaç keser ve yarar | dereden su taşır, kazana bakar |
| 12–15 | meyve toplar | ot toplar | şifalı ot toplar |
| 15–19 | çayırda avlanır | iz sürer | otları kurutur, ocağa bakar |
| 19–01 | ateş başında oturur, sohbet | aynı | aynı, ara ara ateşe odun atar |

- Saatler ve süreler dosyanın başındaki sabitlerde (`WAKE_AT`, `SLEEP_AT`, `WORK_START`…) ve her işin işlevinde.
- Herkes aynı anda aynı şeyi görür; günlük çeşitlilik (hangi ağaç, hangi çalı) tarihten gelir.
- egetunce henüz gelmemişse ağacı mhellingtr kendi keser ve taşır; kim gelmişse ona göre kurulur.
- İş yerleri (koru, çalılar, ot öbekleri, av çayırı, dere kıyısı, oturaklar, çadırlar) araziye göre bir kez bulunur:
  `src/world3d/story/kutadaSites.ts`. Yollar çadırlara ve suya girmez: `walkGrid.ts`.
- Dünyadaki izler (`worldMarks.ts`, çizimi `KutadaWork.tsx`): ağaç balta vurdukça sarsılır, devrilir, yarılır,
  kütük kalır, ertesi sabah fidan büyür; istif gün içinde büyür; toplanan çalının meyvesi azalır. Uyuyanların
  çadırının üstünde "Zzz" yükselir.
- Denemek için: `?saat=9` (odun), `?saat=13` (toplama), `?saat=16` (av; o günün atış saati değişir), `?saat=21` (ateş
  başı), `?saat=3` (uyku).
  Sabitlenen saatten itibaren kahramanlar gerçek hızda yaşar.

**Av çayırı ve hayvanlar:** `src/world3d/story/animals.ts`
- Kut Kapısı'nın kuzeyindeki çayırda dört geyik (biri boynuzlu, sürünün başı), beş tavşan ve yedi kuş yaşar.
- **Geyikler:** sürüyle otlar; sürünün yeri on dakikada bir değişir.
- **Tavşanlar:** her birinin kendi köşesi var, zıplayıp kemirir.
- **Kuşlar:** sürüyle çayıra ya da meyve çalılarına konar. Akşam 19:20'de uzaklara uçar, sabah 05:30'da döner.
- Her hayvanın günü kısa bölümlerden kurulur (geyikte 10, tavşanda 5 dakika, kuşta her konak). Yalnızca o anın
  bölümü hesaplanır, bütün gün bellekte tutulmaz.
- Sayılar, ölçekler ve hızlar `ANIMALS` içinde. Çizim `MeadowLife.tsx`.

**Av (15:00–18:40):** `src/world3d/story/daySchedule.ts` → `hunt`
- Her gün bir av seçilir: yarı yarıya geyik, sonra tavşan, kuş (`huntTarget`).
- mhellingtr önce çayırın kenarında yarım saat ile bir saat gözler. Hayvan bir yerde otlarken yürüyerek yaklaşır,
  son metreleri eğilerek gider, yayı gerer.
- 1–3 ok atar. Iskalanan ok toprağa saplanır ve hayvan kaçar; avcı kenara çekilip bekler. Son ok isabet eder:
  hayvan yere yığılır (kan yok).
- Avcı yanına yürür, diz çöküp sırtlar, kamptaki asacağa (çadırının yanında) asar, ateş başında dinlenir.
- Asılan av o akşam ve ertesi sabah 07:00'ye kadar asacakta durur. Ertesi gün aynı hayvan çayırda yeniden doğar.
- Pusu mesafeleri `AMBUSH`, okun hızı `ARROW_SPEED`. Oklar, asacak ve donmuş av `MeadowLife.tsx`, sırttaki av
  `AnimatedHero.tsx` içinde.

- Geliştirmede günün avını seçmek için adrese `?av=geyik` (ya da `tavsan`, `kus`) ekle; yayında yok sayılır.

**Ada sesleri:** `src/audio/kutadaSound.ts`
- Sağ alttaki kamera düğmelerinin en üstündeki hoparlör düğmesi açar. Tarayıcılar sesi ancak tıklamayla başlattığı
  için her açılışta kapalıdır; haritadan çıkınca susar.
- Hepsi kodla üretilir, ses dosyası yok:
  - balta "tok"u (egetunce her vurduğunda)
  - yayın tıngırtısı, okun saplanması
  - kuş cıvıltısı (gündüz)
  - ocağın uğultusu ve çıtırtısı (gece daha güçlü)
  - gece cırcır böcekleri, hep biraz rüzgâr
- Ses, kameranın baktığı yere yakınsa duyulur, ekranın solundaysa soldan gelir. Uzaktan bakarken yalnızca rüzgâr
  duyulur. Duyma mesafesi ve sağ-sol ayarı `src/audio/soundMix.ts`, ne zaman hangi sesin çalacağı
  `src/world3d/story/KutadaSoundDirector.tsx`.

**Performans:** iskeletli kahraman ve hayvanların renk parçaları tek ağda birleşir, renk köşelere yazılır
(`src/world3d/story/mergeSkinned.ts`). Karakter başına 1–4 çizim kalır (önce 10–48'di). Bu makinede ölçülen değerler:

| Görünüm | Kare süresi | Çizim |
|---|---|---|
| Çayır, yakın | 1,5 ms | 101 |
| Oba, yakın | 1,8 ms | 155 |
| Kutada, genel | 2,5 ms | 274 |

**Seslenince el sallama:** `src/world3d/story/reactions.ts`
- Aranan ya da tıklanan kahraman kameraya döner, el sallar ve balonda bir söz söyler; uyuyorsa çadırından çıkar,
  esner, el sallar ("Uyuyordum… Hoş geldin!") ve geri girer. Geliş sinemasında da el sallar.
- Sözler: `src/content/heroLines.ts` (kahraman ve iş başına). Yeni söz eklemek için listeye bir satır yeter.
- Elindeki eşyalar (balta, sırtta odun, su testisi, sepet): `src/world3d/story/heroProps.ts`.

**Paylaşım görseli:** `scripts/generate-og.ts`. Değiştirdikten sonra `npm run og` çalıştır.

---

## Seviye 4: kendi 3D modellerin

En büyük kalite sıçraması burada.

**Program önerisi:**
- **[Blockbench](https://www.blockbench.net)** (ücretsiz): kutularla low-poly karakter yapmak için en kolayı, bu oyunun tarzına çok uygun.
- **[Blender](https://www.blender.org)** (ücretsiz): her şeyi yapar ama öğrenmesi uzun sürer.
- Hazır model kullanacaksan yalnızca **CC0** ya da açık lisanslı modeller kullan (ör. Kenney, Quaternius). Başka oyunlardan model alma; OBA-Tales özgün kalmalı.

**Karakterler: Blender kiti (hazır, bağlı):** `modeller/OBA-Tales-karakter-kit.blend` haritadaki karakterlerin bütün
parçalarını içerir.
1. Bir parçayı Blender'da düzenle.
2. Dosyanın içindeki `OBA-Tales_oyuna_aktar.py` betiğini çalıştır (`Alt+P`) ya da `npm run blender:aktar` kullan.
3. Oyun `public/models/karakter-kit.glb` dosyasını görünce bütün takipçiler yeni şekille çizilir.

Renkler, sınıflar, seçenekler, uzaklık kademeleri ve hareketler koddaki kurallarla aynı kalır. Dosya yoksa koddaki
şekiller kullanılır. Adım adım anlatım ve kurallar [modeller/README.md](../modeller/README.md) içinde.
- Parça adları (`kafa`, `govde`, `kalkan` …) korunmalı.
- Karakter `-Y`'ye bakar, boyu 4,4 m.
- Kollar omuzdan, bacaklar kalçadan döner.
- Tek parça en fazla 350 üçgen, bir karakter toplamda en fazla 1500 üçgen.

Ölçüleri ve değişen parçaları denetlemek için `npm run blender:kontrol` kullan.

**Tam yeni model (örnek: büyücü-şifacı):** Efsanevi Ocakcanlar ile Dede Toygar senin büyücü-şifacı modelini
giyer. Model `modeller/kaynak/buyucu-sifaci.obj` dosyasında. `npm run model:cevir` onu kod geometrisine çevirir, kimin
giyeceği `characterKit.ts` içinde. Ayrıntı [modeller/README.md](../modeller/README.md) içinde.

**OBJ kalıpları:** Blockbench gibi öteki programlar için aynı karakterler `modeller/referans/` içinde OBJ olarak duruyor
(`npm run modeller`). Blockbench'te yapılan parça OBJ olarak Blender kitine alınıp oradan aktarılır.

**Kurallar (yeni modeller için):**
- Dışa aktarım biçimi **GLB** (glTF binary).
- **Boss:** Tek parça olabilir, kendi renkleri ve dokusuyla. Yüzü `+z` yönünde (Blender'da `-Y`), ayaklar yerde.
- **Kadroya özel model:** Baturay, Dede Toygar gibi kadro üyelerine özel modeller.
- Boss ve kadro modellerinin yükleyicisi bir sonraki adım. İlk modelin hazır olunca `public/models/` klasörüne koy;
  meydana ya da kahramanın yerine ben bağlarım.

---

## Değişiklikten sonra kontrol

```powershell
npm run dev
```

Tarayıcıda bak, sonra:

```powershell
npm test
```

```powershell
npm run build
```

Bir şey bozulursa `npm test` hangi dosyada olduğunu söyler. Geri almak için değiştirdiğin sayıyı eski hâline getirmen yeter.
