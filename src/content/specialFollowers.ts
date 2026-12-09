/**
 * KİŞİYE ÖZEL YOLDAŞLAR — kendi modelini giyen takipçiler (modelleri Blender'da elle yapıldı).
 *
 *   · Sınıf, nadirlik ve hesaplar yine takipçi kaydından gelir (sınıf kurayla ya da panelden). Burada yalnızca görünüş, eldeki
 *     silah ve obadaki iş değişir.
 *   · Model hattı:
 *       modeller/kaynak/ozel/<model>.obj (+ .mtl)            Blender'dan dışa aktarılan model (dokunulmaz)
 *       npm run model:ozel                                   → src/world3d/characters/models/<model>.ts (portre ve uzak çizim)
 *       npm run blender:yoldaslar -- <model>                 → public/models/yoldas-<model>.glb (iskelet ve klipler)
 */
import type { YoldasJob } from "../lib/yoldasJobs";

export type SpecialModelId = "utkumataraci";
export const SPECIAL_MODEL_IDS: readonly SpecialModelId[] = ["utkumataraci"];

export interface SpecialFollower {
  /** Modelin adı (dosya adları ve parça kimliklerinin başı: "utkumataraci-govde"). */
  model: SpecialModelId;
  /** Eldeki silah. "yay": yay yürürken sırtta, okçuluk kliplerinde elde; ok ve gerilen kiriş çizilir. */
  weapon: "yay";
  /** Obadaki işi (sınıf ve nadirlik tablosu yerine). */
  job: YoldasJob;
}

/** Takipçi kimliği → kendi görünüşü. */
export const SPECIAL_FOLLOWERS: Readonly<Record<string, SpecialFollower>> = {
  // utkumataraci (Instagram, efsanevi): kalpaklı, kısa sakallı, sırtında oba davulu, kemerinde fener; kendi yayıyla
  // geyik avlar.
  utkumataraci: { model: "utkumataraci", weapon: "yay", job: "geyik-avi" },
};

/** Takipçinin kendi görünüşü (yalnızca takipçiler; kadro ve kahramanlar kendi kitlerini giyer). */
export function specialFollower(c: { id: string; roleType?: string }): SpecialFollower | null {
  if (c.roleType !== undefined && c.roleType !== "follower") return null;
  return Object.hasOwn(SPECIAL_FOLLOWERS, c.id) ? SPECIAL_FOLLOWERS[c.id] : null;
}
