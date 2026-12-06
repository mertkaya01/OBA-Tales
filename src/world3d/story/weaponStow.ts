/**
 * BIRAKILAN SİLAHLAR — eldeki eşya (kılıç, asa, kalkan, lavanta, ateş küresi) hangi günlük kliplerde elden bırakılır.
 *
 *   · Kollar eşyayı gövdeden uzak tutar: asa ve kılıç elde yönünü korur, gerekirse kol omuzdan dışa açılır
 *     (scripts/blender/kahraman_iskelet.py → silah açıklığı). Bunun yetmediği günlük klipte (çömelip toplama,
 *     yıkanma, uyku…) eşya o klip boyunca görünmez; klip bitince ele döner.
 *   · Dövüş, talim ve nöbet kliplerinde eşya hiç bırakılmaz (yeteneğin kendisi).
 *   · Tabloyu Blender yazar (npm run blender:kahramanlar / blender:yoldaslar): model → el (L: +x yanı, R: −x yanı) →
 *     klipler. Elle düzenleme: modeller yeniden pişince tablo da yenilenir. weaponClearance.test.ts, görünen her
 *     eşyanın pişmiş modelde gövdeye girmediğini ölçer.
 */
export type Hand = "L" | "R";

type StowTable = Readonly<Record<string, Readonly<Partial<Record<Hand, readonly string[]>>>>>;

export const WEAPON_STOW: StowTable =
// <oba-silah>
{
  "bintas": {
    "L": [
      "as",
      "balta",
      "yika"
    ]
  },
  "buyucu": {
    "R": [
      "as",
      "esne"
    ]
  },
  "egetunce": {
    "R": [
      "alev-dansi"
    ]
  },
  "kalkaneri": {
    "L": [
      "balta",
      "bileme",
      "selam",
      "yika"
    ]
  }
}
// </oba-silah>
;

const SETS = new Map(Object.entries(WEAPON_STOW).map(([model, row]) => [model, { L: new Set(row.L ?? []), R: new Set(row.R ?? []) }]));

/** Bu klipte modelin o elindeki eşya bırakılmış mı? */
export function stowed(model: string, hand: Hand, clip: string): boolean {
  return SETS.get(model)?.[hand].has(clip) ?? false;
}
