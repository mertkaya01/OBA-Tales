/**
 * REEL SENARYOSU — dikey (9:16) kısa videonun çekimleri, altyazıları ve kural kartları (saf fonksiyonlar, testli).
 *
 *   çekim (Shot)     kamera bir pozdan ötekine akar: yer, yakınlık, yörünge açısı; istersen bir karakteri takip eder
 *   altyazı          her satır kendi zaman diliminde kelime kelime belirir (son kelime altın renkte)
 *   kural kartı      belli bir anda açılıp kapanan bilgi kartı ("2 PLATFORM: BİR KADEME NADİR" gibi)
 *
 * Şablonlar dünyadaki gerçek yerlerden kurulur: aktif bölümün akın meydanı ve boss'u, Akınburnu obası, seçilen kahraman.
 * Akın şablonu Akın Günü'nün (world3d/living/raidDay.ts) perdelerini videoya kilitler: savaş, Öfke çubuğu ve anılan
 * takipçi adları kayıtla aynı saniyede akar.
 */
import type { Character, Coordinates } from "../types";
import { ORB_STAGGER, arrivalLength } from "../world3d/story/arrival";
import type { HourMark, PeopleWindow, ProgressBar, TagWindow, TimedCaption, TimedOverlay } from "./overlays";
import type { SkillSegment } from "./skillShow";

export interface CamPose {
  /** Bakılan nokta (dünya birimi). */
  x: number;
  z: number;
  /** Dünya yakınlığı (1 = bütün adalar). */
  zoom: number;
  /** Yörünge açısı (radyan): 0 = kamera güneyde, kuzeye bakar. */
  yaw: number;
  /** Dikeyden eğim (radyan); verilmezse yakınlığa göre otomatik. */
  tilt?: number;
  /** Bu karakteri takip et (yürürken de kadrajda kalsın). */
  follow?: string;
  /** Verilirse perspektif sinema kamerası (göz hizası, omuz üstü…); yoksa ortografik harita kamerası. */
  lens?: CinemaLens;
}

/**
 * Sinema kamerası: bakılan noktanın çevresinde, yaw yönünde `distance` uzakta, bakılan noktanın `rise` birim
 * üstünde durur. Bir karakter ≈ 8,3 birim boyundadır (CHARACTER_SIZE 1,8 kat büyük çizilir).
 */
export interface CinemaLens {
  /** Dikey görüş açısı (derece). */
  fov: number;
  /** Kameranın bakılan noktaya uzaklığı (dünya birimi). */
  distance: number;
  /** Kameranın bakılan noktadan yüksekliği (eksi: aşağıdan bakar). */
  rise: number;
  /** Bakılan noktanın zeminden yüksekliği (göğüs ≈ 5, baş ≈ 7). */
  look: number;
  /** Bakılan noktayı yana kaydırır (kameranın sağına, dünya birimi): kalabalığın içinden kayan çekimler. */
  side?: number;
  /**
   * Yükseklik uzaklıkla orantılı ara değerlenir (bakış açısı düzgünce değişir). Dalış çekiminde uzaklık çok küçülür:
   * düz ara değerde yükseklik uzaklığı geçer, kamera hedefin tam tepesine çıkardı.
   */
  pitched?: boolean;
}

export type Ease = "inOut" | "out" | "in" | "linear";

export interface Shot {
  duration: number;
  from: CamPose;
  to: CamPose;
  ease?: Ease;
}

export interface RuleCard {
  /** Başlama anı (saniye). */
  at: number;
  duration: number;
  title: string;
  lines: string[];
}

export const TEMPLATE_IDS = ["karsilama", "yetenekler", "bolum", "akin", "katil", "kapi", "ada", "kahraman"] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];

export const TEMPLATE_LABELS: Readonly<Record<TemplateId, string>> = {
  karsilama: "Karşılama: kahramanlar doğuyor",
  yetenekler: "Kahraman yetenekleri",
  bolum: "Bölüm tanıtımı",
  akin: "Akın Günü",
  katil: "Obaya katıl çağrısı",
  kapi: "Kut Kapısı: yeni gelenler",
  ada: "Adsız adaya ad koy",
  kahraman: "Kahraman yakın çekimi",
};

/** Karşılama: geliş sineması videonun `at` saniyesinde başlar; kahramanlar küreleri inince belirir. */
export interface ArrivalReel {
  at: number;
  /** Doğacak kahramanlar (geliş sırası). */
  heroes: string[];
}

/** Akın Günü'nü videoya bağlar: videonun 0. saniyesi Akın Günü'nün `start` saniyesidir. */
export interface RaidDayReel {
  start: number;
  boss: string;
  /** Saftaki akıncılar (anılacak adlar bunlardan seçilir). */
  raiders: readonly Character[];
}

/** Videonun at. saniyesinde kahraman yeteneğini dünyada oynar (world3d/story/combat.ts → SkillId). */
export interface PerformanceCue {
  hero: string;
  skill: string;
  /** Yeteneğin başladığı saniye. */
  at: number;
  /**
   * Kahraman bu kadar saniye önceden gösteri yerinde hazır durur (koşmaz; sahnenin başından görünür) ve bitince stay
   * saniye orada bekler: dönüş yolu başka bir sahnenin kadrajına girmesin. İkisi de yoksa oyundaki gibi önce koşar.
   */
  early?: number;
  stay?: number;
}

export interface ReelScript {
  /** Hazır şablon ya da "gunluk" (Günlük bölüm düzenleyicisinden derlenen senaryo: episode.ts). */
  template: TemplateId | "gunluk";
  shots: Shot[];
  captions: string[];
  cards: RuleCard[];
  /** Önerilen gün saati (null = şimdiki adalar saati). */
  hour: number | null;
  /** Yalnızca akın şablonunda. */
  raidDay?: RaidDayReel;
  /** Günlük bölüm: bölüm boyunca üstte duran oba büyümesi çubuğu. */
  bar?: ProgressBar;
  /** Yalnızca karşılama şablonunda. */
  arrival?: ArrivalReel;
  /** Yetenekler şablonunda ve günlük bölümün yetenek sahnelerinde: portre panelinin açıldığı bölümler. */
  skills?: SkillSegment[];
  /** Günlük bölüm: kahramanın dünyada oynadığı yetenek gösterileri (videonun saatine kilitli). */
  performances?: PerformanceCue[];
  /** Günlük bölüm: zamanlı altyazılar (verilirse `captions` yerine kullanılır). */
  timedCaptions?: TimedCaption[];
  /** Günlük bölüm: kapak, karar, sayaç, şerit, kural ve soru katmanları. */
  overlays?: TimedOverlay[];
  /** Günlük bölüm: karakterlerin üstündeki ad plakalarının göründüğü dilimler. */
  tags?: TagWindow[];
  /** Günlük bölüm: sahne sahne gün saati. */
  hours?: HourMark[];
  /** Günlük bölüm: portaldan ışıklı geçişle girilen sahnelerin başladığı saniyeler. */
  portals?: number[];
  /** Günlük bölüm: insanların gizlendiği (ya da yalnızca kahramanların göründüğü) dilimler. */
  people?: PeopleWindow[];
}

// ── Zaman çizelgesi ────────────────────────────────────────────────

/** Stüdyonun paylaşılan oynatma durumu: arayüz değiştirir, sahnedeki yönetmen ve kompozitör her karede okur. */
export interface Timeline {
  script: ReelScript;
  /** Videonun şu anki saniyesi. */
  t: number;
  playing: boolean;
  /** Bir sonraki karede `restartAt` saniyesine sar ve oynat. */
  restart: boolean;
  /** Oynatmanın başlayacağı saniye (sahneden oynat); kayıt hep 0'dan başlar. */
  restartAt: number;
  startedAt: number;
  /** Sona gelince çağrılır (kayıt burada biter). */
  onEnd: (() => void) | null;
  signature: string;
  showCards: boolean;
  compositor: HTMLCanvasElement | null;
}

export function createTimeline(script: ReelScript): Timeline {
  return { script, t: 0, playing: false, restart: false, restartAt: 0, startedAt: 0, onEnd: null, signature: "", showCards: true, compositor: null };
}

export function totalDuration(shots: readonly Shot[]): number {
  return shots.reduce((sum, s) => sum + s.duration, 0);
}

const EASES: Readonly<Record<Ease, (t: number) => number>> = {
  linear: (t) => t,
  out: (t) => 1 - (1 - t) ** 3,
  /** Hızlanarak (dalış): başta yavaş, sonda en hızlı. */
  in: (t) => t * t * (0.5 + 0.5 * t),
  inOut: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export interface CameraState {
  pose: CamPose;
  shot: number;
  /** Çekim içindeki (yumuşatılmış) ilerleme 0–1. */
  k: number;
  /** Çekimin iki ucu: takip edilen karakter bir uçtaysa yönetmen o uca doğru yumuşakça geçer. */
  from: CamPose;
  to: CamPose;
}

/** t anındaki kamera pozu. Yakınlık logaritmik akar (yakınlaşma hızı her ölçekte aynı hissettirir). */
export function cameraAt(shots: readonly Shot[], t: number): CameraState {
  if (shots.length === 0) {
    const pose = { x: 500, z: 350, zoom: 1, yaw: 0 };
    return { pose, shot: 0, k: 0, from: pose, to: pose };
  }
  let start = 0;
  for (let i = 0; i < shots.length; i++) {
    const shot = shots[i];
    const last = i === shots.length - 1;
    if (t < start + shot.duration || last) {
      const local = Math.min(1, Math.max(0, (t - start) / shot.duration));
      const k = EASES[shot.ease ?? "inOut"](local);
      const { from, to } = shot;
      const tilt = from.tilt !== undefined && to.tilt !== undefined ? lerp(from.tilt, to.tilt, k) : undefined;
      // Sinema çekiminin iki ucu da mercekli olmalı; biri eksikse diğeri kullanılır (kesmeyle geçilir).
      const lens = from.lens && to.lens ? lerpLens(from.lens, to.lens, k) : (to.lens ?? from.lens);
      return {
        shot: i,
        k,
        from,
        to,
        pose: {
          x: lerp(from.x, to.x, k),
          z: lerp(from.z, to.z, k),
          zoom: Math.exp(lerp(Math.log(from.zoom), Math.log(to.zoom), k)),
          yaw: lerp(from.yaw, to.yaw, k),
          tilt,
          follow: to.follow ?? from.follow,
          ...(lens ? { lens } : {}),
        },
      };
    }
    start += shot.duration;
  }
  const last = shots[shots.length - 1];
  return { pose: last.to, shot: shots.length - 1, k: 1, from: last.from, to: last.to };
}

function lerpLens(a: CinemaLens, b: CinemaLens, k: number): CinemaLens {
  const distance = Math.exp(lerp(Math.log(a.distance), Math.log(b.distance), k));
  const pitched = a.pitched === true || b.pitched === true;
  return {
    fov: lerp(a.fov, b.fov, k),
    distance,
    rise: pitched ? lerp(a.rise / a.distance, b.rise / b.distance, k) * distance : lerp(a.rise, b.rise, k),
    look: lerp(a.look, b.look, k),
    side: lerp(a.side ?? 0, b.side ?? 0, k),
  };
}

/** Kamera konumunun bakılan noktaya göre yönü (birim vektör, Three.js x/y/z). */
export function cameraDirection(yaw: number, tilt: number): [number, number, number] {
  return [Math.sin(tilt) * Math.sin(yaw), Math.cos(tilt), Math.sin(tilt) * Math.cos(yaw)];
}

// ── Altyazı ────────────────────────────────────────────────────────

/** Kelimelerin belirme aralığı (saniye). */
export const WORD_INTERVAL = 0.3;

export interface CaptionState {
  /** Satırın bütün kelimeleri. */
  words: string[];
  /** Şu an görünen kelime sayısı. */
  shown: number;
  /** Son beliren kelimenin yaşı (saniye; belirme animasyonu için). */
  age: number;
}

/**
 * t anındaki altyazı: satırlar videoya eşit dilimlerle yayılır; her satır diliminin başında kelime kelime belirir,
 * dilimin sonuna kadar ekranda kalır (dilimler arasında kısa bir boşluk).
 */
export function captionAt(captions: readonly string[], t: number, total: number): CaptionState | null {
  const lines = captions.map((c) => c.trim()).filter(Boolean);
  if (lines.length === 0 || total <= 0 || t < 0 || t >= total) return null;
  const slot = total / lines.length;
  const index = Math.min(lines.length - 1, Math.floor(t / slot));
  const local = t - index * slot - 0.15;
  if (local < 0 || local > slot - 0.3) return null;
  const words = lines[index].split(/\s+/);
  const shown = Math.min(words.length, Math.floor(local / WORD_INTERVAL) + 1);
  const age = local - (shown - 1) * WORD_INTERVAL;
  return { words, shown, age };
}

// ── Kural kartı ────────────────────────────────────────────────────

export interface CardState {
  card: RuleCard;
  /** Açılma/kapanma animasyonu: 0 → 1 (tam açık) → 0. */
  presence: number;
}

const CARD_FADE = 0.25;

export function cardAt(cards: readonly RuleCard[], t: number): CardState | null {
  for (const card of cards) {
    const local = t - card.at;
    if (local < 0 || local > card.duration) continue;
    const presence = Math.min(1, local / CARD_FADE, (card.duration - local) / CARD_FADE);
    return { card, presence: Math.max(0, presence) };
  }
  return null;
}

// ── Şablonlar ──────────────────────────────────────────────────────

export interface StudioContext {
  island: Coordinates;
  village: Coordinates;
  /** Kut Kapısı: yeni yoldaşların geldiği portal. */
  portal: Coordinates;
  /** Henüz adı konmamış bir yabani ada (yoksa null). */
  unnamedIsland: { position: Coordinates; nickname: string } | null;
  /** Kutada'daki yeni yoldaş sayısı. */
  newcomers: number;
  episode: { number: number; title: string; question: string | null; options: string[] };
  raid: { square: Coordinates; focus: Coordinates; facing: number; count: number; raiders: readonly Character[] } | null;
  boss: { name: string } | null;
  hero: { id: string; position: Coordinates; displayName: string; handle: string; title: string; rarity: string; className: string; region: string } | null;
  /** Gelmiş hikâye kahramanları (geliş sırası) ve obadaki yerleri; imza yeteneklerinin adları. */
  heroes: { character: Character; position: Coordinates; skill: string }[];
}

const upper = (text: string) => text.toLocaleUpperCase("tr");

function episodeTemplate(ctx: StudioContext): ReelScript {
  const { island, episode, raid, boss } = ctx;
  const captionsTail = ["Kararı yorumlarda sen ver!"];
  const cards: RuleCard[] = [];
  let shots: Shot[];
  let captions: string[];

  if (raid) {
    // Kamera akıncıların arkasından boss'a doğru bakar.
    const behind = raid.facing + Math.PI;
    const mid = { x: (raid.square.x + raid.focus.x) / 2, z: (raid.square.y + raid.focus.y) / 2 };
    const square = { x: raid.square.x, z: raid.square.y };
    const focus = { x: raid.focus.x, z: raid.focus.y };
    shots = [
      { duration: 3.5, from: { x: island.x, z: island.y, zoom: 1, yaw: 0 }, to: { ...square, zoom: 2.4, yaw: behind * 0.5 } },
      { duration: 3.5, from: { ...square, zoom: 2.6, yaw: behind * 0.5 }, to: { ...square, zoom: 9, yaw: behind + 0.25 } },
      { duration: 4, from: { ...square, zoom: 9, yaw: behind + 0.25 }, to: { ...square, zoom: 10, yaw: behind - 0.45 }, ease: "linear" },
      { duration: 3.5, from: { ...mid, zoom: 10, yaw: behind - 0.45 }, to: { ...focus, zoom: 15, yaw: behind } },
      { duration: 3.5, from: { ...focus, zoom: 15, yaw: behind }, to: { ...mid, zoom: 5.5, yaw: behind + 0.2 } },
    ];
    captions = [
      `Bölüm ${episode.number}: ${episode.title}`,
      boss ? `${boss.name} yolu kapattı!` : "Oba akına hazırlanıyor!",
      `${raid.count} akıncı meydanda saf tuttu`,
      episode.question ?? "Oba ne yapmalı?",
      ...captionsTail,
    ];
  } else {
    const village = { x: ctx.village.x, z: ctx.village.y };
    shots = [
      { duration: 4, from: { x: island.x, z: island.y, zoom: 1, yaw: 0 }, to: { ...village, zoom: 4, yaw: 0.2 } },
      { duration: 5, from: { ...village, zoom: 7, yaw: 0.3 }, to: { ...village, zoom: 9, yaw: -0.4 }, ease: "linear" },
      { duration: 5, from: { ...village, zoom: 9, yaw: -0.4 }, to: { ...village, zoom: 4, yaw: 0 } },
    ];
    captions = [`Bölüm ${episode.number}: ${episode.title}`, "Oba yola çıkıyor!", episode.question ?? "Oba ne yapmalı?", ...captionsTail];
  }

  const total = totalDuration(shots);
  if (episode.options.length > 0) cards.push({ at: total - 4.6, duration: 4.3, title: "YORUMLARA YAZ", lines: episode.options.map(upper) });
  return { template: "bolum", shots, captions, cards, hour: null };
}

/** Akın Günü'nün videoda başladığı saniye (Oba Narası) ve video boyu: zafer perdesinin sonuna kadar. */
export const AKIN_REEL_START = 5;

/**
 * Akın Günü: Oba Narası'ndan boss'un sakinleşmesine 36 saniye. Her perdede kamera o sınıfa gider: kalkan duvarı önden,
 * ok yağmuru okçuların arkasından, ocak ışığı yandan, son hamlede geniş açı, zaferde sakin boss'a yakın çekim.
 */
function raidTemplate(ctx: StudioContext): ReelScript {
  const { raid, boss, island } = ctx;
  if (!raid) return episodeTemplate(ctx);
  const behind = raid.facing + Math.PI;
  const square = { x: raid.square.x, z: raid.square.y };
  const focus = { x: raid.focus.x, z: raid.focus.y };
  const mid = { x: (raid.square.x + raid.focus.x) / 2, z: (raid.square.y + raid.focus.y) / 2 };
  const front = { x: raid.square.x * 0.35 + raid.focus.x * 0.65, z: raid.square.y * 0.35 + raid.focus.y * 0.65 };
  const shots: Shot[] = [
    // 5–9 Oba Narası: adalardan meydana iniş.
    { duration: 4, from: { x: island.x, z: island.y, zoom: 1, yaw: 0 }, to: { ...square, zoom: 4, yaw: behind + 0.4 } },
    // 9–16 Kalkan Duvarı: ön safın önünden yavaş yörünge.
    { duration: 7, from: { ...front, zoom: 13, yaw: behind + 0.5 }, to: { ...front, zoom: 15, yaw: behind - 0.3 }, ease: "linear" },
    // 16–23 Buz Oku: okçuların arkasından boss'a doğru.
    { duration: 7, from: { ...square, zoom: 13, yaw: behind }, to: { ...mid, zoom: 11, yaw: behind + 0.15 } },
    // 23–30 Ocak ışığı: yandan, saf boyunca.
    { duration: 7, from: { ...mid, zoom: 12, yaw: behind + 1.2 }, to: { ...mid, zoom: 13, yaw: behind + 1.7 }, ease: "linear" },
    // 30–35 Omuz omuza: geniş açı, bütün oba ve boss.
    { duration: 5, from: { ...mid, zoom: 9, yaw: behind + 0.6 }, to: { ...mid, zoom: 7, yaw: behind + 0.2 }, ease: "out" },
    // 35–41 Sakinleşti: dost olan boss'a yakın çekim.
    { duration: 6, from: { ...mid, zoom: 8, yaw: behind + 0.2 }, to: { ...focus, zoom: 15, yaw: behind - 0.25 } },
  ];
  const total = totalDuration(shots);
  return {
    template: "akin",
    shots,
    // Perde başlıkları ve anılan adlar ekranda kendiliğinden çıkar; buraya yazılan satırlar onlara ek altyazıdır.
    captions: [],
    cards: [{ at: total - 4.4, duration: 4.1, title: "SIRADAKİ AKINA GEL", lines: ["TAKİP ET, OBAYA KATIL", "ADIN BİR SONRAKİ AKINDA ÇIKSIN"] }],
    // İkindi: kar ve buz altın ışıkta.
    hour: 16.6,
    raidDay: { start: AKIN_REEL_START, boss: boss?.name ?? "Boss", raiders: raid.raiders },
  };
}

function joinTemplate(ctx: StudioContext): ReelScript {
  const village = { x: ctx.village.x, z: ctx.village.y };
  const portal = { x: ctx.portal.x, z: ctx.portal.y };
  // Yeni yoldaşın yolculuğu: takımadanın ortası → Kut Kapısı (ilk adım) → kendi obası.
  const shots: Shot[] = [
    { duration: 3.5, from: { x: ctx.island.x, z: ctx.island.y, zoom: 1, yaw: 0 }, to: { ...portal, zoom: 7, yaw: 0.3 } },
    { duration: 5, from: { ...portal, zoom: 9, yaw: 0.3 }, to: { ...portal, zoom: 12, yaw: -0.5 }, ease: "linear" },
    { duration: 3.5, from: { ...village, zoom: 9, yaw: -0.4 }, to: { ...village, zoom: 15, yaw: -0.1 } },
    { duration: 4, from: { ...village, zoom: 15, yaw: -0.1 }, to: { ...village, zoom: 4, yaw: 0.25 } },
  ];
  return {
    template: "katil",
    shots,
    captions: ["OBA-Tales dünyasına hoş geldin!", "Kut Kapısı'ndan ilk adımını at", "Sınıfını kura seçer, oba hep dengede", "Obada yerin hazır: katıl!"],
    cards: [
      // Sınıf adları Türkçe büyük harfle (Kalkaneri → KALKANERİ). Sınıfı platform değil kura belirler (lib/rules.ts).
      { at: 4, duration: 4.6, title: "SINIFINI KURA SEÇER", lines: [`${upper("Kalkaneri")} · SAVAŞÇI`, `${upper("Okyeli")} · OKÇU`, `${upper("Ocakcan")} · ŞİFACI`] },
      { at: 9.4, duration: 4.2, title: "ÇİFT İZ", lines: ["2 PLATFORM: BİR KADEME NADİR", "3 PLATFORM: OBA ÖNCÜLÜĞÜ"] },
    ],
    // Akşam: obada ışıklar yanar, en sıcak görüntü.
    hour: 19.4,
  };
}

/** Kut Kapısı: gece parlayan portal, çevresinde yeni gelenler. "Takip et, karakterin buradan doğsun." */
function portalTemplate(ctx: StudioContext): ReelScript {
  const portal = { x: ctx.portal.x, z: ctx.portal.y };
  const near = { x: ctx.portal.x, z: ctx.portal.y + 30 };
  const shots: Shot[] = [
    { duration: 3.2, from: { x: ctx.island.x, z: ctx.island.y, zoom: 1, yaw: 0 }, to: { ...portal, zoom: 5, yaw: 0.2 } },
    { duration: 5, from: { ...portal, zoom: 6.5, yaw: 0.2 }, to: { ...portal, zoom: 8, yaw: -1.4 }, ease: "linear" },
    { duration: 4, from: { ...near, zoom: 12, yaw: -1.4 }, to: { ...near, zoom: 16, yaw: -0.6 } },
    { duration: 3.5, from: { ...near, zoom: 16, yaw: -0.6 }, to: { ...portal, zoom: 4, yaw: 0 } },
  ];
  const count = ctx.newcomers > 0 ? `Bu hafta ${ctx.newcomers} yeni yoldaş geldi` : "Her yeni takipçi buradan gelir";
  return {
    template: "kapi",
    shots,
    captions: ["Kut Kapısı açıldı!", count, "Takip et, karakterin buradan doğsun", "Sıradaki sensin!"],
    cards: [{ at: 8.6, duration: 4.6, title: "NASIL GELİRİM?", lines: ["1. TAKİP ET", "2. YORUMA ADINI YAZ", "3. KUT KAPISI'NDAN DOĞ"] }],
    // Gece: girdap ve huzme en parlak hâlinde.
    hour: 20.5,
  };
}

/** Adsız ada: topluluğa ad koyma çağrısı. */
function islandTemplate(ctx: StudioContext): ReelScript {
  const island = ctx.unnamedIsland;
  if (!island) return joinTemplate(ctx);
  const at = { x: island.position.x, z: island.position.y };
  const shots: Shot[] = [
    { duration: 3.4, from: { x: ctx.island.x, z: ctx.island.y, zoom: 1, yaw: 0 }, to: { ...at, zoom: 2.6, yaw: 0.3 } },
    { duration: 5.5, from: { ...at, zoom: 3, yaw: 0.3 }, to: { ...at, zoom: 4.2, yaw: -1.2 }, ease: "linear" },
    { duration: 4, from: { ...at, zoom: 5, yaw: -1.2 }, to: { ...at, zoom: 2, yaw: -0.4 } },
  ];
  return {
    template: "ada",
    shots,
    captions: ["Bu adanın adı yok", `Haritacılar ${island.nickname} diyor`, "Adını sen koy!", "En beğenilen yorum kazanır"],
    cards: [{ at: 7.2, duration: 4.8, title: "ADINI SEN KOY", lines: ["YORUMA ADA İÇİN BİR AD YAZ", "EN ÇOK BEĞENİLEN KAZANIR", "HARİTADA: ADINI KOYAN @SEN"] }],
    // Akşamüstü: adalar altın ışıkta.
    hour: 17.4,
  };
}

function heroTemplate(ctx: StudioContext): ReelScript {
  const hero = ctx.hero;
  if (!hero) return joinTemplate(ctx);
  const at = { x: hero.position.x, z: hero.position.y, follow: hero.id };
  const shots: Shot[] = [
    { duration: 4, from: { ...at, zoom: 4, yaw: 0 }, to: { ...at, zoom: 12, yaw: 0.3 } },
    { duration: 4.5, from: { ...at, zoom: 18, yaw: 0.3 }, to: { ...at, zoom: 20, yaw: -0.5 }, ease: "linear" },
    { duration: 2.5, from: { ...at, zoom: 20, yaw: -0.5 }, to: { ...at, zoom: 9, yaw: -0.2 } },
  ];
  return {
    template: "kahraman",
    shots,
    captions: [hero.displayName, `${hero.title} · ${hero.rarity}`, `@${hero.handle} obada!`],
    cards: [{ at: 4.6, duration: 4.4, title: upper(hero.displayName), lines: [`SINIF: ${upper(hero.className)}`, `NADİRLİK: ${upper(hero.rarity)}`, `BÖLGE: ${upper(hero.region)}`] }],
    hour: null,
  };
}

/** Geliş sineması videoda bu saniyede başlar (önce takımadadan kapıya iniş). */
export const ARRIVAL_REEL_AT = 2;

/**
 * Karşılama: takımadadan Kut Kapısı'na iniş, kapı titrer, kahramanlar art arda ışık küresi olarak doğar, kamera obaya
 * iner ve kahramanların etrafında döner. Sonda "nasıl gelirim?" kartı.
 */
function welcomeTemplate(ctx: StudioContext): ReelScript {
  if (ctx.heroes.length === 0) return portalTemplate(ctx);
  const portal = { x: ctx.portal.x, z: ctx.portal.y };
  const village = { x: ctx.village.x, z: ctx.village.y };
  const mid = { x: (portal.x + village.x) / 2, z: (portal.z + village.z) / 2 };
  const n = ctx.heroes.length;
  const at = ARRIVAL_REEL_AT;
  const launch = at + 2.6;
  const landed = at + 4.8 + (n - 1) * ORB_STAGGER;
  const shots: Shot[] = [
    { duration: launch, from: { x: ctx.island.x, z: ctx.island.y, zoom: 1, yaw: 0 }, to: { ...portal, zoom: 7.5, yaw: 0.25 } },
    { duration: landed - launch, from: { ...portal, zoom: 7.5, yaw: 0.25 }, to: { ...mid, zoom: 5.2, yaw: 0.1 } },
    { duration: 3.6, from: { ...village, zoom: 7, yaw: 0.1 }, to: { ...village, zoom: 10, yaw: -0.35 } },
    { duration: 4.4, from: { ...village, zoom: 10, yaw: -0.35 }, to: { ...village, zoom: 6.5, yaw: 0.2 }, ease: "linear" },
  ];
  const total = totalDuration(shots);
  const names = ctx.heroes.map((h) => upper(`${h.character.displayName} · ${h.character.title}`));
  return {
    template: "karsilama",
    shots,
    captions: ["Kutada'da kimse yoktu…", "Kut Kapısı titredi", n > 1 ? `${n} kahraman doğdu!` : `${ctx.heroes[0].character.displayName} doğdu!`, "Sıradaki sen ol: takip et!"],
    cards: [
      { at: landed + 0.6, duration: Math.min(3.6, arrivalLength(n) - (landed - at) - 0.2), title: "KUTADA'NIN KAHRAMANLARI", lines: names },
      { at: total - 3.9, duration: 3.7, title: "NASIL GELİRİM?", lines: ["1. TAKİP ET", "2. KUT KAPISI'NDAN DOĞ", "3. HARİTADA KENDİNİ BUL"] },
    ],
    // Akşam: kapı ve küreler en parlak, obada ışıklar yanar.
    hour: 19.6,
    arrival: { at, heroes: ctx.heroes.map((h) => h.character.id) },
  };
}

/** Bir kahramanın yetenek bölümünün süresi; açılış ve kapanış da aynı boyda (altyazılar bölümlerle aynı anda değişir). */
export const SKILL_PART = 4.4;

/**
 * Kahraman yetenekleri: obadan sırayla her kahramanı takip eden kamera; üst yarıda portre paneli açılır, kahraman imza
 * yeteneğini oynar (egetunce kalkan ve kılıç, mhellingtr Gök Gürültüsü, Alev Hatun Bin Taş Ocağı).
 */
function skillsTemplate(ctx: StudioContext): ReelScript {
  if (ctx.heroes.length === 0) return joinTemplate(ctx);
  const village = { x: ctx.village.x, z: ctx.village.y };
  const L = SKILL_PART;
  const shots: Shot[] = [{ duration: L, from: { x: ctx.island.x, z: ctx.island.y, zoom: 1, yaw: 0 }, to: { ...village, zoom: 7, yaw: 0.2 } }];
  const skills: SkillSegment[] = [];
  ctx.heroes.forEach((h, i) => {
    const at = { x: h.position.x, z: h.position.y, follow: h.character.id };
    const yaw = 0.35 - i * 0.3;
    shots.push({ duration: L, from: { ...at, zoom: 12, yaw }, to: { ...at, zoom: 15, yaw: yaw - 0.35 }, ease: "linear" });
    skills.push({ hero: h.character, at: L * (i + 1) + 0.15, duration: L - 0.3 });
  });
  shots.push({ duration: L, from: { ...village, zoom: 8, yaw: -0.4 }, to: { ...village, zoom: 5, yaw: 0 } });
  const total = totalDuration(shots);
  return {
    template: "yetenekler",
    shots,
    captions: ["Kutada'nın kahramanları", ...ctx.heroes.map((h) => `${h.character.displayName}: ${h.skill}`), "Sen de katıl: takip et!"],
    cards: [{ at: total - L + 0.4, duration: L - 0.7, title: "SEN DE KATIL", lines: ["TAKİP ET", "KARAKTERİN KUT KAPISI'NDAN DOĞSUN", "HARİTADA KENDİNİ BUL"] }],
    hour: null,
    skills,
  };
}

export function buildTemplate(id: TemplateId, ctx: StudioContext): ReelScript {
  switch (id) {
    case "karsilama":
      return welcomeTemplate(ctx);
    case "yetenekler":
      return skillsTemplate(ctx);
    case "bolum":
      return episodeTemplate(ctx);
    case "akin":
      return raidTemplate(ctx);
    case "katil":
      return joinTemplate(ctx);
    case "kapi":
      return portalTemplate(ctx);
    case "ada":
      return islandTemplate(ctx);
    case "kahraman":
      return heroTemplate(ctx);
  }
}

/** Instagram adresinden imza: "https://www.instagram.com/oba.tales/" → "@oba.tales". */
export function signatureFrom(url: string | null): string {
  if (!url) return "";
  const handle = url.replace(/\/+$/, "").split("/").pop() ?? "";
  return handle ? `@${handle.replace(/^@/, "")}` : "";
}
