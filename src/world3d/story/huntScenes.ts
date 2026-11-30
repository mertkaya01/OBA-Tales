/**
 * AV SAHNELERİ — geyik, tavşan ve kuş avının adım adım kurgusu. mhellingtr de avcı yoldaşlar da aynı kurguyla
 * avlanır (avcı, çizelgesini kuran bir "HuntActor"dur; daySchedule.ts ve yoldasLife.ts kendi kurucularını bağlar).
 *
 *   Geyik  iz sürer → rüzgârın altından, eğilerek yaklaşır → geyik başını kaldırınca pusuda donar, otlamaya dönünce
 *          sürer → diz çöküp nişan alır, nefesini tutar, bırakır. Iska: sürü sıçrayarak kaçar. İsabet: geyik birkaç
 *          sıçrayış koşar, sendeler, yığılır; avcı izini takip eder, avın başında saygıyla diz çöker, omzuna alır,
 *          ağır adımlarla taşır, asacağa asar.
 *   Tavşan yaklaşınca tavşan arka ayakları üstünde dikilir; avcı hızlı çekip atar. Iska: tavşan zikzak çizerek kaçar.
 *          İsabet: takla atar; avcı kulaklarından alır.
 *   Kuş    yaklaşınca sürü birden havalanır; avcı göğe nişan alıp uçan bir kuşu izler, ok kuşun o anki yerine uçar,
 *          kuş takla atarak düşer; avcı koşup alır.
 *
 *   · Av olayları hayvanın kendi listesine (events) ve sürüye (herd) yazılır; hayvanlar bunlarla okunur (animals.ts).
 *   · Kan yok. Iska sayısı avcının isabetinden (Çeviklik) gelir; son deneme isabet eder.
 *
 * Saf fonksiyonlardır; testleri animals.test.ts ve yoldasLife.test.ts içinde.
 */
import type { Rng } from "../../lib/random";
import { hashString } from "../../lib/random";
import type { Coordinates } from "../../types";
import { ANIMALS, animalPose, stillWindows, type AnimalEvent, type AnimalKind } from "./animals";
import { yawTo, type KutadaSites, type WorkSpot } from "./kutadaSites";
import { findWalk, isWalkable, walkLength } from "./walkGrid";

/** Okun hızı (dünya birimi/sn): uçuş süresi buradan. */
export const ARROW_SPEED = 38;
export const arrowFlight = (from: Coordinates, to: Coordinates) => Math.hypot(to.x - from.x, to.y - from.y) / ARROW_SPEED;

/** Okun bırakıldığı an (klibin başından, saniye; kahraman_iskelet.py ile aynı). */
export const HUNT_RELEASE = { yay: 1.85, "diz-nisan": 2.6, "gok-nisan": 1.95, "cabuk-atis": 0.66 } as const;
/** Sırtlarken avın kavrandığı, asarken direğe asıldığı an. */
export const SIRTLA_PICK = 1.1;
export const AS_HANG = 1.2;
const LENGTH = { "diz-nisan": 3.6, "gok-nisan": 2.8, "cabuk-atis": 1.3, iz: 4.0, saygi: 3.0, sirtla: 2.4, as: 2.2, pusu: 2.4, topla: 2.2 } as const;

export type HuntClip = "yuru" | "kos" | "sinsi" | "pusu" | "iz" | "diz-nisan" | "gok-nisan" | "cabuk-atis" | "saygi" | "sirtla" | "as" | "topla" | "bosta" | "tasi";

/** Avcı: çizelgesine parça ekleyen kurucu (kahraman ya da yoldaş). */
export interface HuntActor {
  readonly t: number;
  readonly pos: Coordinates;
  stay(duration: number, clip: HuntClip, carrying: boolean, yaw?: number): void;
  walk(to: Coordinates, clip: HuntClip, carrying: boolean, direct?: boolean): void;
  /** Yürüyüşün yerdeki hızı (dünya birimi/sn; zamanlama hesapları için). */
  speed(clip: "yuru" | "sinsi" | "kos" | "tasi"): number;
}

export interface Shot {
  at: number;
  from: Coordinates;
  to: Coordinates;
  hit: boolean;
  /** Hedefin yerden yüksekliği (uçan kuş); yoksa hayvanın gövdesi ya da toprak. */
  height?: number;
}

export interface Kill {
  kind: AnimalKind;
  index: number;
  /** Avın son yattığı yer (sendeleyip yığıldığı, düştüğü). */
  at: Coordinates;
  yaw: number;
  /** Okun değdiği, avcının kavradığı ve asacağa astığı anlar. */
  time: number;
  pickup: number;
  hang: number;
}

export interface HuntContext {
  sites: KutadaSites;
  day: number;
  target: { kind: AnimalKind; index: number };
  /** Avlanan hayvanın olayları (okunur ve yazılır). */
  events: AnimalEvent[];
  /** Aynı türün öteki hayvanlarına da işleyen olaylar (ürküp kaçan sürü, havalanan kuşlar). */
  herd: AnimalEvent[];
  /** Bu saatten sonra yeni pusu kurulmaz. */
  until: number;
  rack: WorkSpot;
  rng: Rng;
  /** Kaçıncı denemede isabet eder (1 = ilk ok). */
  attempts: number;
  /** Avlar arasında iz sürdüğü kıyı noktaları. */
  rim: readonly WorkSpot[];
}

export interface HuntOutcome {
  shots: Shot[];
  kill: Kill | null;
}

/** Hedefin gövdesinin yüksekliği (oka nişan). */
export const BODY_HEIGHT: Readonly<Record<AnimalKind, number>> = { geyik: 3.4, tavsan: 0.75, kus: 0.7 };
/** Pusu: hayvana ne kadar yaklaşınca eğilir, nereden atar (dünya birimi). */
const AMBUSH: Readonly<Record<AnimalKind, { approach: number; aim: number }>> = {
  geyik: { approach: 28, aim: 17 },
  tavsan: { approach: 19, aim: 11 },
  kus: { approach: 17, aim: 11 },
};

const between = (rng: Rng, a: number, b: number) => a + (b - a) * rng.next();
const offset = (p: Coordinates, dir: Coordinates, d: number) => ({ x: p.x + dir.x * d, y: p.y + dir.y * d });

/** Günün rüzgârı (geyik avında avcı rüzgârın altından yaklaşır): rüzgârın estiği yön. */
export function windDirection(day: number): Coordinates {
  const a = ((hashString(`ruzgar:${day}`) % 360) * Math.PI) / 180;
  return { x: Math.cos(a), y: Math.sin(a) };
}

/** Avlar arası: kıyıda dolaşıp iz sürer (kimse boş beklemez). */
function trackAround(actor: HuntActor, ctx: HuntContext, until: number) {
  if (ctx.rim.length === 0) {
    if (until > actor.t) actor.stay(until - actor.t, "pusu", false);
    return;
  }
  let k = Math.floor(ctx.rng.next() * ctx.rim.length);
  while (actor.t < until - 2) {
    const s = ctx.rim[k % ctx.rim.length];
    actor.walk(s.at, "yuru", false);
    if (actor.t >= until) break;
    actor.stay(Math.min(until - actor.t, LENGTH.iz * (1 + Math.floor(ctx.rng.next() * 2))), "iz", false, s.yaw);
    k += ctx.rng.next() < 0.5 ? 1 : ctx.rim.length - 1;
  }
  if (until > actor.t) actor.stay(until - actor.t, "pusu", false);
}

/** Pusu yolunu kurar: hayvana yaklaşma yönünü (tercih edilen yönden başlayarak) yürünebilir bulana kadar çevirir. */
function ambushLine(sites: KutadaSites, P: Coordinates, prefer: Coordinates, kind: AnimalKind): { A: Coordinates; C: Coordinates; dir: Coordinates } | null {
  const { approach, aim } = AMBUSH[kind];
  const base = Math.atan2(prefer.y, prefer.x);
  for (const turn of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2.2, -2.2]) {
    const dir = { x: Math.cos(base + turn), y: Math.sin(base + turn) };
    const A = offset(P, dir, approach);
    const C = offset(P, dir, aim);
    if (isWalkable(sites.grid, A) && isWalkable(sites.grid, C)) return { A, C, dir };
  }
  return null;
}

/** Avı (vurulduğu yerden yattığı yere) omuzlayıp asacağa götürür; asılma anını döndürür. */
function carryHome(actor: HuntActor, ctx: HuntContext, rest: Coordinates, heavy: boolean): { pickup: number; hang: number } {
  const side = { x: actor.pos.x - rest.x, y: actor.pos.y - rest.y };
  const len = Math.hypot(side.x, side.y) || 1;
  const kneel = offset(rest, { x: side.x / len, y: side.y / len }, heavy ? 2.6 : 1.6);
  actor.walk(kneel, "yuru", false);
  let pickup: number;
  if (heavy) {
    actor.stay(LENGTH.saygi, "saygi", false, yawTo(kneel, rest));
    pickup = actor.t + SIRTLA_PICK;
    actor.stay(SIRTLA_PICK, "sirtla", false, yawTo(kneel, rest));
    actor.stay(LENGTH.sirtla - SIRTLA_PICK, "sirtla", true, yawTo(kneel, rest));
    actor.walk(ctx.rack.at, "tasi", true);
  } else {
    actor.stay(1.4, "topla", false, yawTo(kneel, rest));
    pickup = actor.t;
    actor.stay(1.2, "topla", true, yawTo(kneel, rest));
    actor.walk(ctx.rack.at, "yuru", true);
  }
  const hang = actor.t + AS_HANG;
  actor.stay(AS_HANG, "as", true, ctx.rack.yaw);
  actor.stay(LENGTH.as - AS_HANG, "as", false, ctx.rack.yaw);
  return { pickup, hang };
}

/** Hayvanın vurulunca koşacağı (ya da düşeceği) yer: avcıdan uzağa, yürünebilir. */
function runOut(sites: KutadaSites, P: Coordinates, from: Coordinates, distance: number): Coordinates {
  const dx = P.x - from.x;
  const dz = P.y - from.y;
  const len = Math.hypot(dx, dz) || 1;
  for (const turn of [0, 0.4, -0.4, 0.8, -0.8]) {
    const a = Math.atan2(dz, dx) + turn;
    const q = { x: P.x + Math.cos(a) * distance, y: P.y + Math.sin(a) * distance };
    if (isWalkable(sites.grid, q)) return q;
  }
  return { x: P.x + (dx / len) * 1.2, y: P.y + (dz / len) * 1.2 };
}

// ── Geyik ──────────────────────────────────────────────────────────

export function huntDeer(actor: HuntActor, ctx: HuntContext): HuntOutcome {
  const { sites, day, target, events, herd, rng } = ctx;
  const shots: Shot[] = [];
  let kill: Kill | null = null;
  let misses = 0;
  const wind = windDirection(day);
  const sneak = (AMBUSH.geyik.approach - AMBUSH.geyik.aim) / actor.speed("sinsi");
  const freeze = 4.5;
  const needed = sneak + freeze + 1.2 + HUNT_RELEASE["diz-nisan"] + 2;
  let guard = 0;
  while (!kill && actor.t < ctx.until && guard++ < 40) {
    let acted = false;
    for (const w of stillWindows(sites, day, target.kind, target.index, events, actor.t + 3, actor.t + 1200, needed)) {
      const P = w.at;
      // Rüzgârın altından: rüzgâr geyikten avcıya doğru eser (avcı geyiğin rüzgâr yönünde).
      const line = ambushLine(sites, P, wind, "geyik");
      if (!line) continue;
      const walkTime = walkLength(findWalk(sites.grid, actor.pos, line.A)) / actor.speed("yuru");
      const leave = Math.max(actor.t, w.t0 - walkTime + 1);
      if (leave - actor.t > 900) break;
      const shotAt = leave + walkTime + needed - 2;
      if (shotAt > w.t1 - 1) continue;
      if (leave > actor.t) trackAround(actor, ctx, leave);
      actor.walk(line.A, "yuru", false);
      // İlk yarı eğilerek; geyik başını kaldırır, avcı donar; otlamaya dönünce kalan yarı.
      const M = offset(P, line.dir, (AMBUSH.geyik.approach + AMBUSH.geyik.aim) / 2);
      actor.walk(M, "sinsi", false, true);
      events.push({ type: "alert", at: actor.t + 0.2, until: actor.t + freeze - 0.4 });
      actor.stay(freeze, "pusu", false, yawTo(M, P));
      actor.walk(line.C, "sinsi", false, true);
      const aimYaw = yawTo(line.C, P);
      const release = actor.t + HUNT_RELEASE["diz-nisan"];
      const hit = misses + 1 >= ctx.attempts || release > ctx.until + 600;
      if (!hit) {
        const side = { x: -line.dir.y, y: line.dir.x };
        const miss = { x: P.x + side.x * 2.4 - line.dir.x * 2.2, y: P.y + side.y * 2.4 - line.dir.y * 2.2 };
        shots.push({ at: release, from: line.C, to: miss, hit: false });
        const scare = release + arrowFlight(line.C, miss);
        events.push({ type: "flee", at: scare, from: line.C });
        herd.push({ type: "flee", at: scare + 0.3, from: line.C });
        actor.stay(LENGTH["diz-nisan"], "diz-nisan", false, aimYaw);
        misses++;
        actor.stay(between(rng, 3, 6), "bosta", false, aimYaw);
        trackAround(actor, ctx, Math.min(ctx.until, actor.t + between(rng, 500, 1100)));
      } else {
        const time = release + arrowFlight(line.C, P);
        shots.push({ at: release, from: line.C, to: P, hit: true });
        // Vurulan geyik avcıdan uzağa birkaç sıçrayış koşar, sendeleyip yığılır; sürü ürküp kaçar.
        const rest = runOut(sites, P, line.C, 11);
        const runTime = Math.hypot(rest.x - P.x, rest.y - P.y) / (ANIMALS.geyik.strides.sicra * ANIMALS.geyik.scale * 0.95);
        herd.push({ type: "flee", at: time + 0.4, from: line.C });
        actor.stay(LENGTH["diz-nisan"], "diz-nisan", false, aimYaw);
        actor.stay(2.5, "bosta", false, yawTo(line.C, rest));
        // İzi takip eder: yarı yolda eğilip iz okur.
        const mid = { x: (line.C.x + rest.x) / 2, y: (line.C.y + rest.y) / 2 };
        actor.walk(mid, "yuru", false);
        actor.stay(LENGTH.iz, "iz", false, yawTo(mid, rest));
        const { pickup, hang } = carryHome(actor, ctx, rest, true);
        events.push({ type: "kill", at: time, pickup, run: { to: rest, until: time + runTime } });
        kill = { kind: target.kind, index: target.index, at: rest, yaw: yawTo(P, rest), time, pickup, hang };
      }
      acted = true;
      break;
    }
    if (!acted) trackAround(actor, ctx, Math.min(ctx.until + 600, actor.t + between(rng, 40, 80)));
  }
  return { shots, kill };
}

// ── Tavşan ─────────────────────────────────────────────────────────

export function huntRabbit(actor: HuntActor, ctx: HuntContext): HuntOutcome {
  const { sites, day, target, events, rng } = ctx;
  const shots: Shot[] = [];
  let kill: Kill | null = null;
  let misses = 0;
  const sneak = (AMBUSH.tavsan.approach - AMBUSH.tavsan.aim) / actor.speed("sinsi");
  const needed = sneak + 0.4 + HUNT_RELEASE["cabuk-atis"] + 2;
  let guard = 0;
  while (!kill && actor.t < ctx.until && guard++ < 40) {
    let acted = false;
    for (const w of stillWindows(sites, day, target.kind, target.index, events, actor.t + 3, actor.t + 1200, needed)) {
      const P = w.at;
      const from = { x: actor.pos.x - P.x, y: actor.pos.y - P.y };
      const line = ambushLine(sites, P, { x: from.x / (Math.hypot(from.x, from.y) || 1), y: from.y / (Math.hypot(from.x, from.y) || 1) }, "tavsan");
      if (!line) continue;
      const walkTime = walkLength(findWalk(sites.grid, actor.pos, line.A)) / actor.speed("yuru");
      const leave = Math.max(actor.t, w.t0 - walkTime + 1);
      if (leave - actor.t > 900) break;
      if (leave + walkTime + needed > w.t1 - 1) continue;
      if (leave > actor.t) trackAround(actor, ctx, leave);
      actor.walk(line.A, "yuru", false);
      actor.walk(line.C, "sinsi", false, true);
      // Tavşan sezer, dikilir; avcı hemen çekip atar.
      const aimYaw = yawTo(line.C, P);
      events.push({ type: "alert", at: actor.t - 0.3, until: actor.t + HUNT_RELEASE["cabuk-atis"] + 0.6 });
      const release = actor.t + HUNT_RELEASE["cabuk-atis"];
      const hit = misses + 1 >= ctx.attempts || release > ctx.until + 600;
      if (!hit) {
        const miss = { x: P.x - line.dir.x * 1.8 + line.dir.y * 1.2, y: P.y - line.dir.y * 1.8 - line.dir.x * 1.2 };
        shots.push({ at: release, from: line.C, to: miss, hit: false });
        events.push({ type: "flee", at: release + arrowFlight(line.C, miss), from: line.C, zigzag: true });
        actor.stay(LENGTH["cabuk-atis"], "cabuk-atis", false, aimYaw);
        misses++;
        actor.stay(between(rng, 2, 4), "bosta", false, aimYaw);
        trackAround(actor, ctx, Math.min(ctx.until, actor.t + between(rng, 400, 900)));
      } else {
        const time = release + arrowFlight(line.C, P);
        shots.push({ at: release, from: line.C, to: P, hit: true });
        const rest = runOut(sites, P, line.C, 1.6);
        actor.stay(LENGTH["cabuk-atis"], "cabuk-atis", false, aimYaw);
        actor.stay(1.5, "bosta", false, aimYaw);
        const { pickup, hang } = carryHome(actor, ctx, rest, false);
        events.push({ type: "kill", at: time, pickup, run: { to: rest, until: time + 0.45 } });
        kill = { kind: target.kind, index: target.index, at: rest, yaw: yawTo(P, rest), time, pickup, hang };
      }
      acted = true;
      break;
    }
    if (!acted) trackAround(actor, ctx, Math.min(ctx.until + 600, actor.t + between(rng, 40, 80)));
  }
  return { shots, kill };
}

// ── Kuş ────────────────────────────────────────────────────────────

/** Kuşun düşüşü: vurulduğu yükseklikten yere (hafif ileri sürüklenerek). */
export const fallSeconds = (height: number) => Math.max(0.5, Math.sqrt((2 * height) / 14));

export function huntBird(actor: HuntActor, ctx: HuntContext): HuntOutcome {
  const { sites, day, target, events, herd, rng } = ctx;
  const shots: Shot[] = [];
  let kill: Kill | null = null;
  let misses = 0;
  const sneak = (AMBUSH.kus.approach - AMBUSH.kus.aim) / actor.speed("sinsi");
  const needed = sneak + 3;
  let guard = 0;
  while (!kill && actor.t < ctx.until && guard++ < 40) {
    let acted = false;
    for (const w of stillWindows(sites, day, target.kind, target.index, events, actor.t + 3, actor.t + 1200, needed)) {
      const P = w.at;
      const from = { x: actor.pos.x - P.x, y: actor.pos.y - P.y };
      const len = Math.hypot(from.x, from.y) || 1;
      const line = ambushLine(sites, P, { x: from.x / len, y: from.y / len }, "kus");
      if (!line) continue;
      const walkTime = walkLength(findWalk(sites.grid, actor.pos, line.A)) / actor.speed("yuru");
      const leave = Math.max(actor.t, w.t0 - walkTime + 1);
      if (leave - actor.t > 900) break;
      if (leave + walkTime + needed > w.t1 - 1) continue;
      if (leave > actor.t) trackAround(actor, ctx, leave);
      actor.walk(line.A, "yuru", false);
      actor.walk(line.C, "sinsi", false, true);
      // Sürü avcıyı sezip birden havalanır; avcı doğrulup göğe nişan alır.
      const flush = actor.t + 0.3;
      events.push({ type: "flee", at: flush, from: line.C });
      herd.push({ type: "flee", at: flush, from: line.C });
      const start = actor.t;
      const release = start + HUNT_RELEASE["gok-nisan"];
      // Okun kuşa yetiştiği an: kuşun yeri o anda (iki kez yaklaştırılır).
      let hitTime = release + 0.3;
      let pose = animalPose(sites, day, target.kind, target.index, hitTime, events);
      for (let k = 0; k < 3; k++) {
        hitTime = release + Math.hypot(pose.x - line.C.x, pose.z - line.C.y) / ARROW_SPEED;
        pose = animalPose(sites, day, target.kind, target.index, hitTime, events);
      }
      const aim = { x: pose.x, y: pose.z };
      const aimYaw = yawTo(line.C, aim);
      const hit = (misses + 1 >= ctx.attempts || release > ctx.until + 600) && pose.h > 1.5 && !pose.hidden;
      if (!hit) {
        const missAt = { x: aim.x + line.dir.y * 1.6, y: aim.y - line.dir.x * 1.6 };
        shots.push({ at: release, from: line.C, to: missAt, hit: false, height: pose.h + 1.4 });
        actor.stay(LENGTH["gok-nisan"], "gok-nisan", false, aimYaw);
        misses++;
        actor.stay(between(rng, 2, 4), "bosta", false, aimYaw);
        trackAround(actor, ctx, Math.min(ctx.until, actor.t + between(rng, 400, 900)));
      } else {
        shots.push({ at: release, from: line.C, to: aim, hit: true, height: pose.h });
        // Kuş takla atarak, biraz ileri sürüklenip düşer.
        const drift = runOut(sites, aim, line.C, 2.2);
        const fall = fallSeconds(pose.h);
        actor.stay(LENGTH["gok-nisan"], "gok-nisan", false, aimYaw);
        actor.stay(0.8, "bosta", false, yawTo(line.C, drift));
        const back = { x: line.C.x - drift.x, y: line.C.y - drift.y };
        const backLen = Math.hypot(back.x, back.y) || 1;
        actor.walk(offset(drift, { x: back.x / backLen, y: back.y / backLen }, 3), "kos", false);
        const { pickup, hang } = carryHome(actor, ctx, drift, false);
        events.push({ type: "kill", at: hitTime, pickup, fall: { from: aim, height: pose.h, to: drift, until: hitTime + fall } });
        kill = { kind: target.kind, index: target.index, at: drift, yaw: aimYaw, time: hitTime, pickup, hang };
      }
      acted = true;
      break;
    }
    if (!acted) trackAround(actor, ctx, Math.min(ctx.until + 600, actor.t + between(rng, 40, 80)));
  }
  return { shots, kill };
}

/** Türüne göre av sahnesi. */
export function huntScene(actor: HuntActor, ctx: HuntContext): HuntOutcome {
  return ctx.target.kind === "geyik" ? huntDeer(actor, ctx) : ctx.target.kind === "tavsan" ? huntRabbit(actor, ctx) : huntBird(actor, ctx);
}
