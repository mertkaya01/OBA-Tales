/**
 * HAZIR BÖLÜM: "1. gün · Kapı açıldı" (serinin ilk videosu, ≈60 sn).
 *
 *   kanca     ilk 3 saniye: gece, yüksekten parlayan Kut Kapısı'na dalan kamera, "takip edersen bu kapıdan sen
 *             doğarsın"; kamera girdabın içine girerken portal geçişi açılır
 *   giriş     kapının ışığından gündüze: takımadadan iniş ve "OBA-TALES · 1. GÜN" kapağı
 *   doğuş     kapı parlar, girdaptan üç ışık küresi yükselir; yukarıdan geniş bakışta küreler kahramanların yerine
 *             iner, üç ışık sütunu ve adları (yalnızca kahramanlar sahnede, yalnızca onların adı yazar)
 *   oba       Kutada obasının kendisi, kimse yokken: havadan dönen kamera, sonra akşam ateşi ve çadırlar
 *   sınıflar  üç sınıf ve yetenekleri (sınıfı platform değil kura seçer): şifacı iyileştirir (Ocak Şifası), okçu
 *             yıldız okunu atar, savaşçı gün kılıcını indirir; üstte "ÜÇ SINIFTAN BİRİ · ŞİFACI" kartı
 *   pus       gece Pusluada'nın üstündeki pus
 *   harita    haritanın bir kısmı yukarıdan: kalanı sitede
 *   kapanış   takip et, siteye gir, takipte kal; "YARIN: PUS"
 *
 * Kaç yoldaş olduğu söylenmez, gösterilmez: üst çubuk gizemli ("OBA ??? / 100", dolgu pusla örtülü), takipçiler
 * hiçbir sahnede görünmez. İzleyen sayıyı sitede kendi görsün.
 *
 * Sahneler arası portal geçişi (ışıklı), açılış kancasında çubuk gizli. Bu videoda yalnızca kahramanların adı
 * görünür. Ses yok: müzik platformun kendi sesleriyle eklenir ya da stüdyodan açılır.
 */
import { newId, makeOverlay, makeScene, EPISODE_VERSION, type EpisodeDoc } from "./episode";

const HOOK = 3;
const INTRO = 4;
const BIRTH = 7.5;
/** Doğuşun yakın kapı çekimi: üç küre de girdaptan çıkana kadar (sonrası geniş açıdan iniş). */
const GATE_GLOW = 3.2;
const OBA_AIR = 6;
const OBA_FIRE = 6;
const CLASS = 5;
/** Yıldız Oku kısa bir atış (≈3 sn): sahne de kısa. */
const CLASS_SHORT = 4;
/** Sınıf kartı sahnenin başında açık kalır; yeteneğin doruğu (gökteki efektler) kartsız görünür. */
const CARD = 2.8;
const MIST = 6;
const MAP = 5;
const CLOSE = 6.5;

const heroesOnly = { people: "kahramanlar" as const, tags: { mode: "kahramanlar" as const, handles: [] } };

export function firstDayEpisode(): EpisodeDoc {
  // Kahramanlar yeteneği talim kuklasına karşı yapar: kamera kuklanın kadrajı kapatmadığı açıdan bakar. Kahraman
  // sahnenin başından yerinde durur (koşusu görünmez), yeteneği 0,5. saniyede başlar.
  const classScene = (label: string, hero: string, skill: string, cls: "ocakcan" | "okyeli" | "kalkaneri", angle: number, caption: string, duration = CLASS) =>
    makeScene({
      label,
      duration,
      place: `kahraman:${hero}`,
      camera: "goz",
      motion: "sabit",
      zoom: 14,
      angle,
      hour: 16.5,
      ...heroesOnly,
      transition: "portal",
      captions: [caption],
      effect: { kind: "gosteri", hero, skill },
      overlays: [makeOverlay("sinif", 0.1, CARD, { cls })],
    });

  return {
    version: EPISODE_VERSION,
    id: newId(),
    day: 1,
    title: "Kapı açıldı",
    bar: { show: true, value: null, gained: 0, growAt: 0, goal: 100, showAt: HOOK, mystery: true },
    hour: 16.5,
    weather: "kar",
    updatedAt: new Date().toISOString(),
    scenes: [
      makeScene({
        label: "Kanca",
        duration: HOOK,
        place: "kapi",
        // Yüksekten kapının dönen ışığına dalış: kamera girdabın içine girerken portal geçişi açılır.
        camera: "goz",
        motion: "dalis",
        zoom: 11,
        angle: 180,
        hour: 22,
        people: "yok",
        captions: ["Takip edersen bu kapıdan sen doğarsın"],
      }),
      makeScene({
        label: "Giriş",
        duration: INTRO,
        place: "kapi",
        camera: "havadan",
        motion: "inis",
        zoom: 8.5,
        angle: 180,
        transition: "portal",
        captions: ["Kuzeyin buzlu adalarında bir kapı açıldı"],
        overlays: [makeOverlay("kapak", 0, 2.6, {})],
      }),
      makeScene({
        label: "Kapıdan doğuş",
        duration: GATE_GLOW,
        place: "kapi",
        // Kapının çevresindeki dikilitaşlar göz hizasını kapatır: halkanın tamamı karşıdan, biraz yukarıdan. Kapı
        // parlar, üç ışık küresi girdaptan yükselir.
        camera: "havadan",
        motion: "sabit",
        zoom: 8.5,
        angle: 180,
        ...heroesOnly,
        captions: ["Kapıdan üç ışık yükseldi"],
        effect: { kind: "dogus", heroes: [] },
      }),
      makeScene({
        label: "İlk ışıklar",
        duration: BIRTH - GATE_GLOW,
        // Küreler kahramanların obadaki yerlerine (kapının iki yanına, ≈200 birim arayla) iner: yukarıdan geniş
        // bakışta üç ışık sütunu ve adları.
        place: "kapi",
        camera: "harita",
        motion: "sabit",
        zoom: 4.2,
        angle: 0,
        ...heroesOnly,
        captions: ["İlk üç kahraman doğdu"],
      }),
      makeScene({
        label: "Oba havadan",
        duration: OBA_AIR,
        place: "oba",
        camera: "havadan",
        motion: "don",
        zoom: 8,
        angle: 20,
        hour: 17.5,
        people: "yok",
        transition: "portal",
        captions: ["Burası Kutada obası", "Her takipçi obayı büyütür"],
      }),
      makeScene({
        label: "Akşam ateşi",
        duration: OBA_FIRE,
        // Alçaktan ateşe: çadırların ışığı yanmış, arkada Kut Kapısı parlıyor.
        place: "oba",
        camera: "alcak",
        motion: "yaklas",
        zoom: 12,
        angle: 320,
        hour: 19.5,
        people: "yok",
        captions: ["Oba her gün biraz daha büyüyor", "Kaç kişiyiz? Gel, kendin gör"],
      }),
      // Talim meydanında kahramanlar +x'e (kuklalarına) bakar, şeritleri z boyunca: okçu, savaşçı, şifacı.
      // Şifacı önden-yandan (kukla kenarda kalır), okçu omzunun üstünden (yıldızlı pelerini ve okun gittiği hedef),
      // savaşçı önden (göğe kalkan güneş çarkı).
      classScene("Şifacı", "bintas", "ocak-sifasi", "ocakcan", 65, "Kura seni şifacı yaparsa can verirsin"),
      classScene("Okçu", "mhellingtr", "yildiz-oku", "okyeli", 255, "okçu yaparsa yay çekersin", CLASS_SHORT),
      classScene("Savaşçı", "egetunce", "gun-kilici", "kalkaneri", 130, "savaşçı yaparsa kalkan taşırsın"),
      makeScene({
        label: "Pus",
        duration: MIST,
        place: "yer:pusluada_kemerleri",
        camera: "goz",
        motion: "yaklas",
        zoom: 4,
        angle: -90,
        hour: 19.75,
        people: "yok",
        transition: "portal",
        captions: ["Ama doğuda, Pusluada'nın üstünde…", "pus her gece biraz daha yaklaşıyor"],
        overlays: [makeOverlay("serit", 3.2, 2.6, { text: "PUS YAKLAŞIYOR", tone: "kizil" })],
      }),
      makeScene({
        label: "Harita",
        duration: MAP,
        place: "oba",
        camera: "harita",
        motion: "uzaklas",
        zoom: 6,
        angle: 0,
        hour: 16.5,
        ...heroesOnly,
        transition: "portal",
        captions: ["Haritanın kalanı sitede", "karakterin orada canlanır"],
      }),
      makeScene({
        label: "Kapanış",
        duration: CLOSE,
        place: "oba",
        camera: "harita",
        motion: "uzaklas",
        zoom: 2.7,
        angle: -12,
        hour: 16.5,
        ...heroesOnly,
        captions: ["Link profilde. Takipte kal"],
        overlays: [
          makeOverlay("cagri", 0.2, CLOSE - 0.4, {
            title: "SEN DE KATIL",
            lines: ["TAKİP ET → yarın kapıdan sen doğ", "SİTEYE GİR → karakterin canlansın", "TAKİPTE KAL → pus geliyor"],
          }),
          makeOverlay("serit", 4.3, 2, { text: "YARIN: PUS", tone: "kizil" }),
        ],
      }),
    ],
  };
}
