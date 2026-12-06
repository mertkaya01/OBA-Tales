/**
 * TAKİPÇİLERİN SÖZLERİ — tıklanınca kameraya el sallarken söyledikleri (kahramanlarınki heroLines.ts).
 *
 *   · Uyurken (çadırından çıkınca ya da yatağında doğrulunca): WAKE_LINES.
 *   · Uyanıkken o anki işine göre: ACTIVITY_LINES; o işe özel söz yoksa sınıfının selamı (CLASS_GREETINGS).
 *   · Her tıklamada sıradaki söz gelir; aynısı art arda çıkmaz.
 *
 * Kısa tut: balon iki satırı geçmesin (en çok 48 harf).
 */
import type { ClassId } from "../types";
import type { YoldasActivity } from "../world3d/story/yoldasLife";

export const FOLLOWER_WAKE_LINES: readonly string[] = ["Uyuyordum… Hoş geldin!", "Sabah mı oldu? Selam yolcu.", "Gözüm kapalı ama gönlüm açık. Selam!"];

export const CLASS_GREETINGS: Readonly<Record<ClassId, readonly string[]>> = {
  kalkaneri: ["Selam! Kalkanım obaya siper.", "Hoş geldin, yoldaş!", "Oba sağ olsun, selam!"],
  okyeli: ["Selam! Rüzgâr bizden yana.", "Hoş geldin, gözüm ufukta!", "Okum yayda, selam!"],
  ocakcan: ["Selam! Ocak sıcak, gel ısın.", "Hoş geldin, yolcu!", "Kut ateşi yolunu aydınlatsın!"],
};

export const ACTIVITY_LINES: Readonly<Partial<Record<YoldasActivity, readonly string[]>>> = {
  sabah: ["Günaydın! Dere buz gibi.", "Yeni bir gün, yeni bir iz!"],
  yemek: ["Afiyet olsun, sen de gel!", "Çorba sıcak, kaşık hazır."],
  ates: ["Gel, ateşin başına otur!", "Sohbet tatlı, ateş harlı!"],
  "odun-kes": ["Selam! Bu ağaç da devrilecek.", "Bir vuruş daha!"],
  "odun-tasi": ["Odun bitmez buralarda. Selam!", "Bu bağ da istife!"],
  nobet: ["Nöbetteyim, ufuk temiz. Selam!", "Gözüm obanın üstünde."],
  talim: ["Talimdeyim, selam!", "Bir hamle daha, sonra sohbet!"],
  meyve: ["Böğürtlenler pek tatlı bu yıl!", "Bir avuç da sana ayırdım."],
  tuzak: ["Tuzak kuruldu, selam!", "Tavşan buradan geçer, bak."],
  iz: ["Bak, taze bir iz!", "Geyik buradan geçmiş."],
  av: ["Şşş… av ürkmesin. Selam!", "İz taze, selam yolcu!"],
  su: ["Dere suyu, ocak ateşi. Selam!", "Kazan susuz kalmasın!"],
  ot: ["Şifalı otlar topluyorum.", "Bu ot üşüyene iyi gelir."],
  kazan: ["Çorba kaynıyor, selam!", "Biraz daha kekik, olur!"],
  kopuz: ["Bir türkü daha çalayım mı?", "Teller ısındı, selam!"],
  sifa: ["Kut ateşi seninle olsun!"],
  demirci: ["Örs sıcak, selam!", "Demir dövülür tavında!"],
  kopru: ["Köprü bitince karşıya geçeriz!"],
  yapi: ["Oba büyüyor, selam!", "Bir kazık daha, tamam!"],
};

/** Takipçinin bu tepkideki sözü. n: bu takipçinin kaçıncı tepkisi (sırayla döner). */
export function pickFollowerLine(classId: ClassId, activity: YoldasActivity, asleep: boolean, n: number): string {
  const list = asleep ? FOLLOWER_WAKE_LINES : (ACTIVITY_LINES[activity] ?? CLASS_GREETINGS[classId]);
  return list[((n % list.length) + list.length) % list.length];
}
