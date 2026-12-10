/**
 * PANELİN TAKİPÇİ, SINIF KURASI VE BAĞLANTI İŞLERİ — dosya okuyup yazan ince katman (kurallar followerEdit.ts içinde).
 * Kullanan: scripts/yonetimPlugin.ts (yalnızca npm run dev sırasında).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createVisibility } from "../../src/game/visibility";
import { generateTerrain, type Terrain } from "../../src/game/terrain";
import { classCounts, classTargets, drawCandidates } from "../../src/lib/rules";
import { classDrawSchema, formatDataError, worldStateSchema } from "../../src/schemas/data";
import type { Platform, RosterFile } from "../../src/types";
import { addFollower, deleteFollower, fixPlatformBadges, homeOptions, listFollowers, patchFollower, planRebalance, rebalance, summarize, type EditContext, type FollowerPatch, type HomeChoice } from "./followerEdit";
import { arrivalPoint, classDrawSettings, FILES, readRoster, saveRoster, storyDay } from "./followers";

const readWorld = () => JSON.parse(readFileSync(FILES.world, "utf8"));

let cached: { seed: number; terrain: Terrain } | null = null;
function context(): EditContext {
  const world = readWorld();
  if (!cached || cached.seed !== world.seed) cached = { seed: world.seed, terrain: generateTerrain({ seed: world.seed }) };
  return {
    terrain: cached.terrain,
    seed: world.seed,
    visibility: createVisibility(world.revealedRegions, world.revealedIslands ?? []),
    arrivalPoint,
    classDraw: classDrawSettings(),
    day: storyDay(),
  };
}

export function followerList(query: { ara?: string; platform?: string; nadirlik?: string; sayfa?: number }) {
  return listFollowers(readRoster(), query);
}

/** Paneldeki küçük harita için: bütün takipçilerin yeri (kimlik, ad, nokta). */
export function followerDots(): { id: string; x: number; y: number }[] {
  return readRoster().characters.map((c) => ({ id: c.id, x: c.coordinates.x, y: c.coordinates.y }));
}

export function follower(id: string) {
  const c = readRoster().characters.find((x) => x.id === id);
  if (!c) throw new Error(`"${id}" listede yok.`);
  return c;
}

export function homes() {
  return homeOptions(context().visibility);
}

function save(roster: RosterFile) {
  saveRoster(roster);
}

export function updateFollower(id: string, patch: FollowerPatch) {
  const result = patchFollower(readRoster(), id, patch, context());
  save(result.roster);
  return summarize(result.character);
}

export function createFollower(input: { handle: string; displayName?: string; platform: Platform; linkedPlatforms?: Platform[]; home?: HomeChoice }) {
  const result = addFollower(readRoster(), input, context());
  save(result.roster);
  return summarize(result.character);
}

export function removeFollower(id: string) {
  save(deleteFollower(readRoster(), id));
}

/** Sosyal medya ve destek bağlantıları (world.json). Boş metin → bağlantı yok. */
export function links() {
  const world = readWorld();
  return { socialLinks: world.socialLinks, supportUrl: world.supportUrl ?? null };
}

export function setLinks(input: { socialLinks?: Record<string, string | null>; supportUrl?: string | null }) {
  const world = readWorld();
  const clean = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  if (input.socialLinks) {
    world.socialLinks = {
      instagram: clean(input.socialLinks.instagram),
      tiktok: clean(input.socialLinks.tiktok),
      youtube: clean(input.socialLinks.youtube),
    };
  }
  if (input.supportUrl !== undefined) world.supportUrl = clean(input.supportUrl);
  writeWorld(world, "Bağlantılar");
  return links();
}

/** world.json'u doğrulayıp yazar; geçersizse hiçbir şey yazılmaz. */
function writeWorld(world: Record<string, unknown>, what: string) {
  world.updatedAt = new Date().toISOString();
  const check = worldStateSchema.safeParse(world);
  if (!check.success) throw new Error(`${what} geçersiz, hiçbir şey yazılmadı:\n${formatDataError(check.error)}`);
  writeFileSync(FILES.world, `${JSON.stringify(world, null, 2)}\n`, "utf8");
}

/**
 * Sınıf kurasının durumu: paylar, obadaki takipçilerin sınıf sayıları, paylara göre hedefler, sıradaki gelenin
 * düşebileceği sınıflar ve oba paylardan saptıysa en az değişiklikle dengeleme önerisi.
 */
export function classDrawState() {
  const settings = classDrawSettings();
  const roster = readRoster();
  const followers = roster.characters.filter((c) => c.roleType === "follower");
  const counts = classCounts(followers);
  return {
    settings,
    total: followers.length,
    counts,
    targets: classTargets(followers.length, settings, counts),
    next: drawCandidates(counts, settings),
    moves: planRebalance(roster.characters, settings),
  };
}

/** Sınıf paylarını yazar (world.json → classDraw). Yalnızca bundan sonra gelenleri etkiler; obadakiler için "Dengele". */
export function setClassDraw(input: { weights?: unknown }) {
  const check = classDrawSchema.safeParse({ weights: input.weights });
  if (!check.success) throw new Error(`Paylar geçersiz, hiçbir şey yazılmadı:\n${formatDataError(check.error)}`);
  const world = readWorld();
  world.classDraw = check.data;
  writeWorld(world, "Paylar");
  return classDrawState();
}

/** Obayı paylara en az değişiklikle oturtur (followerEdit.ts → rebalance) ve listeyi yazar. */
export function applyRebalance() {
  const result = rebalance(readRoster(), classDrawSettings());
  if (result.moves.length) save(result.roster);
  return { moves: result.moves, state: classDrawState() };
}

/** Platform sayısıyla uyuşmayan çok platform rozetlerini düzeltir ve listeyi yazar. */
export function repairBadges() {
  const result = fixPlatformBadges(readRoster());
  if (result.fixed.length) save(result.roster);
  return { fixed: result.fixed };
}
