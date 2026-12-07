/**
 * UYGULAMA DURUMU (zustand) — filtreler, seçili karakter, görünüm ve geçici arayüz durumu.
 *
 * React bileşenleri, Three.js sahnesi ve Leaflet haritası aynı depoyu okur:
 *   const regions = useAppStore((s) => s.filters.regions);
 *   useAppStore.getState().select("baturay");
 *
 * Filtreler, seçili karakter ve görünüm URL ile senkron tutulur (useUrlSync.ts).
 * hoveredId ve filterPanelOpen URL'ye yazılmaz.
 */
import { create } from "zustand";
import { createEmptyFilters } from "../types";
import type { ClassId, FilterState, Rarity, RegionId, SpecialFilterId, ViewMode } from "../types";
import { filtersEqual, filtersFromSearchParams, readSelectedId, readViewMode, toggleInList } from "../lib/filters";

export interface AppState {
  filters: FilterState;
  /** Çekmecede açık olan karakter (?k=). */
  selectedId: string | null;
  view: ViewMode;
  /** Haritada üzerine gelinen karakter. */
  hoveredId: string | null;
  /** Filtre paneli açık mı? */
  filterPanelOpen: boolean;
  /** Haritanın uçması istenen karakter. nonce, aynı karaktere tekrar odaklanmayı da tetikler. */
  focus: { id: string; nonce: number } | null;
  /**
   * Seslenilen karakter: her seçişte (aynı karaktere yeniden tıklayınca da) nonce artar; 3D dünyada kahraman ya da
   * takipçi kameraya döner, el sallar (story/reactions.ts). URL'ye yazılmaz.
   */
  greet: { id: string; nonce: number } | null;
  /** 3D dünyada canlı akın izleniyor mu? (kamera meydanın etrafında döner) */
  watchingRaid: boolean;
  /** İlk oba turu açık mı? (Dede Toygar anlatır; URL'ye yazılmaz.) */
  tourOpen: boolean;
  /** Arama kutusu "kullanıcı adını yaz" diye parlıyor mu? (turun son adımı "Kendimi bul") */
  searchHint: boolean;
  /** Geliş ya da karşılama sineması oynuyor mu? (harita arayüzü çekilir) */
  cinematic: boolean;
  /**
   * Çekmecedeki "Göster": kahramanın 3D yetenek gösterisi (world3d/story/combat.ts → SkillId). nonce aynı yeteneği
   * yeniden oynatır. URL'ye yazılmaz.
   */
  skillShow: { hero: string; skill: string; nonce: number } | null;
  /** Kameranın takip ettiği karakter (karttaki "Takip et"): harita tutulunca biter. URL'ye yazılmaz. */
  followId: string | null;

  setQuery: (query: string) => void;
  toggleClass: (id: ClassId) => void;
  toggleRarity: (rarity: Rarity) => void;
  toggleRegion: (id: RegionId) => void;
  toggleSpecial: (id: SpecialFilterId) => void;
  /** Bölge filtresini doğrudan ayarlar (ör. haritada bölgeye tıklayınca tek bölge). */
  setRegions: (ids: RegionId[]) => void;
  resetFilters: () => void;
  select: (id: string | null) => void;
  setView: (view: ViewMode) => void;
  setHovered: (id: string | null) => void;
  setFilterPanelOpen: (open: boolean) => void;
  /** Karakteri seçer ve haritayı ona uçurur (ör. aramadan seçilince). */
  focusCharacter: (id: string) => void;
  /** Canlı akını izlemeye başlar: panel kapanır, görünüm Dünya'ya geçer. */
  watchRaid: () => void;
  stopWatchingRaid: () => void;
  /** Tanıtım turunu açar (görünüm Dünya'ya geçer, canlı akın izleme biter). */
  startTour: () => void;
  endTour: () => void;
  /** Arama kutusunu parlatır ve odaklar ("kendini bul"); yazınca ya da birkaç saniye sonra söner. */
  showSearchHint: () => void;
  hideSearchHint: () => void;
  setCinematic: (on: boolean) => void;
  /** Kahramana yeteneğini dünyada gösterir (kamera ona yaklaşır). */
  showSkill: (hero: string, skill: string) => void;
  /** Kamerayı karaktere kilitler (null: bırakır). */
  follow: (id: string | null) => void;
  /** URL değişince (ilk açılış, geri/ileri) durumu URL'den kurar. */
  hydrateFromUrl: (params: URLSearchParams) => void;
}

export const useAppStore = create<AppState>()((set) => ({
  filters: createEmptyFilters(),
  selectedId: null,
  view: "dunya",
  hoveredId: null,
  filterPanelOpen: false,
  focus: null,
  greet: null,
  watchingRaid: false,
  tourOpen: false,
  searchHint: false,
  cinematic: false,
  skillShow: null,
  followId: null,

  setQuery: (query) => set((s) => ({ filters: { ...s.filters, query } })),
  toggleClass: (id) => set((s) => ({ filters: { ...s.filters, classes: toggleInList(s.filters.classes, id) } })),
  toggleRarity: (rarity) => set((s) => ({ filters: { ...s.filters, rarities: toggleInList(s.filters.rarities, rarity) } })),
  toggleRegion: (id) => set((s) => ({ filters: { ...s.filters, regions: toggleInList(s.filters.regions, id) } })),
  toggleSpecial: (id) => set((s) => ({ filters: { ...s.filters, special: toggleInList(s.filters.special, id) } })),
  setRegions: (ids) => set((s) => ({ filters: { ...s.filters, regions: [...ids] } })),
  resetFilters: () => set({ filters: createEmptyFilters() }),
  select: (selectedId) => set((s) => ({ selectedId, greet: selectedId ? { id: selectedId, nonce: (s.greet?.nonce ?? 0) + 1 } : s.greet })),
  setView: (view) => set({ view }),
  setHovered: (hoveredId) => set((s) => (s.hoveredId === hoveredId ? s : { hoveredId })),
  setFilterPanelOpen: (filterPanelOpen) => set({ filterPanelOpen }),
  focusCharacter: (id) => set((s) => ({ selectedId: id, focus: { id, nonce: (s.focus?.nonce ?? 0) + 1 }, greet: { id, nonce: (s.greet?.nonce ?? 0) + 1 } })),
  watchRaid: () => set({ view: "dunya", watchingRaid: true, tourOpen: false, followId: null }),
  stopWatchingRaid: () => set((s) => (s.watchingRaid ? { watchingRaid: false } : s)),
  startTour: () => set({ tourOpen: true, view: "dunya", watchingRaid: false, followId: null }),
  endTour: () => set((s) => (s.tourOpen ? { tourOpen: false } : s)),
  showSearchHint: () => set({ searchHint: true, tourOpen: false }),
  hideSearchHint: () => set((s) => (s.searchHint ? { searchHint: false } : s)),
  setCinematic: (cinematic) => set((s) => (s.cinematic === cinematic ? s : { cinematic })),
  showSkill: (hero, skill) => set((s) => ({ skillShow: { hero, skill, nonce: (s.skillShow?.nonce ?? 0) + 1 } })),
  follow: (followId) => set((s) => (s.followId === followId ? s : { followId })),

  hydrateFromUrl: (params) =>
    set((s) => {
      const filters = filtersFromSearchParams(params);
      return {
        // Aynı filtreyse eski nesneyi koru: gereksiz yeniden çizim olmasın, yazılan metin bozulmasın.
        filters: filtersEqual(s.filters, filters) ? s.filters : filters,
        selectedId: readSelectedId(params),
        view: readViewMode(params),
      };
    }),
}));
