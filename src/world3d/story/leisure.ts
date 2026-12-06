/**
 * BOŞ VAKİT — ateş başında herkesin (kahraman, konuk, takipçi) sırayla oynadığı uğraşlar.
 *
 *   · Beş uğraş: silah bakımı (bileme), yıldız gözlemi (gozlem, yalnızca gece), alev dansı, kopuz ve ateş başında
 *     uyuklama (uyu, gece geç saatte). İşler sınıftan ve rolden gelir; boş vakit herkes için ortak.
 *   · Her gün kimliğe göre iki uğraş seçilir, ertesi gün sıradaki ikisi: üç günde beşi de döner, bir haftada herkes
 *     hepsini oynamış olur. Herkes aynı anda aynı şeyi görür (tarih ve kimlikten).
 *
 * Saf fonksiyonlardır; testleri leisure.test.ts içinde.
 */
import { hashString } from "../../lib/random";
import { at } from "./storyClock";

export const LEISURE_CLIPS = ["bileme", "gozlem", "alev-dansi", "kopuz", "uyu"] as const;
export type LeisureClip = (typeof LEISURE_CLIPS)[number];

/** Günün iki boş vakit uğraşı (kimlikten ve günden). */
export function leisureOfDay(id: string, day: number): readonly [LeisureClip, LeisureClip] {
  const n = LEISURE_CLIPS.length;
  const start = ((((hashString(`bos-vakit:${id}`) >>> 0) + day * 2) % n) + n) % n;
  return [LEISURE_CLIPS[start], LEISURE_CLIPS[(start + 1) % n]];
}

/** Gece mi (yıldız gözlemi): 21.00'den sonra ya da gece yarısından 04.00'e kadar. */
export const isNight = (t: number) => t >= at(21) || t < at(4);

/** Ateş başında uyuklama vakti: 22.00'den sonra ya da gece yarısından sonra. */
export const isLate = (t: number) => t >= at(22) || t < at(4);

/** Uğraş bu saatte yapılabilir mi (yıldız gözlemi gece, uyuklama geç saatte)? */
export function leisureFits(clip: LeisureClip, t: number): boolean {
  if (clip === "gozlem") return isNight(t);
  if (clip === "uyu") return isLate(t);
  return true;
}

/** Bu an için günün uğraşlarından biri (saati uymayan atlanır); ikisi de uymazsa null. */
export function pickLeisure(id: string, day: number, t: number, roll: number): LeisureClip | null {
  const today = leisureOfDay(id, day);
  const first = roll < 0.5 ? today[0] : today[1];
  const second = first === today[0] ? today[1] : today[0];
  if (leisureFits(first, t)) return first;
  return leisureFits(second, t) ? second : null;
}
