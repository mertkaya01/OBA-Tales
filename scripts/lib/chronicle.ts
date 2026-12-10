/**
 * GÜNÜN İZİ — world.json → dayMarks. Yönetim panelinin "Günün izi" kartı kullanır (uç noktalar:
 * scripts/yonetimPlugin.ts → /tarihce).
 *
 *   · İz: hangi gün, hangi yerde ne oldu; isteğe bağlı sahibi (haritadaki biri ya da bir kahraman). Haritada yerin
 *     üstünde "3. gün · Kapı ilk kez açıldı" yazar, sahibinin kartındaki "Hikâyesi" bölümüne de girer.
 *   · Sahibi haritadan çıkarılırsa iz kalır, sahipsiz olur (followers.ts → saveRoster).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { CAST } from "../../src/content/cast";
import { PLACE_NAMES } from "../../src/content/places";
import { heroForHandle } from "../../src/lib/roster";
import { formatDataError, worldStateSchema } from "../../src/schemas/data";
import { PLACE_IDS, type PlaceId } from "../../src/types";
import { FILES, readRoster } from "./followers";

interface Mark {
  day: number;
  place: PlaceId;
  text: string;
  by: string | null;
}
interface WorldFile {
  story?: { day?: number };
  namedPlaces?: { place: PlaceId; name: string }[];
  dayMarks?: Mark[];
  updatedAt: string;
  [key: string]: unknown;
}

const readWorld = (): WorldFile => JSON.parse(readFileSync(FILES.world, "utf8"));

function writeWorld(world: WorldFile): void {
  world.updatedAt = new Date().toISOString();
  const check = worldStateSchema.safeParse(world);
  if (!check.success) throw new Error(`Kayıt geçersiz, hiçbir şey yazılmadı:\n${formatDataError(check.error)}`);
  writeFileSync(FILES.world, `${JSON.stringify(world, null, 2)}\n`, "utf8");
}

/** Kimlik → kullanıcı adı ve görünen ad (kadro ve takipçiler). */
function people() {
  const map = new Map<string, { id: string; handle: string; displayName: string }>();
  for (const c of CAST) map.set(c.id, { id: c.id, handle: c.handle, displayName: c.displayName });
  for (const c of readRoster().characters) map.set(c.id, { id: c.id, handle: c.handle, displayName: c.displayName });
  return map;
}

/** Kullanıcı adını haritadaki kimliğe çevirir; haritada yoksa hata (önce takipçi olarak eklenmeli). */
function personId(handle: string): string {
  const clean = handle.trim().replace(/^@+/, "");
  if (!clean) throw new Error("Kullanıcı adını yaz.");
  const hero = heroForHandle(clean);
  if (hero) return hero;
  const found = readRoster().characters.find((c) => c.handle.toLowerCase() === clean.toLowerCase());
  if (!found) throw new Error(`@${clean} haritada yok. Önce "Takipçiler" kartından ekle.`);
  return found.id;
}

function dayOf(value: unknown, fallback: number): number {
  const day = Number(value ?? fallback);
  if (!Number.isInteger(day) || day < 1) throw new Error("Gün 1 ya da daha büyük bir tam sayı olmalı.");
  return day;
}

/** Paneldeki görünüm: bugünkü gün, yerler (konulmuş adlarıyla) ve izler (yeniden eskiye). */
export function chronicleState() {
  const world = readWorld();
  const who = people();
  const named = new Map((world.namedPlaces ?? []).map((p) => [p.place, p.name]));
  const placeLabel = (id: PlaceId) => named.get(id) ?? PLACE_NAMES[id];
  return {
    day: world.story?.day ?? 1,
    places: PLACE_IDS.map((id) => ({ id, label: placeLabel(id) })),
    marks: (world.dayMarks ?? [])
      .map((m, index) => ({ index, day: m.day, place: m.place, placeLabel: placeLabel(m.place), text: m.text, by: m.by ? (who.get(m.by) ?? { id: m.by, handle: m.by, displayName: m.by }) : null }))
      .sort((a, b) => b.day - a.day || b.index - a.index),
  };
}

/** Haritaya günün izini düşer. handle boşsa iz sahipsizdir. */
export function addMark(input: { day?: unknown; place: string; text: string; handle?: string }) {
  if (!PLACE_IDS.includes(input.place as PlaceId)) throw new Error("Yer seç.");
  const place = input.place as PlaceId;
  const text = String(input.text ?? "").trim().replace(/\s+/g, " ");
  if (text.length < 3 || text.length > 60) throw new Error("Olay 3–60 harf olmalı (ör. “Kapı ilk kez açıldı”).");
  const world = readWorld();
  const day = dayOf(input.day, world.story?.day ?? 1);
  const by = input.handle?.trim() ? personId(input.handle) : null;
  const marks = world.dayMarks ?? [];
  if (marks.some((m) => m.day === day && m.place === place)) throw new Error(`${day}. gün ${PLACE_NAMES[place]} için zaten bir iz var. Önce onu sil.`);
  world.dayMarks = [...marks, { day, place, text, by }];
  writeWorld(world);
  return { message: `${day}. gün · ${text} — haritaya düşüldü.`, ...chronicleState() };
}

/** İzi siler (sıra: dosyadaki sırası, chronicleState → marks[].index). */
export function removeMark(index: unknown) {
  const world = readWorld();
  const marks = world.dayMarks ?? [];
  const i = Number(index);
  if (!Number.isInteger(i) || !marks[i]) throw new Error("Böyle bir iz yok.");
  const [gone] = marks.splice(i, 1);
  world.dayMarks = marks;
  writeWorld(world);
  return { message: `${gone.day}. gün · ${gone.text} — silindi.`, ...chronicleState() };
}
