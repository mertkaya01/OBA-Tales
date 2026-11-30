/**
 * ŞU AN OBADA — 3D dünyada o an olan en ilginç birkaç iş (av, talim, kut ateşi, kalabalık işler).
 *
 * Dünyanın içinden saniyede bir yazılır (world3d/story/LiveActivityReporter.tsx); haritanın üst arayüzü okur
 * (components/hud/LiveActivity.tsx). Her madde bir karaktere bağlıdır: dokununca kamera ona uçar.
 */
import { create } from "zustand";

export interface LiveItem {
  /** Değişmeyen anahtar (liste titremesin). */
  key: string;
  text: string;
  /** Kamera bu karaktere uçar. */
  id: string;
  tone: "av" | "is" | "ates" | "uyku";
}

interface LiveActivityState {
  items: readonly LiveItem[];
  set: (items: readonly LiveItem[]) => void;
}

export const useLiveActivity = create<LiveActivityState>()((set, get) => ({
  items: [],
  set: (items) => {
    const prev = get().items;
    const same = prev.length === items.length && prev.every((p, i) => p.key === items[i].key && p.text === items[i].text && p.id === items[i].id);
    if (!same) set({ items });
  },
}));
