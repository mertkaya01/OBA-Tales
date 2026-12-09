/**
 * KAMERANIN YAKINLIĞI: haritanın ortografik kamerası ve stüdyonun perspektif sinema kamerası için tek ölçü.
 *
 * Yakınlığa bağlı her şey (ayrıntı düzeyi, etiketler, kontur, gölge alanı) "ekran pikseli / dünya birimi" ile
 * çalışır. Ortografik kamerada bu doğrudan camera.zoom'dur. Perspektif kamerada yakınlık uzaklıkla değişir; burada
 * bakılan noktadaki karşılığı kullanılır. Sinema kamerasını kuran (studio/StudioStage → StudioDirector) bakılan
 * noktayı ve uzaklığını her karede camera.userData.focus'a yazar.
 */
import type { Camera, OrthographicCamera, PerspectiveCamera } from "three";
import { worldZoomOf, type Viewport } from "./worldScale";

/** Sinema kamerasının baktığı nokta (Three.js x/y/z) ve kameranın ona uzaklığı (dünya birimi). */
export interface CinemaFocus {
  x: number;
  y: number;
  z: number;
  distance: number;
}

export function isPerspective(camera: Camera): camera is PerspectiveCamera {
  return (camera as PerspectiveCamera).isPerspectiveCamera === true;
}

/** Perspektif kameranın baktığı yer; ortografik kamerada null. */
export function cinemaFocus(camera: Camera): CinemaFocus | null {
  if (!isPerspective(camera)) return null;
  return (camera.userData.focus as CinemaFocus | undefined) ?? null;
}

export function setCinemaFocus(camera: PerspectiveCamera, focus: CinemaFocus): void {
  camera.userData.focus = focus;
}

/** Ekran pikseli / dünya birimi; perspektif kamerada bakılan noktadaki değer. */
export function pixelsPerUnit(camera: Camera, viewport: Viewport): number {
  if (isPerspective(camera)) {
    const distance = Math.max(0.1, cinemaFocus(camera)?.distance ?? 100);
    return viewport.height / (2 * distance * Math.tan((camera.fov * Math.PI) / 360));
  }
  return (camera as OrthographicCamera).zoom;
}

/** Kameranın dünya yakınlığı (worldScale.ts: 1 = ilk adaların genel görünümü). */
export function cameraWorldZoom(camera: Camera, viewport: Viewport): number {
  return worldZoomOf(pixelsPerUnit(camera, viewport), viewport);
}
