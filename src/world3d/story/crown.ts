/**
 * BAŞIN TEPESİ — her modelin koruma ve hazır duruşunda başının (saç, şapka, tolga, kalpak dahil) en yüksek noktası,
 * model biriminde (ayak tabanı y = 0).
 *
 * Koruyucu efektler (kubbe, Lavanta Kalkanı) bunun üstüne çıkar: kimsenin başı kendi kubbesinin dışında kalmaz.
 * Değerler GLB'lerden ölçülür; modeller yeniden üretilince crown.test.ts doğrular.
 */

/** Model → başın tepesi (model birimi). Kahramanlar kimlikleriyle, yoldaşlar gövde adlarıyla. */
export const CROWN: Readonly<Record<string, number>> = {
  egetunce: 4.52,
  mhellingtr: 5.18,
  bintas: 5.02,
  kalkaneri: 4.69,
  okyeli: 4.87,
  ocakcan: 5.29,
  buyucu: 5.26,
  utkumataraci: 4.78,
};

/** Model bilinmiyorsa en uzunu: efekt yine kimsenin başını kesmez. */
export const CROWN_MAX = Math.max(...Object.values(CROWN));

/** Başın tepesi dünya biriminde (karakterin ölçeğiyle), yerden. */
export function crownHeight(model: string, scale: number): number {
  return (CROWN[model] ?? CROWN_MAX) * scale;
}
