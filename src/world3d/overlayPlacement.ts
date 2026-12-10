/**
 * TUVALİN ÜSTÜNDEKİ YAZILAR — bölge adları, yer adları, karakter plakaları ve konuşma balonları her karede 3D
 * konumlarının ekrandaki yerine taşınır.
 *
 * iPhone'daki Safari, her karede yeri ve saydamlığı değişen yazının eski görüntüsünü bazen ekranda bırakıyordu
 * (harita yakınlaşıp uzaklaşınca "Kutada" yazısı takılı kalıyor, her seferinde bir tane daha birikiyordu). Bu yüzden:
 *   · yazı kendi katmanında taşınır (translate3d; CSS'te will-change), sayfanın geri kalanı yeniden boyanmaz;
 *   · gizlenince ekran dışına itilmez, görünmez yapılır (visibility);
 *   · aynı değer yeniden yazılmaz (yalnızca değişince).
 */

export type OverlayAnchor = "orta" | "alt";

/** Ekrandaki bir yazının kutusu (x: yatay orta; top/bottom: üst ve alt kenar; piksel). */
export interface OverlayBox {
  x: number;
  w: number;
  top: number;
  bottom: number;
}

/**
 * Bu karede ekranda duran yer adlarının kutuları (living/PlaceLabels.tsx her karede yeniden yazar). Kahraman
 * etiketleri bunların üstüne binmez, yukarı kayar (characters/CharacterLabels.tsx).
 */
export const placeLabelBoxes: OverlayBox[] = [];

interface Written {
  transform: string;
  opacity: string;
  visibility: string;
}

const written = new WeakMap<HTMLElement, Written>();

function write(el: HTMLElement, key: keyof Written, value: string) {
  let w = written.get(el);
  if (!w) {
    w = { transform: "", opacity: "", visibility: "" };
    written.set(el, w);
  }
  if (w[key] === value) return;
  w[key] = value;
  el.style[key] = value;
}

/**
 * Yazıyı ekranda (x, y) noktasına koyar: "orta" yazının ortası, "alt" alt kenarının ortası o noktada.
 * at null ya da saydamlık ~0 ise yazı gizlenir.
 */
export function placeOverlay(el: HTMLElement, at: { x: number; y: number } | null, anchor: OverlayAnchor, opacity = 1): void {
  if (!at || opacity <= 0.01) {
    write(el, "visibility", "hidden");
    return;
  }
  write(el, "transform", `translate3d(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px, 0) translate(${anchor === "orta" ? "-50%, -50%" : "-50%, -100%"})`);
  write(el, "opacity", opacity >= 0.995 ? "1" : opacity.toFixed(2));
  write(el, "visibility", "visible");
}
