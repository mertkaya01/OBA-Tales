/**
 * ZAMANLI KATMANLAR — günlük bölümün videoda belli saniyelerde açılıp kapanan öğeleri (saf, testli):
 *
 *   kapak    "OBA-TALES · 5. GÜN" ve bölümün adı (ilk saniyeler, kapak görseli de bu)
 *   karar    dünün en çok beğenilen yorumu: ♥ sayısı, @yazan, yorumun metni
 *   sayac    büyük bir sayı ve ne olduğu ("412 ODUN · 412 beğeniyle"); sayı açılırken sayarak büyür
 *   serit    üstte kayarak gelen tek satırlık şerit ("@kara.sahin BİZİ UYARDI")
 *   kural    başlık ve satırlar (kural kartı)
 *   soru     "EN İYİ YORUM KARAR VERİR" ve seçenekler
 *   liste    "DUR! ADINI BUL": obadaki bütün takipçilerin adları tam ekran (videoyu durdurup kendini arasın)
 *   cagri    kapanış çağrısı: eylem → sonuç satırları ("TAKİP ET → yarın Kut Kapısı'ndan sen doğ")
 *
 * Bölüm boyunca duran üst çubuk (ProgressBar): obanın yoldaş sayısı ve bir sonraki büyüme eşiği; dün gelenlerle dolar.
 *
 * Ayrıca zamanlı altyazılar (her satır kendi diliminde kelime kelime), ad plakası pencereleri ve sahne saatleri.
 * Çizim: episodeDraw.ts · senaryo: episode.ts
 */
import type { ClassId } from "../types";
import type { CaptionState } from "./reel";

/** Listede bir takipçi: adı ve sınıfının rengi. */
export interface ListedName {
  name: string;
  cls: ClassId | null;
}

export const TONES = ["altin", "kizil", "mavi"] as const;
export type Tone = (typeof TONES)[number];

export type OverlayContent =
  | { kind: "kapak"; day: number; title: string }
  | { kind: "karar"; likes: number; handle: string; text: string }
  | { kind: "sayac"; value: number; label: string; sub: string }
  | { kind: "serit"; text: string; tone: Tone }
  | { kind: "kural"; title: string; lines: string[] }
  | { kind: "soru"; title: string; question: string; options: string[] }
  | { kind: "liste"; title: string; sub: string; names: ListedName[] }
  | { kind: "cagri"; title: string; lines: { verb: string; result: string }[] }
  /** Sınıf kartı: rozet ("ÜÇ SINIFTAN BİRİ"), videodaki adı, oyundaki adı ve işi. Sınıfı platform değil kura belirler. */
  | { kind: "sinif"; cls: ClassId; badge: string; title: string; name: string; line: string };

export type OverlayKind = OverlayContent["kind"];

export interface TimedOverlay {
  at: number;
  duration: number;
  content: OverlayContent;
}

export interface ActiveOverlay {
  content: OverlayContent;
  /** Açılma/kapanma: 0 → 1 (tam görünür) → 0. */
  presence: number;
  /** Açıldığından beri geçen süre (sayaç bununla sayar). */
  local: number;
}

/** Katmanların açılıp kapanma süresi (saniye). */
export const OVERLAY_FADE = 0.25;

/** t anında görünen katmanlar (yazıldıkları sırayla). */
export function overlaysAt(list: readonly TimedOverlay[], t: number): ActiveOverlay[] {
  const out: ActiveOverlay[] = [];
  for (const o of list) {
    const local = t - o.at;
    if (local < 0 || local > o.duration) continue;
    const presence = Math.max(0, Math.min(1, local / OVERLAY_FADE, (o.duration - local) / OVERLAY_FADE));
    out.push({ content: o.content, presence, local });
  }
  return out;
}

/** Sayacın o anki değeri: açıldıktan sonra `COUNT_UP` saniyede sıfırdan hedefe yavaşlayarak çıkar. */
export const COUNT_UP = 0.9;
export function countValue(value: number, local: number): number {
  const k = Math.min(1, Math.max(0, local / COUNT_UP));
  return Math.round(value * (1 - (1 - k) ** 3));
}

// ── Altyazı ────────────────────────────────────────────────────────

export interface TimedCaption {
  at: number;
  duration: number;
  text: string;
}

/** Kelimeler en çok bu aralıkla belirir; satır uzunsa dilime sığsın diye hızlanır (en az MIN_INTERVAL). */
const MAX_INTERVAL = 0.3;
const MIN_INTERVAL = 0.12;

export function timedCaptionAt(list: readonly TimedCaption[], t: number): CaptionState | null {
  for (const c of list) {
    const local = t - c.at - 0.1;
    if (t < c.at || t >= c.at + c.duration) continue;
    if (local < 0 || local > c.duration - 0.25) return null;
    const words = c.text.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return null;
    const interval = Math.min(MAX_INTERVAL, Math.max(MIN_INTERVAL, (c.duration - 0.7) / words.length));
    const shown = Math.min(words.length, Math.floor(local / interval) + 1);
    return { words, shown, age: local - (shown - 1) * interval };
  }
  return null;
}

// ── Ad plakaları ───────────────────────────────────────────────────

export const TAG_MODES = ["yok", "secilen", "kadraj", "kahramanlar"] as const;
export type TagMode = (typeof TAG_MODES)[number];

export interface TagWindow {
  at: number;
  duration: number;
  mode: Exclude<TagMode, "yok">;
  /** "secilen" kipinde: kullanıcı adları ya da kimlikler. */
  handles: string[];
}

export function tagWindowAt(list: readonly TagWindow[], t: number): { window: TagWindow; presence: number } | null {
  for (const w of list) {
    const local = t - w.at;
    if (local < 0 || local > w.duration) continue;
    return { window: w, presence: Math.max(0, Math.min(1, local / OVERLAY_FADE, (w.duration - local) / OVERLAY_FADE)) };
  }
  return null;
}

// ── Sahne saatleri ─────────────────────────────────────────────────

export interface HourMark {
  at: number;
  /** null = şimdiki adalar saati. */
  hour: number | null;
}

/** t anının saati; işaret yoksa undefined (saat değiştirilmez). */
export function hourAt(list: readonly HourMark[], t: number): number | null | undefined {
  let current: number | null | undefined;
  for (const mark of list) if (mark.at <= t + 1e-6) current = mark.hour;
  return current;
}

// ── Üst çubuk ──────────────────────────────────────────────────────

/** Bölüm boyunca duran oba büyümesi çubuğu. */
export interface ProgressBar {
  /** Dünkü sayı (çubuk buradan başlar) ve bugünkü sayı. */
  from: number;
  value: number;
  /** Bir sonraki büyüme eşiği; null = bütün aşamalar açık. */
  goal: number | null;
  /** Eşikte ne olur (ör. "Gözcü kulesi"); büyük bir hedefte boş (çubukta "HEDEF" yazar). */
  reward: string;
  /** Çubuğun dolmaya başladığı saniye. */
  growAt: number;
  /** Büyük hedefe giden yoldaki büyüme aşamaları (çubukta işaret; sıradaki altta yazar). */
  milestones?: readonly { value: number; name: string }[];
  /** Çubuk bu saniyeden sonra görünür (açılış kancasında ekran sade kalsın). */
  showAt?: number;
  /** Gizemli çubuk: sayı yok, dolgu pusla örtülü (from ve value 0). */
  mystery?: boolean;
}

/** Çubuğun dolma süresi (saniye). */
export const BAR_GROW = 1.6;

/** t anında çubuğun gösterdiği sayı (dolarken yavaşlayarak), dolumun kesirli hâli ve dolma bittikten sonraki parıltı (1 → 0). */
export function barAt(bar: ProgressBar, t: number): { value: number; exact: number; flash: number } {
  const k = Math.min(1, Math.max(0, (t - bar.growAt) / BAR_GROW));
  const eased = 1 - (1 - k) ** 3;
  const after = t - bar.growAt - BAR_GROW;
  const flash = bar.value > bar.from && after >= -1e-6 ? Math.min(1, Math.max(0, 1 - after / 0.8)) : 0;
  const exact = bar.from + (bar.value - bar.from) * eased;
  return { value: Math.round(exact), exact, flash };
}

// ── Portal geçişi ──────────────────────────────────────────────────

/** Kesmeden önce portalın açılıp ekranı ışığa boğduğu süre ve kesmeden sonra ışığın çekildiği süre (saniye). */
export const PORTAL_OUT = 0.45;
export const PORTAL_IN = 0.6;

/**
 * t anında portal geçişinin evresi: −1 → 0 kesmeye doğru (portal büyür, ekran ışıklanır), 0 → 1 kesmeden sonra
 * (ışık dağılır, yeni sahne görünür). Geçiş yoksa null.
 */
export function portalAt(cuts: readonly number[], t: number): number | null {
  for (const at of cuts) {
    if (t >= at - PORTAL_OUT && t < at) return (t - at) / PORTAL_OUT;
    if (t >= at && t < at + PORTAL_IN) return (t - at) / PORTAL_IN;
  }
  return null;
}

// ── Sahnede kimler görünür ─────────────────────────────────────────

export const PEOPLE_MODES = ["hepsi", "kahramanlar", "yok"] as const;
export type PeopleMode = (typeof PEOPLE_MODES)[number];

export interface PeopleWindow {
  at: number;
  duration: number;
  mode: Exclude<PeopleMode, "hepsi">;
}

/** t anında kimler görünür (pencere yoksa herkes). */
export function peopleAt(list: readonly PeopleWindow[], t: number): PeopleMode {
  for (const w of list) if (t >= w.at && t < w.at + w.duration) return w.mode;
  return "hepsi";
}

/** "TAKİP ET → yarın kapıdan sen doğ" satırını eylem ve sonuç diye ayırır (ok ya da dikey çizgiyle). */
export function splitCallLine(line: string): { verb: string; result: string } {
  const [verb, ...rest] = line.split(/→|->|\|/);
  return { verb: verb.trim(), result: rest.join(" ").trim() };
}
