/**
 * Sınıf ve nadirlik renklerindeki Tailwind class'ları.
 * Tailwind class adlarını kaynakta tam haliyle görmelidir; `text-${rarity}` gibi birleştirmeler çalışmaz.
 */
import type { ClassId, Rarity } from "../../types";

export const CLASS_TEXT: Readonly<Record<ClassId, string>> = {
  kalkaneri: "text-kalkaneri",
  okyeli: "text-okyeli",
  ocakcan: "text-ocakcan",
};

/** Nadirlik rozeti: her yerde aynı renk dili (sıradan gri, nadir mavi, destansı mor, efsanevi altın, ulu kızıl, göksel turkuaz). */
export const RARITY_BADGE: Readonly<Record<Rarity, string>> = {
  siradan: "border-siradan/40 bg-siradan/10 text-siradan",
  nadir: "border-nadir/40 bg-nadir/15 text-nadir",
  destansi: "border-destansi/45 bg-destansi/15 text-destansi",
  efsanevi: "border-efsanevi/45 bg-efsanevi/10 text-efsanevi",
  ulu: "border-ulu/45 bg-ulu/15 text-ulu",
  goksel: "border-goksel/40 bg-goksel/10 text-goksel",
};

export const RARITY_TEXT: Readonly<Record<Rarity, string>> = {
  siradan: "text-siradan",
  nadir: "text-nadir",
  destansi: "text-destansi",
  efsanevi: "text-efsanevi",
  ulu: "text-ulu",
  goksel: "text-goksel",
};
