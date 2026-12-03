/**
 * BÖLGE AÇILIŞI — yönetim panelinden açılan bölgenin (ilk: Pusluada) açılış sineması: hangi ziyaretçi izleyecek,
 * sinemanın akışı (sahnesi RegionOpening.tsx).
 *
 *   · Her ziyaretçi açılışı bir kez izler (tarayıcısına not düşülür); açılıştan OPENING_DAYS gün sonra gelen doğrudan
 *     açık bölgeyi görür.
 *   · Akış: Kadim Kemer'in son taşı yerine oturur → Pusluada'nın üstündeki kara bulutlar ve karartı dağılır → Dede
 *     Toygar'ın kartı. Kamera önce köprüye, sonra bütün adaya uçar (RegionOpening.tsx).
 *
 * Saf fonksiyonlardır; testleri openingState.test.ts içinde.
 */
import type { RegionId } from "../../types";

export const OPENING_DAYS = 14;
export const OPENING_SEEN_KEY = "kb-acilis-gordum";
/** Sinemanın boyu (saniye). */
export const OPENING_LENGTH = 11.5;
/** Kamera köprüden adaya bu anda geçer; karartı bu anda kalkmaya başlar ve VEIL_END'de biter. */
export const OPENING_TO_ISLAND = 2.8;
const VEIL_END = 6.4;

export interface RegionOpeningRecord {
  region: RegionId;
  at: string;
}

/** İzlenmemiş en yeni açılış (son OPENING_DAYS gün içinde); yoksa null. */
export function pendingOpening(openings: readonly RegionOpeningRecord[] | undefined, seen: ReadonlySet<string>, now: Date): RegionId | null {
  const recent = (openings ?? [])
    .filter((o) => !seen.has(o.region))
    .filter((o) => {
      const at = Date.parse(o.at);
      return Number.isFinite(at) && now.getTime() >= at && now.getTime() - at < OPENING_DAYS * 86_400_000;
    })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return recent[0]?.region ?? null;
}

export interface OpeningFrame {
  caption: string | null;
  card: boolean;
  letterbox: boolean;
  /** Bölgenin üstündeki karartı ve bulutlar (1 = tam kapalı, 0 = dağıldı). */
  veil: number;
}

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** Sinemanın t anı (saniye). */
export function openingFrame(t: number): OpeningFrame {
  const caption =
    t >= 0.6 && t < OPENING_TO_ISLAND ? "Kadim Kemer'in son taşı yerine oturdu…" : t >= OPENING_TO_ISLAND + 0.2 && t < VEIL_END ? "Pusluada'nın sisi dağılıyor…" : null;
  return {
    caption,
    card: t >= VEIL_END + 0.2 && t < OPENING_LENGTH,
    letterbox: t < OPENING_LENGTH - 0.3,
    veil: 1 - smooth((t - OPENING_TO_ISLAND) / (VEIL_END - OPENING_TO_ISLAND)),
  };
}

/** Sinema ile 3D karartının paylaştığı durum (karartı sinema başlamadan da tam kapalı durur). */
export interface OpeningRuntime {
  region: RegionId | null;
  t: number;
  /** Sinema bitti ya da atlandı: karartı kalkar. */
  done: boolean;
}

export function readSeenOpenings(): Set<string> {
  try {
    return new Set(JSON.parse(window.localStorage.getItem(OPENING_SEEN_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

export function markOpeningSeen(region: RegionId): void {
  try {
    const seen = readSeenOpenings();
    seen.add(region);
    window.localStorage.setItem(OPENING_SEEN_KEY, JSON.stringify([...seen]));
  } catch {
    // Depolama kapalıysa sinema bir sonraki ziyarette yeniden oynar.
  }
}
