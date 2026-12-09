/**
 * GÜNLÜK BÖLÜM — "OBA-Tales · N. gün" videosunun düzenlenebilir senaryosu (saf, testli).
 *
 * Bir bölüm sahnelerden oluşur. Her sahnenin:
 *   yeri        takımada, Kut Kapısı, oba, bir kahraman ya da yoldaş (kamera onu takip eder), bir ada ya da anıt
 *   kamerası    harita (ortografik piksel diorama) ya da sinema (perspektif: göz hizası, yakın plan, alçak açı, havadan)
 *   hareketi    takımadadan iniş, önceki sahneden uçuş, yaklaş, uzaklaş, etrafında dön, sabit, yana kayma
 *   altyazısı   satır satır; her satır sahnenin kendi diliminde kelime kelime belirir
 *   katmanları  kapak, dünün kararı, sayaç, şerit, kural, soru, "dur, adını bul" listesi, kapanış çağrısı (overlays.ts)
 *   ad plakaları seçilen yoldaşların ya da kadrajdakilerin üstünde adları
 *   saati       bölümün saati ya da sahneye özel (ör. düğüm gece)
 *   efekti      kahramanların Kut Kapısı'ndan doğuşu ya da bir kahramanın yetenek gösterisi
 *
 * Bölüm boyunca üstte obanın büyüme çubuğu durabilir: yoldaş sayısı (haritadan ya da elle), dün gelenlerle dolar ve bir
 * sonraki eşiği (content/growth.ts) gösterir.
 *
 * Hikâye, adlar ve düşmanlar serbest metindir; format sabittir. Metinlerde {gun} ve {baslik} bölümün günüyle ve
 * adıyla değişir (ertesi güne kopyalayınca kendiliğinden güncellenir).
 *
 * Bölüm JSON olarak saklanır (tarayıcıda ve dışa aktarılan dosyada); içe aktarılan dosya normalizeEpisode ile
 * denetlenir: bilinmeyen alanlar atılır, sayılar sınırlara çekilir, bozuk sahne ya da kart düşer.
 */
import { CLASS_IDS, WEATHERS, type Character, type ClassId, type Coordinates, type Weather } from "../types";
import { CLASSES } from "../content/classes";
import { GROWTH_STAGES, nextStage } from "../content/growth";
import {
  PEOPLE_MODES,
  splitCallLine,
  TAG_MODES,
  TONES,
  type HourMark,
  type ListedName,
  type OverlayContent,
  type PeopleMode,
  type PeopleWindow,
  type ProgressBar,
  type TagMode,
  type TagWindow,
  type TimedCaption,
  type TimedOverlay,
  type Tone,
} from "./overlays";
import type { CamPose, CinemaLens, Ease, PerformanceCue, ReelScript, Shot } from "./reel";
import type { SkillSegment } from "./skillShow";
import { isSkillId, SKILLS } from "../world3d/story/combat";

export const EPISODE_VERSION = 1;

export const MOTIONS = ["inis", "ucus", "yaklas", "uzaklas", "don", "sabit", "kayma", "dalis"] as const;
export type Motion = (typeof MOTIONS)[number];
export const MOTION_LABELS: Readonly<Record<Motion, string>> = {
  inis: "Takımadadan iniş",
  ucus: "Önceki sahneden uçuş",
  yaklas: "Yaklaş",
  uzaklas: "Uzaklaş",
  don: "Etrafında dön",
  sabit: "Sabit (hafif kayma)",
  kayma: "Yana kayma (kalabalığın önünden)",
  dalis: "Dalış (yüksekten yerin kalbine, ör. kapının ışığına)",
};

/** Sahnenin kamerası: harita ortografik piksel dioramadır; ötekiler perspektif sinema kamerası (ufuk ve gök görünür). */
export const CAMERA_STYLES = ["harita", "goz", "yakin", "alcak", "havadan"] as const;
export type CameraStyle = (typeof CAMERA_STYLES)[number];
export const CAMERA_LABELS: Readonly<Record<CameraStyle, string>> = {
  harita: "Harita (kuş bakışı diorama)",
  goz: "Göz hizası (sinema)",
  yakin: "Yakın plan, baş hizası (sinema)",
  alcak: "Alçak açı, aşağıdan (sinema)",
  havadan: "Havadan, ufuk görünür (sinema)",
};

/** Sinema kamerasında yakınlığın (1–22) uzaklık karşılığı: 22 → 5 birim (baş ve omuz), 18 → ≈12 (boy), 1 → 600 (ada). */
export function cinemaDistance(zoom: number): number {
  return 5 * 120 ** ((LIMITS.zoom.max - clampZoom(zoom)) / (LIMITS.zoom.max - LIMITS.zoom.min));
}

/** Düzenleyicide yakınlığın adı (sinema kamerasında plan adı). */
export function shotSizeLabel(zoom: number, camera: CameraStyle): string {
  if (camera === "harita") {
    if (zoom < 2) return "bütün adalar";
    if (zoom < 4) return "ada";
    if (zoom < 8) return "oba";
    if (zoom < 14) return "yakın";
    return "çok yakın";
  }
  const d = cinemaDistance(zoom);
  if (d < 9) return "baş ve omuz";
  if (d < 16) return "boy planı";
  if (d < 35) return "birkaç kişi";
  if (d < 80) return "kalabalık";
  if (d < 200) return "oba";
  return "ada";
}

/** Sinema merceği: karakter ≈ 8,3 birim boyunda; yakında baş hizasına, uzakta göğüs hizasına bakılır. */
export function lensFor(camera: Exclude<CameraStyle, "harita">, distance: number, side = 0): CinemaLens {
  const head = 4 + Math.min(2.8, 14 / distance);
  switch (camera) {
    case "goz":
      return { fov: 40, distance, look: head, rise: 1.5 + distance * 0.06, side };
    case "yakin":
      return { fov: 32, distance, look: head + 0.8, rise: 2 + distance * 0.1, side };
    case "alcak":
      return { fov: 46, distance, look: head, rise: -(head - 1.4), side };
    case "havadan":
      return { fov: 45, distance, look: 2, rise: distance * 0.3, side };
  }
}

export const DOC_OVERLAY_KINDS = ["kapak", "karar", "sayac", "serit", "kural", "soru", "liste", "cagri", "sinif"] as const;
export type DocOverlayKind = (typeof DOC_OVERLAY_KINDS)[number];
export const OVERLAY_LABELS: Readonly<Record<DocOverlayKind, string>> = {
  kapak: "Kapak yazısı (gün ve başlık)",
  karar: "Dünün kararı",
  sayac: "Sayaç",
  serit: "Şerit (alıntı, uyarı)",
  kural: "Kural kartı",
  soru: "Soru kartı",
  liste: "Dur, adını bul (bütün takipçiler)",
  cagri: "Kapanış çağrısı (takip et, beğen, yorum)",
  sinif: "Sınıf kartı (üç sınıftan biri: adı ve işi)",
};

/** Videoda sınıfların adı (oyundaki arketip adının izleyiciye tanıdık karşılığı) ve kartın alt satırı. */
export const CLASS_TITLES: Readonly<Record<ClassId, string>> = { kalkaneri: "Savaşçı", okyeli: "Okçu", ocakcan: "Şifacı" };
export const CLASS_LINES: Readonly<Record<ClassId, string>> = {
  kalkaneri: "Ön safta durur, obayı korur",
  okyeli: "Uzaktan vurur, yolu açar",
  ocakcan: "Can verir, obayı sıcak tutar",
};

/** Sahnede kimler görünür: herkes, yalnızca kahramanlar (takipçiler gizli) ya da kimse (yer tanıtımı). */
export const PEOPLE_LABELS: Readonly<Record<PeopleMode, string>> = {
  hepsi: "Herkes",
  kahramanlar: "Yalnızca kahramanlar",
  yok: "Kimse (yalnızca yer)",
};

/** Sahneye giriş: düz kesme ya da portaldan ışıklı geçiş. */
export const TRANSITIONS = ["kesme", "portal"] as const;
export type Transition = (typeof TRANSITIONS)[number];
export const TRANSITION_LABELS: Readonly<Record<Transition, string>> = { kesme: "Düz kesme", portal: "Portaldan ışıklı geçiş" };
export const TONE_LABELS: Readonly<Record<Tone, string>> = { altin: "Altın", kizil: "Kızıl", mavi: "Mavi" };
export const HOUR_CHOICES: readonly { hour: number; label: string }[] = [
  { hour: 6.5, label: "Şafak (06:30)" },
  { hour: 9, label: "Sabah (09:00)" },
  { hour: 12, label: "Öğle (12:00)" },
  { hour: 16.5, label: "İkindi (16:30)" },
  { hour: 19.5, label: "Akşam ışıkları (19:30)" },
  { hour: 22, label: "Gece (22:00)" },
  { hour: 2, label: "Gece yarısı (02:00, kahramanlar uyur)" },
];

export const WEATHER_LABELS: Readonly<Record<Weather, string>> = { acik: "Açık", kar: "Kar", tipi: "Tipi" };

export const TAG_MODE_LABELS: Readonly<Record<TagMode, string>> = {
  yok: "Yok",
  secilen: "Seçtiğim yoldaşlar",
  kadraj: "Kadrajdakiler (en yakın 10)",
  kahramanlar: "Yalnızca kahramanlar",
};

/** Bölümün içindeki kart: zamanı sahnenin başından sayılır. */
export type DocOverlay = { id: string; at: number; duration: number } & (
  | { kind: "kapak" }
  | { kind: "karar"; likes: number; handle: string; text: string }
  | { kind: "sayac"; value: number; label: string; sub: string }
  | { kind: "serit"; text: string; tone: Tone }
  | { kind: "kural"; title: string; lines: string[] }
  | { kind: "soru"; title: string; question: string; options: string[] }
  | { kind: "liste"; title: string; sub: string }
  | { kind: "cagri"; title: string; lines: string[] }
  | { kind: "sinif"; cls: ClassId }
);

export type SceneEffect =
  | { kind: "yok" }
  | { kind: "dogus"; heroes: string[] }
  | { kind: "yetenek"; hero: string }
  | { kind: "gosteri"; hero: string; skill: string };
export const EFFECT_LABELS: Readonly<Record<SceneEffect["kind"], string>> = {
  yok: "Yok",
  dogus: "Kahramanların Kut Kapısı'ndan doğuşu",
  yetenek: "Kahramanın yetenek gösterisi (üstte portre)",
  gosteri: "Kahraman yeteneğini dünyada kullanır (3D)",
};

/** Dünyadaki gösteri sahnenin başından bu kadar sonra başlar (kamera yerleşsin). */
export const SHOW_DELAY = 0.5;

export interface Scene {
  id: string;
  label: string;
  /** Saniye. */
  duration: number;
  /** Yer: "takimada", "kapi", "oba", "kahraman:<id>", "yoldas:<kullanıcı adı>", "yer:<yer kimliği>". */
  place: string;
  motion: Motion;
  /** Dünya yakınlığı: 1 = bütün adalar, 22 = en yakın. */
  zoom: number;
  /** Kameranın yörünge açısı (derece; 0 = güneyden kuzeye bakar). */
  angle: number;
  /** Harita kamerası ya da sinema kamerası (göz hizası, yakın plan, alçak açı, havadan). */
  camera: CameraStyle;
  /** Sahnenin saati; null = bölümün saati. */
  hour: number | null;
  captions: string[];
  overlays: DocOverlay[];
  tags: { mode: TagMode; handles: string[] };
  effect: SceneEffect;
  /** Sahnede kimler görünür (oba tanıtımında kimse, sınıf tanıtımında yalnızca kahramanlar). */
  people: PeopleMode;
  /** Sahneye giriş: düz kesme ya da portaldan ışıklı geçiş. */
  transition: Transition;
}

/** Bölüm boyunca üstte duran oba büyümesi çubuğu. */
export interface EpisodeBar {
  show: boolean;
  /** Obadaki yoldaş sayısı; null = haritadaki takipçi sayısı. */
  value: number | null;
  /** Dün gelen yoldaş: çubuk (sayı − dün gelen)'den dolar. */
  gained: number;
  /** Çubuğun dolmaya başladığı saniye. */
  growAt: number;
  /** Büyük hedef (ör. 100 yoldaş); null = bir sonraki büyüme eşiği. */
  goal: number | null;
  /** Çubuk bu saniyeden sonra görünür. */
  showAt: number;
  /** Gizemli çubuk: sayı yazmaz ("OBA ??? / 100"), dolgu pusla örtülü; kaç kişi olduğunu izleyen sitede görür. */
  mystery: boolean;
}

export interface EpisodeDoc {
  version: typeof EPISODE_VERSION;
  id: string;
  day: number;
  title: string;
  bar: EpisodeBar;
  /** Bölümün saati; null = şimdiki adalar saati. */
  hour: number | null;
  weather: Weather;
  scenes: Scene[];
  updatedAt: string;
}

export const LIMITS = {
  scenes: 30,
  overlays: 12,
  captions: 12,
  sceneDuration: { min: 0.5, max: 60 },
  zoom: { min: 1, max: 22 },
} as const;

export function newId(): string {
  return Math.random().toString(36).slice(2, 10);
}

// ── Varsayılan bölüm (video planındaki şablon) ─────────────────────

function overlay<K extends DocOverlay["kind"]>(kind: K, at: number, duration: number, fields: Omit<Extract<DocOverlay, { kind: K }>, "id" | "at" | "duration" | "kind">): DocOverlay {
  return { id: newId(), kind, at, duration, ...fields } as DocOverlay;
}

function scene(fields: Partial<Scene> & Pick<Scene, "label" | "duration" | "place" | "motion" | "zoom">): Scene {
  return {
    id: newId(),
    angle: 0,
    camera: "harita",
    hour: null,
    captions: [],
    overlays: [],
    tags: { mode: "yok", handles: [] },
    effect: { kind: "yok" },
    people: "hepsi",
    transition: "kesme",
    ...fields,
  };
}

/** Hazır bölümler (pilot.ts) kart ve sahneyi alanlarıyla birlikte kurar. */
export { overlay as makeOverlay, scene as makeScene };

/** Yeni bir kart: türüne göre boş alanlarla. */
export function newOverlay(kind: DocOverlayKind, at = 0): DocOverlay {
  switch (kind) {
    case "kapak":
      return overlay("kapak", at, 2.4, {});
    case "karar":
      return overlay("karar", at, 3.6, { likes: 0, handle: "", text: "" });
    case "sayac":
      return overlay("sayac", at, 4, { value: 0, label: "", sub: "" });
    case "serit":
      return overlay("serit", at, 3.5, { text: "", tone: "kizil" });
    case "kural":
      return overlay("kural", at, 5, { title: "", lines: [] });
    case "soru":
      return overlay("soru", at, 5, { title: "EN İYİ YORUM KARAR VERİR", question: "", options: [] });
    case "liste":
      return overlay("liste", at, 4.5, { title: "DUR! ADINI BUL", sub: "{sayi} yoldaş obada" });
    case "cagri":
      return overlay("cagri", at, 5, { title: "YARIN SIRA SENDE", lines: [...CALL_LINES] });
    case "sinif":
      return overlay("sinif", at, 4, { cls: "kalkaneri" });
  }
}

/** Kapanış çağrısının hazır satırları: her etkileşimin dünyada neye dönüştüğü. */
export const CALL_LINES = ["TAKİP ET → yarın Kut Kapısı'ndan sen doğ", "BEĞEN → ateşe bir odun", "YORUMA ad: YAZ → karakterinin adı olsun"] as const;

export const DEFAULT_BAR: EpisodeBar = { show: true, value: null, gained: 0, growAt: 3, goal: null, showAt: 0, mystery: false };

/** Yeni boş sahne. */
export function newScene(label = "Yeni sahne"): Scene {
  return scene({ label, duration: 5, place: "oba", motion: "sabit", zoom: 8 });
}

/** Video planındaki bölüm şablonu: açılış, dünün kararı, sahne, sayaçlar, düğüm, kurallar ve soru (≈54 sn). */
export function defaultEpisode(day = 1): EpisodeDoc {
  return {
    version: EPISODE_VERSION,
    id: newId(),
    day,
    title: "",
    bar: { ...DEFAULT_BAR },
    hour: 16.5,
    weather: "kar",
    updatedAt: new Date().toISOString(),
    scenes: [
      scene({
        label: "Açılış",
        duration: 2.5,
        place: "oba",
        motion: "inis",
        zoom: 6,
        angle: 15,
        captions: ["{gun}. gün. Dün @kullanici bir karar verdi"],
        overlays: [newOverlay("kapak", 0)],
      }),
      scene({
        label: "Dünün kararı",
        duration: 4,
        place: "oba",
        motion: "yaklas",
        zoom: 10,
        angle: 15,
        captions: ["…ve öyle oldu."],
        overlays: [overlay("karar", 0.2, 3.6, { likes: 0, handle: "kullanici", text: "Yorumun metni buraya" })],
      }),
      scene({
        label: "Sahne",
        duration: 20,
        place: "oba",
        motion: "don",
        zoom: 12,
        captions: ["Burada dünün kararı gerçekleşir", "Olaya karışan yoldaşların adları görünür", "Her birkaç saniyede yeni bir şey olsun"],
        overlays: [overlay("serit", 7, 4, { text: "@kullanici BİZİ UYARDI", tone: "kizil" })],
        tags: { mode: "kadraj", handles: [] },
      }),
      scene({
        label: "Sayaçlar",
        duration: 9,
        place: "kapi",
        motion: "sabit",
        zoom: 8,
        angle: -20,
        captions: ["Beğeniler obaya odun oldu", "Kut Kapısı'ndan yeni yoldaşlar geldi"],
        overlays: [
          overlay("sayac", 0.3, 4, { value: 0, label: "ODUN", sub: "her beğeni obaya bir odun" }),
          overlay("sayac", 4.6, 4.1, { value: 0, label: "YENİ YOLDAŞ", sub: "dün Kut Kapısı'ndan geldi" }),
        ],
        tags: { mode: "kadraj", handles: [] },
      }),
      scene({
        label: "Düğüm",
        duration: 7,
        place: "yer:kartalyuva",
        motion: "yaklas",
        zoom: 4,
        hour: 22,
        captions: ["Sonra…", "karanlıkta bir şey kıpırdadı"],
      }),
      scene({
        label: "Kurallar ve soru",
        duration: 11,
        place: "oba",
        motion: "sabit",
        zoom: 7,
        angle: 10,
        captions: ["Takip et, yarın kapıdan sen geç", "En çok beğenilen yorum kararı verir"],
        overlays: [
          overlay("kural", 0.2, 5.2, { title: "NASIL KATILIRIM?", lines: ["TAKİP ET", "YARIN KUT KAPISI'NDAN SEN DOĞ"] }),
          overlay("soru", 5.6, 5.2, { title: "EN İYİ YORUM KARAR VERİR", question: "Oba ne yapsın?", options: ["A) …", "B) …"] }),
        ],
      }),
    ],
  };
}

/** Ertesi günün bölümü: aynı sahne düzeni, gün bir fazla, yeni kimlik, başlık boş. */
export function nextDayEpisode(doc: EpisodeDoc): EpisodeDoc {
  const copy = structuredClone(doc);
  return {
    ...copy,
    id: newId(),
    day: doc.day + 1,
    title: "",
    updatedAt: new Date().toISOString(),
    scenes: copy.scenes.map((s) => ({ ...s, id: newId(), overlays: s.overlays.map((o) => ({ ...o, id: newId() })) })),
  };
}

// ── Denetim (içe aktarılan ya da tarayıcıdan okunan JSON) ──────────

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown, min: number, max: number, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback);
const str = (v: unknown, max: number, fallback = "") => (typeof v === "string" ? v.slice(0, max) : fallback);
const strList = (v: unknown, maxItems: number, maxLength: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, maxItems).map((x) => x.slice(0, maxLength)) : []);
const pick = <T extends string>(v: unknown, options: readonly T[], fallback: T): T => (options.includes(v as T) ? (v as T) : fallback);
const id = (v: unknown) => (typeof v === "string" && /^[\w-]{1,40}$/.test(v) ? v : newId());

function normalizeOverlay(raw: unknown): DocOverlay | null {
  if (!isRecord(raw)) return null;
  const kind = raw.kind;
  if (!DOC_OVERLAY_KINDS.includes(kind as DocOverlayKind)) return null;
  const base = { id: id(raw.id), at: num(raw.at, 0, 60, 0), duration: num(raw.duration, 0.4, 30, 3) };
  switch (kind as DocOverlayKind) {
    case "kapak":
      return { ...base, kind: "kapak" };
    case "karar":
      return { ...base, kind: "karar", likes: Math.round(num(raw.likes, 0, 1e9, 0)), handle: str(raw.handle, 40), text: str(raw.text, 200) };
    case "sayac":
      return { ...base, kind: "sayac", value: Math.round(num(raw.value, 0, 1e9, 0)), label: str(raw.label, 30), sub: str(raw.sub, 60) };
    case "serit":
      return { ...base, kind: "serit", text: str(raw.text, 60), tone: pick(raw.tone, TONES, "kizil") };
    case "kural":
      return { ...base, kind: "kural", title: str(raw.title, 40), lines: strList(raw.lines, 5, 50) };
    case "soru":
      return { ...base, kind: "soru", title: str(raw.title, 40), question: str(raw.question, 80), options: strList(raw.options, 4, 40) };
    case "liste":
      return { ...base, kind: "liste", title: str(raw.title, 40), sub: str(raw.sub, 60) };
    case "cagri":
      return { ...base, kind: "cagri", title: str(raw.title, 40), lines: strList(raw.lines, 4, 60) };
    case "sinif":
      return { ...base, kind: "sinif", cls: pick(raw.cls, CLASS_IDS, "kalkaneri") };
  }
}

function normalizeBar(raw: unknown): EpisodeBar {
  if (!isRecord(raw)) return { ...DEFAULT_BAR, show: false };
  return {
    show: raw.show === true,
    value: raw.value === null || raw.value === undefined ? null : Math.round(num(raw.value, 0, 1e6, 0)),
    gained: Math.round(num(raw.gained, 0, 1e6, 0)),
    growAt: num(raw.growAt, 0, 600, DEFAULT_BAR.growAt),
    goal: raw.goal === null || raw.goal === undefined ? null : Math.round(num(raw.goal, 1, 1e6, 100)),
    showAt: num(raw.showAt, 0, 600, 0),
    mystery: raw.mystery === true,
  };
}

function normalizeEffect(raw: unknown): SceneEffect {
  if (!isRecord(raw)) return { kind: "yok" };
  if (raw.kind === "dogus") return { kind: "dogus", heroes: strList(raw.heroes, 10, 40) };
  if (raw.kind === "yetenek" && typeof raw.hero === "string") return { kind: "yetenek", hero: raw.hero.slice(0, 40) };
  if (raw.kind === "gosteri" && typeof raw.hero === "string" && typeof raw.skill === "string") return { kind: "gosteri", hero: raw.hero.slice(0, 40), skill: raw.skill.slice(0, 40) };
  return { kind: "yok" };
}

function normalizeScene(raw: unknown): Scene | null {
  if (!isRecord(raw)) return null;
  const tags = isRecord(raw.tags) ? raw.tags : {};
  return {
    id: id(raw.id),
    label: str(raw.label, 40, "Sahne"),
    duration: num(raw.duration, LIMITS.sceneDuration.min, LIMITS.sceneDuration.max, 5),
    place: str(raw.place, 80, "oba") || "oba",
    motion: pick(raw.motion, MOTIONS, "sabit"),
    zoom: num(raw.zoom, LIMITS.zoom.min, LIMITS.zoom.max, 8),
    angle: num(raw.angle, -360, 360, 0),
    camera: pick(raw.camera, CAMERA_STYLES, "harita"),
    hour: raw.hour === null || raw.hour === undefined ? null : num(raw.hour, 0, 24, 12),
    captions: strList(raw.captions, LIMITS.captions, 160),
    overlays: (Array.isArray(raw.overlays) ? raw.overlays : []).map(normalizeOverlay).filter((o): o is DocOverlay => o !== null).slice(0, LIMITS.overlays),
    tags: { mode: pick(tags.mode, TAG_MODES, "yok"), handles: strList(tags.handles, 20, 40) },
    effect: normalizeEffect(raw.effect),
    people: pick(raw.people, PEOPLE_MODES, "hepsi"),
    transition: pick(raw.transition, TRANSITIONS, "kesme"),
  };
}

/** JSON'dan bölüm (bozuk alanlar düzeltilir); bölüm değilse null. */
export function normalizeEpisode(raw: unknown): EpisodeDoc | null {
  if (!isRecord(raw) || !Array.isArray(raw.scenes)) return null;
  const scenes = raw.scenes.map(normalizeScene).filter((s): s is Scene => s !== null).slice(0, LIMITS.scenes);
  if (scenes.length === 0) return null;
  return {
    version: EPISODE_VERSION,
    id: id(raw.id),
    day: Math.round(num(raw.day, 0, 9999, 1)),
    title: str(raw.title, 60),
    bar: normalizeBar(raw.bar),
    hour: raw.hour === null ? null : num(raw.hour, 0, 24, 17),
    weather: pick(raw.weather, WEATHERS, "kar"),
    scenes,
    updatedAt: str(raw.updatedAt, 40) || new Date().toISOString(),
  };
}

// ── Zaman ──────────────────────────────────────────────────────────

export function episodeDuration(doc: EpisodeDoc): number {
  return doc.scenes.reduce((sum, s) => sum + s.duration, 0);
}

/** Her sahnenin başladığı saniye. */
export function sceneStarts(doc: EpisodeDoc): number[] {
  const starts: number[] = [];
  let t = 0;
  for (const s of doc.scenes) {
    starts.push(t);
    t += s.duration;
  }
  return starts;
}

/** t anındaki sahnenin sırası. */
export function sceneIndexAt(doc: EpisodeDoc, t: number): number {
  const starts = sceneStarts(doc);
  let index = 0;
  for (let i = 0; i < starts.length; i++) if (starts[i] <= t + 1e-6) index = i;
  return index;
}

/** Metindeki {gun} ve {baslik} yer tutucularını doldurur. */
export function fillText(text: string, doc: Pick<EpisodeDoc, "day" | "title">): string {
  return text.replace(/\{gun\}/gi, String(doc.day)).replace(/\{baslik\}/gi, doc.title);
}

/** Saniyede bu kadar kelimeden hızlı okunmaz (altyazı uyarısı). */
const WORDS_PER_SECOND = 3.2;

/** Düzenleyicide gösterilen uyarılar: uzunluk, sığmayan altyazı ve kartlar, boş alanlar. */
export function episodeWarnings(doc: EpisodeDoc): string[] {
  const warnings: string[] = [];
  const total = episodeDuration(doc);
  if (total > 90) warnings.push(`Bölüm ${Math.round(total)} saniye: ilk haftalarda 55–65 saniye daha iyi tutar.`);
  if (!doc.title.trim()) warnings.push("Bölümün adı boş: kapak yazısında yalnızca gün görünür.");
  doc.scenes.forEach((s, i) => {
    const name = `${i + 1}. sahne (${s.label})`;
    const words = s.captions.join(" ").split(/\s+/).filter(Boolean).length;
    if (words / s.duration > WORDS_PER_SECOND) warnings.push(`${name}: altyazı bu süreye sığmıyor (${words} kelime, ${s.duration} sn). Süreyi uzat ya da metni kısalt.`);
    for (const o of s.overlays) {
      if (o.at >= s.duration) warnings.push(`${name}: "${OVERLAY_LABELS[o.kind]}" kartı sahne bittikten sonra başlıyor, görünmez.`);
      else if (o.at + o.duration > s.duration + 0.05) warnings.push(`${name}: "${OVERLAY_LABELS[o.kind]}" kartı sahneden taşıyor, sahne bitince kapanır.`);
      if (o.kind === "karar" && !o.handle.trim()) warnings.push(`${name}: dünün kararında yorumu yazanın adı boş.`);
    }
    if (s.tags.mode === "secilen" && s.tags.handles.length === 0) warnings.push(`${name}: ad plakası için yoldaş seçilmedi.`);
  });
  return warnings;
}

// ── Derleme: bölüm → reel senaryosu ────────────────────────────────

export interface PlaceTarget {
  x: number;
  y: number;
  /** Kamera bu karakteri takip eder. */
  follow?: string;
  /** Yerin kalbinin zeminden yüksekliği (ör. Kut Kapısı'nın girdabı); dalış çekimi oraya girer. */
  heart?: number;
}

export interface CompileEnv {
  /** Takımadanın ortası (iniş çekimlerinin başladığı yer). */
  overview: Coordinates;
  /** Yer kimliğini dünyadaki noktaya çevirir; bulunamazsa null (takımada kullanılır). */
  resolve: (place: string) => PlaceTarget | null;
  heroById: (id: string) => Character | undefined;
  /** Doğuş efektinde kahraman seçilmemişse: gelmiş kahramanların hepsi (geliş sırası). */
  arrivedHeroes: readonly string[];
  /** Obadaki takipçiler (katılış sırasıyla): "dur, adını bul" listesi ve üst çubuğun sayısı. */
  followers?: readonly ListedName[];
}

const DEG = Math.PI / 180;
/**
 * Doğuş sahnesinde geliş sinemasının ilk saniyesi (oyunda kameranın kapıya uçuşu) atlanır: stüdyonun kendi kamerası
 * var, kapı sahne açılır açılmaz parlamaya başlar (sinemanın 1,0. saniyesi sahnenin 0,4. saniyesine düşer).
 */
const ARRIVAL_LEAD = 0.6;
const clampZoom = (z: number) => Math.min(LIMITS.zoom.max, Math.max(LIMITS.zoom.min, z));

/** Sinema sahnesinin çekimi: mercek uçlar arasında yumuşakça değişir (uzaklık, yükseklik, yana kayma). */
function cinemaShot(s: Scene, camera: Exclude<CameraStyle, "harita">, target: PlaceTarget, previous: CamPose | null): Shot {
  const yaw = s.angle * DEG;
  const zoom = clampZoom(s.zoom);
  const distance = cinemaDistance(zoom);
  const at = { x: target.x, z: target.y, zoom, ...(target.follow ? { follow: target.follow } : {}) };
  const lens = (d: number, side = 0) => lensFor(camera, d, side);
  const sky = (d: number) => lensFor("havadan", d);
  let from: CamPose;
  let to: CamPose = { ...at, yaw, lens: lens(distance) };
  let ease: Ease = "inOut";
  switch (s.motion) {
    case "inis":
      // Vinç inişi: yükseklerden ufku göstererek göz hizasına.
      from = { ...at, yaw: yaw + 0.5, lens: sky(Math.max(420, distance * 4)) };
      break;
    case "ucus":
      // Önceki sinema çekiminden kesintisiz; harita çekiminden geliyorsa onun baktığı yerin üstünden alçalır.
      from = previous?.lens ? previous : { x: previous?.x ?? at.x, z: previous?.z ?? at.z, zoom, yaw: yaw + 0.4, lens: sky(Math.max(380, distance * 3)) };
      break;
    case "yaklas":
      from = { ...at, yaw: yaw + 0.15, lens: lens(distance * 1.9) };
      ease = "out";
      break;
    case "uzaklas":
      from = { ...at, yaw, lens: lens(distance) };
      to = { ...at, yaw: yaw - 0.15, lens: lens(distance * 1.9) };
      break;
    case "don":
      from = { ...at, yaw, lens: lens(distance) };
      to = { ...at, yaw: yaw - 1.1, lens: lens(distance) };
      ease = "linear";
      break;
    case "sabit":
      from = { ...at, yaw, lens: lens(distance) };
      to = { ...at, yaw: yaw - 0.08, lens: lens(distance * 0.95) };
      ease = "linear";
      break;
    case "kayma":
      from = { ...at, yaw, lens: lens(distance, -distance * 0.7) };
      to = { ...at, yaw, lens: lens(distance, distance * 0.7) };
      ease = "linear";
      break;
    case "dalis": {
      // Yüksekten, biraz yandan başlar; hızlanarak yerin kalbine (kapının ışığına) göz hizasında yaklaşır. Işık ekranı
      // kaplayınca durur (daha yakında halkanın arkası görünür): içeri giriş portal geçişiyle olur.
      const heart = target.heart ?? lens(distance).look;
      const far = distance * 2.6;
      from = { ...at, yaw: yaw + 0.35, lens: { fov: 46, distance: far, look: heart, rise: far * 0.62, pitched: true } };
      to = { ...at, yaw, lens: { fov: 54, distance: Math.max(4, heart * 0.8), look: heart, rise: 1, pitched: true } };
      ease = "in";
      break;
    }
  }
  return { duration: s.duration, from, to, ease };
}

function sceneShot(s: Scene, target: PlaceTarget, previous: CamPose | null, overview: Coordinates): Shot {
  if (s.camera !== "harita") return cinemaShot(s, s.camera, target, previous);
  const yaw = s.angle * DEG;
  const zoom = clampZoom(s.zoom);
  const at = { x: target.x, z: target.y, ...(target.follow ? { follow: target.follow } : {}) };
  const wide = clampZoom(zoom / 2.2);
  const top: CamPose = { x: overview.x, z: overview.y, zoom: 1, yaw: 0 };
  let from: CamPose;
  let to: CamPose;
  let ease: Ease = "inOut";
  switch (s.motion) {
    case "inis":
      from = top;
      to = { ...at, zoom, yaw };
      break;
    case "ucus":
      // Sinema çekiminden geliyorsa merceği bırakır, onun baktığı yerden biraz uzakta başlar.
      from = previous ? (previous.lens ? { x: previous.x, z: previous.z, zoom: wide, yaw: previous.yaw } : previous) : top;
      to = { ...at, zoom, yaw };
      break;
    case "yaklas":
      from = { ...at, zoom: wide, yaw: yaw + 0.2 };
      to = { ...at, zoom, yaw };
      ease = "out";
      break;
    case "dalis":
      from = { ...at, zoom: wide, yaw: yaw + 0.3 };
      to = { ...at, zoom: clampZoom(zoom * 1.8), yaw };
      ease = "in";
      break;
    case "uzaklas":
      from = { ...at, zoom, yaw };
      to = { ...at, zoom: wide, yaw: yaw - 0.2 };
      break;
    case "kayma": {
      // Ekranın yatayında kayar: kameranın sağı (cos yaw, −sin yaw) yönünde, yakınlığa göre birkaç karakter boyu.
      const reach = 160 / zoom;
      from = { ...at, x: at.x - Math.cos(yaw) * reach, z: at.z + Math.sin(yaw) * reach, zoom, yaw };
      to = { ...at, x: at.x + Math.cos(yaw) * reach, z: at.z - Math.sin(yaw) * reach, zoom, yaw };
      ease = "linear";
      break;
    }
    case "don":
      from = { ...at, zoom, yaw };
      to = { ...at, zoom: clampZoom(zoom * 1.08), yaw: yaw - 1.1 };
      ease = "linear";
      break;
    case "sabit":
      from = { ...at, zoom, yaw };
      to = { ...at, zoom: clampZoom(zoom * 1.03), yaw: yaw - 0.12 };
      ease = "linear";
      break;
  }
  return { duration: s.duration, from, to, ease };
}

function overlayContent(o: DocOverlay, doc: EpisodeDoc, followers: readonly ListedName[]): OverlayContent {
  const fill = (text: string) => fillText(text, doc).replace(/\{sayi\}/gi, String(followers.length));
  switch (o.kind) {
    case "kapak":
      return { kind: "kapak", day: doc.day, title: doc.title };
    case "karar":
      return { kind: "karar", likes: o.likes, handle: fill(o.handle).replace(/^@+/, ""), text: fill(o.text) };
    case "sayac":
      return { kind: "sayac", value: o.value, label: fill(o.label), sub: fill(o.sub) };
    case "serit":
      return { kind: "serit", text: fill(o.text), tone: o.tone };
    case "kural":
      return { kind: "kural", title: fill(o.title), lines: o.lines.map(fill).filter((l) => l.trim()) };
    case "soru":
      return { kind: "soru", title: fill(o.title), question: fill(o.question), options: o.options.map(fill).filter((l) => l.trim()) };
    case "liste":
      return { kind: "liste", title: fill(o.title), sub: fill(o.sub), names: [...followers] };
    case "cagri":
      return { kind: "cagri", title: fill(o.title), lines: o.lines.map(fill).filter((l) => l.trim()).map(splitCallLine) };
    case "sinif": {
      const c = CLASSES[o.cls];
      return { kind: "sinif", cls: o.cls, badge: "Üç sınıftan biri", title: CLASS_TITLES[o.cls], name: c.name, line: CLASS_LINES[o.cls] };
    }
  }
}

/**
 * Üst çubuk: yoldaş sayısı, dünkü sayı ve hedef. Hedef verilmemişse bir sonraki büyüme eşiği; verilmişse (ör. 100)
 * yoldaki büyüme aşamaları çubukta işaretlenir.
 */
export function compileBar(bar: EpisodeBar, followerCount: number): ProgressBar | null {
  if (!bar.show) return null;
  const timing = { growAt: bar.growAt, ...(bar.showAt > 0 ? { showAt: bar.showAt } : {}) };
  // Gizemli çubukta sayı senaryoya hiç girmez: çizimde de yanlışlıkla görünemez.
  if (bar.mystery) {
    const goal = bar.goal ?? 100;
    const milestones = GROWTH_STAGES.filter((s) => s.threshold < goal).map((s) => ({ value: s.threshold, name: s.name }));
    return { from: 0, value: 0, goal, reward: "", milestones, mystery: true, ...timing };
  }
  const value = bar.value ?? followerCount;
  const from = Math.max(0, value - bar.gained);
  if (bar.goal !== null) {
    const milestones = GROWTH_STAGES.filter((s) => s.threshold < bar.goal!).map((s) => ({ value: s.threshold, name: s.name }));
    return { from, value, goal: bar.goal, reward: "", milestones, ...timing };
  }
  const next = nextStage(value);
  return { from, value, goal: next?.threshold ?? null, reward: next?.name ?? "Bütün aşamalar açık", ...timing };
}

/** Bölümü stüdyonun oynattığı senaryoya çevirir. */
export function compileEpisode(doc: EpisodeDoc, env: CompileEnv): ReelScript {
  const shots: Shot[] = [];
  const timedCaptions: TimedCaption[] = [];
  const overlays: TimedOverlay[] = [];
  const tags: TagWindow[] = [];
  const hours: HourMark[] = [];
  const skills: SkillSegment[] = [];
  const performances: PerformanceCue[] = [];
  const portals: number[] = [];
  const people: PeopleWindow[] = [];
  let arrival: ReelScript["arrival"];
  let start = 0;
  let previous: CamPose | null = null;

  const starts = sceneStarts(doc);
  const total = episodeDuration(doc);
  /** Bu sahneden sonra kahramanların görünmediği ilk sahnenin başı (yoksa bölümün sonu). */
  const heroesGoneAfter = (index: number) => {
    const next = doc.scenes.findIndex((s, j) => j > index && s.people === "yok");
    return next < 0 ? total : starts[next];
  };

  for (const [index, s] of doc.scenes.entries()) {
    const target = env.resolve(s.place) ?? { x: env.overview.x, y: env.overview.y };
    const shot = sceneShot(s, target, previous, env.overview);
    shots.push(shot);
    previous = shot.to;

    const lines = s.captions.map((c) => fillText(c, doc).trim()).filter(Boolean);
    const slot = s.duration / Math.max(1, lines.length);
    lines.forEach((text, i) => timedCaptions.push({ at: start + i * slot, duration: slot, text }));

    for (const o of s.overlays) {
      const at = Math.min(Math.max(0, o.at), Math.max(0, s.duration - 0.3));
      const duration = Math.max(0.4, Math.min(o.duration, s.duration - at));
      overlays.push({ at: start + at, duration, content: overlayContent(o, doc, env.followers ?? []) });
    }

    if (s.tags.mode !== "yok") tags.push({ at: start, duration: s.duration, mode: s.tags.mode, handles: s.tags.handles.map((h) => h.trim().replace(/^@+/, "")).filter(Boolean) });
    hours.push({ at: start, hour: s.hour ?? doc.hour });
    if (s.transition === "portal" && start > 0) portals.push(start);
    if (s.people !== "hepsi") people.push({ at: start, duration: s.duration, mode: s.people });

    if (s.effect.kind === "dogus" && !arrival) {
      const heroes = (s.effect.heroes.length ? s.effect.heroes : env.arrivedHeroes).filter((h) => env.heroById(h));
      if (heroes.length) arrival = { at: start - ARRIVAL_LEAD, heroes };
    } else if (s.effect.kind === "yetenek") {
      const hero = env.heroById(s.effect.hero);
      if (hero && s.duration > 1) skills.push({ hero, at: start + 0.15, duration: s.duration - 0.3 });
    } else if (s.effect.kind === "gosteri") {
      const { hero, skill } = s.effect;
      if (env.heroById(hero) && isSkillId(skill) && SKILLS[skill].hero === hero) {
        // Kahraman sahnenin başından gösteri yerinde durur (koşusu görünmez), bitince kahramanların görünmediği bir
        // sahneye kadar orada bekler: dönüş yolu sonraki sahnelerin kadrajına girmesin.
        const at = start + SHOW_DELAY;
        performances.push({ hero, skill, at, early: SHOW_DELAY + 0.1, stay: Math.max(0, heroesGoneAfter(index) - at - SKILLS[skill].length) });
      }
    }
    start += s.duration;
  }

  const bar = compileBar(doc.bar, env.followers?.length ?? 0);
  return {
    template: "gunluk",
    ...(bar ? { bar } : {}),
    shots,
    captions: [],
    cards: [],
    hour: doc.hour,
    timedCaptions,
    overlays,
    tags,
    hours,
    ...(arrival ? { arrival } : {}),
    ...(skills.length ? { skills } : {}),
    ...(performances.length ? { performances } : {}),
    ...(portals.length ? { portals } : {}),
    ...(people.length ? { people } : {}),
  };
}
