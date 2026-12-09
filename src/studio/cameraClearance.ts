/**
 * SİNEMA KAMERASI ENGELLERİ — kamera çadırların içinden geçmesin ve önündeki bir çadır kadrajı kapatmasın (saf, testli).
 *
 * Her engel yerde bir silindir: merkez (x, z), yarıçap r ve tepe yüksekliği top. Kameradan bakılan noktaya giden görüş
 * çizgisi bir engelin üstünden geçmezse kamera yükseltilir: çizginin engelden çıktığı yerde (kameraya yakın kısımda)
 * çizgi engelin tepesinin üstünde kalacak kadar. Bakılan noktanın dibindeki engel sayılmaz (çizginin son kısmı).
 *
 * Yükseltme engelin kenarında yumuşakça başlar (SOFT): kamera yolunda bir çadır görüş çizgisine girerken kamera
 * sıçramaz, süzülerek yükselir.
 */

export interface Blocker {
  x: number;
  z: number;
  r: number;
  /** Engelin tepesinin dünya yüksekliği. */
  top: number;
}

interface Point3 {
  x: number;
  y: number;
  z: number;
}

/** Görüş çizgisinin bu kesrinden sonrası (bakılan noktanın yakını) engel sayılmaz. */
export const SIGHT_REACH = 0.6;
/** Engelin kenarında yükseltmenin yumuşakça başladığı genişlik (dünya birimi). */
export const SOFT = 4;

const smooth = (k: number) => {
  const c = Math.min(1, Math.max(0, k));
  return c * c * (3 - 2 * c);
};

/**
 * Kameranın engellere göre en az olması gereken yüksekliği (gerekmiyorsa kendi yüksekliği). Bakılan nokta sabit kalır;
 * yalnızca kamera yükselir.
 */
export function clearedHeight(camera: Point3, look: Point3, blockers: readonly Blocker[]): number {
  const dx = look.x - camera.x;
  const dz = look.z - camera.z;
  const len2 = dx * dx + dz * dz;
  let y = camera.y;
  for (const b of blockers) {
    if (b.top <= look.y) continue;
    const reach = b.r + SOFT;
    // Yatay düzlemde görüş çizgisinin engel merkezine en yakın noktası
    const ox = b.x - camera.x;
    const oz = b.z - camera.z;
    const along = len2 > 1e-9 ? (ox * dx + oz * dz) / len2 : 0;
    const t = Math.min(1, Math.max(0, along));
    const nearest = Math.hypot(camera.x + dx * t - b.x, camera.z + dz * t - b.z);
    if (nearest >= reach) continue;
    // Çizginin genişletilmiş daireden çıktığı kesir
    const half = len2 > 1e-9 ? Math.sqrt(Math.max(0, reach * reach - nearest * nearest) / len2) : 1;
    const enter = along - half;
    if (enter >= SIGHT_REACH) continue;
    // Kameranın arkasında kalan engel görünmez (kamera içinde değilse).
    if (along + half <= 0 && Math.hypot(ox, oz) >= b.r) continue;
    const exit = Math.min(SIGHT_REACH, Math.max(0, along + half));
    // O kesirde çizgi tepenin üstünde kalsın: y(exit) = cy + (ly − cy)·exit ≥ top
    const need = (b.top - look.y * exit) / (1 - exit);
    if (need <= y) continue;
    const depth = smooth((reach - nearest) / SOFT);
    y = Math.max(y, camera.y + (need - camera.y) * depth);
  }
  return y;
}
