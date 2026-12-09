/**
 * GELİŞTİRMEDE DENEME YOLDAŞLARI — `?yoldas=25` ile haritaya geçici takipçiler eklenir (yalnızca `npm run dev`).
 *
 * Gerçek veriye (roster.json) dokunmaz: yüklenen listenin sonuna eklenir, sayfa yenilenince kaybolur. Sınıflar gerçek
 * obadaki gibi kurayla (obadakilerle birlikte dengeli), nadirlikler sırayla dağıtılır ki her iş görünsün; yerleri Kut
 * Kapısı'nın çevresidir (gün düzeni onları kampa alır).
 */
import { LANDMARKS } from "../content/sites";
import { classDrawer, createStarterCharacter } from "../lib/rules";
import type { Platform, Rarity, RosterFile } from "../types";

const NAMES = ["Kara Şahin", "Ay Doğan", "Bozkurt", "Tolun", "Ayaz", "Işıl", "Börü", "Kayra", "Umay", "Alpay", "Toygun", "Elçin", "Yağız", "Asena", "Tuğrul", "Ilgaz", "Bilge", "Tümay", "Oğuz", "Gökçe"];
const PLATFORMS: readonly Platform[] = ["instagram", "tiktok", "youtube"];
const RARITIES: readonly Rarity[] = ["siradan", "nadir", "destansi", "efsanevi"];
export const DEV_FOLLOWER_LIMIT = 600;

/** Adres çubuğundaki ?yoldas=N (yalnızca geliştirmede; sınırlı). */
export function devFollowerCount(search: string, isDev: boolean): number {
  if (!isDev) return 0;
  const n = Number(new URLSearchParams(search).get("yoldas"));
  return Number.isFinite(n) && n > 0 ? Math.min(DEV_FOLLOWER_LIMIT, Math.floor(n)) : 0;
}

export function withDevFollowers(roster: RosterFile, count: number, now = new Date("2026-11-30T12:00:00Z")): RosterFile {
  if (count <= 0) return roster;
  const portal = LANDMARKS.kutKapisi;
  const all = [...roster.characters];
  const classes = classDrawer(all);
  for (let i = 0; i < count; i++) {
    const angle = i * 2.399963;
    const r = 52 + (i % 5) * 4;
    const handle = `deneme_yoldas_${i + 1}`;
    const c = createStarterCharacter({
      handle,
      displayName: `${NAMES[i % NAMES.length]}${i >= NAMES.length ? ` ${Math.floor(i / NAMES.length) + 1}` : ""}`,
      platform: PLATFORMS[i % PLATFORMS.length],
      region: "kutada",
      coordinates: { x: portal.x + Math.cos(angle) * r, y: portal.y + Math.sin(angle) * r },
      classId: classes.draw(handle),
      now,
    });
    all.push({ ...c, rarity: RARITIES[Math.floor(i / PLATFORMS.length) % RARITIES.length] });
  }
  return { ...roster, characters: all };
}
