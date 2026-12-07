/**
 * SEÇİLİ KARAKTER ŞU AN NE YAPIYOR? — 3D dünya (StoryLayer) seçili karakterin gün çizelgesinden yarım saniyede bir
 * yazar, karakter kartı okur ("Şu an ateş başında sohbet ediyor · 01:00'de yatağına geçer").
 *
 * Yalnızca Kutada'da gün düzeniyle yaşayanlar (kahramanlar ve yoldaşlar) için dolar; başkaları için boştur.
 */
import { create } from "zustand";

export interface LiveStatusState {
  id: string | null;
  now: string | null;
  next: string | null;
  set: (id: string | null, now: string | null, next: string | null) => void;
}

export const useLiveStatus = create<LiveStatusState>()((set) => ({
  id: null,
  now: null,
  next: null,
  set: (id, now, next) => set((s) => (s.id === id && s.now === now && s.next === next ? s : { id, now, next })),
}));
