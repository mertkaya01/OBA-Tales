/**
 * METİN YARDIMCILARI — Türkçe duyarsız arama, kimlik (slug) üretimi ve sayı/tarih biçimleme.
 */

/**
 * Aramada karşılaştırma için metni sadeleştirir:
 *   "KÜRŞAT" → "kursat", "Işıkay" → "isikay", "  Şimşek   Kız " → "simsek kiz"
 * Türkçe büyük/küçük harf kurallarıyla küçültür (I → ı, İ → i), aksanları atar, ı'yı i yapar.
 */
export function normalizeSearch(text: string): string {
  return text
    .toLocaleLowerCase("tr-TR")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/ı/g, "i")
    .replace(/\s+/g, " ")
    .trim();
}

/** Arama sorgusunu kelimelere böler; her kelime ayrı ayrı aranır (AND). */
export function searchTokens(query: string): string[] {
  const normalized = normalizeSearch(query);
  return normalized ? normalized.split(" ") : [];
}

/**
 * Metinden URL ve JSON dostu kimlik üretir.
 *   slugify("Buz.Kalkan_42")      → "buz-kalkan-42"
 *   slugify("Şimşek Kız", "_")    → "simsek_kiz"
 */
export function slugify(text: string, separator: "-" | "_" = "-"): string {
  return normalizeSearch(text)
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join(separator);
}

const numberFormat = new Intl.NumberFormat("tr-TR");
const dateFormat = new Intl.DateTimeFormat("tr-TR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Istanbul",
});

/** 1203 → "1.203" */
export function formatNumber(value: number): string {
  return numberFormat.format(value);
}

/** "2026-11-24T18:00:00+03:00" → "24 Kasım 2026" (Türkiye saatine göre). Geçersizse boş metin. */
export function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : dateFormat.format(date);
}

const airFormat = new Intl.DateTimeFormat("tr-TR", {
  day: "numeric",
  month: "long",
  weekday: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Istanbul",
});

/** "2026-12-01T19:00:00+03:00" → "1 Aralık Salı 19:00" (Türkiye saatine göre). Geçersizse boş metin. */
export function formatAirTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = Object.fromEntries(airFormat.formatToParts(date).map((p) => [p.type, p.value]));
  return `${parts.day} ${parts.month} ${parts.weekday} ${parts.hour}:${parts.minute}`;
}

// ── Sayıya ek ──────────────────────────────────────────────────────

const ONES = ["sıfır", "bir", "iki", "üç", "dört", "beş", "altı", "yedi", "sekiz", "dokuz"];
const TENS = ["", "on", "yirmi", "otuz", "kırk", "elli", "altmış", "yetmiş", "seksen", "doksan"];
const BACK_VOWELS = "aıou";
const VOWELS = "aeıioöuü";
/** Sert ünsüzler (fıstıkçı şahap): ekin d'si t olur. */
const HARD = "fstkçşhp";

/** Sayının okunuşunun son kelimesi: 5 → "beş", 40 → "kırk", 300 → "yüz", 2000 → "bin". */
function lastSpokenWord(n: number): string {
  const v = Math.abs(Math.trunc(n));
  if (v === 0) return ONES[0];
  if (v % 10) return ONES[v % 10];
  if (v % 100) return TENS[(v % 100) / 10];
  if (v % 1000) return "yüz";
  if (v % 1e6) return "bin";
  if (v % 1e9) return "milyon";
  return "milyar";
}

/** Bulunma (-de), ayrılma (-den) ve yönelme (-e) ekleri. */
export type NumberCase = "de" | "den" | "e";

/**
 * Sayıya Türkçe ek, okunuşuna göre (ünlü uyumu ve sert ünsüz):
 *   withSuffix(5, "de") → "5'te" · withSuffix(10, "de") → "10'da" · withSuffix(40, "den") → "40'tan" ·
 *   withSuffix(6, "e") → "6'ya" · withSuffix(3, "e") → "3'e"
 */
export function withSuffix(n: number, kind: NumberCase): string {
  const word = lastSpokenWord(n);
  const last = word[word.length - 1];
  const vowel = [...word].reverse().find((ch) => VOWELS.includes(ch)) ?? "e";
  const a = BACK_VOWELS.includes(vowel) ? "a" : "e";
  const shown = formatNumber(n);
  if (kind === "e") return `${shown}'${VOWELS.includes(last) ? "y" : ""}${a}`;
  const d = HARD.includes(last) ? "t" : "d";
  return `${shown}'${d}${a}${kind === "den" ? "n" : ""}`;
}
