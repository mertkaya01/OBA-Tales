/**
 * YOLDAŞLARIN GÜNLÜK HAYATI — haritaya eklenen her takipçi gün boyu ne yapar?
 *
 *   İş, sınıftan ve nadirlikten gelir (nadirlik yükseldikçe iş de büyür):
 *
 *               Sıradan            Nadir                 Destansı                Efsanevi
 *     Kalkaneri odun bağı taşır    ağaç keser, yarar     nöbet tutar, talim      talim meydanında gösteri
 *     Okyeli    meyve toplar       tavşan tuzağı kurar   kuş avlar               geyik avlar
 *     Ocakcan   su taşır           ot toplar, kazan      aşçı, akşam kopuz       şifa ve kut ateşi töreni
 *
 *   Gün herkes için aynı iskelette (İstanbul saati, kişiden kişiye birkaç dakika kayar):
 *     00:30–05:30 yatağında uyur · uyanır, gerinir, derede yüz yıkar, yatağının ucunda kahvaltı · 07–12 sabah işi ·
 *     12–13 ateş başında yemek · 13–18:30 öğleden sonra işi · akşam ateş başında sohbet (aşçı kopuz çalar, nöbetçi
 *     kampın kenarında nöbette kalır; nöbet sırayla: dört gece nöbet, üç gece ateş başı).
 *   Boş vakit herkes için ortak (leisure.ts, kahramanlarla aynı): akşam ateş başında ara ara silah bakımı, kopuz,
 *   alev dansı, gece yıldız gözlemi, geç saatte uyuklama; bir haftada herkes hepsini oynar. Kalkaneriler sabah
 *   kahvaltıda kılıçlarını biler; keçe çadıra ve konuk çadırına eğilerek (çadır klibi) girip çıkar.
 *   Okçular (bütün Okyeliler) 15:30–16:50 av vaktinde birlikte avlanır (aşağıda "Av vakti").
 *
 *   Konuklar (kişiye özel yoldaşlar, content/specialFollowers.ts) kampta değil Konuk obasında kalır: kahramanlara
 *   kalmayan bir çadırda uyur, kahramanların yüz yıkadığı yerde yıkanır, yemeği ve akşamı ateş başında kahramanlarla
 *   geçirir; gündüz işine gider. Yer kalmazsa (çadır ya da oturak) kampta yaşar.
 *
 *   · Nitelikler işe yansır: Güç ağacı daha az vuruşta devirir, Çeviklik yürüyüşü hızlandırır, Dayanıklılık
 *     molaları kısaltır.
 *   · Herkes aynı anda aynı şeyi görür: çizelge tarihten ve kimlikten kurulur. İş yeri (istasyon) kimlikten seçilir,
 *     aynı yerde çalışanlar yan yana kayar.
 *   · Çizelgeler gerektikçe kurulur (görünen önce) ve gün boyu saklanır; dünyadaki izler (devrilen ağaç, istif,
 *     tuzaklar, asılan av) aynı plandan okunur.
 *
 * Saf fonksiyonlardır; testleri yoldasLife.test.ts içinde.
 */
import { attributesOf } from "../../lib/attributes";
import { createRng, hashString, seedFrom, type Rng } from "../../lib/random";
import { yoldasJob, type YoldasJob } from "../../lib/yoldasJobs";
import { specialFollower } from "../../content/specialFollowers";
import type { Character, Coordinates } from "../../types";
import { CHARACTER_SIZE } from "../characters/instanceData";
import { RUN_CLIP_SPEED, WALK_CLIP_SPEED } from "./heroMotion";
import { yawTo, type GuestSites, type KutadaSites, type WorkSpot } from "./kutadaSites";
import { at, DAY_SECONDS } from "./storyClock";
import { findWalk, isWalkable } from "./walkGrid";
import { animalKey, ANIMALS, markReturn, type AnimalEvent, type AnimalKind } from "./animals";
import { BODY_HEIGHT, huntScene, type HuntActor, type Kill, type Shot } from "./huntScenes";
import { YURT_SLEEPERS, type YoldasCamp } from "./yoldasSites";
import type { GrowthStageId } from "../../content/growth";
import { DAILY_CLIP_LENGTH, ONE_SHOT_CLIPS, type Clip, type DailyClip } from "./clips";
import { COMBAT_LENGTH } from "./combat";
import { pickLeisure, type LeisureClip } from "./leisure";
import { BODY_RADIUS } from "./personalSpace";
import { chatPartners, chatWindows, chatYaw, pairKey, type ChatWindow } from "./fireChat";

// ── İşler (tablo lib/yoldasJobs.ts içinde: çekmece ve yönetim paneli de kullanır) ──

export { JOB_LABEL, nextJob, yoldasJob, type YoldasJob } from "../../lib/yoldasJobs";

// ── Klipler ────────────────────────────────────────────────────────

/** Yoldaş klipleri: her modelde aynı repertuvar (story/clips.ts); günlüklerin uzunluğu herkeste aynı. */
export const YOLDAS_CLIP_LENGTH: Readonly<Record<DailyClip, number>> = DAILY_CLIP_LENGTH;
export type YoldasClip = Clip;
/** Bir kez oynayıp son karesinde kalan klipler. */
export const YOLDAS_ONE_SHOT: ReadonlySet<YoldasClip> = ONE_SHOT_CLIPS;

/** Klibin 1 hızında yerde aldığı yol (model birimi/sn): ayak kaymasın diye klip zamanı yoldan hesaplanır. */
const CLIP_GROUND: Partial<Record<YoldasClip, number>> = { yuru: WALK_CLIP_SPEED, kos: RUN_CLIP_SPEED, tasi: 2.18, sinsi: 1.2, cadir: 0.62 };
const PACE = 0.95;

// ── Eşyalar (yoldasRig.ts → PROP_BIT ile aynı sıra) ───────────────

export const MASK = {
  none: 0,
  balta: (1 << 0) | (1 << 1),
  odun: (1 << 0) | (1 << 2),
  testi: (1 << 0) | (1 << 3),
  sepet: (1 << 0) | (1 << 4),
  kepce: (1 << 0) | (1 << 5),
  kopuz: (1 << 0) | (1 << 6),
  tavsan: 1 << 7,
  kus: 1 << 8,
  sepetOt: (1 << 0) | (1 << 9),
  /** Omzunda geyik (çizimde ayrı nesne: YoldasCrowd). */
  geyik: (1 << 0) | (1 << 10),
  /** Çekiç (demirci, köprü, yapı). */
  cekic: (1 << 0) | (1 << 12),
} as const;

// ── Çizelge ────────────────────────────────────────────────────────

/** O anda ne yaptığı (kartta "Şu an …": sözleri liveStatus.ts → ACTIVITY_WORDS). */
export type YoldasActivity =
  | "uyku"
  | "sabah"
  | "yemek"
  | "ates"
  | "yol"
  | "odun-tasi"
  | "odun-kes"
  | "nobet"
  | "talim"
  | "meyve"
  | "tuzak"
  | "iz"
  | "av"
  | "su"
  | "ot"
  | "kazan"
  | "kopuz"
  | "sifa"
  | "demirci"
  | "kopru"
  | "yapi";

interface SegmentBase {
  t0: number;
  t1: number;
  clip: YoldasClip;
  mask: number;
  activity: YoldasActivity;
  /** Yerden yükseklik (gözcü kulesinin tepesi); yürüyüşte başından sonuna doğru değişir (merdiven). */
  lift?: number;
  lift1?: number;
  /** Görünmez (çadırında uyuyor). */
  hidden?: boolean;
}
interface StaySegment extends SegmentBase {
  kind: "stay";
  at: Coordinates;
  yaw: number;
}
interface WalkSegment extends SegmentBase {
  kind: "walk";
  path: Coordinates[];
  cum: number[];
  speed: number;
  stride: number;
}
export type YoldasSegment = StaySegment | WalkSegment;

export interface YoldasPose {
  x: number;
  z: number;
  yaw: number;
  clip: YoldasClip;
  clipTime: number;
  mask: number;
  moving: boolean;
  activity: YoldasActivity;
  /** Yerden yükseklik (dünya birimi). */
  lift: number;
  hidden: boolean;
}

/** Bir takipçinin hayatı için gereken her şey (kimlik, iş, yatak, tempo). */
export interface YoldasMember {
  id: string;
  name: string;
  job: YoldasJob;
  /** Nerede kalır: yoldaş kampında ya da (konuklar) Konuk obasında. */
  home: "kamp" | "konuk";
  /** Yatağı (ayak ucu, ocağa dönük); ikinci ocak açıkken yarısı orada. Konukta ateş başındaki oturağı. */
  bed: WorkSpot;
  /** Yatağının ocağı (ateşe odun atarken). */
  fire: Coordinates;
  /** Keçe çadırlar açıksa gece uyuduğu çadır (kapısı). Konukta Konuk obasındaki çadırı. */
  yurt: WorkSpot | null;
  /** Konuk çadırının kapısının önü (çadıra oradan eğilip girer, sabah oraya çıkar); kamptakilerde null. */
  yurtFront: Coordinates | null;
  /** Kılıç taşıyan (Kalkaneri): sabah kahvaltıda kılıcını biler. */
  blade: boolean;
  /** Silah bakımında elindeki eşya: okçular baltasını biler (yay sol elde kalır); kılıç ve asa kendi elinde. */
  whet: number;
  /** Aynı yerde çalışanlar yan yana kaysın diye −2…2. */
  lane: number;
  /** Yürüyüş hızı çarpanı (Çeviklik) ve iş süresi çarpanı (Güç), mola çarpanı (Dayanıklılık). */
  pace: number;
  work: number;
  rest: number;
}

/** Oba büyümesinin o günkü hâli (content/growth.ts; StoryLayer kurar). */
export interface YoldasGrowth {
  open: ReadonlySet<GrowthStageId>;
  /** Yapımdaki aşamalar (açıldıktan sonraki ilk saatler): kurucular çalışır. */
  building: ReadonlySet<GrowthStageId>;
  /** Kadim Kemer onarımı sürüyor (açık ve Pusluada henüz açılmadı). */
  bridgeWork: boolean;
}
export const NO_GROWTH: YoldasGrowth = { open: new Set(), building: new Set(), bridgeWork: false };

/** Ağacın devrilişi ve yarılışı (worldMarks.ts → treeStateAt ile okunur; ağaç numarası kampın korusundan). */
export interface CampChop {
  tree: number;
  hero: string;
  start: number;
  fall: number;
  splitStart: number;
  splitEnd: number;
  pickups: number[];
}

export interface CampTrap {
  index: number;
  set: number;
  /** Kontrol edildiği an; yakalandıysa tavşan o ana kadar tuzakta. */
  check: number;
  caught: boolean;
}

export interface YoldasPlan {
  day: number;
  members: ReadonlyMap<string, YoldasMember>;
  timelines: Map<string, YoldasSegment[]>;
  /** Henüz kurulmamış çizelgeler (önce kesiciler, sonra taşıyıcılar…). */
  queue: string[];
  chops: CampChop[];
  /** İstife bırakılan ve ateşe atılan bağların anları (kurulunca sıralanır). */
  drops: number[];
  feeds: number[];
  traps: CampTrap[];
  /** Asılan avlar (tavşan tuzaktan). */
  hangs: { kind: "tavsan" | "kus" | "geyik"; time: number }[];
  /** Kut ateşi törenleri (efsanevi Ocakcanlar). */
  rituals: { time: number; at: Coordinates }[];
  /** Av vakti: bölükler, çevirme hattı ve okçuların av çizelgeleri. */
  hunt: HuntDay;
  /** Avcı yoldaşların okları, avlanan hayvanların olayları (hayvan anahtarıyla) ve sürüye işleyenler. */
  shots: Shot[];
  huntEvents: Map<string, AnimalEvent[]>;
  /**
   * Sürüye işleyenler: hangi hayvanın avından ve kaçıncı sırada hesaplandığı ile. Bir avın sürü olayları yalnızca
   * kendinden sonra hesaplanan avların hayvanlarına (ve avlanmayanlara) işler; önceki avın kurgusu bozulmasın.
   */
  herdEvents: Map<AnimalKind, { source: string; order: number; events: AnimalEvent[] }[]>;
  kills: Kill[];
  /** Oba büyümesi ve getirdiği işler: kim kulede, kim örste, kim köprüde, kim yapımda. */
  growth: YoldasGrowth;
  growthJobs: ReadonlyMap<string, GrowthJob>;
  /** Ateş başı sohbeti: kimin kiminle konuştuğu ve eşlerin sohbet anları (eş anahtarıyla, gerektikçe). */
  chat: { partners: ReadonlyMap<string, string>; windows: Map<string, ChatWindow[]> };
}

// ── Oba büyümesinin işleri ─────────────────────────────────────────

/** Büyümenin getirdiği iş: kule nöbeti, demircilik, köprü onarımı ya da yapımdaki bir yapıda kuruculuk. */
export type GrowthJob = { kind: "kule" } | { kind: "demirci" } | { kind: "kopru" } | { kind: "kurucu"; stage: GrowthStageId };

/** Demirci, köprü işçisi ve yapı başına kurucu sayısı. */
const SMITHS = 2;
const BRIDGE_CREW = 4;
const BUILDERS = 3;

/**
 * İşleri dağıtır (kimlik sırasıyla, her gün aynı): ilk destansı Kalkaneri kulede nöbet tutar, ilk iki nadir Kalkaneri
 * örste demir döver, ilk dört sıradan Kalkaneri köprüyü onarır; yapımdaki her yapıya, işi olmayan Kalkanerilerden
 * (yoksa kimden olursa) üç kurucu.
 */
export function growthJobs(members: ReadonlyMap<string, YoldasMember>, growth: YoldasGrowth): Map<string, GrowthJob> {
  const out = new Map<string, GrowthJob>();
  const sorted = [...members.values()].sort((a, b) => a.id.localeCompare(b.id));
  const take = (job: YoldasJob, count: number, value: GrowthJob) => sorted.filter((m) => m.job === job && !out.has(m.id)).slice(0, count).forEach((m) => out.set(m.id, value));
  if (growth.open.has("kule")) take("nobet", 1, { kind: "kule" });
  if (growth.open.has("demirci")) take("odun-kes", SMITHS, { kind: "demirci" });
  if (growth.bridgeWork) take("odun-tasi", BRIDGE_CREW, { kind: "kopru" });
  const kalkaneri: ReadonlySet<YoldasJob> = new Set(["odun-tasi", "odun-kes", "talim", "nobet"]);
  for (const stage of growth.building) {
    if (stage === "pusluada") continue;
    const free = sorted.filter((m) => !out.has(m.id) && !isArcher(m));
    const pick = [...free.filter((m) => kalkaneri.has(m.job)), ...free.filter((m) => !kalkaneri.has(m.job))].slice(0, BUILDERS);
    for (const m of pick) out.set(m.id, { kind: "kurucu", stage });
  }
  return out;
}

// ── Av vakti ───────────────────────────────────────────────────────

/**
 * Av vakti (15:30–16:50): bütün okçu yoldaşlar (Okyeliler) çayırın kampa bakan kıyısında toplanır, çayırın
 * çevresine dağılıp çevirme hattı kurar (pusuda bekler); bölükler sırası gelince hattan çıkıp ava gider. Her hayvana bir bölük (başta avcı, yanında en çok iki yoldaş: birlikte sinsi yürür, birlikte atar); bölük
 * başı nadirlikten seçilir: efsanevi geyik, destansı kuş, nadir ve sıradan tavşan avlar. Bölüklere sığmayanlar
 * baştan sona hatta kalır; avını asan bölük de hattaki yerine döner.
 * Kahramanın avladığı hayvana ve sürünün boynuzlu başına dokunulmaz. Avlanan geyik ve tavşanların yerine akşamüstü
 * yenileri ormandan gelir.
 */
export const HUNT_FROM = at(15, 30);
export const HUNT_UNTIL = at(16, 50);
/** Son pusunun kurulabileceği saat (av taşınıp asılacak vakit kalsın). */
const LAST_AMBUSH = at(16, 35);
/** Av vaktinin başında toplanma (saniye). */
const GATHER_SECONDS = 50;
const ARCHER_JOBS: ReadonlySet<YoldasJob> = new Set(["meyve", "tuzak", "kus-avi", "geyik-avi"]);
export const isArcher = (m: YoldasMember) => ARCHER_JOBS.has(m.job);
/** Bölük: başta avcı ve en çok iki yoldaş. */
const PARTY_SIZE = 3;
/** Aynı türün bölükleri arka arkaya yola çıkar: avlar av vaktine yayılır (her an bir bölük avda). */
const STAGGER: Readonly<Record<AnimalKind, number>> = { geyik: 720, kus: 430, tavsan: 520 };
/** Bölük başının av tercihi (nadirliğe göre iş). */
const PREFER: Readonly<Partial<Record<YoldasJob, readonly AnimalKind[]>>> = {
  "geyik-avi": ["geyik", "kus", "tavsan"],
  "kus-avi": ["kus", "geyik", "tavsan"],
  tuzak: ["tavsan", "kus", "geyik"],
  meyve: ["tavsan", "kus", "geyik"],
};
const RANK: Readonly<Partial<Record<YoldasJob, number>>> = { "geyik-avi": 3, "kus-avi": 2, tuzak: 1, meyve: 0 };

export interface HuntParty {
  kind: AnimalKind;
  index: number;
  leader: string;
  companions: string[];
  /** Bölüğün toplanma yerinden yola çıktığı an. */
  start: number;
  /** Hesaplanma sırası (sürü olayları için). */
  order: number;
}

export interface HuntDay {
  parties: HuntParty[];
  /** Bölüklere sığmayan okçular (baştan çevirme hattında). */
  ring: string[];
  /** Kahramanın sürüye işleyen av olayları (yoldaş avlarından önce hesaplanmış). */
  heroHerd: { kind: AnimalKind; events: readonly AnimalEvent[] } | null;
  /** Okçuların toplanma anından (HUNT_FROM) avın sonuna kadar çizelgeleri (ilk gereken anda bir kez kurulur). */
  segments: Map<string, YoldasSegment[]>;
  built: boolean;
}

/** Bölükleri kurar: her hayvana bir bölük başı (nadirlik sırasıyla, tercihine göre), kalanlar bölüklere ve hatta. */
export function huntParties(members: ReadonlyMap<string, YoldasMember>, day: number, avoid: { kind: AnimalKind; index: number } | null): { parties: HuntParty[]; ring: string[] } {
  const archers = [...members.values()].filter(isArcher).sort((a, b) => (RANK[b.job] ?? 0) - (RANK[a.job] ?? 0) || a.id.localeCompare(b.id));
  const targets: Record<AnimalKind, number[]> = { geyik: [], kus: [], tavsan: [] };
  for (const kind of ["geyik", "kus", "tavsan"] as const) {
    const count = ANIMALS[kind].count;
    for (let k = 0; k < count; k++) {
      const index = (k + day) % count;
      if (kind === "geyik" && index === 0) continue; // sürünün boynuzlu başı avlanmaz
      if (avoid && avoid.kind === kind && avoid.index === index) continue;
      targets[kind].push(index);
    }
  }
  const parties: HuntParty[] = [];
  const rest: YoldasMember[] = [];
  for (const m of archers) {
    const kind = (PREFER[m.job] ?? []).find((k) => targets[k].length > 0);
    if (!kind) {
      rest.push(m);
      continue;
    }
    parties.push({ kind, index: targets[kind].shift()!, leader: m.id, companions: [], start: 0, order: 0 });
  }
  const ring: string[] = [];
  for (const m of rest) {
    const prefer = PREFER[m.job] ?? [];
    const open = parties.filter((p) => p.companions.length < PARTY_SIZE - 1);
    if (open.length === 0) {
      ring.push(m.id);
      continue;
    }
    open.sort((a, b) => a.companions.length - b.companions.length || prefer.indexOf(a.kind) - prefer.indexOf(b.kind));
    open[0].companions.push(m.id);
  }
  const lane: Record<AnimalKind, number> = { geyik: 0, kus: 0, tavsan: 0 };
  for (const p of parties) p.start = HUNT_FROM + 150 + lane[p.kind]++ * STAGGER[p.kind] + (p.kind === "kus" ? 120 : p.kind === "tavsan" ? 300 : 0);
  parties.sort((a, b) => a.start - b.start || a.leader.localeCompare(b.leader)).forEach((p, i) => (p.order = i));
  return { parties, ring };
}

/** Bölüğün avladığı hayvanın sırası (yoksa null): MeadowLife sürü olaylarını buna göre süzer. */
export function huntOrder(plan: YoldasPlan, kind: AnimalKind, index: number): number | null {
  const party = plan.hunt.parties.find((p) => p.kind === kind && p.index === index);
  return party ? party.order : null;
}

const WAKE = at(5, 30);
const WORK = at(7);
const NOON = at(12);
const AFTERNOON = at(13);
const EVENING = at(18, 30);
const SLEEP = at(0, 30);

const between = (rng: Rng, a: number, b: number) => a + (b - a) * rng.next();
const unit = (key: string) => (hashString(key) % 10007) / 10007;

/** Kaydırmada yürüme ağına bakılsın diye (buildOne her takipçi için ayarlar). */
let laneGrid: KutadaSites["grid"] | null = null;

/** Yan yana çalışanların arası: iki gövde (kişisel alan) ve biraz boşluk; omuzlar değmez. */
const LANE_GAP = BODY_RADIUS * 2 + 0.2;
/** Şerit kapalıysa denenenler: [yana kaç şerit, kaç sıra geri]. Önce kendi yanı, sonra öbür yan, sonra arka sıra. */
const LANE_TRIES = (lane: number): readonly (readonly [number, number])[] => {
  const one = Math.sign(lane);
  return [[lane, 0], [-lane, 0], [one, 0], [-one, 0], [lane * 0.5, 1], [-lane * 0.5, 1], [0, 1]];
};

/**
 * Aynı iş yerinde çalışanlar yan yana: iş yerinin önünde, baktığı yöne dik kayar. Kayan yer kapalıysa öbür yana,
 * o da kapalıysa bir sıra geride (iş yerinden uzakta, ona dönük) yer arar; hiçbiri açık değilse asıl yer (kişisel
 * alan aralarını açar).
 */
function beside(s: WorkSpot, lane: number, gap = LANE_GAP): WorkSpot {
  if (lane === 0) return s;
  const side = { x: Math.cos(s.yaw), y: -Math.sin(s.yaw) };
  const back = { x: -Math.sin(s.yaw), y: -Math.cos(s.yaw) };
  for (const [k, row] of LANE_TRIES(lane)) {
    const at = { x: s.at.x + (side.x * k + back.x * row) * gap, y: s.at.y + (side.y * k + back.y * row) * gap };
    if (!laneGrid || isWalkable(laneGrid, at)) return { at, target: s.target, yaw: row ? yawTo(at, s.target) : s.yaw };
  }
  return s;
}

class Builder {
  readonly segments: YoldasSegment[] = [];
  t = 0;
  pos: Coordinates;
  yaw: number;
  /** Yerden yükseklik (kulenin tepesindeyken). */
  lift = 0;
  readonly sites: KutadaSites;
  readonly pace: number;

  constructor(sites: KutadaSites, start: WorkSpot, pace: number) {
    this.sites = sites;
    this.pos = start.at;
    this.yaw = start.yaw;
    this.pace = pace;
  }

  stay(duration: number, clip: YoldasClip, activity: YoldasActivity, mask = 0, yaw = this.yaw, hidden = false): this {
    if (duration <= 0.01) return this;
    this.segments.push({ kind: "stay", t0: this.t, t1: this.t + duration, clip, mask, activity, at: this.pos, yaw, ...(this.lift ? { lift: this.lift } : {}), ...(hidden ? { hidden } : {}) });
    this.t += duration;
    this.yaw = yaw;
    return this;
  }

  stayUntil(time: number, clip: YoldasClip, activity: YoldasActivity, mask = 0, yaw = this.yaw, hidden = false): this {
    return this.stay(time - this.t, clip, activity, mask, yaw, hidden);
  }

  walk(to: Coordinates, clip: YoldasClip, activity: YoldasActivity, mask = 0): this {
    const path = findWalk(this.sites.grid, this.pos, to);
    const cum = [0];
    for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
    const length = cum[cum.length - 1];
    if (length < 0.05) return this;
    const stride = (CLIP_GROUND[clip] ?? WALK_CLIP_SPEED) * CHARACTER_SIZE;
    const speed = stride * PACE * this.pace;
    this.segments.push({ kind: "walk", t0: this.t, t1: this.t + length / speed, clip, mask, activity, path, cum, speed, stride, ...(this.lift ? { lift: this.lift } : {}) });
    this.t += length / speed;
    this.pos = to;
    this.yaw = yawTo(path[path.length - 2], to);
    return this;
  }

  /** Verilen sürede yürür (bölük yoldaşı başını izlerken adımlarını ona uydurur). */
  walkTimed(to: Coordinates, duration: number, clip: YoldasClip, activity: YoldasActivity, mask = 0): this {
    const path = findWalk(this.sites.grid, this.pos, to);
    const cum = [0];
    for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
    const length = cum[cum.length - 1];
    if (length < 0.05) return this.stay(duration, "hazir", activity, mask);
    const stride = (CLIP_GROUND[clip] ?? WALK_CLIP_SPEED) * CHARACTER_SIZE;
    const time = Math.max(duration, 0.2);
    this.segments.push({ kind: "walk", t0: this.t, t1: this.t + time, clip, mask, activity, path, cum, speed: length / time, stride });
    this.t += time;
    this.pos = to;
    this.yaw = yawTo(path[path.length - 2], to);
    return this;
  }

  /** Merdivenden çıkar ya da iner: düz bir çizgide, verilen sürede, yüksekliği lift1'e varır. */
  climb(to: Coordinates, lift1: number, duration: number, clip: YoldasClip, activity: YoldasActivity): this {
    const length = Math.hypot(to.x - this.pos.x, to.y - this.pos.y);
    const path = [this.pos, to];
    const time = Math.max(0.3, duration);
    const stride = (CLIP_GROUND[clip] ?? WALK_CLIP_SPEED) * CHARACTER_SIZE;
    this.segments.push({ kind: "walk", t0: this.t, t1: this.t + time, clip, mask: 0, activity, path, cum: [0, Math.max(0.05, length)], speed: Math.max(0.05, length) / time, stride, lift: this.lift, lift1 });
    this.t += time;
    if (length > 0.05) this.yaw = yawTo(this.pos, to);
    this.pos = to;
    this.lift = lift1;
    return this;
  }

  /** Başka bir kurucuda (av vakti) hazırlanmış parçaları sona ekler; çizelge oradan sürer. */
  append(segments: readonly YoldasSegment[]): this {
    const last = segments[segments.length - 1];
    if (!last) return this;
    this.segments.push(...segments);
    const pose = poseInSegment(last, last.t1);
    this.pos = { x: pose.x, y: pose.z };
    this.yaw = pose.yaw;
    this.lift = pose.lift;
    this.t = last.t1;
    return this;
  }

  /** İş yerine yürür, ona dönük durur. */
  work(spot: WorkSpot, duration: number, clip: YoldasClip, activity: YoldasActivity, mask = 0, walkMask = mask, walkClip: YoldasClip = "yuru"): this {
    return this.walk(spot.at, walkClip, "yol", walkMask).stay(duration, clip, activity, mask, spot.yaw);
  }

  /** Çizelgeyi bu anda keser (taşan parça kısalır, yarım kalan yürüyüş oradan sürer); boşluk kalmaz. */
  cutAt(time: number): this {
    while (this.segments.length > 0 && this.segments[this.segments.length - 1].t0 >= time) this.segments.pop();
    const last = this.segments[this.segments.length - 1];
    if (last) {
      if (last.t1 > time) last.t1 = time;
      const pose = poseInSegment(last, last.t1);
      this.pos = { x: pose.x, y: pose.z };
      this.yaw = pose.yaw;
      this.lift = pose.lift;
      this.t = last.t1;
      if (this.t < time) this.stay(time - this.t, last.kind === "stay" ? last.clip : "bosta", last.activity, last.mask, this.yaw, last.hidden);
    }
    this.t = time;
    return this;
  }
}

// ── Duruşu okumak ──────────────────────────────────────────────────

const LOOK_AHEAD = 1.4;

function pointAlong(seg: WalkSegment, d: number): Coordinates {
  const { path, cum } = seg;
  if (d <= 0) return path[0];
  const total = cum[cum.length - 1];
  if (d >= total) return path[path.length - 1];
  let i = 1;
  while (cum[i] < d) i++;
  const f = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
  return { x: path[i - 1].x + (path[i].x - path[i - 1].x) * f, y: path[i - 1].y + (path[i].y - path[i - 1].y) * f };
}

function poseInSegment(seg: YoldasSegment, time: number, out?: YoldasPose): YoldasPose {
  const pose = out ?? { x: 0, z: 0, yaw: 0, clip: "bosta" as YoldasClip, clipTime: 0, mask: 0, moving: false, activity: "yol" as YoldasActivity, lift: 0, hidden: false };
  pose.clip = seg.clip;
  pose.mask = seg.mask;
  pose.activity = seg.activity;
  pose.hidden = seg.hidden ?? false;
  pose.lift = seg.lift ?? 0;
  if (seg.kind === "walk") {
    const total = seg.cum[seg.cum.length - 1];
    const d = Math.min(total, Math.max(0, (time - seg.t0) * seg.speed));
    const p = pointAlong(seg, d);
    const ahead = d + LOOK_AHEAD <= total ? pointAlong(seg, d + LOOK_AHEAD) : seg.path[seg.path.length - 1];
    const behind = d + LOOK_AHEAD <= total ? p : pointAlong(seg, Math.max(0, total - LOOK_AHEAD));
    pose.x = p.x;
    pose.z = p.y;
    pose.yaw = yawTo(behind, ahead);
    pose.clipTime = d / seg.stride;
    pose.moving = true;
    if (seg.lift1 !== undefined) pose.lift = (seg.lift ?? 0) + (seg.lift1 - (seg.lift ?? 0)) * (total > 0 ? d / total : 1);
  } else {
    pose.x = seg.at.x;
    pose.z = seg.at.y;
    pose.yaw = seg.yaw;
    pose.clipTime = time - seg.t0;
    pose.moving = false;
  }
  return pose;
}

function segmentIndex(timeline: readonly YoldasSegment[], seconds: number): number {
  let lo = 0;
  let hi = timeline.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (timeline[mid].t0 <= seconds) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Çizelgenin verilen saniyedeki duruşu. */
export function yoldasPoseAt(timeline: readonly YoldasSegment[], seconds: number, out?: YoldasPose): YoldasPose {
  return poseInSegment(timeline[segmentIndex(timeline, seconds)], seconds, out);
}

// ── Üyeler ─────────────────────────────────────────────────────────

/**
 * Takipçileri yoldaşa çevirir: işi, yatağı, şeridi ve temposu. Yataklar içten dışa dolar (kalabalık azken herkes
 * ateşe yakın); yatak kimlikten seçilir, doluysa sıradakine geçilir.
 * Oba büyüdükçe: ikinci ocak açıksa yoldaşların yarısı (kimlikten) onun halkasında yatar; keçe çadırlar açıksa her
 * ocağın yoldaşları altışar altışar kendi ocağının çevresindeki çadırlara yerleşir (gece çadırında uyur).
 */
export function yoldasMembers(camp: YoldasCamp, characters: readonly Character[], growth: YoldasGrowth = NO_GROWTH, guests: GuestSites | null = null): Map<string, YoldasMember> {
  const out = new Map<string, YoldasMember>();
  const sorted = [...characters].sort((a, b) => (hashString(a.id) >>> 0) - (hashString(b.id) >>> 0) || a.id.localeCompare(b.id));
  // Konuklar: çadır başına bir (yetmezse iki); oturak ya da çadır kalmayan kampa.
  const guestList = guests ? sorted.filter((c) => specialFollower(c)) : [];
  const perYurt = guests && guestList.length > guests.yurts.length ? 2 : 1;
  const lodged = guests ? guestList.slice(0, Math.min(guests.seats.length, guests.yurts.length * perYurt)) : [];
  const lodgedIds = new Set(lodged.map((c) => c.id));
  const ordered = sorted.filter((c) => !lodgedIds.has(c.id));
  const second = growth.open.has("ikinci-ocak") && camp.growth.camp2.beds.length > 0;
  const inSecond = new Set(second ? ordered.filter((c) => (hashString(`ocak:${c.id}`) >>> 0) % 2 === 1).slice(0, camp.growth.camp2.beds.length).map((c) => c.id) : []);
  const place = (list: readonly Character[], beds: readonly WorkSpot[]) => {
    const used = new Set<number>();
    const pool = Math.min(beds.length, Math.max(Math.min(18, beds.length), Math.ceil(list.length * 1.25)));
    return new Map(
      list.map((c) => {
        let bed = (hashString(`yatak:${c.id}`) >>> 0) % Math.max(1, pool);
        for (let k = 0; k < beds.length && used.has(bed); k++) bed = (bed + 1) % beds.length;
        used.add(bed);
        return [c.id, bed] as const;
      }),
    );
  };
  const firstList = ordered.filter((c) => !inSecond.has(c.id));
  const secondList = ordered.filter((c) => inSecond.has(c.id));
  const firstBeds = place(firstList, camp.beds);
  const secondBeds = place(secondList, camp.growth.camp2.beds);
  // Çadırlar: ocağın yoldaşları yatak sırasıyla altışar altışar, ocağın çevresindeki çadırlara (yakından uzağa).
  const yurtOf = new Map<string, WorkSpot>();
  if (growth.open.has("cadirlar")) {
    for (const [list, beds, campNo] of [
      [firstList, firstBeds, 1],
      [secondList, secondBeds, 2],
    ] as const) {
      const yurts = camp.growth.yurts.filter((y) => y.camp === campNo);
      [...list].sort((a, b) => beds.get(a.id)! - beds.get(b.id)!).forEach((c, i) => {
        const yurt = yurts[Math.floor(i / YURT_SLEEPERS)];
        if (yurt) yurtOf.set(c.id, yurt.door);
      });
    }
  }
  for (const c of ordered) {
    const two = inSecond.has(c.id);
    const beds = two ? camp.growth.camp2.beds : camp.beds;
    const bed = beds[(two ? secondBeds : firstBeds).get(c.id) ?? 0] ?? camp.beds[0];
    out.set(c.id, {
      id: c.id,
      name: c.displayName,
      job: yoldasJob(c),
      home: "kamp",
      bed,
      fire: two ? camp.growth.camp2.fire : camp.fire,
      yurt: yurtOf.get(c.id) ?? null,
      yurtFront: null,
      ...tempo(c),
    });
  }
  lodged.forEach((c, i) => {
    const yurt = guests!.yurts[Math.floor(i / perYurt)];
    out.set(c.id, {
      id: c.id,
      name: c.displayName,
      job: yoldasJob(c),
      home: "konuk",
      bed: guests!.seats[i],
      fire: guests!.seats[i].target,
      yurt: yurt.door,
      yurtFront: yurt.front,
      ...tempo(c),
    });
  });
  return out;
}

/** Şerit ve nitelik çarpanları (Çeviklik yürüyüş, Güç iş, Dayanıklılık mola); elindeki silah. */
function tempo(c: Character): Pick<YoldasMember, "lane" | "pace" | "work" | "rest" | "blade" | "whet"> {
  const a = attributesOf(c).values;
  // Kişiye özel yoldaşlar okçu gövdesinde (content/specialFollowers.ts).
  const archer = c.class.id === "okyeli" || specialFollower(c) !== null;
  return {
    blade: !archer && c.class.id === "kalkaneri",
    whet: archer ? MASK.balta : 0,
    lane: Math.floor(unit(`serit:${c.id}`) * 5) - 2,
    pace: 0.9 + (Math.min(99, a.ceviklik) / 99) * 0.22,
    work: 1.25 - (Math.min(99, a.guc) / 99) * 0.45,
    rest: 1.3 - (Math.min(99, a.dayaniklilik) / 99) * 0.6,
  };
}

/** Çizelgeleri kurulma sırası: önce ağaç kesenler (taşıyanlar onların yardığı odunlara gider). */
const BUILD_ORDER: Readonly<Record<YoldasJob, number>> = {
  "odun-kes": 0,
  "odun-tasi": 1,
  nobet: 2,
  talim: 2,
  meyve: 2,
  tuzak: 2,
  "kus-avi": 2,
  "geyik-avi": 2,
  su: 2,
  "ot-kazan": 2,
  asci: 2,
  sifa: 2,
};

/**
 * Günün planı. avoid: kahramanın avladığı hayvan; heroHerd: kahramanın avından sürüye işleyen olaylar (yoldaş
 * avları bunları bilerek kurulur).
 */
export function createYoldasPlan(
  members: ReadonlyMap<string, YoldasMember>,
  day: number,
  avoid: { kind: AnimalKind; index: number } | null = null,
  heroHerd: readonly AnimalEvent[] = [],
  growth: YoldasGrowth = NO_GROWTH,
): YoldasPlan {
  const queue = [...members.values()].sort((a, b) => BUILD_ORDER[a.job] - BUILD_ORDER[b.job] || a.id.localeCompare(b.id)).map((m) => m.id);
  const { parties, ring } = huntParties(members, day, avoid);
  return {
    day,
    members,
    timelines: new Map(),
    queue,
    chops: [],
    drops: [],
    feeds: [],
    traps: [],
    hangs: [],
    rituals: [],
    hunt: { parties, ring, heroHerd: avoid ? { kind: avoid.kind, events: heroHerd } : null, segments: new Map(), built: false },
    shots: [],
    huntEvents: new Map(),
    herdEvents: new Map(),
    kills: [],
    growth,
    growthJobs: growthJobs(members, growth),
    chat: { partners: chatPartners(members.values()), windows: new Map() },
  };
}

/**
 * Takipçinin çizelgesi (gerekirse kurar). Sıra korunur: istenenden önce kurulması gerekenler (kesiciler) önce kurulur.
 */
export function yoldasTimeline(plan: YoldasPlan, sites: KutadaSites, id: string): YoldasSegment[] | null {
  const hit = plan.timelines.get(id);
  if (hit) return hit;
  const member = plan.members.get(id);
  if (!member || !sites.yoldas) return null;
  // Taşıyıcı kesicilerin yardığı odunlara gider: önce bütün kesiciler.
  if (member.job === "odun-tasi") for (const m of plan.members.values()) if (m.job === "odun-kes" && !plan.timelines.has(m.id)) buildOne(plan, sites, m);
  return buildOne(plan, sites, member);
}

/** Kuyruktan en fazla `count` çizelge kurar (kare başına iş yükü sınırlı kalsın). Kalan sayıyı döndürür. */
export function buildQueued(plan: YoldasPlan, sites: KutadaSites, count: number): number {
  let built = 0;
  while (plan.queue.length > 0 && built < count) {
    const id = plan.queue.shift()!;
    if (plan.timelines.has(id)) continue;
    const member = plan.members.get(id);
    if (member && sites.yoldas) {
      yoldasTimeline(plan, sites, id);
      built++;
    }
  }
  return plan.queue.length;
}

function buildOne(plan: YoldasPlan, sites: KutadaSites, m: YoldasMember): YoldasSegment[] {
  const camp = sites.yoldas!;
  laneGrid = sites.grid;
  const rng = createRng(seedFrom("yoldas-gunu", plan.day, m.id));
  const b = new Builder(sites, m.bed, m.pace);
  const sleepAt = SLEEP + between(rng, -600, 1200);
  const wakeAt = WAKE + between(rng, -900, 900);
  const workAt = WORK + between(rng, -300, 600);

  // Gece yarısından uykuya: dünkü akşamın devamı (ateş başı ya da nöbet).
  evening(b, plan, sites, m, sleepAt, createRng(seedFrom("yoldas-gece", plan.day, m.id)));
  // Keçe çadırı varsa kapısından girer, sabaha kadar içeride uyur (görünmez); yoksa yatağında. Konuk çadırına önünden
  // eğilip girer, sabah önüne çıkar.
  const sleep = m.yurt ?? m.bed;
  if (m.yurtFront) b.walk(m.yurtFront, "yuru", "yol").climb(sleep.at, 0, 1.1, "cadir", "uyku");
  else b.walk(sleep.at, "yuru", "yol");
  b.stayUntil(wakeAt, "uyu", "uyku", 0, sleep.yaw, m.yurt !== null);
  if (m.yurtFront) b.climb(m.yurtFront, 0, 1.1, "cadir", "sabah");
  // Uyanış: gerinir (çadırının kapısında ya da yatağında), derede yüz yıkar, yatağının ucunda kahvaltı.
  b.stay(YOLDAS_CLIP_LENGTH.esne, "esne", "sabah", 0, m.yurt ? m.yurt.yaw + Math.PI : m.bed.yaw);
  const water = m.home === "konuk" ? beside(sites.water, m.lane) : beside(camp.waters[(hashString(`yika:${m.id}`) >>> 0) % camp.waters.length], m.lane);
  b.work(water, between(rng, 50, 90), "yika", "sabah").walk(m.bed.at, "yuru", "yol");
  // Kalkaneriler kahvaltıdan önce kılıcının ağzını siler.
  if (m.blade && rng.next() < 0.5) b.stay(between(rng, 50, 110), "bileme", "sabah", 0, m.bed.yaw);
  b.stayUntil(workAt, "otur", "yemek", 0, m.bed.yaw);
  b.cutAt(workAt);

  // Sabah işi, öğle yemeği, öğleden sonra işi.
  const noonAt = NOON + between(rng, -300, 300);
  doWork(b, plan, sites, m, "sabah", noonAt, rng);
  b.cutAt(noonAt);
  if (m.job !== "nobet") b.walk(m.bed.at, "yuru", "yol").stayUntil(AFTERNOON + between(rng, -200, 200), "otur", "yemek", 0, m.bed.yaw);
  else b.stayUntil(AFTERNOON, "otur", "yemek", 0, b.yaw);
  const eveningAt = EVENING + between(rng, -600, 600);
  doWork(b, plan, sites, m, "ogle", eveningAt, rng);
  b.cutAt(eveningAt);

  // Akşam: ateş başı (gece yarısına kadar; ertesi günün çizelgesi oradan sürer).
  evening(b, plan, sites, m, DAY_SECONDS, rng);
  plan.drops.sort((x, y) => x - y);
  plan.feeds.sort((x, y) => x - y);
  plan.timelines.set(m.id, b.segments);
  if (sites.grid.cache.size > 40_000) sites.grid.cache.clear();
  return b.segments;
}

/** Nöbetçinin o gece nöbette mi (sırayla: dört gece nöbet, üç gece ateş başı; kimlikten). */
export const onWatch = (m: YoldasMember, day: number) => m.job === "nobet" && ((((hashString(`nobet-sirasi:${m.id}`) >>> 0) + day) % 7) + 7) % 7 >= 3;

/** Ateş başında konuştuğu eşi: sohbet anları ve konuşurken baktığı yön (eşi yoksa null). */
function fireChatOf(plan: YoldasPlan, m: YoldasMember): { windows: ChatWindow[]; yaw: number } | null {
  const id = plan.chat.partners.get(m.id);
  const partner = id ? plan.members.get(id) : undefined;
  if (!partner) return null;
  const key = pairKey(m.id, partner.id);
  let windows = plan.chat.windows.get(key);
  if (!windows) plan.chat.windows.set(key, (windows = chatWindows(plan.day, key)));
  return { windows, yaw: chatYaw(m.bed.yaw, yawTo(m.bed.at, partner.bed.at)) };
}

/**
 * Akşam ve gece: yatağının ucunda oturur, sohbet eder, ara ara bir boş vakit uğraşına dalar; aşçı kopuz çalar;
 * nöbetçi (nöbet gecesiyse) kampın kenarında nöbet tutar. Gece yarısından sonrası bir önceki günün gecesidir.
 */
function evening(b: Builder, plan: YoldasPlan, sites: KutadaSites, m: YoldasMember, until: number, rng: Rng) {
  const camp = sites.yoldas!;
  if (b.t >= until) return;
  const night = until === DAY_SECONDS ? plan.day : plan.day - 1;
  if (onWatch(m, night)) {
    const posts = camp.posts.slice(-Math.max(1, Math.min(6, camp.posts.length)));
    let k = (hashString(`gece-nobeti:${m.id}`) >>> 0) % posts.length;
    // Gece yarısına kadar nöbette, sonra yatağına.
    const shiftEnd = until === DAY_SECONDS ? until : until - 600;
    while (b.t < shiftEnd) {
      b.work(beside(posts[k % posts.length], m.lane), between(rng, 400, 800), "nobet", "nobet", 0);
      k++;
    }
    b.cutAt(shiftEnd);
    if (until !== DAY_SECONDS) b.walk(m.bed.at, "yuru", "yol");
    return;
  }
  b.walk(m.bed.at, "yuru", "yol");
  while (b.t < until) {
    if (m.job === "asci") {
      b.stay(between(rng, 240, 420), "kopuz", "kopuz", MASK.kopuz, m.bed.yaw).stay(between(rng, 60, 120), "otur", "ates", 0, m.bed.yaw);
      const roll = rng.next();
      const pick = roll < 0.25 && b.t + 150 < until ? pickLeisure(m.id, plan.day, b.t, roll / 0.25) : null;
      if (pick && pick !== "kopuz") pastime(b, m, pick, rng);
      continue;
    }
    // Eşiyle sohbet anı geldiyse ona döner ve konuşur; gelmediyse ateşe bakıp oturur (arada bir uğraşa dalar).
    const chat = fireChatOf(plan, m);
    const next = chat?.windows.find((w) => w.t1 > b.t + 1);
    if (chat && next && next.t0 <= b.t + 0.05) {
      b.stay(Math.max(0.05, Math.min(next.t1, until) - b.t), "sohbet", "ates", 0, chat.yaw);
      continue;
    }
    const wait = next ? Math.min(next.t0, until) - b.t : between(rng, 60, 150);
    if (!chat) b.stay(between(rng, 60, 150), "otur", "ates", 0, m.bed.yaw).stay(between(rng, 30, 80), "sohbet", "ates", 0, m.bed.yaw);
    // Ara ara günün boş vakit uğraşlarından biri (saati uymayan atlanır). Oturduğu yerde geçen uğraşı eşi konuşmaya
    // başlayınca bırakır (bileme, gözlem, kopuz, kamptaki şekerleme); yürüyerek gidileni bitirir.
    const roll = rng.next();
    const pick = roll < 0.2 && b.t + 150 < until ? pickLeisure(m.id, plan.day, b.t, roll / 0.2) : null;
    if (pick) {
      const from = b.t;
      pastime(b, m, pick, rng);
      const seated = pick !== "alev-dansi" && (pick !== "uyu" || m.home === "kamp");
      if (chat && next && seated && b.t > next.t0 + 1) b.cutAt(Math.max(next.t0, from + 40));
      continue;
    }
    if (chat && !(wait > 90 && m.home === "kamp" && rng.next() < 0.12)) {
      b.stay(Math.max(0.05, Math.min(wait, between(rng, 60, 150))), "otur", "ates", 0, m.bed.yaw);
      continue;
    }
    // Kimi zaman ateşe odun atar (kamptakiler; Konuk obasının ateşine Alev Hatun bakar).
    if ((chat || rng.next() < 0.12) && b.t + 60 < until && m.home === "kamp") {
      const fire = beside({ at: towardPoint(m.fire, m.bed.at, 4.4), target: m.fire, yaw: yawTo(m.bed.at, m.fire) }, 0);
      b.work(camp.stackSpot, 3, "topla", "ates").walk(fire.at, "tasi", "ates", MASK.odun).stay(3, "topla", "ates", 0, fire.yaw);
      plan.feeds.push(b.t - 1.5);
      b.walk(m.bed.at, "yuru", "yol");
    }
  }
  b.cutAt(until);
}

/** Ateş başında bir boş vakit uğraşı (leisure.ts); sonunda yine yatağının (konukta oturağının) ucunda. */
function pastime(b: Builder, m: YoldasMember, clip: LeisureClip, rng: Rng) {
  const seat = m.bed;
  switch (clip) {
    case "bileme":
      b.stay(between(rng, 90, 180), "bileme", "ates", m.whet, seat.yaw);
      return;
    case "gozlem":
      b.stay(between(rng, 90, 180), "gozlem", "ates", 0, seat.yaw);
      return;
    case "kopuz":
      b.stay(between(rng, 120, 300), "kopuz", "kopuz", MASK.kopuz, seat.yaw);
      return;
    case "alev-dansi":
      b.walk(towardPoint(seat.at, m.fire, 1.6), "yuru", "ates").stay(between(rng, 40, 70), "alev-dansi", "ates", 0, seat.yaw).walk(seat.at, "yuru", "yol");
      return;
    case "uyu":
      // Kamptaki yatağında uyuklar; konuk, kütüğünün önünde ateşe paralel uzanır.
      if (m.home === "kamp") {
        b.stay(between(rng, 180, 420), "uyu", "ates", 0, seat.yaw);
        return;
      }
      b.walk(towardPoint(seat.at, m.fire, 1.3), "yuru", "ates").stay(between(rng, 180, 420), "uyu", "ates", 0, seat.yaw + Math.PI / 2).walk(seat.at, "yuru", "yol");
      return;
  }
}

const towardPoint = (from: Coordinates, to: Coordinates, d: number): Coordinates => {
  const len = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return { x: from.x + ((to.x - from.x) / len) * d, y: from.y + ((to.y - from.y) / len) * d };
};

/** Sabah ya da öğleden sonra işi (until'e kadar). */
function doWork(b: Builder, plan: YoldasPlan, sites: KutadaSites, m: YoldasMember, half: "sabah" | "ogle", until: number, rng: Rng) {
  // Oba büyümesinin işleri öğleden sonra (kule nöbeti bütün gün, guard içinde).
  const growthJob = plan.growthJobs.get(m.id);
  if (growthJob && half === "ogle") {
    if (growthJob.kind === "demirci") return smith(b, plan, sites, m, until, rng);
    if (growthJob.kind === "kopru") return bridgeWork(b, sites, m, until, rng);
    if (growthJob.kind === "kurucu") return growthJob.stage === "kemer-onarimi" ? bridgeWork(b, sites, m, until, rng) : build(b, plan, sites, m, growthJob.stage, until, rng);
  }
  switch (m.job) {
    case "odun-tasi":
      return carryWood(b, plan, sites, m, until, rng);
    case "odun-kes":
      return chopWood(b, plan, sites, m, until, rng);
    case "nobet":
      if (half === "ogle") {
        guard(b, plan, sites, m, at(16, 30) + between(rng, -300, 300), rng, "kamp");
        return drill(b, plan, sites, m, until, rng);
      }
      return guard(b, plan, sites, m, until, rng, "kapi");
    case "talim":
      return drill(b, plan, sites, m, until, rng);
    // Okçular: ikindi av vakti (huntDay), öncesinde ve sonrasında kendi işleri.
    case "meyve":
      if (half === "sabah") return gather(b, sites, m, until, rng, "meyve");
      return huntDay(b, plan, sites, m, until, (to) => gather(b, sites, m, to, rng, "meyve"), (to) => gather(b, sites, m, to, rng, "meyve"));
    case "tuzak":
      if (half === "sabah") {
        setTraps(b, plan, sites, m, rng);
        return gather(b, sites, m, until, rng, "meyve");
      }
      return huntDay(
        b,
        plan,
        sites,
        m,
        until,
        (to) => {
          track(b, plan, sites, m, Math.min(to, at(14, 20) + between(rng, -300, 300)), rng);
          checkTraps(b, plan, sites, m, rng);
          track(b, plan, sites, m, to, rng);
        },
        (to) => track(b, plan, sites, m, to, rng),
      );
    case "kus-avi":
    case "geyik-avi":
      if (half === "sabah") return track(b, plan, sites, m, until, rng);
      return huntDay(b, plan, sites, m, until, (to) => track(b, plan, sites, m, to, rng), (to) => track(b, plan, sites, m, to, rng));
    case "su":
      return carryWater(b, sites, m, until, rng);
    case "ot-kazan":
      return half === "sabah" ? gather(b, sites, m, until, rng, "ot") : stir(b, plan, sites, m, until, rng, false);
    case "asci":
      return stir(b, plan, sites, m, until, rng, true);
    case "sifa":
      return half === "sabah" ? gather(b, sites, m, until, rng, "ot") : ritual(b, plan, sites, m, until, rng);
  }
}

const station = <T>(list: readonly T[], key: string) => list[(hashString(key) >>> 0) % list.length];

/** Aynı işi yapanlar arasındaki sırası (kimliğe göre): sabit iş yerleri herkese ayrı dağıtılır, rastgele çakışmaz. */
function slotOf(plan: YoldasPlan, m: YoldasMember, jobs: ReadonlySet<YoldasJob>): number {
  const ids = [...plan.members.values()].filter((o) => jobs.has(o.job)).map((o) => o.id).sort();
  return Math.max(0, ids.indexOf(m.id));
}
/** Önce aralıklı yerler (0, 2, 4…), sonra aradakiler: az kişiyken herkesin iki yanı boş kalır. */
function spreadPick<T>(list: readonly T[], slot: number): T {
  const order = [...list.keys()].sort((a, b) => (a % 2) - (b % 2) || a - b);
  return list[order[slot % order.length]];
}
const COOKS: ReadonlySet<YoldasJob> = new Set(["asci", "ot-kazan"]);
const DRILLERS: ReadonlySet<YoldasJob> = new Set(["talim", "nobet"]);
/** Kazan başında sıranın dönme aralığı (sn). */
const STIR_TURN = 150;
/** Kıyıda iz sürenler (avcı okçular). */
const TRACKERS: ReadonlySet<YoldasJob> = new Set(["tuzak", "kus-avi", "geyik-avi"]);
/** Aynı yere düşenlerin şeritleri: ortada biri, iki yanında birer omuz arayla. */
const SHARE_LANES = [0, 2, -2, 1, -1] as const;

/** Odun bağı taşıma: kesicinin yardığı ağaçtan (yoksa obanın eski odun yığınından) yoldaş istifine. */
function carryWood(b: Builder, plan: YoldasPlan, sites: KutadaSites, m: YoldasMember, until: number, rng: Rng) {
  const camp = sites.yoldas!;
  // Kesilmiş ağaç yoksa obanın istifinden alır (kahramanların yığdığı odun).
  const pile = beside(sites.stackSpot, m.lane);
  const stackSpot = beside(camp.stackSpot, m.lane);
  let trips = 0;
  while (b.t < until) {
    // Yarılmış, bağları bitmemiş bir ağaç var mı?
    const ready = plan.chops.find((c) => c.splitEnd + 10 < b.t && c.pickups.length < 2 && c.splitEnd < until);
    let source: WorkSpot;
    if (ready) {
      source = beside(camp.trees[ready.tree].logSpot, m.lane);
      b.work(source, 4, "topla", "odun-tasi");
      ready.pickups.push(b.t - 1);
    } else {
      source = pile;
      b.work(source, 4, "topla", "odun-tasi");
    }
    b.walk(stackSpot.at, "tasi", "odun-tasi", MASK.odun).stay(3, "topla", "odun-tasi", 0, stackSpot.yaw);
    plan.drops.push(b.t - 1);
    trips++;
    if (trips % 3 === 0) b.stay(between(rng, 10, 24) * m.rest, "bosta", "odun-tasi", 0, stackSpot.yaw);
  }
  b.cutAt(until);
}

/** Ağaç kesme: korudan bugün kesilmemiş bir ağaç seçer, devirir, yarar; ağaç kalmazsa odun taşır. */
function chopWood(b: Builder, plan: YoldasPlan, sites: KutadaSites, m: YoldasMember, until: number, rng: Rng) {
  const camp = sites.yoldas!;
  const start = (hashString(`koru:${m.id}`) >>> 0) % Math.max(1, camp.trees.length);
  for (let n = 0; n < camp.trees.length && b.t < until - 300; n++) {
    const index = (start + n) % camp.trees.length;
    if (plan.chops.some((c) => c.tree === index)) continue;
    const tree = camp.trees[index];
    b.walk(tree.spot.at, "yuru", "yol", MASK.balta);
    const chopStart = b.t;
    b.stay(between(rng, 700, 900) * m.work, "balta", "odun-kes", MASK.balta, tree.spot.yaw);
    const fall = b.t;
    b.stay(4, "bosta", "odun-kes", MASK.balta, tree.spot.yaw).walk(tree.logSpot.at, "yuru", "yol", MASK.balta);
    const splitStart = b.t;
    b.stay(between(rng, 600, 800) * m.work, "balta", "odun-kes", MASK.balta, tree.logSpot.yaw);
    plan.chops.push({ tree: index, hero: m.id, start: chopStart, fall, splitStart, splitEnd: b.t, pickups: [] });
    b.stay(between(rng, 10, 24) * m.rest, "bosta", "odun-kes", 0, tree.logSpot.yaw);
  }
  if (b.t < until) carryWood(b, plan, sites, m, until, rng);
  b.cutAt(until);
}

/** Nöbet: Kut Kapısı'nın çevresinde ya da kampın kenarında yerden yere dolaşır, her yerde bir süre bakınır. */
function guard(b: Builder, plan: YoldasPlan, sites: KutadaSites, m: YoldasMember, until: number, rng: Rng, where: "kapi" | "kamp") {
  const camp = sites.yoldas!;
  if (plan.growthJobs.get(m.id)?.kind === "kule") return towerWatch(b, camp, until, rng);
  const portalPosts = camp.posts.slice(0, Math.max(1, camp.posts.length - 6));
  const posts = where === "kapi" ? portalPosts : camp.posts.slice(-Math.max(1, Math.min(6, camp.posts.length)));
  let k = (hashString(`nobet:${m.id}:${where}`) >>> 0) % posts.length;
  while (b.t < until) {
    b.work(beside(posts[k % posts.length], m.lane), between(rng, 240, 480), "nobet", "nobet");
    k += rng.next() < 0.5 ? 1 : posts.length - 1;
  }
  b.cutAt(until);
}

// ── Oba büyümesinin işleri ─────────────────────────────────────────

/** Gözcü kulesi: merdivenden çıkar, tepede ufku kollar (nöbet), arada iner, ayağını uzatır, yeniden çıkar. */
function towerWatch(b: Builder, camp: YoldasCamp, until: number, rng: Rng) {
  const { tower } = camp.growth;
  while (b.t < until - 40) {
    b.walk(tower.base.at, "yuru", "nobet").climb(tower.top.at, tower.height, 5.5, "yuru", "nobet");
    b.stay(Math.max(5, Math.min(until - b.t - 8, between(rng, 600, 1200))), "nobet", "nobet", 0, tower.top.yaw);
    b.climb(tower.base.at, 0, 5, "yuru", "nobet");
    if (b.t < until - 60) b.stay(between(rng, 10, 25), "bosta", "nobet", 0, tower.base.yaw);
  }
  // Kalan kısa vakit kulenin dibinde nöbet (boş beklemez).
  if (b.t < until && b.lift === 0) b.stayUntil(until, "nobet", "nobet", 0, tower.base.yaw);
  b.cutAt(until);
}

/** Demirci: ilki örste demir döver, ikincisi körüğü basar ve ocağa odun taşır. */
function smith(b: Builder, plan: YoldasPlan, sites: KutadaSites, m: YoldasMember, until: number, rng: Rng) {
  const camp = sites.yoldas!;
  const { smithy } = camp.growth;
  const smiths = [...plan.growthJobs].filter(([, j]) => j.kind === "demirci").map(([id]) => id).sort();
  const side = Math.atan2(smithy.anvil.y - smithy.forge.y, smithy.anvil.x - smithy.forge.x) + Math.PI / 2;
  const at = polarPoint(smithy.forge, side, 3.4);
  const forgeSpot: WorkSpot = { at, target: smithy.forge, yaw: yawTo(at, smithy.forge) };
  const hammer = smiths.indexOf(m.id) <= 0;
  let n = 0;
  while (b.t < until) {
    if (hammer) {
      b.work(smithy.smith, between(rng, 25, 45) * m.work, "cekic", "demirci", MASK.cekic);
      b.stay(between(rng, 4, 8), "topla", "demirci", 0, smithy.smith.yaw);
    } else {
      b.work(forgeSpot, between(rng, 20, 35) * m.work, "kazan", "demirci");
      if (++n % 3 === 0) b.work(camp.stackSpot, 3, "topla", "demirci").walk(forgeSpot.at, "tasi", "demirci", MASK.odun).stay(3, "topla", "demirci", 0, forgeSpot.yaw);
    }
    if (rng.next() < 0.15) b.stay(between(rng, 8, 16) * m.rest, "bosta", "demirci", 0, b.yaw);
  }
  b.cutAt(until);
}

/** Kadim Kemer onarımı: köprü başındaki yığından kalas alır, döşer, çakar. */
function bridgeWork(b: Builder, sites: KutadaSites, m: YoldasMember, until: number, rng: Rng) {
  const { bridge } = sites.yoldas!.growth;
  const pile = beside(bridge.pileSpot, m.lane);
  const head = beside(bridge.head, m.lane);
  while (b.t < until) {
    b.work(pile, 3, "topla", "kopru").walk(head.at, "tasi", "kopru", MASK.odun).stay(3, "topla", "kopru", 0, head.yaw);
    b.stay(between(rng, 10, 18) * m.work, "cekic", "kopru", MASK.cekic, head.yaw);
    if (rng.next() < 0.2) b.stay(between(rng, 8, 14) * m.rest, "bosta", "kopru", 0, head.yaw);
  }
  b.cutAt(until);
}

/** Yapının çevresinde çalışma yerleri (yapıya dönük). */
export function buildSpots(camp: YoldasCamp, stage: GrowthStageId): WorkSpot[] {
  const { tower, smithy, camp2, yurts } = camp.growth;
  const around = (c: Coordinates, r: number, start: number) =>
    [0, 1, 2].map((k) => {
      const at = polarPoint(c, start + (k - 1) * 0.9, r);
      return { at, target: c, yaw: yawTo(at, c) };
    });
  const towardFire = (c: Coordinates) => Math.atan2(camp.fire.y - c.y, camp.fire.x - c.x);
  switch (stage) {
    case "kule":
      return around(tower.center, 5, towardFire(tower.center));
    case "demirci":
      return around(smithy.forge, 4.6, towardFire(smithy.forge) + Math.PI / 2);
    case "ikinci-ocak":
      return around(camp2.fire, 5.2, towardFire(camp2.fire));
    case "cadirlar":
      return yurts.slice(0, 3).map((y) => y.door);
    default:
      return [];
  }
}

/** Kurucu: istiften odun taşır, yapının yanında çakar; yapı bitene kadar (açıldıktan sonraki ilk saatler). */
function build(b: Builder, plan: YoldasPlan, sites: KutadaSites, m: YoldasMember, stage: GrowthStageId, until: number, rng: Rng) {
  const camp = sites.yoldas!;
  const spots = buildSpots(camp, stage);
  if (spots.length === 0) return carryWood(b, plan, sites, m, until, rng);
  const spot = beside(spots[(hashString(`kurucu:${m.id}`) >>> 0) % spots.length], 0);
  while (b.t < until) {
    b.work(camp.stackSpot, 3, "topla", "yapi").walk(spot.at, "tasi", "yapi", MASK.odun).stay(3, "topla", "yapi", 0, spot.yaw);
    b.stay(between(rng, 20, 35) * m.work, "cekic", "yapi", MASK.cekic, spot.yaw);
    if (rng.next() < 0.2) b.stay(between(rng, 8, 14) * m.rest, "bosta", "yapi", 0, spot.yaw);
  }
  b.cutAt(until);
}

const polarPoint = (c: Coordinates, angle: number, r: number): Coordinates => ({ x: c.x + Math.cos(angle) * r, y: c.y + Math.sin(angle) * r });

/** Talim: talim meydanının kenarında ısınır, kılıçla vuruş dizileri çalışır, arada soluklanır. */
function drill(b: Builder, plan: YoldasPlan, sites: KutadaSites, m: YoldasMember, until: number, rng: Rng) {
  const camp = sites.yoldas!;
  // Kılıç savuran geniş yer tutar: talim yerleri aralıklı dağıtılır.
  const spot = spreadPick(camp.drills, slotOf(plan, m, DRILLERS));
  b.work(spot, between(rng, 16, 26), "isinma", "talim");
  let k = 0;
  while (b.t < until) {
    b.stay(COMBAT_LENGTH.kilic.saldiri1, "saldiri1", "talim", 0, spot.yaw)
      .stay(between(rng, 1.2, 2.4), "hazir", "talim", 0, spot.yaw)
      .stay(COMBAT_LENGTH.kilic.saldiri2, "saldiri2", "talim", 0, spot.yaw)
      .stay(between(rng, 2, 4), "hazir", "talim", 0, spot.yaw);
    k++;
    if (k % 4 === 0) b.stay(COMBAT_LENGTH.kilic.zafer, "zafer", "talim", 0, spot.yaw).stay(between(rng, 12, 24) * m.rest, "bosta", "talim", 0, spot.yaw);
  }
  b.cutAt(until);
}

/** Toplama: çalılardan meyve ya da ot öbeklerinden şifalı ot; iki yerde bir sepeti kazanın yanına boşaltır. */
function gather(b: Builder, sites: KutadaSites, m: YoldasMember, until: number, rng: Rng, kind: "meyve" | "ot") {
  const camp = sites.yoldas!;
  const spots = kind === "meyve" ? sites.bushes : sites.herbs;
  const mask = kind === "meyve" ? MASK.sepet : MASK.sepetOt;
  const activity: YoldasActivity = kind === "meyve" ? "meyve" : "ot";
  const deliver = station(camp.dropSpots, `teslim:${m.id}`);
  let k = (hashString(`topla:${m.id}`) >>> 0) % spots.length;
  let n = 0;
  while (b.t < until) {
    b.work(beside(spots[k % spots.length], m.lane), between(rng, 70, 130) * m.work, "topla", activity, mask);
    n++;
    k += 3;
    if (n % 2 === 0) b.work(deliver, 5, "topla", activity, 0, mask);
    if (n % 5 === 0) b.stay(between(rng, 10, 25) * m.rest, "bosta", activity, 0);
  }
  b.cutAt(until);
}

/** Su: dereden testiyle kazana taşır. */
function carryWater(b: Builder, sites: KutadaSites, m: YoldasMember, until: number, rng: Rng) {
  const camp = sites.yoldas!;
  const water = beside(station(camp.waters, `su:${m.id}`), m.lane);
  const pour = station(camp.dropSpots, `dok:${m.id}`);
  let trips = 0;
  while (b.t < until) {
    b.work(water, 7, "topla", "su").walk(pour.at, "tasi", "su", MASK.testi).stay(4, "topla", "su", 0, pour.yaw);
    trips++;
    if (trips % 3 === 0) b.stay(between(rng, 10, 24) * m.rest, "bosta", "su", 0, pour.yaw);
  }
  b.cutAt(until);
}

/**
 * Kazan başı sırayla: aynı anda en çok kazanın yerleri kadar kişi (üç) karıştırır, aralarında bir kişilik boşluk. Sırası
 * olmayan aşçı ateşe odun taşır, otçu iskelede ot asar; sonra yatağının ucunda oturup sırasını bekler. Sıra her
 * STIR_TURN saniyede bir döner, bir yerde iki kişi hiç buluşmaz (yerini bırakan sıranın sonunda kalkar).
 */
function stir(b: Builder, plan: YoldasPlan, sites: KutadaSites, m: YoldasMember, until: number, rng: Rng, cook: boolean) {
  const camp = sites.yoldas!;
  const slot = slotOf(plan, m, COOKS);
  const count = Math.max(1, [...plan.members.values()].filter((o) => COOKS.has(o.job)).length);
  const pots = camp.stirSpots.length;
  const nearBed = Math.hypot(m.bed.at.x - camp.cauldron.x, m.bed.at.y - camp.cauldron.y) < 40;
  while (b.t < until - 0.5) {
    // Sıranın sonuna kayan küsurat bir sonraki sırayı başlatır (yoksa sıfır uzunlukta kalış döngüyü kilitler).
    const phase = Math.floor((b.t + 0.05) / STIR_TURN);
    const end = Math.min(until, (phase + 1) * STIR_TURN);
    const turn = (slot + phase) % count;
    if (turn < pots) {
      const spot = camp.stirSpots[turn];
      b.walk(spot.at, "yuru", "yol");
      b.stayUntil(Math.max(b.t, end - 4), "kazan", "kazan", MASK.kepce, spot.yaw).stayUntil(end, "topla", "kazan", 0, spot.yaw);
      continue;
    }
    const k = turn - pots;
    if (cook) {
      // Ocağın kazana bakan yanında herkesin kendi besleme yeri (aynı anda besleyenler yan yana).
      const a = Math.atan2(camp.cauldron.y - camp.fire.y, camp.cauldron.x - camp.fire.x) + SHARE_LANES[k % SHARE_LANES.length] * 0.45;
      const feed = { x: camp.fire.x + Math.cos(a) * 4.4, y: camp.fire.y + Math.sin(a) * 4.4 };
      b.work(beside(camp.stackSpot, SHARE_LANES[k % SHARE_LANES.length]), 3, "topla", "kazan").walk(feed, "tasi", "kazan", MASK.odun).stay(3, "topla", "kazan", 0, yawTo(feed, camp.fire));
      plan.feeds.push(b.t - 1.5);
    } else {
      b.work(beside(camp.rackSpots[k % camp.rackSpots.length], k >= camp.rackSpots.length ? 2 : 0), between(rng, 40, 70) * m.work, "topla", "ot");
    }
    if (b.t < end - 8) {
      if (nearBed) b.walk(m.bed.at, "yuru", "yol").stayUntil(Math.max(b.t, end), "otur", "kazan", 0, m.bed.yaw);
      // Yatağı Konuk obasındaysa olduğu yerde (ateşin ya da iskelenin yanında) oturup bekler.
      else b.stayUntil(end, "otur", "kazan", 0, yawTo(b.pos, camp.fire));
    }
  }
  b.cutAt(until);
}

/** Kut ateşi töreni: ocağın önünde asasını kaldırır, ışığı toplar, ateşe sunar; arada oturup dinlenir. */
function ritual(b: Builder, plan: YoldasPlan, sites: KutadaSites, m: YoldasMember, until: number, rng: Rng) {
  const camp = sites.yoldas!;
  const stand = { at: towardPoint(camp.fire, m.bed.at, 4.2), target: camp.fire, yaw: yawTo(towardPoint(camp.fire, m.bed.at, 4.2), camp.fire) };
  b.walk(stand.at, "yuru", "yol");
  while (b.t < until) {
    b.stay(between(rng, 4, 7), "hazir", "sifa", 0, stand.yaw);
    plan.rituals.push({ time: b.t + 0.85, at: camp.fire });
    b.stay(COMBAT_LENGTH.asa.saldiri2, "saldiri2", "sifa", 0, stand.yaw).stay(between(rng, 60, 140) * m.rest, "otur", "sifa", 0, stand.yaw);
  }
  b.cutAt(until);
}

/**
 * Okçunun ikindisi: işinden (before) av vaktine yetişecek kadar önce çıkar, çayırın kıyısında iz sürerek toplanmayı
 * bekler, av vakti çizelgesini (ensureHunt) izler, sonra işine döner (after).
 */
function huntDay(b: Builder, plan: YoldasPlan, sites: KutadaSites, m: YoldasMember, until: number, before: (to: number) => void, after: (to: number) => void) {
  ensureHunt(plan, sites);
  const segments = plan.hunt.segments.get(m.id);
  if (!segments || segments.length === 0 || until <= HUNT_FROM) {
    before(until);
    return;
  }
  before(HUNT_FROM - 420);
  const first = poseInSegment(segments[0], segments[0].t0);
  const spot = { x: first.x, y: first.z };
  const meadow = sites.meadow.center;
  b.walk(spot, "yuru", "yol");
  // Erken gelen kıyıda iz okur, avın başlamasını bekler.
  while (b.t < HUNT_FROM - 8) b.stay(Math.min(HUNT_FROM - b.t, b.segments.length % 2 ? YOLDAS_CLIP_LENGTH.iz * 2 : 9), b.segments.length % 2 ? "iz" : "hazir", "av", 0, yawTo(spot, meadow));
  b.stayUntil(HUNT_FROM, "hazir", "av", 0, yawTo(spot, meadow));
  // Geç kaldıysa çizelgenin baştaki beklemesi kısalır.
  const rest = segments.filter((s) => s.t1 > b.t + 0.01).map((s, i) => (i === 0 && s.t0 < b.t ? { ...s, t0: b.t } : s));
  b.append(rest);
  if (b.t < until) after(until);
  b.cutAt(Math.max(until, b.t));
}

/** Av vakti: bölüklerin kurguları, yoldaşların adımları, çevirme hattı (gün başına bir kez). */
function ensureHunt(plan: YoldasPlan, sites: KutadaSites): void {
  const hunt = plan.hunt;
  if (hunt.built || !sites.yoldas) return;
  hunt.built = true;
  const rim = sites.meadow.rim.length ? sites.meadow.rim : sites.meadow.spots;
  if (rim.length === 0) return;
  laneGrid = sites.grid;
  const camp = sites.yoldas;
  const center = sites.meadow.center;
  // Toplanma: çayırın kampa en yakın kıyısı; okçular çayıra dönük, beşerli sıralar hâlinde.
  const fromCamp = (s: WorkSpot) => Math.hypot(s.at.x - camp.fire.x, s.at.y - camp.fire.y);
  const muster = rim.reduce((best, s) => (fromCamp(s) < fromCamp(best) ? s : best));
  const facing = yawTo(muster.at, center);
  const ids = [...hunt.parties.flatMap((p) => [p.leader, ...p.companions]), ...hunt.ring];
  // Çevirme hattındaki yerler: her bölük kendi açısında yan yana; hattakiler aralara dağılır.
  const posts = new Map<string, WorkSpot>();
  const taken: Coordinates[] = [];
  hunt.parties.forEach((party, k) => {
    const base = ((k + 0.5) / Math.max(1, hunt.parties.length)) * Math.PI * 2;
    // Yan yana pusudakiler arasında bir omuz boşluğu (çevirme hattı 30 birim yarıçapta).
    [party.leader, ...party.companions].forEach((id, j) => posts.set(id, ringSpot(sites, base + (j - (party.companions.length / 2)) * (LANE_GAP / 30), taken)));
  });
  hunt.ring.forEach((id, k) => posts.set(id, ringSpot(sites, ((k + 0.25) / hunt.ring.length) * Math.PI * 2, taken)));
  const builders = new Map<string, Builder>();
  const slots = musterSlots(sites, muster.at, facing, ids.length);
  ids.forEach((id, i) => {
    const m = plan.members.get(id);
    if (!m) return;
    const b = new Builder(sites, { at: slots[i], target: center, yaw: facing }, m.pace);
    b.t = HUNT_FROM;
    // Toplanma: kısa bir an hep birlikte, sonra herkes hattaki yerine.
    b.stay(GATHER_SECONDS, "hazir", "av", 0, facing);
    builders.set(id, b);
  });
  const watch = (id: string, until: number) => {
    const b = builders.get(id);
    const post = posts.get(id);
    if (b && post && b.t < until) watchRing(b, post, until, createRng(seedFrom("cevirme", plan.day, id, Math.round(b.t))));
  };

  for (const party of hunt.parties) {
    const leader = plan.members.get(party.leader);
    const b = builders.get(party.leader);
    if (!leader || !b) continue;
    const rng = createRng(seedFrom("av-vakti", plan.day, party.leader));
    // Sırası gelene kadar hatta pusuda; sırası gelince hattan çıkar.
    watch(party.leader, party.start);
    const first = b.segments.length;
    const key = animalKey(party.kind, party.index);
    // Önceden hesaplanan avların (ve kahramanın) sürüye işleyen olayları bu avın hayvanına da işler.
    const seed = [
      ...(hunt.heroHerd && hunt.heroHerd.kind === party.kind ? hunt.heroHerd.events : []),
      ...(plan.herdEvents.get(party.kind) ?? []).filter((h) => h.order < party.order).flatMap((h) => h.events),
    ];
    const events: AnimalEvent[] = [...seed];
    const herd: AnimalEvent[] = [];
    const carry = party.kind === "geyik" ? MASK.geyik : party.kind === "kus" ? MASK.kus : MASK.tavsan;
    const outcome = huntScene(huntActor(b, leader, carry), {
      sites,
      day: plan.day,
      target: { kind: party.kind, index: party.index },
      events,
      herd,
      until: LAST_AMBUSH,
      rack: camp.huntRackSpot,
      rng,
      // Çeviklik isabeti artırır: çevik avcı daha az ıskalar.
      attempts: leader.pace > 1.05 ? 1 + Math.floor(rng.next() * 2) : 1 + Math.floor(rng.next() * 3),
      rim,
    });
    const own = events.slice(seed.length);
    markReturn(own, party.kind, party.index);
    plan.huntEvents.set(key, own);
    plan.herdEvents.set(party.kind, [...(plan.herdEvents.get(party.kind) ?? []), { source: key, order: party.order, events: herd }]);
    const height = (shot: Shot) => shot.height ?? (shot.hit ? BODY_HEIGHT[party.kind] : 0.25);
    plan.shots.push(...outcome.shots.map((shot) => ({ ...shot, height: height(shot) })));
    if (outcome.kill) {
      plan.kills.push(outcome.kill);
      plan.hangs.push({ kind: party.kind, time: outcome.kill.hang });
    }
    const led = b.segments.slice(first);
    party.companions.forEach((id, j) => {
      const c = builders.get(id);
      if (!c) return;
      watch(id, party.start);
      followLeader(c, led, j, outcome.shots, plan, height);
    });
  }
  plan.shots.sort((x, y) => x.at - y.at);

  // Avını asan bölük ve hattakiler av vaktinin sonuna kadar hatta: çayırın çevresinde pusuda, hattı kollayarak.
  for (const id of ids) {
    watch(id, HUNT_UNTIL);
    const b = builders.get(id);
    if (b) hunt.segments.set(id, b.segments);
  }
}

/** Toplanma yerleri: ön sıra beş kişi, arkası sıra sıra, omuz omuza ama iç içe değil. Kapalı (çalı, taş) yerler
 * atlanır, sıra arkaya uzar; iki okçu hiçbir zaman aynı yere düşmez. Dizi kıyı noktasının bir buçuk sıra gerisinde
 * başlar: kahramanlar o saatte kıyıda iz sürer, dizinin ortasında kalmazlar. */
const MUSTER_BACK = 1.5;
function musterSlots(sites: KutadaSites, at: Coordinates, yaw: number, n: number): Coordinates[] {
  const forward = { x: Math.sin(yaw), y: Math.cos(yaw) };
  const side = { x: Math.cos(yaw), y: -Math.sin(yaw) };
  const slots: Coordinates[] = [];
  for (let row = 0; slots.length < n && row < 4 * n + 4; row++) {
    for (let col = -2; col <= 2 && slots.length < n; col++) {
      const back = row + MUSTER_BACK;
      const p = { x: at.x + (side.x * col - forward.x * back) * LANE_GAP, y: at.y + (side.y * col - forward.y * back) * LANE_GAP };
      if (isWalkable(sites.grid, p)) slots.push(p);
    }
  }
  while (slots.length < n) slots.push(at);
  return slots;
}

/** Çevirme hattında bir yer (açıyla): çayırın çevresinde, ortaya dönük. Kapalıysa yarıçapı, sonra açıyı biraz
 * oynatır; alınmış yerlerin (taken) bir omuz yakınına düşmez. */
function ringSpot(sites: KutadaSites, angle: number, taken: Coordinates[] = []): WorkSpot {
  const { center } = sites.meadow;
  const clear = (p: Coordinates) => isWalkable(sites.grid, p) && taken.every((q) => Math.hypot(q.x - p.x, q.y - p.y) >= LANE_GAP);
  for (const nudge of [0, 0.06, -0.06, 0.12, -0.12, 0.2, -0.2]) {
    for (const r of [30, 27, 33, 24, 36, 21, 39]) {
      const at = { x: center.x + Math.cos(angle + nudge) * r, y: center.y + Math.sin(angle + nudge) * r };
      if (clear(at)) {
        taken.push(at);
        return { at, target: center, yaw: yawTo(at, center) };
      }
    }
  }
  const rim = sites.meadow.rim.length ? sites.meadow.rim : sites.meadow.spots;
  const u = (((angle / (Math.PI * 2)) % 1) + 1) % 1;
  return rim[Math.floor(u * rim.length) % rim.length];
}

/** Çevirme hattı: yerine yürür, yay elde bekler, çömelip pusuya yatar, arada iz okur. */
function watchRing(b: Builder, spot: WorkSpot, until: number, rng: Rng) {
  b.walk(spot.at, "yuru", "av");
  while (b.t < until) {
    const r = rng.next();
    if (r < 0.45) b.stay(between(rng, 8, 16), "hazir", "av", 0, spot.yaw);
    else if (r < 0.8) b.stay(between(rng, 5, 10), "pusu", "av", 0, spot.yaw);
    else b.stay(YOLDAS_CLIP_LENGTH.iz, "iz", "av", 0, spot.yaw);
  }
  b.cutAt(until);
}

/** Yoldaş avcının kurucusu (huntScenes.ts). */
function huntActor(b: Builder, m: YoldasMember, carry: number): HuntActor {
  return {
    get t() {
      return b.t;
    },
    get pos() {
      return b.pos;
    },
    stay: (duration, clip, carrying, yaw) => {
      b.stay(duration, clip, "av", carrying ? carry : 0, yaw ?? b.yaw);
    },
    walk: (to, clip, carrying) => {
      b.walk(to, clip, "av", carrying ? carry : 0);
    },
    speed: (clip) => (CLIP_GROUND[clip] ?? WALK_CLIP_SPEED) * CHARACTER_SIZE * PACE * m.pace,
  };
}

/** Bölük yoldaşının yerine geçen klip: avı başı taşır ve asar, yoldaş yayı elde yanında bekler. */
const FOLLOW_CLIP: Partial<Record<YoldasClip, YoldasClip>> = { tasi: "yuru", sirtla: "hazir", as: "hazir", topla: "hazir" };

/**
 * Bölük yoldaşı: başın adımlarını aynı anda, onun yanında (nişan çizgisine dik, sabit aralıkla) atar; başla birlikte
 * diz çöker, birlikte bırakır (okları aynı hayvana ya da yanına).
 */
function followLeader(c: Builder, led: readonly YoldasSegment[], j: number, shots: readonly Shot[], plan: YoldasPlan, height: (shot: Shot) => number) {
  const last = shots[shots.length - 1];
  const firstStay = led.find((s): s is StaySegment => s.kind === "stay");
  const dir = last ? { x: last.to.x - last.from.x, y: last.to.y - last.from.y } : { x: Math.sin(firstStay?.yaw ?? 0), y: Math.cos(firstStay?.yaw ?? 0) };
  const len = Math.hypot(dir.x, dir.y) || 1;
  const k = (j % 2 === 0 ? 1 : -1) * LANE_GAP * (1 + Math.floor(j / 2));
  const off = { x: (-dir.y / len) * k, y: (dir.x / len) * k };
  const place = (p: Coordinates): Coordinates => {
    for (const f of [1, 1.4, 0.7]) {
      const q = { x: p.x + off.x * f, y: p.y + off.y * f };
      if (!laneGrid || isWalkable(laneGrid, q)) return q;
    }
    return p;
  };
  for (const seg of led) {
    if (seg.t0 > c.t + 0.01) c.stayUntil(seg.t0, "hazir", "av", 0, c.yaw);
    const clip = FOLLOW_CLIP[seg.clip] ?? seg.clip;
    if (seg.kind === "walk") c.walkTimed(place(seg.path[seg.path.length - 1]), seg.t1 - c.t, clip, "av");
    else {
      const spot = place(seg.at);
      if (Math.hypot(spot.x - c.pos.x, spot.y - c.pos.y) > 0.4) c.walkTimed(spot, Math.min(1.2, (seg.t1 - c.t) * 0.5), "yuru", "av");
      c.stayUntil(seg.t1, clip, "av", 0, seg.yaw);
    }
  }
  const side = j % 2 === 0 ? 1 : -1;
  for (const s of shots) {
    const spread = s.hit ? 0.45 : 1.3;
    plan.shots.push({ at: s.at + 0.09 * (j + 1), from: place(s.from), to: { x: s.to.x + (off.x / Math.abs(k)) * spread * side, y: s.to.y + (off.y / Math.abs(k)) * spread * side }, hit: s.hit, height: height(s) });
  }
}

/** İz sürme: av çayırının kıyısında dolaşır, çömelip izlere bakar, rüzgârı yoklar. Her iz sürenin kıyıda kendi
 * payı var (kıyı iz sürenlere bölünür): ikisi aynı izin başına çökmez. */
function track(b: Builder, plan: YoldasPlan, sites: KutadaSites, m: YoldasMember, until: number, rng: Rng) {
  const rim = sites.meadow.rim.length ? sites.meadow.rim : sites.meadow.spots;
  const slot = slotOf(plan, m, TRACKERS);
  const count = Math.max(1, [...plan.members.values()].filter((o) => TRACKERS.has(o.job)).length);
  const span = Math.max(1, Math.floor(rim.length / count));
  const base = Math.floor((slot * rim.length) / count);
  // Kıyı herkese yetmezse aynı paya düşenler yan yana şeritlere ayrılır.
  const sharer = slot - Math.ceil((base * count) / rim.length);
  const lane = count > rim.length ? SHARE_LANES[sharer % SHARE_LANES.length] : m.lane;
  let o = (hashString(`iz:${m.id}`) >>> 0) % span;
  while (b.t < until) {
    const s = beside(rim[(base + o) % rim.length], lane);
    b.work(s, YOLDAS_CLIP_LENGTH.iz * (1 + Math.floor(rng.next() * 2)), "iz", "iz").stay(between(rng, 8, 20), "bosta", "iz", 0, s.yaw);
    // Payının içinde bir yana ya da öbür yana; kenara gelince geri döner.
    if (span > 1) o = o === 0 ? 1 : o === span - 1 ? span - 2 : o + (rng.next() < 0.5 ? 1 : -1);
  }
  b.cutAt(until);
}

/** Sabah tuzak kurmak: iki tuzak yerine gidip diz çöker, ilmeği kurar. */
function setTraps(b: Builder, plan: YoldasPlan, sites: KutadaSites, m: YoldasMember, rng: Rng) {
  const camp = sites.yoldas!;
  if (camp.traps.length === 0) return;
  const first = (hashString(`tuzak:${m.id}`) >>> 0) % camp.traps.length;
  for (let k = 0; k < 2; k++) {
    const index = (first + k * 3) % camp.traps.length;
    if (plan.traps.some((t) => t.index === index)) continue;
    b.work(camp.traps[index], YOLDAS_CLIP_LENGTH.tuzak * 8, "tuzak", "tuzak");
    plan.traps.push({ index, set: b.t, check: Number.POSITIVE_INFINITY, caught: rng.next() < 0.45 });
  }
}

/** Öğleden sonra tuzakları kontrol eder: tavşan düştüyse kemerine asıp kamptaki asacağa götürür. */
function checkTraps(b: Builder, plan: YoldasPlan, sites: KutadaSites, m: YoldasMember, rng: Rng) {
  const camp = sites.yoldas!;
  const first = (hashString(`tuzak:${m.id}`) >>> 0) % Math.max(1, camp.traps.length);
  for (let k = 0; k < 2; k++) {
    const index = (first + k * 3) % Math.max(1, camp.traps.length);
    const trap = plan.traps.find((t) => t.index === index && t.check === Number.POSITIVE_INFINITY);
    if (!trap) continue;
    b.work(camp.traps[index], 5, "topla", "tuzak");
    trap.check = b.t - 1;
    if (trap.caught) {
      b.walk(camp.huntRackSpot.at, "yuru", "yol", MASK.tavsan).stay(YOLDAS_CLIP_LENGTH.as, "as", "tuzak", MASK.tavsan, camp.huntRackSpot.yaw);
      plan.hangs.push({ kind: "tavsan", time: b.t - 1 });
    } else b.stay(between(rng, 3, 6), "bosta", "tuzak", 0);
  }
}
