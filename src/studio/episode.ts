/**
 * GÜNLÜK BÖLÜM — "OBA-Tales · N. gün" videosunun düzenlenebilir senaryosu (saf, testli).
 *
 * Bir bölüm sahnelerden oluşur. Her sahnenin:
 *   yeri        takımada, Kut Kapısı, oba, bir kahraman ya da yoldaş (kamera onu takip eder), bir ada ya da anıt
 *   hareketi    takımadadan iniş, önceki sahneden uçuş, yaklaş, uzaklaş, etrafında dön, sabit
 *   altyazısı   satır satır; her satır sahnenin kendi diliminde kelime kelime belirir
 *   katmanları  kapak, dünün kararı, sayaç, şerit, kural, soru (overlays.ts)
 *   ad plakaları seçilen yoldaşların ya da kadrajdakilerin üstünde adları
 *   saati       bölümün saati ya da sahneye özel (ör. düğüm gece)
 *   efekti      kahramanların Kut Kapısı'ndan doğuşu ya da bir kahramanın yetenek gösterisi
 *
 * Hikâye, adlar ve düşmanlar serbest metindir; format sabittir. Metinlerde {gun} ve {baslik} bölümün günüyle ve
 * adıyla değişir (ertesi güne kopyalayınca kendiliğinden güncellenir).
 *
 * Bölüm JSON olarak saklanır (tarayıcıda ve dışa aktarılan dosyada); içe aktarılan dosya normalizeEpisode ile
 * denetlenir: bilinmeyen alanlar atılır, sayılar sınırlara çekilir, bozuk sahne ya da kart düşer.
 */
import { WEATHERS, type Character, type Coordinates, type Weather } from "../types";
import { TAG_MODES, TONES, type HourMark, type OverlayContent, type TagMode, type TagWindow, type TimedCaption, type TimedOverlay, type Tone } from "./overlays";
import type { CamPose, Ease, PerformanceCue, ReelScript, Shot } from "./reel";
import type { SkillSegment } from "./skillShow";
import { isSkillId, SKILLS } from "../world3d/story/combat";

export const EPISODE_VERSION = 1;

export const MOTIONS = ["inis", "ucus", "yaklas", "uzaklas", "don", "sabit"] as const;
export type Motion = (typeof MOTIONS)[number];
export const MOTION_LABELS: Readonly<Record<Motion, string>> = {
  inis: "Takımadadan iniş",
  ucus: "Önceki sahneden uçuş",
  yaklas: "Yaklaş",
  uzaklas: "Uzaklaş",
  don: "Etrafında dön",
  sabit: "Sabit (hafif kayma)",
};

export const DOC_OVERLAY_KINDS = ["kapak", "karar", "sayac", "serit", "kural", "soru"] as const;
export type DocOverlayKind = (typeof DOC_OVERLAY_KINDS)[number];
export const OVERLAY_LABELS: Readonly<Record<DocOverlayKind, string>> = {
  kapak: "Kapak yazısı (gün ve başlık)",
  karar: "Dünün kararı",
  sayac: "Sayaç",
  serit: "Şerit (alıntı, uyarı)",
  kural: "Kural kartı",
  soru: "Soru kartı",
};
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

export const TAG_MODE_LABELS: Readonly<Record<TagMode, string>> = { yok: "Yok", secilen: "Seçtiğim yoldaşlar", kadraj: "Kadrajdakiler (en yakın 10)" };

/** Bölümün içindeki kart: zamanı sahnenin başından sayılır. */
export type DocOverlay = { id: string; at: number; duration: number } & (
  | { kind: "kapak" }
  | { kind: "karar"; likes: number; handle: string; text: string }
  | { kind: "sayac"; value: number; label: string; sub: string }
  | { kind: "serit"; text: string; tone: Tone }
  | { kind: "kural"; title: string; lines: string[] }
  | { kind: "soru"; title: string; question: string; options: string[] }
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
  /** Sahnenin saati; null = bölümün saati. */
  hour: number | null;
  captions: string[];
  overlays: DocOverlay[];
  tags: { mode: TagMode; handles: string[] };
  effect: SceneEffect;
}

export interface EpisodeDoc {
  version: typeof EPISODE_VERSION;
  id: string;
  day: number;
  title: string;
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
  return { id: newId(), angle: 0, hour: null, captions: [], overlays: [], tags: { mode: "yok", handles: [] }, effect: { kind: "yok" }, ...fields };
}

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
  }
}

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
  }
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
    hour: raw.hour === null || raw.hour === undefined ? null : num(raw.hour, 0, 24, 12),
    captions: strList(raw.captions, LIMITS.captions, 160),
    overlays: (Array.isArray(raw.overlays) ? raw.overlays : []).map(normalizeOverlay).filter((o): o is DocOverlay => o !== null).slice(0, LIMITS.overlays),
    tags: { mode: pick(tags.mode, TAG_MODES, "yok"), handles: strList(tags.handles, 20, 40) },
    effect: normalizeEffect(raw.effect),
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
}

export interface CompileEnv {
  /** Takımadanın ortası (iniş çekimlerinin başladığı yer). */
  overview: Coordinates;
  /** Yer kimliğini dünyadaki noktaya çevirir; bulunamazsa null (takımada kullanılır). */
  resolve: (place: string) => PlaceTarget | null;
  heroById: (id: string) => Character | undefined;
  /** Doğuş efektinde kahraman seçilmemişse: gelmiş kahramanların hepsi (geliş sırası). */
  arrivedHeroes: readonly string[];
}

const DEG = Math.PI / 180;
const clampZoom = (z: number) => Math.min(LIMITS.zoom.max, Math.max(LIMITS.zoom.min, z));

function sceneShot(s: Scene, target: PlaceTarget, previous: CamPose | null, overview: Coordinates): Shot {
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
      from = previous ?? top;
      to = { ...at, zoom, yaw };
      break;
    case "yaklas":
      from = { ...at, zoom: wide, yaw: yaw + 0.2 };
      to = { ...at, zoom, yaw };
      ease = "out";
      break;
    case "uzaklas":
      from = { ...at, zoom, yaw };
      to = { ...at, zoom: wide, yaw: yaw - 0.2 };
      break;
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

function overlayContent(o: DocOverlay, doc: EpisodeDoc): OverlayContent {
  const fill = (text: string) => fillText(text, doc);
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
  }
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
  let arrival: ReelScript["arrival"];
  let start = 0;
  let previous: CamPose | null = null;

  for (const s of doc.scenes) {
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
      overlays.push({ at: start + at, duration, content: overlayContent(o, doc) });
    }

    if (s.tags.mode !== "yok") tags.push({ at: start, duration: s.duration, mode: s.tags.mode, handles: s.tags.handles.map((h) => h.trim().replace(/^@+/, "")).filter(Boolean) });
    hours.push({ at: start, hour: s.hour ?? doc.hour });

    if (s.effect.kind === "dogus" && !arrival) {
      const heroes = (s.effect.heroes.length ? s.effect.heroes : env.arrivedHeroes).filter((h) => env.heroById(h));
      if (heroes.length) arrival = { at: start + 0.4, heroes };
    } else if (s.effect.kind === "yetenek") {
      const hero = env.heroById(s.effect.hero);
      if (hero && s.duration > 1) skills.push({ hero, at: start + 0.15, duration: s.duration - 0.3 });
    } else if (s.effect.kind === "gosteri") {
      const { hero, skill } = s.effect;
      if (env.heroById(hero) && isSkillId(skill) && SKILLS[skill].hero === hero) performances.push({ hero, skill, at: start + SHOW_DELAY });
    }
    start += s.duration;
  }

  return {
    template: "gunluk",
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
  };
}
