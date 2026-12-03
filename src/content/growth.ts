/**
 * OBA BÜYÜMESİ — haritadaki takipçi (yoldaş) sayısı eşikleri aştıkça Kutada'da yeni yapılar kurulur. Son eşikte Kadim
 * Kemer karşı kıyıya ulaşır ve Pusluada açılmaya hazır olur (açılışı yönetim panelinden yapılır).
 *
 *   · Her yapı yoldaşlara yeni bir iş getirir (story/yoldasLife.ts): kule nöbeti, demirci, ikinci ocak, çadırlar,
 *     köprü işi.
 *   · Sayılan yalnızca takipçilerdir; kadro ve kahramanlar sayılmaz.
 *   · Bir aşama açılınca anı world.json → growth'a yazılır (scripts/lib/followers.ts). Açıldıktan sonraki ilk
 *     BUILD_HOURS saat yapı "yapımda" görünür (iskele, malzeme, kurucular); anı bilinmeyen aşama baştan tamamdır.
 *   · Sıradaki aşamanın yeri kazıklarla işaretli bir arsa olarak görünür.
 */

export const GROWTH_STAGE_IDS = ["kule", "demirci", "ikinci-ocak", "cadirlar", "kemer-onarimi", "pusluada"] as const;
export type GrowthStageId = (typeof GROWTH_STAGE_IDS)[number];

export interface GrowthStage {
  id: GrowthStageId;
  /** Bu kadar takipçide açılır. */
  threshold: number;
  name: string;
  /** Kısa tanım (panel, katıl sayfası, arsa etiketi). */
  line: string;
}

export const GROWTH_STAGES: readonly GrowthStage[] = [
  { id: "kule", threshold: 5, name: "Gözcü kulesi", line: "Kampın kenarında merdivenli ahşap kule; nöbetçiler tepesinden ufku kollar." },
  { id: "demirci", threshold: 10, name: "Demirci ocağı", line: "Örs, körük ve kor: obanın ilk demircisi." },
  { id: "ikinci-ocak", threshold: 15, name: "İkinci ocak", line: "Kamp iki ateşe bölünür; akşam iki halkada sohbet ve kopuz." },
  { id: "cadirlar", threshold: 25, name: "Keçe çadırlar", line: "Yoldaşlar artık çadırlarında uyur." },
  { id: "kemer-onarimi", threshold: 35, name: "Kadim Kemer onarımı", line: "Pusluada'ya giden eski taş köprü kalas kalas onarılır." },
  { id: "pusluada", threshold: 50, name: "Pusluada", line: "Kadim Kemer karşı kıyıya ulaşır; Pusluada açılmaya hazır." },
];

export const GROWTH_STAGE: Readonly<Record<GrowthStageId, GrowthStage>> = Object.fromEntries(GROWTH_STAGES.map((s) => [s.id, s])) as Record<
  GrowthStageId,
  GrowthStage
>;

/** Açıldıktan sonra bu kadar saat "yapımda" görünür. */
export const BUILD_HOURS = 24;

/** Büyümeye sayılan takipçiler (kadro ve kahramanlar hariç). */
export function followerCount(characters: readonly { roleType: string }[]): number {
  let n = 0;
  for (const c of characters) if (c.roleType === "follower") n++;
  return n;
}

export const isStageOpen = (id: GrowthStageId, count: number) => count >= GROWTH_STAGE[id].threshold;

/** Sıradaki (henüz açılmamış) aşama; hepsi açıksa null. */
export const nextStage = (count: number): GrowthStage | null => GROWTH_STAGES.find((s) => count < s.threshold) ?? null;

/** Açık aşamalar (eşik sırasıyla). */
export const openStages = (count: number): GrowthStage[] => GROWTH_STAGES.filter((s) => count >= s.threshold);

/**
 * Yapının o anki hâli: açık değilse sıradakiyse "arsa" (kazıklı yer), değilse "yok"; açıksa ilk BUILD_HOURS saat
 * "yapim", sonra "tamam". openedAt: world.json → growth'taki anı (ms; bilinmiyorsa null).
 */
export type StagePhase = "yok" | "arsa" | "yapim" | "tamam";
export function stagePhase(id: GrowthStageId, count: number, openedAt: number | null, now: number): StagePhase {
  if (!isStageOpen(id, count)) return nextStage(count)?.id === id ? "arsa" : "yok";
  if (openedAt !== null && now >= openedAt && now - openedAt < BUILD_HOURS * 3600_000) return "yapim";
  return "tamam";
}

/**
 * Kadim Kemer'in onarımı (0–1): onarım aşamasında kalaslar takipçi sayısıyla döşenir; Pusluada eşiğinde köprü karşı
 * kıyıya varır. Onarım açılmadıysa 0.
 */
export function bridgeProgress(count: number): number {
  const from = GROWTH_STAGE["kemer-onarimi"].threshold;
  const to = GROWTH_STAGE.pusluada.threshold;
  if (count < from) return 0;
  return Math.min(1, 0.12 + (0.88 * (count - from)) / (to - from));
}

export interface GrowthRecord {
  stage: GrowthStageId;
  /** ISO 8601 tarih-saat. */
  at: string;
}

/**
 * Takipçi sayısına göre açılış anlarını günceller: yeni geçilen eşiğin anı yazılır, sayının altında kalan aşamaların
 * kaydı silinir (yeniden geçilince yapı yeniden kurulsun). Değişen yeni liste; değişmediyse aynı dizi.
 */
export function recordGrowth(records: readonly GrowthRecord[], count: number, now: Date): readonly GrowthRecord[] {
  const kept = records.filter((r) => isStageOpen(r.stage, count));
  const have = new Set(kept.map((r) => r.stage));
  const added = openStages(count)
    .filter((s) => !have.has(s.id))
    .map((s) => ({ stage: s.id, at: now.toISOString() }));
  if (added.length === 0 && kept.length === records.length) return records;
  return [...kept, ...added].sort((a, b) => GROWTH_STAGE[a.stage].threshold - GROWTH_STAGE[b.stage].threshold);
}
