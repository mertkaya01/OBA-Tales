/**
 * ZAMANLI KATMANLAR — günlük bölümün videoda belli saniyelerde açılıp kapanan öğeleri (saf, testli):
 *
 *   kapak    "OBA-TALES · 5. GÜN" ve bölümün adı (ilk saniyeler, kapak görseli de bu)
 *   karar    dünün en çok beğenilen yorumu: ♥ sayısı, @yazan, yorumun metni
 *   sayac    büyük bir sayı ve ne olduğu ("412 ODUN · 412 beğeniyle"); sayı açılırken sayarak büyür
 *   serit    üstte kayarak gelen tek satırlık şerit ("@kara.sahin BİZİ UYARDI")
 *   kural    başlık ve satırlar (kural kartı)
 *   soru     "EN İYİ YORUM KARAR VERİR" ve seçenekler
 *
 * Ayrıca zamanlı altyazılar (her satır kendi diliminde kelime kelime), ad plakası pencereleri ve sahne saatleri.
 * Çizim: episodeDraw.ts · senaryo: episode.ts
 */
import type { CaptionState } from "./reel";

export const TONES = ["altin", "kizil", "mavi"] as const;
export type Tone = (typeof TONES)[number];

export type OverlayContent =
  | { kind: "kapak"; day: number; title: string }
  | { kind: "karar"; likes: number; handle: string; text: string }
  | { kind: "sayac"; value: number; label: string; sub: string }
  | { kind: "serit"; text: string; tone: Tone }
  | { kind: "kural"; title: string; lines: string[] }
  | { kind: "soru"; title: string; question: string; options: string[] };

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

export const TAG_MODES = ["yok", "secilen", "kadraj"] as const;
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
