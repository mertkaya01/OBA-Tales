/**
 * BÖLÜM KİTAPLIĞI — Reel Stüdyosu'ndaki günlük bölümler bu tarayıcıda saklanır (localStorage) ve JSON dosyası olarak
 * dışa/içe aktarılır. Tarayıcı verisi silinirse ya da başka bilgisayara geçilirse bölümler dosyadan geri yüklenir;
 * önemli bölümleri dışa aktarmak iyi olur.
 */
import { defaultEpisode, normalizeEpisode, type EpisodeDoc } from "./episode";

const KEY = "oba-tales:studyo:bolumler";
const MODE_KEY = "oba-tales:studyo:kip";
/** Kitaplıkta en çok bu kadar bölüm tutulur (eskiler düşer). */
const MAX_EPISODES = 60;

export interface EpisodeLibrary {
  episodes: EpisodeDoc[];
  currentId: string;
}

/** Kitaplığı okur; yoksa (ya da okunamazsa) verilen günden boş bir bölümle başlar. */
export function loadLibrary(day = 1): EpisodeLibrary {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const data = JSON.parse(raw) as { episodes?: unknown[]; currentId?: unknown };
      const episodes = (data.episodes ?? []).map(normalizeEpisode).filter((e): e is EpisodeDoc => e !== null);
      if (episodes.length) {
        const currentId = typeof data.currentId === "string" && episodes.some((e) => e.id === data.currentId) ? data.currentId : episodes[0].id;
        return { episodes, currentId };
      }
    }
  } catch {
    // Gizli pencere ya da bozuk kayıt: boş kitaplıkla devam.
  }
  const doc = defaultEpisode(day);
  return { episodes: [doc], currentId: doc.id };
}

/** Kitaplığı yazar; yazılamazsa false (ör. gizli pencere ya da dolu depolama). */
export function saveLibrary(library: EpisodeLibrary): boolean {
  try {
    const episodes = [...library.episodes].sort((a, b) => b.day - a.day).slice(0, MAX_EPISODES);
    localStorage.setItem(KEY, JSON.stringify({ episodes, currentId: library.currentId }));
    return true;
  } catch {
    return false;
  }
}

export type StudioMode = "gunluk" | "sablon";

export function loadMode(): StudioMode {
  try {
    return localStorage.getItem(MODE_KEY) === "sablon" ? "sablon" : "gunluk";
  } catch {
    return "gunluk";
  }
}

export function saveMode(mode: StudioMode): void {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    // önemli değil
  }
}

/**
 * Videonun netliği: 3D dünyanın çizildiği tuvalin genişliği (yükseklik 16:9 oranında). Piksel hattı bunun yarısında
 * çizer, kayıt 1080 × 1920'ye tam kat büyütür. Büyüdükçe ayrıntı artar, bilgisayar daha çok çalışır.
 */
export const QUALITIES = [
  { id: "piksel", label: "Piksel (en retro)", stage: 360, note: "dünya 180 × 320" },
  { id: "dengeli", label: "Dengeli", stage: 540, note: "dünya 270 × 480" },
  { id: "net", label: "Net (önerilen)", stage: 720, note: "dünya 360 × 640" },
  { id: "cok-net", label: "Çok net", stage: 1080, note: "dünya 540 × 960, güçlü ekran kartı ister" },
] as const;
export type QualityId = (typeof QUALITIES)[number]["id"];
const QUALITY_KEY = "oba-tales:studyo:netlik";

export function loadQuality(): QualityId {
  try {
    const value = localStorage.getItem(QUALITY_KEY);
    return QUALITIES.some((q) => q.id === value) ? (value as QualityId) : "net";
  } catch {
    return "net";
  }
}

export function saveQuality(id: QualityId): void {
  try {
    localStorage.setItem(QUALITY_KEY, id);
  } catch {
    // önemli değil
  }
}

export function episodeFilename(doc: EpisodeDoc): string {
  return `oba-tales-gun-${doc.day}.json`;
}

export function episodeBlob(doc: EpisodeDoc): Blob {
  return new Blob([`${JSON.stringify({ ...doc, updatedAt: new Date().toISOString() }, null, 2)}\n`], { type: "application/json" });
}

/** Seçilen JSON dosyasından bölüm; bölüm değilse null. Yeni kimlik verilir (kitaplıktakiyle çakışmasın). */
export async function readEpisodeFile(file: File): Promise<EpisodeDoc | null> {
  if (file.size > 512 * 1024) return null;
  try {
    const doc = normalizeEpisode(JSON.parse(await file.text()));
    return doc ? { ...doc, id: Math.random().toString(36).slice(2, 10) } : null;
  } catch {
    return null;
  }
}
