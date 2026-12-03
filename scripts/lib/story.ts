/**
 * Hikâye yönetimi (betikler ve yönetim paneli): world.json → story (gelen kahramanlar) ile açık bölge ve adalar;
 * oba büyümesinin özeti (takipçi sayısı, açık yapılar, Pusluada'nın hazır olup olmadığı).
 * Her yazım şemadan geçer; bozuk dosya yazılmaz. Kullanan: scripts/yonetimPlugin.ts (/yonetim → Hikâye).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { CAST } from "../../src/content/cast";
import { bridgeProgress, followerCount, GROWTH_STAGE, GROWTH_STAGES, isStageOpen, nextStage, type GrowthStageId } from "../../src/content/growth";
import { ISLAND_IDS, ISLANDS } from "../../src/content/islands";
import { REGION_LIST } from "../../src/content/regions";
import { ARRIVAL_ORDER, WELCOME_MODES, nextArrival, withNextArrival, withoutLastArrival, type WelcomeMode } from "../../src/content/story";
import { formatDataError, worldStateSchema } from "../../src/schemas/data";
import type { WorldState } from "../../src/types";

const WORLD = resolve("public/data/world.json");
const ROSTER = resolve("public/data/roster.json");

function readWorld(): WorldState {
  const parsed = worldStateSchema.safeParse(JSON.parse(readFileSync(WORLD, "utf8")));
  if (!parsed.success) throw new Error(`world.json okunamadı:\n${formatDataError(parsed.error)}`);
  return parsed.data;
}

function writeWorld(world: WorldState, now = new Date()): WorldState {
  const next = worldStateSchema.parse({ ...world, updatedAt: now.toISOString() });
  writeFileSync(WORLD, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  return next;
}

const nameOf = (id: string) => CAST.find((c) => c.id === id)?.displayName ?? id;

export interface StorySummary {
  day: number;
  arrivals: { id: string; name: string; at: string }[];
  next: { id: string; name: string } | null;
  order: { id: string; name: string }[];
  regions: { id: string; name: string; open: boolean }[];
  islands: { id: string; name: string; open: boolean }[];
  /** İlk ziyaret karşılaması (uclu / son / kapali). */
  welcome: WelcomeMode;
  growth: GrowthSummary;
}

/** Oba büyümesi: kaç takipçi, hangi yapılar açık, sıradaki ne, Pusluada hazır mı. */
export interface GrowthSummary {
  followers: number;
  stages: { id: GrowthStageId; name: string; threshold: number; open: boolean; at: string | null }[];
  next: { id: GrowthStageId; name: string; threshold: number; missing: number } | null;
  /** Kadim Kemer onarımı (0–1). */
  bridge: number;
  /** Pusluada eşiği geçildi, henüz açılmadı. */
  pusluadaReady: boolean;
}

function growthSummary(world: WorldState): GrowthSummary {
  let followers = 0;
  try {
    followers = followerCount((JSON.parse(readFileSync(ROSTER, "utf8")) as { characters?: { roleType: string }[] }).characters ?? []);
  } catch {
    followers = 0;
  }
  const at = new Map(world.growth.map((g) => [g.stage, g.at]));
  const next = nextStage(followers);
  return {
    followers,
    stages: GROWTH_STAGES.map((s) => ({ id: s.id, name: s.name, threshold: s.threshold, open: isStageOpen(s.id, followers), at: at.get(s.id) ?? null })),
    next: next ? { id: next.id, name: next.name, threshold: next.threshold, missing: next.threshold - followers } : null,
    bridge: bridgeProgress(followers),
    pusluadaReady: followers >= GROWTH_STAGE.pusluada.threshold && !world.revealedRegions.includes("pusluada"),
  };
}

export function storySummary(): StorySummary {
  const world = readWorld();
  const next = nextArrival(world.story);
  const openRegions = new Set<string>(world.revealedRegions);
  const openIslands = new Set<string>(world.revealedIslands);
  return {
    day: world.story.day,
    arrivals: world.story.arrivals.map((a) => ({ id: a.id, name: nameOf(a.id), at: a.at })),
    next: next ? { id: next, name: nameOf(next) } : null,
    order: ARRIVAL_ORDER.map((id) => ({ id, name: nameOf(id) })),
    regions: REGION_LIST.map((r) => ({ id: r.id, name: r.name, open: openRegions.has(r.id) })),
    islands: ISLAND_IDS.map((id) => ({ id, name: ISLANDS[id].nickname, open: openIslands.has(id) })),
    welcome: world.story.welcome ?? "uclu",
    growth: growthSummary(world),
  };
}

/** İlk ziyaret karşılamasını ayarlar: kahramanların hepsi birden, yalnızca son gelen ya da yok. */
export function setWelcome(mode: string, now = new Date()): void {
  if (!(WELCOME_MODES as readonly string[]).includes(mode)) throw new Error(`Bilinmeyen karşılama: ${mode}`);
  const world = readWorld();
  writeWorld({ ...world, story: { ...world.story, welcome: mode as WelcomeMode } }, now);
}

/** Sıradaki kahramanı getirir; getirilenin adını döndürür (hepsi geldiyse null). */
export function bringNext(now = new Date()): string | null {
  const world = readWorld();
  const next = nextArrival(world.story);
  if (!next) return null;
  writeWorld({ ...world, story: withNextArrival(world.story, now) }, now);
  return nameOf(next);
}

/** Son gelişi geri alır; geri alınanın adını döndürür. */
export function undoLast(now = new Date()): string | null {
  const world = readWorld();
  const last = world.story.arrivals.at(-1);
  if (!last) return null;
  writeWorld({ ...world, story: withoutLastArrival(world.story) }, now);
  return nameOf(last.id);
}

/** Hikâyenin gününü ayarlar. */
export function setDay(day: number, now = new Date()): void {
  const world = readWorld();
  writeWorld({ ...world, story: { ...world.story, day: Math.max(1, Math.round(day)) } }, now);
}

/**
 * Bir bölgeyi ya da yabani adayı açar/kapatır (Kutada hep açık kalır). Yeni açılan bölgenin anı yazılır: ziyaretçiler
 * açılış sinemasını bir kez izler. Kapatılınca anı silinir.
 */
export function setLandOpen(kind: "bolge" | "ada", id: string, open: boolean, now = new Date()): void {
  const world = readWorld();
  if (kind === "bolge") {
    const region = REGION_LIST.find((r) => r.id === id);
    if (!region) throw new Error(`Bilinmeyen bölge: ${id}`);
    if (id === "kutada" && !open) throw new Error("Kutada hep açık kalır");
    const set = new Set<string>(world.revealedRegions);
    const wasOpen = set.has(id);
    if (open) set.add(id);
    else set.delete(id);
    const others = (world.story.openings ?? []).filter((o) => o.region !== region.id);
    const kept = (world.story.openings ?? []).filter((o) => o.region === region.id);
    const openings = !open ? others : wasOpen ? [...others, ...kept] : [...others, { region: region.id, at: now.toISOString() }];
    writeWorld({ ...world, revealedRegions: REGION_LIST.map((r) => r.id).filter((r) => set.has(r)), story: { ...world.story, openings } }, now);
  } else {
    if (!(ISLAND_IDS as readonly string[]).includes(id)) throw new Error(`Bilinmeyen ada: ${id}`);
    const set = new Set<string>(world.revealedIslands);
    if (open) set.add(id);
    else set.delete(id);
    writeWorld({ ...world, revealedIslands: ISLAND_IDS.filter((i) => set.has(i)) }, now);
  }
}
