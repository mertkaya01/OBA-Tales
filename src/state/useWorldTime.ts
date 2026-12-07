/**
 * ADALAR SAATİ — gün ve gecenin hangi saatte olduğu.
 *
 * Varsayılan: gerçek İstanbul saati (herkes aynı anda aynı akşamı görür).
 *   ?saat=21 ya da ?saat=21:30  → saati sabitler (denemek ve ekran görüntüsü için)
 *   Hızlı zaman                 → saat menüsünden: bir gün 2 dakikada geçer
 *   Günün anları                → saat menüsünden: dünya o saate atlar, oradan gerçek hızda ilerler
 *   Canlıya dön                 → hepsini kapatır, gerçek saate döner
 *
 * 3D dünya ışıkları her karede bu ayarlardan saati hesaplar; arayüzdeki saat de aynı kaynağı okur.
 */
import { create } from "zustand";
import { currentWorldHour, parseHourOverride, type WorldTimeSettings } from "../world3d/living/sky";

interface WorldTimeState {
  settings: WorldTimeSettings;
  toggleTimeLapse: () => void;
  /** Günün anına atla: saat `hour` olur, oradan gerçek hızda ilerler. */
  jumpTo: (hour: number) => void;
  /** Gerçek İstanbul saatine dön. */
  goLive: () => void;
  /** Ayarları doğrudan değiştirir (Reel Stüdyosu saat seçer, çıkarken eskisini geri koyar). */
  setSettings: (settings: WorldTimeSettings) => void;
}

export const useWorldTime = create<WorldTimeState>()((set) => ({
  settings: {
    override: typeof window === "undefined" ? null : parseHourOverride(window.location.search),
    lapse: null,
  },
  toggleTimeLapse: () =>
    set(({ settings }) => {
      const now = Date.now();
      // Kapatınca saat geri sıçramaz: bulunduğu saatten gerçek hızda sürer (sabit saat varsa ona döner).
      if (settings.lapse) {
        if (settings.override !== null) return { settings: { ...settings, lapse: null } };
        return { settings: { override: null, lapse: null, jump: { startedAt: now, startHour: currentWorldHour(now, settings) } } };
      }
      return { settings: { ...settings, lapse: { startedAt: now, startHour: currentWorldHour(now, settings) } } };
    }),
  jumpTo: (hour) => set({ settings: { override: null, lapse: null, jump: { startedAt: Date.now(), startHour: hour } } }),
  goLive: () => set({ settings: { override: null, lapse: null, jump: null } }),
  setSettings: (settings) => set({ settings }),
}));

/** Şu anki adalar saati (her çağrıda yeniden hesaplanır). */
export function readWorldHour(nowMs: number = Date.now()): number {
  return currentWorldHour(nowMs, useWorldTime.getState().settings);
}
