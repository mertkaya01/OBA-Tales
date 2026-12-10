/**
 * İLK OBA TURU — siteye ilk gelen yoldaşı Dede Toygar karşılar (haritada değil, sesiyle). Üç kısa adım: Kutada'ya
 * genel bakış, Konuk obası ve "kendini bul" çağrısı. Videodan gelen kendini aramak ister: tur kısa tutulur, uzun
 * anlatım (kahramanların hikâyesi, büyüme) karakter kartlarında ve Obaya Katıl sayfasında. Saf veri: kamera hedefi
 * türleri WelcomeTour.tsx'te dünyadaki yerlere çevrilir.
 */
export type TourTarget = "adalar" | "oba" | "arama";

export interface TourStep {
  id: string;
  target: TourTarget;
  title: string;
  text: string;
}

export const TOUR_STEPS: readonly TourStep[] = [
  {
    id: "hosgeldin",
    target: "adalar",
    title: "Hoş geldin yoldaş!",
    text: "Ben Dede Toygar. Burası Kutada, OBA-Tales dünyasının kalbi. Bizi takip eden herkes Kut Kapısı'ndan bir ışık küresiyle doğar ve bu adada yaşar.",
  },
  {
    id: "oba",
    target: "oba",
    title: "Konuk obası",
    text: "Kaya, Tunce ve Alev Hatun burada yaşar: sabah odun keser, öğleden sonra avlanır, gece ateş başında toplanır. Saatler İstanbul saatidir. Birine dokun, yeteneğini gör.",
  },
  {
    id: "sen",
    target: "arama",
    title: "Sıra sende",
    text: "Kullanıcı adını yaz, karakterini bul. Henüz haritada yoksan bizi takip et. Obamız büyüdükçe yeni yapılar kurulur, karanlıktaki adalar açılır.",
  },
];

/** Tur bir kez kendiliğinden açılır; görüldüğü tarayıcıda saklanır. Tur değişince sürüm artar, herkes yenisini görür. */
export const TOUR_SEEN_KEY = "oba-tales:tur:v2";
