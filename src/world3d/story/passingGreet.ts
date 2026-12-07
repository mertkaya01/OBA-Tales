/**
 * YOLDA SELAMLAŞMA — yolda karşı karşıya gelen iki yoldaş bir an durur, birbirine döner, el sallar, sonra yoluna
 * devam eder (geride kaldığı birkaç adımı hızlanarak kapatır).
 *
 *   · Yalnızca boş elle, düz yürürken: yük taşıyan, avda sinsi sinsi giden, koşan selamlaşmaz.
 *   · Yüzleri birbirine dönük ve birkaç adım aradaysa; aynı kişi birkaç dakika içinde yine selamlaşmaz.
 *   · Gün düzeninin üstüne geçici bir katmandır (tıklayınca selam gibi); kimsenin çizelgesini değiştirmez.
 *
 * Saf fonksiyonlardır; testleri passingGreet.test.ts içinde.
 */
import { DAILY_CLIP_LENGTH } from "./clips";
import { BODY_RADIUS } from "./personalSpace";

export interface Walker {
  id: string;
  x: number;
  z: number;
  yaw: number;
  moving: boolean;
  clip: string;
  activity: string;
  mask: number;
}

/** Selamlaşan bir tarafın tuttuğu yer: durduğu nokta, yürürken ve selamlaşırken baktığı yön. */
export interface GreetSide {
  start: number;
  x: number;
  z: number;
  walkYaw: number;
  faceYaw: number;
}

export interface GreetFrame {
  x: number;
  z: number;
  yaw: number;
  clip: "bosta" | "selam";
  clipTime: number;
  /** 0: selamlaşıyor; 0–1: selam bitti, gün düzenindeki yerine yetişiyor. */
  catchUp: number;
}

/** Evrelerin süreleri (sn): dönüş, bir el sallayış, yerine yetişme. */
export const GREET = { turn: 0.35, wave: DAILY_CLIP_LENGTH.selam, catchUp: 1.6 } as const;
export const GREET_LENGTH = GREET.turn + GREET.wave + GREET.catchUp;
/** Selamlaşma uzaklığı: birkaç adım (gövde boyunun iki katından yakın değil, çarpışır gibi olmasın). */
export const GREET_NEAR = BODY_RADIUS * 2.4;
export const GREET_FAR = 7;
/** Aynı kişi en erken bu kadar sonra yine selamlaşır (sn). */
export const GREET_REST = 240;

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

const turnToward = (from: number, to: number, k: number) => {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return from + d * k;
};

/** Selamlaşabilir mi: boş elle, düz yürüyüşte, yolda (bir işin ortasında değil). */
const free = (w: Walker) => w.moving && w.clip === "yuru" && w.mask === 0 && w.activity === "yol";

/** Yüzü ötekine dönük mü (baktığı yönle ötekinin yönü arasında 50°'den az)? */
const facing = (a: Walker, b: Walker, d: number) => (Math.sin(a.yaw) * (b.x - a.x) + Math.cos(a.yaw) * (b.z - a.z)) / d > Math.cos((50 * Math.PI) / 180);

/** Bu an selamlaşacak çiftler (her kişi en fazla bir çiftte). rested: kimin en son ne zaman selamlaştığı. */
export function findGreetings(walkers: readonly Walker[], t: number, rested: ReadonlyMap<string, number>): [Walker, Walker][] {
  const ready = walkers.filter((w) => free(w) && t - (rested.get(w.id) ?? -Infinity) >= GREET_REST);
  const taken = new Set<string>();
  const pairs: [Walker, Walker][] = [];
  for (let i = 0; i < ready.length; i++) {
    const a = ready[i];
    if (taken.has(a.id)) continue;
    for (let j = i + 1; j < ready.length; j++) {
      const b = ready[j];
      if (taken.has(b.id)) continue;
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      if (d < GREET_NEAR || d > GREET_FAR || !facing(a, b, d) || !facing(b, a, d)) continue;
      pairs.push([a, b]);
      taken.add(a.id);
      taken.add(b.id);
      break;
    }
  }
  return pairs;
}

/** Bir çiftin iki tarafı: ikisi de olduğu yerde durur, birbirine döner. */
export function greetSides(a: Walker, b: Walker, t: number): [GreetSide, GreetSide] {
  const toB = Math.atan2(b.x - a.x, b.z - a.z);
  return [
    { start: t, x: a.x, z: a.z, walkYaw: a.yaw, faceYaw: toB },
    { start: t, x: b.x, z: b.z, walkYaw: b.yaw, faceYaw: toB + Math.PI },
  ];
}

/** Selamlaşmanın o anki karesi; bittiyse null. */
export function greetFrame(side: GreetSide, t: number, out?: GreetFrame): GreetFrame | null {
  const local = t - side.start;
  if (local < 0 || local >= GREET_LENGTH) return null;
  const f = out ?? ({} as GreetFrame);
  f.x = side.x;
  f.z = side.z;
  if (local < GREET.turn) {
    f.yaw = turnToward(side.walkYaw, side.faceYaw, smooth(local / GREET.turn));
    f.clip = "bosta";
    f.clipTime = local;
    f.catchUp = 0;
  } else if (local < GREET.turn + GREET.wave) {
    f.yaw = side.faceYaw;
    f.clip = "selam";
    f.clipTime = local - GREET.turn;
    f.catchUp = 0;
  } else {
    f.yaw = side.faceYaw;
    f.clip = "selam";
    f.clipTime = GREET.wave;
    // Sıfır olmasın: yetişme başladı demektir.
    f.catchUp = Math.max(1e-3, smooth((local - GREET.turn - GREET.wave) / GREET.catchUp));
  }
  return f;
}
