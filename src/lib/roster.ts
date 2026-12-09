/**
 * KADRO MANTIĞI — /karakterler ve /katil sayfalarının hesapları (saf fonksiyonlar, testli).
 *
 *   sortCharacters     puana, nadirliğe ya da ada göre (Türkçe alfabe)
 *   rarityBreakdown    obada her nadirlikten kaç kişi var, yüzde kaçı
 *   lookupHero         "@kullanici_adi" → obadaki kahraman (yoksa benzer adlar)
 *   previewNewcomer    henüz obada olmayan biri, takip ettiği platformlarla nasıl başlar?
 *   heroForHandle      kullanıcı adı hikâyenin kahramanlarından birine mi ait? (takipçi olarak eklenmez)
 *   followerId         takipçinin kimliği (kadrodaki bir kimlikle çakışmaz)
 */
import { CAST } from "../content/cast";
import { LANDMARKS } from "../content/sites";
import { ARRIVAL_ORDER, type ArrivalHeroId } from "../content/story";
import { RARITIES } from "../types";
import type { Character, ClassDrawSettings, Platform, Rarity } from "../types";
import { cleanHandle, createStarterCharacter, drawClass, rarityRank } from "./rules";
import { roundPercents } from "./season";
import { normalizeSearch, slugify } from "./text";

// ── Kahramanlar ve kadro kimlikleri ────────────────────────────────

/**
 * Büyük harf, nokta, alt çizgi ve tire fark etmeden karşılaştırılacak biçim ("Ege.Tunce" → "egetunce").
 * Kullanıcı adları İngilizce harflerdir: Türkçe küçültme kullanılmaz ("MHELLINGTR" → "mhellingtr", "mhellıngtr" değil).
 */
const compactHandle = (handle: string) => cleanHandle(handle).toLowerCase().replace(/[^a-z0-9]/g, "");

const HERO_BY_HANDLE: ReadonlyMap<string, ArrivalHeroId> = new Map(
  ARRIVAL_ORDER.map((id) => [compactHandle(CAST.find((c) => c.id === id)?.handle ?? id), id] as const),
);

/**
 * Kullanıcı adı hikâyenin kahramanlarından birine (mhellingtr, egetunce, bintas) mi ait? Kahramanlar kodda yaşar ve
 * haritaya Hikâye kartından gelir; abone ya da takipçi listesinde çıksalar da ikinci kez takipçi olarak eklenmezler.
 */
export function heroForHandle(handle: string): ArrivalHeroId | null {
  return HERO_BY_HANDLE.get(compactHandle(handle)) ?? null;
}

const CAST_IDS: ReadonlySet<string> = new Set(CAST.map((c) => c.id));

/**
 * Takipçinin kimliği: kullanıcı adından. Haritada olmayan hikâye kadrosundan biriyle çakışırsa (ör. gerçek bir
 * "kursat") sonuna "_yoldas" eklenir; böylece aynı adlı gerçek takipçi de haritaya girer. `taken` verilirse orada
 * olan kimlikler de atlanır (sonuna sayı eklenir).
 */
export function followerId(handle: string, taken: ReadonlySet<string> = new Set()): string {
  const slug = slugify(cleanHandle(handle), "_");
  const base = CAST_IDS.has(slug) ? `${slug}_yoldas` : slug;
  let id = base;
  for (let n = 2; taken.has(id) || CAST_IDS.has(id); n++) id = `${base}_${n}`;
  return id;
}

// ── Sıralama ───────────────────────────────────────────────────────

export const SORT_KEYS = ["puan", "nadirlik", "ad"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export const SORT_LABELS: Readonly<Record<SortKey, string>> = {
  puan: "Puana göre",
  nadirlik: "Nadirliğe göre",
  ad: "Ada göre (A–Z)",
};

const collator = new Intl.Collator("tr", { sensitivity: "base" });

export function sortCharacters(characters: readonly Character[], key: SortKey): Character[] {
  const byName = (a: Character, b: Character) => collator.compare(a.displayName, b.displayName) || a.id.localeCompare(b.id);
  const sorted = [...characters];
  switch (key) {
    case "puan":
      return sorted.sort((a, b) => b.points - a.points || byName(a, b));
    case "nadirlik":
      return sorted.sort((a, b) => rarityRank(b.rarity) - rarityRank(a.rarity) || b.points - a.points || byName(a, b));
    case "ad":
      return sorted.sort(byName);
  }
}

// ── Nadirlik dağılımı ──────────────────────────────────────────────

export interface RarityShare {
  rarity: Rarity;
  count: number;
  /** Tam sayı yüzde; toplamı 100. */
  percent: number;
}

export function rarityBreakdown(characters: readonly Character[]): RarityShare[] {
  const counts = RARITIES.map((r) => characters.filter((c) => c.rarity === r).length);
  const percents = roundPercents(counts);
  return RARITIES.map((rarity, i) => ({ rarity, count: counts[i], percent: percents[i] }));
}

// ── Kahramanını bul ────────────────────────────────────────────────

export interface LookupResult {
  /** Kullanıcı adı birebir eşleşen kahraman (büyük-küçük harf ve Türkçe harf farkı gözetilmez). */
  hero: Character | null;
  /** Birebir eşleşme yoksa adında aranan geçen en fazla 5 kahraman. */
  suggestions: Character[];
  /** Temizlenmiş kullanıcı adı ("@" ve boşluklar atılmış). */
  handle: string;
}

export function lookupHero(characters: readonly Character[], input: string): LookupResult {
  const handle = cleanHandle(input);
  const needle = normalizeSearch(handle);
  if (needle.length < 2) return { hero: null, suggestions: [], handle };
  const hero = characters.find((c) => normalizeSearch(c.handle) === needle) ?? null;
  const suggestions = hero
    ? []
    : characters
        .filter((c) => normalizeSearch(c.handle).includes(needle) || normalizeSearch(c.displayName).includes(needle))
        .slice(0, 5);
  return { hero, suggestions, handle };
}

// ── Yeni gelenin önizlemesi ────────────────────────────────────────

/** Kullanıcı adı kuralları (roster şemasıyla aynı): 2–30 karakter; harf, rakam, ".", "_", "-". */
export function isValidHandle(handle: string): boolean {
  return /^[A-Za-z0-9._-]{2,30}$/.test(cleanHandle(handle));
}

/**
 * Henüz obada olmayan birinin başlangıç karakteri: takip edilen her ek platform nadirliği ve rozeti etkiler. Sınıf
 * platformdan gelmez: obadakiler ve kuranın payları verilirse "bugün katılsa" düşeceği sınıf (drawClass), verilmezse
 * boş obadaki kurası.
 * Yeni yoldaşlar takımadanın ortasındaki Kutada'da, Kut Kapısı'nın önünde başlar.
 */
export function previewNewcomer(handle: string, platforms: readonly Platform[], characters: readonly Character[] = [], classDraw?: ClassDrawSettings): Character | null {
  if (!isValidHandle(handle) || platforms.length === 0) return null;
  const [primary, ...linked] = platforms;
  return createStarterCharacter({
    handle,
    platform: primary,
    linkedPlatforms: linked,
    classId: drawClass(handle, characters, classDraw),
    // Her yeni yoldaş Kutada'da, Kut Kapısı'nın önünde başlar.
    region: "kutada",
    coordinates: { x: LANDMARKS.kutKapisi.x, y: LANDMARKS.kutKapisi.y + 50 },
    now: new Date("2026-01-01T00:00:00Z"),
  });
}
