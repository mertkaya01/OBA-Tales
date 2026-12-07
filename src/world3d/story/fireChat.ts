/**
 * ATEŞ BAŞI SOHBETİ — akşam ateşin çevresinde yan yana oturanlar ikişer ikişer konuşur.
 *
 *   · Eşler: aynı ateşin başında aynı halkada yan yana oturanlar (yatağının ya da oturağının açısıyla) ikişer eşlenir;
 *     tek kalan yanındakiyle konuşur. Kopuz çalan aşçı ve nöbetçi eşlenmez.
 *   · Sohbet anları eşe göre belirlenir (gün ve iki kimlikten): iki taraf da çizelgesini ayrı kurduğu hâlde aynı anda
 *     birbirine döner, aynı anda susar.
 *   · Kimi sohbet bir gülüşmeyle biter: ikisinin başının üstünde "ha ha!" yükselir (AmbientFx.tsx), sesi de duyulur
 *     (KutadaSoundDirector.tsx).
 *
 * Saf fonksiyonlardır; testleri fireChat.test.ts içinde.
 */
import { createRng, seedFrom } from "../../lib/random";
import type { Coordinates } from "../../types";
import type { WorkSpot } from "./kutadaSites";
import { DAY_SECONDS } from "./storyClock";

export interface ChatWindow {
  t0: number;
  t1: number;
  /** Gülüşmenin anı (yoksa null). */
  laugh: number | null;
}

interface Sitter {
  id: string;
  job: string;
  bed: WorkSpot;
  fire: Coordinates;
}

/** Ateş başında eşlenmeyenler: aşçı kopuz çalar, nöbetçi kampın kenarındadır. */
const LONERS: ReadonlySet<string> = new Set(["asci", "nobet"]);
/** Yan yana sayılan iki yatağın (oturağın) en büyük arası ve yatak halkalarının arası (yoldasSites.ts → BED_RINGS). */
const NEIGHBOUR = 8;
const RING_GAP = 9;
/** Gülüşmenin yükselip söndüğü süre (sn). */
export const LAUGH_SECONDS = 2.4;

export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Ateşlere göre eşler: her kimliğin konuştuğu kişi (tek kalan bir öncekiyle konuşur, o kendi eşine döner). */
export function chatPartners(sitters: Iterable<Sitter>): Map<string, string> {
  const byFire = new Map<string, Sitter[]>();
  for (const s of sitters) {
    if (LONERS.has(s.job)) continue;
    const key = `${Math.round(s.fire.x)},${Math.round(s.fire.y)}`;
    const list = byFire.get(key) ?? [];
    list.push(s);
    byFire.set(key, list);
  }
  const partners = new Map<string, string>();
  const near = (a: Sitter, b: Sitter) => Math.hypot(a.bed.at.x - b.bed.at.x, a.bed.at.y - b.bed.at.y) <= NEIGHBOUR;
  for (const list of byFire.values()) {
    // Yataklar ateşin çevresinde halka halka: önce halka, sonra açı (öndeki ya da arkadaki halkayla değil, yanındakiyle).
    const ring = (s: Sitter) => Math.round(Math.hypot(s.bed.at.x - s.fire.x, s.bed.at.y - s.fire.y) / RING_GAP);
    const angle = (s: Sitter) => Math.atan2(s.bed.at.y - s.fire.y, s.bed.at.x - s.fire.x);
    list.sort((a, b) => ring(a) - ring(b) || angle(a) - angle(b) || a.id.localeCompare(b.id));
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      const b = list[i + 1];
      if (b && ring(a) === ring(b) && near(a, b)) {
        partners.set(a.id, b.id);
        partners.set(b.id, a.id);
        i++;
        continue;
      }
      // Tek kalan yanındaki eşten birine konuşur (o kendi eşine döner).
      const prev = list[i - 1];
      if (prev && ring(prev) === ring(a) && near(prev, a)) partners.set(a.id, prev.id);
    }
  }
  return partners;
}

/** Bir eşin bütün gün boyunca sohbet anları (yalnızca akşam ve gece kullanılır). İki taraf için de aynıdır. */
export function chatWindows(day: number, key: string): ChatWindow[] {
  const rng = createRng(seedFrom("ates-sohbeti", day, key));
  const between = (lo: number, hi: number) => lo + rng.next() * (hi - lo);
  const windows: ChatWindow[] = [];
  let t = between(0, 120);
  while (t < DAY_SECONDS) {
    const t0 = t + between(70, 160);
    const t1 = t0 + between(35, 85);
    const laugh = rng.next() < 0.45 ? t0 + (t1 - t0) * between(0.4, 0.8) : null;
    windows.push({ t0, t1, laugh });
    t = t1;
  }
  return windows;
}

/** Verilen anda ya da ondan önce başlamış son sohbetin sırası (yoksa −1). Sohbetler başlangıca göre sıralıdır. */
function lastStarted(windows: readonly ChatWindow[], t: number): number {
  let lo = 0;
  let hi = windows.length - 1;
  if (hi < 0 || windows[0].t0 > t) return -1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (windows[mid].t0 <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * Gülüşmenin yaşı (0 → LAUGH_SECONDS), o an gülüşme yoksa null. Gülüşme sohbetin içindedir ve sohbetler arası
 * gülüşmeden uzundur: yalnızca son başlamış sohbete bakmak yeter.
 */
export function laughAge(windows: readonly ChatWindow[], t: number): number | null {
  const i = lastStarted(windows, t);
  const w = i >= 0 ? windows[i] : null;
  if (w?.laugh != null && t >= w.laugh && t < w.laugh + LAUGH_SECONDS) return t - w.laugh;
  return null;
}

/** (from, to] arasında bir gülüşme başladı mı (sesi için)? */
export function laughBetween(windows: readonly ChatWindow[], from: number, to: number): boolean {
  const i = lastStarted(windows, to);
  const w = i >= 0 ? windows[i] : null;
  return w?.laugh != null && w.laugh > from && w.laugh <= to;
}

/** Sohbet ederken bakılan yön: ateşten eşine doğru büyük ölçüde döner (tamamen yan dönmez, ateş de görünsün). */
export function chatYaw(fireYaw: number, toPartner: number, share = 0.75): number {
  let d = toPartner - fireYaw;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return fireYaw + d * share;
}
