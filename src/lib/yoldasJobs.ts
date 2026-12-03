/**
 * YOLDAŞ İŞLERİ — takipçinin obadaki işi sınıfından ve nadirliğinden gelir; nadirlik yükseldikçe iş de büyür.
 *
 *               Sıradan            Nadir                 Destansı                Efsanevi
 *     Kalkaneri odun bağı taşır    ağaç keser, yarar     nöbet tutar, talim      talim meydanında gösteri
 *     Okyeli    meyve toplar       tavşan tuzağı kurar   kuş avlar               geyik avlar
 *     Ocakcan   su taşır           ot toplar, kazan      aşçı, akşam kopuz       şifa ve kut ateşi töreni
 *
 * Kişiye özel yoldaşların işi kendi kayıtlarından gelir (content/specialFollowers.ts; utkumataraci yayıyla geyik avlar).
 *
 * Gün düzeninin kendisi 3D dünyada (world3d/story/yoldasLife.ts); bu tablo çekmece ve yönetim paneli için hafif tutulur.
 */
import type { Character, ClassId } from "../types";
import { specialFollower } from "../content/specialFollowers";
import { rarityRank } from "./rules";

export type YoldasJob = "odun-tasi" | "odun-kes" | "nobet" | "talim" | "meyve" | "tuzak" | "kus-avi" | "geyik-avi" | "su" | "ot-kazan" | "asci" | "sifa";

const LADDER: Readonly<Record<ClassId, readonly YoldasJob[]>> = {
  kalkaneri: ["odun-tasi", "odun-kes", "nobet", "talim"],
  okyeli: ["meyve", "tuzak", "kus-avi", "geyik-avi"],
  ocakcan: ["su", "ot-kazan", "asci", "sifa"],
};

/** İşin kısa anlatımı (çekmecede "İşi: …" ve "Nadir olunca: …"). */
export const JOB_LABEL: Readonly<Record<YoldasJob, string>> = {
  "odun-tasi": "odun bağı taşır",
  "odun-kes": "ağaç keser, odun yarar",
  nobet: "Kut Kapısı'nda nöbet tutar",
  talim: "talim meydanında kılıç gösterisi yapar",
  meyve: "meyve toplar",
  tuzak: "tavşan tuzağı kurar",
  "kus-avi": "kuş avlar",
  "geyik-avi": "geyik avlar",
  su: "dereden su taşır",
  "ot-kazan": "şifalı ot toplar, kazanı karıştırır",
  asci: "kazanın başında aşçılık yapar, akşam kopuz çalar",
  sifa: "şifa ve kut ateşi töreni yapar",
};

type JobOwner = Pick<Character, "class" | "rarity"> & Partial<Pick<Character, "id" | "roleType">>;
const ownJob = (c: JobOwner) => (c.id ? specialFollower({ id: c.id, roleType: c.roleType })?.job ?? null : null);

/** Takipçinin işi: sınıfı ve nadirliği (Efsanevi'nin üstü yalnızca kahramanlarda; onlar da en üst iş). */
export function yoldasJob(c: JobOwner): YoldasJob {
  const own = ownJob(c);
  if (own) return own;
  const ladder = LADDER[c.class.id];
  return ladder[Math.min(ladder.length - 1, Math.max(0, rarityRank(c.rarity)))];
}

/** Bir kademe yükselince geçeceği iş (en üstteyse null). */
export function nextJob(c: JobOwner): YoldasJob | null {
  if (ownJob(c)) return null;
  const ladder = LADDER[c.class.id];
  const rank = rarityRank(c.rarity);
  return rank + 1 < ladder.length ? ladder[rank + 1] : null;
}
