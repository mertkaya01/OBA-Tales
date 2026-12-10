/**
 * OYUN KURALLARI — sınıf kurası, çoklu abonelik, nadirlik kademeleri ve rozetler.
 *
 *   - Sınıf platformdan gelmez: yeni yoldaş, payına göre en geride kalan sınıfa kurayla düşer (drawClass). Paylar
 *     yönetim panelinden girilir (world.json → classDraw; varsayılan 1 : 1 : 1, yani takipçisi en az olan sınıf). Bir
 *     platformdan on kişi gelse de on okçu olmaz; oba paylar oranında dengede kalır.
 *   - 2 ya da 3 platform: başlangıç nadirliği bir kademe yükselir (Sıradan → Nadir).
 *   - 2 platform `cift_iz`, 3 platform `oba_onculugu` rozeti verir.
 *   - Boss ve özel bölüm akınlarına katılım ile çok oy kullanmak ayrıca rozet kazandırır.
 */
import { BADGE_IDS, CLASS_IDS, FOLLOWER_RARITY_CAP, PLATFORMS, RARITIES } from "../types";
import type { BadgeId, Character, ClassDrawSettings, ClassId, Coordinates, Platform, Rarity, RegionId, RoleType } from "../types";
import { CLASSES, DEFAULT_CLASS_DRAW, toClassInfo } from "../content/classes";
import { RARITY_INFO } from "../content/rarities";
import { clamp } from "./geometry";
import { seedFrom } from "./random";
import { slugify } from "./text";

// ── Sınıf kurası ───────────────────────────────────────────────────

type Counted = Pick<Character, "roleType" | "class">;

/** Obadaki takipçilerin sınıf sayıları (kahramanlar ve kadro sayılmaz). */
export function classCounts(characters: readonly Counted[]): Record<ClassId, number> {
  const counts = Object.fromEntries(CLASS_IDS.map((id) => [id, 0])) as Record<ClassId, number>;
  for (const c of characters) if (c.roleType === "follower") counts[c.class.id]++;
  return counts;
}

/** Kuranın açık sınıfları: payı 0'dan büyük olanlar (hepsi 0 yazılmışsa hepsi; kura hiçbir zaman boşa düşmez). */
export function openClasses(settings: ClassDrawSettings = DEFAULT_CLASS_DRAW): ClassId[] {
  const open = CLASS_IDS.filter((id) => settings.weights[id] > 0);
  return open.length ? open : [...CLASS_IDS];
}

/**
 * Sıradaki gelenin düşebileceği sınıflar: payına göre en geride kalanlar, yani (sayı + ½) / pay değeri en küçük olanlar
 * (Sainte-Laguë). Eşit paylarda bunlar takipçisi en az olan sınıflardır. Birden çoksa adın tohumu seçer (drawClass).
 */
export function drawCandidates(counts: Readonly<Record<ClassId, number>>, settings: ClassDrawSettings = DEFAULT_CLASS_DRAW): ClassId[] {
  const weight = (id: ClassId) => settings.weights[id] || 1;
  // a, b'den daha gerideyse (2·sayı + 1) / pay daha küçüktür; kesirsiz karşılaştırılır (eşitlik kesin olsun).
  const behind = (a: ClassId, b: ClassId) => (2 * counts[a] + 1) * weight(b) - (2 * counts[b] + 1) * weight(a);
  let best: ClassId[] = [];
  for (const id of openClasses(settings)) {
    const d = best.length ? behind(id, best[0]) : -1;
    if (d < 0) best = [id];
    else if (d === 0) best.push(id);
  }
  return best;
}

/** Sayılar ve paylar belliyken bu adın düşeceği sınıf (eşitlikte adın tohumu karar verir). */
export function drawFrom(handle: string, counts: Readonly<Record<ClassId, number>>, settings: ClassDrawSettings = DEFAULT_CLASS_DRAW): ClassId {
  const candidates = drawCandidates(counts, settings);
  return candidates[seedFrom("sinif", cleanHandle(handle).toLowerCase()) % candidates.length];
}

/**
 * Yeni yoldaşın sınıfı: platformdan bağımsız, obayı paylar oranında dengede tutan kura. Eşit paylarda takipçisi en az
 * olan sınıflardan biri seçilir; eşitlikte kullanıcı adının tohumu karar verir (aynı ad aynı obada hep aynı sonucu alır,
 * liste yeniden işlense de). Dengedeki bir obada sınıflar arasındaki fark hiçbir zaman bir kişiyi geçmez; dengesiz
 * kalmış bir obada yeni gelenler önce eksik sınıflara düşer. Payı 0 olan sınıfa kimse düşmez.
 */
export function drawClass(handle: string, characters: readonly Counted[] = [], settings: ClassDrawSettings = DEFAULT_CLASS_DRAW): ClassId {
  return drawFrom(handle, classCounts(characters), settings);
}

/**
 * Art arda gelenler için kura: obadakileri bir kez sayar, her çekilişte yeni geleni ekler. Sonuç her kişi için
 * drawClass'la aynıdır ama binlerce kişilik bir listede obayı her seferinde baştan saymaz.
 */
export function classDrawer(characters: readonly Counted[] = [], settings: ClassDrawSettings = DEFAULT_CLASS_DRAW) {
  const counts = classCounts(characters);
  return {
    counts: counts as Readonly<Record<ClassId, number>>,
    draw(handle: string): ClassId {
      const id = drawFrom(handle, counts, settings);
      counts[id]++;
      return id;
    },
  };
}

/**
 * Paylara göre hedef sayılar: `total` kişi sırayla kuraya girseydi her sınıfta kaç kişi olurdu (Sainte-Laguë). Eşitlikte
 * `prefer`'de kalabalık olan sınıf öne alınır (yeniden dağıtımda en az kişi yer değiştirsin diye).
 */
export function classTargets(total: number, settings: ClassDrawSettings = DEFAULT_CLASS_DRAW, prefer?: Readonly<Record<ClassId, number>>): Record<ClassId, number> {
  const target = classCounts([]);
  for (let i = 0; i < total; i++) {
    const candidates = drawCandidates(target, settings);
    const id = prefer ? candidates.reduce((a, b) => (prefer[b] > prefer[a] ? b : a)) : candidates[0];
    target[id]++;
  }
  return target;
}

// ── Nadirlik ───────────────────────────────────────────────────────

/** "siradan" → 0 … "efsanevi" → 3 */
export function rarityRank(rarity: Rarity): number {
  return RARITIES.indexOf(rarity);
}

/** Kademe numarasından nadirlik (sınırların dışı en yakın kademeye sıkıştırılır). */
export function rarityAt(rank: number): Rarity {
  return RARITIES[clamp(Math.round(rank), 0, RARITIES.length - 1)];
}

/**
 * Nadirliği verilen kademe kadar yükseltir (negatif değer düşürür). Tavan "efsanevi": Ulu ve Göksel
 * yükseltmeyle kazanılmaz, yalnızca özel kahramanlara elle verilir (onlarınki olduğu gibi kalır).
 */
export function raiseRarity(rarity: Rarity, steps = 1): Rarity {
  const cap = rarityRank(FOLLOWER_RARITY_CAP);
  if (rarityRank(rarity) > cap) return rarity;
  return rarityAt(Math.min(rarityRank(rarity) + steps, cap));
}

/** Sıralama için: yüksek nadirlik önce gelir. */
export function compareRarityDesc(a: Rarity, b: Rarity): number {
  return rarityRank(b) - rarityRank(a);
}

// ── Platformlar ────────────────────────────────────────────────────

/** Ana platform en başta, kalanlar sabit sırayla; tekrarlar atılır. */
export function uniquePlatforms(primary: Platform, linked: readonly Platform[] = []): Platform[] {
  const set = new Set<Platform>([primary, ...linked]);
  return [primary, ...PLATFORMS.filter((p) => p !== primary && set.has(p))];
}

/** Takip edilen platform sayısına göre rozet. */
export function multiPlatformBadge(platformCount: number): BadgeId | null {
  if (platformCount >= 3) return "oba_onculugu";
  if (platformCount === 2) return "cift_iz";
  return null;
}

/** Çoklu aboneliğin nadirliğe kattığı kademe. */
export function multiPlatformBonus(platformCount: number): number {
  return platformCount >= 2 ? 1 : 0;
}

/** Obaya yeni katılan bir takipçinin başlangıç nadirliği. */
export function startingRarity(platformCount: number): Rarity {
  return raiseRarity("siradan", multiPlatformBonus(platformCount));
}

// ── Rozetler ───────────────────────────────────────────────────────

/** Akınına katılınca rozet kazandıran bölümler. */
export const EPISODE_BADGES: Readonly<Partial<Record<number, BadgeId>>> = {
  1: "ilk_adim",
  3: "buzkiran_akini",
  5: "senlik_neferi",
  6: "sis_yaran",
  9: "ayaz_dindiren",
  12: "gunozu_bekcisi",
};

/** "Ozan Dostu" rozeti için gereken en az oy sayısı. */
export const OZAN_DOSTU_MIN_VOTES = 10;

export interface BadgeInput {
  roleType: RoleType;
  linkedPlatforms: readonly Platform[];
  /** Akınına katıldığı bölüm numaraları. */
  joinedEpisodes?: readonly number[];
  votesCast?: number;
}

/** Kurallara göre kazanılmış rozetler (BADGE_IDS sırasıyla). */
export function deriveBadges({ roleType, linkedPlatforms, joinedEpisodes = [], votesCast = 0 }: BadgeInput): BadgeId[] {
  const earned = new Set<BadgeId>();
  const platformBadge = multiPlatformBadge(new Set(linkedPlatforms).size);
  if (platformBadge) earned.add(platformBadge);
  if (roleType !== "follower") earned.add("kurucu_oba");
  for (const episode of joinedEpisodes) {
    const badge = EPISODE_BADGES[episode];
    if (badge) earned.add(badge);
  }
  if (votesCast >= OZAN_DOSTU_MIN_VOTES) earned.add("ozan_dostu");
  return BADGE_IDS.filter((id) => earned.has(id));
}

// ── Unvan ve yeni karakter ─────────────────────────────────────────

/** Varsayılan unvan: "Çırak Kalkaneri", "Yoldaş Okyeli", "Efsane Ocakcan" … */
export function defaultTitle(rarity: Rarity, classId: ClassId): string {
  return `${RARITY_INFO[rarity].title} ${CLASSES[classId].name}`;
}

/** Kullanıcı adını sadeleştirir: boşlukları ve baştaki "@" işaretlerini atar. */
export function cleanHandle(handle: string): string {
  return handle.trim().replace(/^@+/, "");
}

export interface StarterInput {
  handle: string;
  displayName?: string;
  platform: Platform;
  linkedPlatforms?: readonly Platform[];
  region: RegionId;
  coordinates: Coordinates;
  /**
   * Sınıf. Verilmezse boş bir obaya göre kura çekilir (drawClass): obadakileri bilen çağıran
   * `drawClass(handle, obadakiler)` ile dengeli kurayı kendisi verir.
   */
  classId?: ClassId;
  /** Varsayılan: şu an. */
  now?: Date;
  /** Kut Kapısı'ndan doğduğu hikâye günü (world.json → story.day); verilmezse yazılmaz. */
  joinedDay?: number;
}

/**
 * Obaya yeni katılan bir takipçinin başlangıç karakteri.
 * Obaya Katıl sayfasındaki önizleme ve mock veri üretici bu fonksiyonu kullanır.
 */
export function createStarterCharacter(input: StarterInput): Character {
  const handle = cleanHandle(input.handle);
  const linkedPlatforms = uniquePlatforms(input.platform, input.linkedPlatforms);
  const classId = input.classId ?? drawClass(handle);
  const rarity = startingRarity(linkedPlatforms.length);

  return {
    id: slugify(handle, "_"),
    handle,
    displayName: input.displayName?.trim() || handle,
    roleType: "follower",
    platform: input.platform,
    linkedPlatforms,
    class: toClassInfo(classId),
    rarity,
    title: defaultTitle(rarity, classId),
    points: 0,
    region: input.region,
    coordinates: { ...input.coordinates },
    badges: deriveBadges({ roleType: "follower", linkedPlatforms }),
    elementAura: null,
    seasonContributions: { votesCast: 0, raidsJoined: 0 },
    updatedAt: (input.now ?? new Date()).toISOString(),
    ...(input.joinedDay ? { joinedDay: input.joinedDay } : {}),
  };
}
