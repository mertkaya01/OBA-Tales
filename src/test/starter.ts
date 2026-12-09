/**
 * TESTLER İÇİN ÖRNEK TAKİPÇİ — createStarterCharacter, sınıfı kurasız.
 *
 * Oyunda sınıf kurayla gelir (lib/rules.ts → drawClass). Testlerdeki örnek takipçilerin adları ve beklenen değerleri ise
 * sınıfa göre yazılmış ("ayaz_okcu" bir Okyeli'dir); kura her örneği başka bir sınıfa atabileceği için burada sınıf
 * açıkça verilir. Verilmezse platformdan seçilir (eski eşleşme, yalnızca testlerin kısaltması): Instagram → Kalkaneri,
 * TikTok → Okyeli, YouTube → Ocakcan.
 */
import { createStarterCharacter, type StarterInput } from "../lib/rules";
import type { Character, ClassId, Platform } from "../types";

export const TEST_CLASS: Readonly<Record<Platform, ClassId>> = { instagram: "kalkaneri", tiktok: "okyeli", youtube: "ocakcan" };

export function starter(input: StarterInput): Character {
  return createStarterCharacter({ ...input, classId: input.classId ?? TEST_CLASS[input.platform] });
}
