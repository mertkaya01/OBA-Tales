# Arayüz kuralları

OBA-Tales'in arayüzü için kısa kontrol listesi. Yeni bir ekran, düğme ya da hareket eklerken buna bakılır; sunumdan
önce bütün sayfalar bu listeyle denetlenir.

## 1. Okunurluk

- Yazı ile zemini arasındaki kontrast en az **4.5:1**. Büyük başlıklarda (24 px ve üstü) en az 3:1.
- Soluk yazı (`text-buz-400` ve altı) yalnızca ikincil bilgi için. Okunması gereken hiçbir şey soluk olmaz.
- Telefonda gövde yazısı en az 14 px, giriş kutuları **16 px** (iPhone odaklanınca yakınlaştırmasın).
- Değişen sayılar (yoldaş sayısı, saat, sayaçlar, puanlar) **sabit genişlikte rakamla** yazılır (`tabular-nums`):
  rakam değişince yazı zıplamaz.
- Uzun metin kesilecekse düzgün kesilir (satır sınırı ve üç nokta), tamamı tıklanınca ya da kartta görünür.

## 2. Dokunma

- Her dokunma hedefi en az **44 × 44 px**. Küçük görünen simge düğmelerin dokunma alanı yine 44 px.
- İki hedef arasında en az 8 px boşluk.
- Elle yazılmış `:hover` stilleri yalnızca fareli cihazlarda çalışır (`@media (hover: hover)`); Tailwind'in
  `hover:` eki bunu zaten yapar.
- Telefonda alttan açılan kart aşağı çekilerek kapanır: hızlı bir fiske ya da yüksekliğin dörtte biri yeter.
- Ekranın altındaki her şey çentiğe ve ev çubuğuna boşluk bırakır (`env(safe-area-inset-bottom)`).

## 3. Hareket

| Ne | Süre |
|---|---|
| Basma geri bildirimi | 100–150 ms |
| Durum değişimi (renk, açılır kapanır) | 150–300 ms |
| Giriş (kart, panel) | 300–500 ms en çok; küçük parçalar daha kısa |

- **Çıkış girişten hızlı.** Kapanan şey beklemez.
- Eğri: girişte ve tepkide `ease-out`. **Ease-in kullanılmaz** (başı yavaş, tepki gecikmiş hissi verir).
- Basınca düğme hafifçe küçülür: **%97**, bırakınca geri gelir.
- Azaltılmış hareket açıksa: kaydırma ve ölçek animasyonları kalkar, yalnızca opaklık kalır; ekran sarsıntısı yok.
- Hareket bir şey anlatmalı: nereden geldi, nereye gitti, ne değişti. Süs için hareket yok.

## 4. Tutarlılık

- Renkler temadan (`index.css` → `@theme`): gece zemin, buz yazı, günözü vurgu, nadirlik renkleri. Elle renk yazılmaz.
- Nadirlik her yerde aynı dille: sıradan gri, nadir mavi, destansı mor, efsanevi altın, ulu kızıl, göksel turkuaz.
  Takipçilerin yetenek efektleri de bu renklerle boyanır.
- Başlık üstü küçük etiket (eyebrow) yalnızca başlığa bilgi katıyorsa. Başlığı tekrar eden etiket kalkar.
- Türkçe yazım: sayıya ek okunuşa göre (`withSuffix`: 5'te, 10'da, 40'tan, 6'ya). Kesme işareti düz (').
  Büyük harfe çevirirken `toLocaleUpperCase("tr")`.

## 5. Hız

- Sayfa açılınca boş ekran kalmaz: yükleniyorsa ne yüklendiği yazar ("Oba yükleniyor…").
- Konsolda hata ve uyarı yok.
- Ağır parçalar (3D, modeller) yalnızca gerektiğinde iner.

## Yasak kalıplar

- İç içe kart (kart içinde kart içinde kart).
- Kartın tek kenarına renkli şerit.
- Renk geçişli yazı.
- Süs amaçlı buzlu cam (bulanık arka plan yalnızca altındaki haritayı okunur tutmak için).
- `transition: all`.
- Yalnızca renkle anlatılan durum (yanına simge ya da yazı da konur).

## Denetim

Her sayfa 375 px (telefon) ve masaüstünde açılır, beş başlıkta 0–4 puanlanır: okunurluk, dokunma, hareket,
tutarlılık, hız. Bulunan kusurlar önem sırasıyla:

- **P0** bozuk: kullanılamıyor ya da yanlış bilgi.
- **P1** ciddi: çoğu kişi takılır.
- **P2** belirgin: göze batar, düzeltilmeli.
- **P3** cila: zaman kalırsa.

P0–P2 sunumdan önce düzeltilir; P3'ler liste olarak tutulur.
