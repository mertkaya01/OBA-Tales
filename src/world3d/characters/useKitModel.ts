/**
 * Blender kitini tarayıcıda yükler: public/models/karakter-kit.glb (ayrıntı: kitModel.ts).
 * Dosya yoksa (ya da sunucu dosya yerine sayfayı döndürürse) hiçbir şey değişmez, hata gösterilmez. Yayında derleme
 * sırasında kit yoksa (__KIT_MODEL__, vite.config.ts) hiç istenmez.
 */
import { useEffect, useState } from "react";
import { fetchModel, isGlb } from "../modelFile";
import { parseKitModel, type KitGeometries } from "./kitModel";

/** Derlemede public/models/karakter-kit.glb var mı (vite.config.ts → define). */
declare const __KIT_MODEL__: boolean;

let pending: Promise<KitGeometries | null> | null = null;

/** Kiti bir kez indirir; dosya yoksa ya da bozuksa null. */
export function loadKitModel(): Promise<KitGeometries | null> {
  pending ??= (async () => {
    if (!import.meta.env.DEV && !__KIT_MODEL__) return null;
    try {
      const data = await fetchModel("karakter-kit.glb", { cache: "no-cache" });
      if (!data || !isGlb(data)) return null;
      const kit = await parseKitModel(data);
      return kit.size > 0 ? kit : null;
    } catch (error) {
      console.warn("[OBA-Tales] karakter-kit.glb okunamadı, koddaki karakterler kullanılıyor.", error);
      return null;
    }
  })();
  return pending;
}

/** Blender kiti yüklenince parça geometrilerini verir; yoksa null kalır. */
export function useKitModel(): KitGeometries | null {
  const [kit, setKit] = useState<KitGeometries | null>(null);
  useEffect(() => {
    let live = true;
    void loadKitModel().then((loaded) => {
      if (live) setKit(loaded);
    });
    return () => {
      live = false;
    };
  }, []);
  return kit;
}
