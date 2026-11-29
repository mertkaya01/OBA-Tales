/**
 * NADİRLİK RENK KAYDIRMA — takipçi modellerinin kademe renklerini nadirlik renk düzenine uydurur (saf, testli).
 *
 * Nadirlik düzeni: sıradan gri · nadir mavi · destansı mor · efsanevi sarı · ulu kırmızı · göksel turkuaz
 * (index.css → --color-*, game/palette.ts → RARITY_COLORS).
 *
 * Modelcinin renkleri (models/takipciler.ts) bu düzenden önce boyandı: nadir modelde yeşil kumaşlar, efsanevi modelde
 * kızıl kumaşlar var. Modeli yeniden boyamadan, giyildiği anda renk tonu kaydırılır:
 *   nadir model         yeşil–camgöbeği kumaşlar → gök mavisi
 *   efsanevi model      kızıl–turuncu kumaş ve alevler → efsanevide altın sarısı, gökselde turkuaz; uluda kızıl kalır
 * Parlaklık ve doygunluk korunur, yalnızca renk tonu değişir; altın, gümüş, deri ve ten rengi dokunulmaz.
 */
import type { Rarity } from "../../types";
import type { FollowerTier } from "./models/takipciler";

type Hsl = [h: number, s: number, l: number];

function hexToHsl(hex: string): Hsl {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return [h, s, l];
}

function hslToHex([h, s, l]: Hsl): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const to = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0");
  return `#${to(f(0))}${to(f(8))}${to(f(4))}`;
}

/** Renk tonu [from, to] aralığında mı (derece; gece yarısından dolanabilir)? */
const inHue = (h: number, from: number, to: number) => (from <= to ? h >= from && h <= to : h >= from || h <= to);

interface Shift {
  /** Kaydırılacak renk tonları (derece). */
  from: number;
  to: number;
  /** Hedef renk tonu. */
  hue: number;
  /** En az doygunluk: gri ve ten gibi soluk renkler kaydırılmaz. */
  minSaturation: number;
  /** En az açıklık: çok koyu deri ve kayışlar kaydırılmaz. */
  minLightness: number;
  /** Açıklık çarpanı (altın sarısı kızıldan biraz daha açık okunur). */
  lighten?: number;
}

const BLUE: Shift = { from: 85, to: 195, hue: 216, minSaturation: 0.22, minLightness: 0.12 };
const GOLD: Shift = { from: 342, to: 22, hue: 41, minSaturation: 0.38, minLightness: 0.2, lighten: 1.18 };
const TURQUOISE: Shift = { from: 342, to: 32, hue: 178, minSaturation: 0.38, minLightness: 0.2 };

/** Hangi model kademesinde hangi nadirlik için kaydırma yapılır. */
function shiftFor(tier: FollowerTier, rarity: Rarity): Shift | null {
  if (tier === "nadir") return BLUE;
  if (tier === "efsanevi") return rarity === "goksel" ? TURQUOISE : rarity === "ulu" ? null : GOLD;
  return null;
}

const cache = new Map<string, string>();

/** Modelin kademe rengini, giyenin nadirlik düzenine göre döndürür. */
export function rarityTint(hex: string, tier: FollowerTier, rarity: Rarity): string {
  const shift = shiftFor(tier, rarity);
  if (!shift || !/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const key = `${hex}:${tier}:${rarity}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [h, s, l] = hexToHsl(hex);
  const out = s >= shift.minSaturation && l >= shift.minLightness && inHue(h, shift.from, shift.to) ? hslToHex([shift.hue, s, Math.min(0.92, l * (shift.lighten ?? 1))]) : hex;
  cache.set(key, out);
  return out;
}
