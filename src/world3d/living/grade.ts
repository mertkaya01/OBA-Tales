/**
 * RENK TONU — son işlemin günün saatine göre renk ayarı (saf, testli). Piksel hattı her karede okur (PixelPipeline).
 *
 *   gölgeler    gündüz serin mavi, altın saatte mor, gece derin mavi (diorama derinliği)
 *   aydınlıklar gündüz hafif sıcak, altın saatte turuncu-altın, gece nötr ay ışığı
 *   parlama     gece ateş, Kut Kapısı, çadır ve fener ışıklarının çevresine piksel ışıltı; gündüz kapalı (kar parlamasın)
 *   temas gölgesi ve üst kenar ışığı gün boyu aynı; yakınlaştıkça belirginleşir (pixelPost.ts)
 *
 * Tonlar parlaklığı değiştirmez, yalnızca rengi kaydırır: oyunun renkleri tanınır kalır.
 */
import type { Rgb } from "./sky";

export interface ColorGrade {
  shadowTint: Rgb;
  shadowStrength: number;
  highlightTint: Rgb;
  highlightStrength: number;
  /** Işıkların parlaması (0 = yok). */
  glow: number;
}

const DAY_SHADOW: Rgb = [0.7, 0.82, 1];
const GOLDEN_SHADOW: Rgb = [0.78, 0.64, 1];
const NIGHT_SHADOW: Rgb = [0.52, 0.66, 1];
const DAY_HIGHLIGHT: Rgb = [1, 0.97, 0.9];
const GOLDEN_HIGHLIGHT: Rgb = [1, 0.8, 0.55];
const NIGHT_HIGHLIGHT: Rgb = [0.92, 0.96, 1];

const mix3 = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const smooth = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/** Saatin bir merkeze yakınlığı (0–1), gece yarısında dolanır. */
function bump(hour: number, center: number, width: number): number {
  const d = Math.abs((((hour - center) % 24) + 36) % 24 - 12);
  return 1 - smooth(d / width);
}

/** Altın saat: gün doğumu (≈06:30) ve gün batımı (≈18:15) çevresi. */
export function goldenHour(hour: number): number {
  return Math.max(bump(hour, 6.4, 1.4), bump(hour, 18.2, 1.7));
}

/** `lamp`: gece ışıkları (sky.ts, 0 gündüz – 1 gece). */
export function colorGradeAt(hour: number, lamp: number): ColorGrade {
  const golden = goldenHour(hour);
  const night = Math.min(1, Math.max(0, lamp));
  return {
    shadowTint: mix3(mix3(DAY_SHADOW, GOLDEN_SHADOW, golden), NIGHT_SHADOW, night),
    shadowStrength: 0.2 + 0.12 * golden + 0.1 * night,
    highlightTint: mix3(mix3(DAY_HIGHLIGHT, GOLDEN_HIGHLIGHT, golden), NIGHT_HIGHLIGHT, night),
    highlightStrength: 0.12 + 0.26 * golden - 0.06 * night,
    glow: night,
  };
}
