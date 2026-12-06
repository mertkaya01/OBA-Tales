/**
 * SESLENİNCE EL SALLAMA — aranan ya da tıklanan kahraman ya da takipçi seni fark eder (her tıklamada).
 *
 *   Uyanıkken: işini bırakır, kameraya döner, el sallar, bir söz söyler; sonra kaldığı yerden devam eder.
 *              Oturuyorsa (ateş başı, bileme, gözlem) önce ayağa kalkar, selamdan sonra yerine oturur.
 *   Uyurken:   çadırından eğilerek çıkar, esner, kameraya döner ve el sallar ("Uyuyordum… Hoş geldin!"),
 *              sonra yine eğilerek çadırına girer. Çadırı yoksa (yatağında, açıkta) doğrulur, esner, el sallar,
 *              yine uzanır.
 *
 * Tepki gün düzeninin üstüne geçici bir katmandır ve yalnızca arayanın ekranında oynar. Saf fonksiyonlardır;
 * testleri reactions.test.ts içinde.
 */
import { pickFollowerLine } from "../../content/followerLines";
import type { ClassId, Coordinates } from "../../types";
import type { HeroClip } from "./heroModel";
import type { YoldasMember, YoldasPose } from "./yoldasLife";

export interface Reaction {
  /** Başladığı an (dünya saati, saniye). */
  start: number;
  /** Uyurken mi seslenildi? */
  asleep: boolean;
  /** Oturuyor mu (önce ayağa kalkar)? */
  sitting: boolean;
  /** Tepki başladığında durduğu yer ve yön. */
  anchor: { x: number; z: number; yaw: number };
  /** Uyurken: çadırın eşiği ve kapı önü, çadıra girerken baktığı yön. */
  door?: Coordinates;
  front?: Coordinates;
  inYaw?: number;
  /** Balondaki söz. */
  line: string;
}

export interface ReactionFrame {
  x: number;
  z: number;
  /** Bakış yönü; null ise kameraya döner. */
  yaw: number | null;
  clip: HeroClip;
  clipTime: number;
  hidden: boolean;
  speech: string | null;
  /**
   * 0: tamamen tepki. 0–1: tepki bitti, kahraman gün düzenindeki yerine yetişiyor (konum bu oranda ona kayar).
   */
  catchUp: number;
}

/** Oturarak oynanan klipler: seslenince önce ayağa kalkar. */
export const SEATED_CLIPS: ReadonlySet<HeroClip> = new Set(["otur", "sohbet", "bileme", "gozlem", "kopuz"]);

// Uyanıkken (saniye)
export const AWAKE = { turn: 0.35, rise: 0.7, wave: 3.0, hold: 0.55, catchUp: 1.1 } as const;
// Uyurken (saniye)
export const ASLEEP = { exit: 2.8, yawn: 3.0, turn: 0.4, wave: 2.8, back: 0.4, enter: 2.8 } as const;

/** Uyanık (ya da açıkta uyuyan) tepkinin evreleri: kalkış ya da dönüş, (uyuyorsa) esneme, selam, bekleyiş. */
function awakePhases(r: Pick<Reaction, "sitting" | "asleep">) {
  const rise = r.sitting || r.asleep ? AWAKE.rise : AWAKE.turn;
  const yawn = r.asleep ? ASLEEP.yawn : 0;
  return { rise, yawn, talking: rise + yawn + AWAKE.wave + AWAKE.hold };
}

export const awakeLength = (r: Pick<Reaction, "sitting" | "asleep"> = { sitting: false, asleep: false }) => awakePhases(r).talking + AWAKE.catchUp;
export const asleepLength = () => ASLEEP.exit + ASLEEP.yawn + ASLEEP.turn + ASLEEP.wave + ASLEEP.back + ASLEEP.enter;

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** Eğilerek yürürken klibin zamanı: yol / adım (cadir klibi ≈ 1,06 birim/sn). */
const CROUCH_STRIDE = 0.62 * 1.8;

function frame(out: ReactionFrame | undefined): ReactionFrame {
  return out ?? { x: 0, z: 0, yaw: null, clip: "bosta", clipTime: 0, hidden: false, speech: null, catchUp: 0 };
}

/** Tepkinin t anındaki karesi; tepki bittiyse null. */
export function reactionFrame(r: Reaction, t: number, out?: ReactionFrame): ReactionFrame | null {
  const u = t - r.start;
  if (u < 0) return null;
  const f = frame(out);
  f.catchUp = 0;
  f.hidden = false;
  f.speech = null;

  if (!r.asleep || !r.door || !r.front || r.inYaw === undefined) {
    const { rise, yawn, talking } = awakePhases(r);
    if (u >= talking + AWAKE.catchUp) return null;
    f.x = r.anchor.x;
    f.z = r.anchor.z;
    f.speech = u >= Math.max(0.3, rise + yawn * 0.6) && u < talking ? r.line : null;
    if (u < rise) {
      // Kameraya döner; oturuyor ya da yatıyorsa ayağa kalkar (duruşa yumuşak geçiş).
      f.yaw = null;
      f.clip = "bosta";
      f.clipTime = u;
    } else if (u < rise + yawn) {
      f.yaw = null;
      f.clip = "esne";
      f.clipTime = u - rise;
    } else if (u < rise + yawn + AWAKE.wave) {
      f.yaw = null;
      f.clip = "selam";
      f.clipTime = u - rise - yawn;
    } else if (u < talking) {
      f.yaw = null;
      f.clip = "bosta";
      f.clipTime = u;
    } else {
      f.yaw = null;
      f.clip = "bosta";
      f.clipTime = u;
      f.catchUp = smooth((u - talking) / AWAKE.catchUp) * 0.999 + 0.001;
    }
    return f;
  }

  // Uyurken: çık → esne → dön → el salla → dön → gir.
  const { door, front, inYaw } = r;
  const outYaw = inYaw + Math.PI;
  const span = Math.hypot(front.x - door.x, front.y - door.y);
  const marks = [ASLEEP.exit, ASLEEP.yawn, ASLEEP.turn, ASLEEP.wave, ASLEEP.back, ASLEEP.enter];
  let k = 0;
  let local = u;
  while (k < marks.length && local >= marks[k]) {
    local -= marks[k];
    k++;
  }
  if (k >= marks.length) return null;
  const talkFrom = ASLEEP.exit + ASLEEP.yawn;
  const talkTo = talkFrom + ASLEEP.turn + ASLEEP.wave + 0.3;
  f.speech = u >= talkFrom && u < talkTo ? r.line : null;
  switch (k) {
    case 0: {
      const s = smooth(local / ASLEEP.exit);
      f.x = door.x + (front.x - door.x) * s;
      f.z = door.y + (front.y - door.y) * s;
      f.yaw = outYaw;
      f.clip = "cadir";
      f.clipTime = (s * span) / CROUCH_STRIDE;
      break;
    }
    case 1:
      f.x = front.x;
      f.z = front.y;
      f.yaw = outYaw;
      f.clip = "esne";
      f.clipTime = local;
      break;
    case 2:
    case 3:
      f.x = front.x;
      f.z = front.y;
      f.yaw = null;
      f.clip = k === 2 ? "bosta" : "selam";
      f.clipTime = local;
      break;
    case 4:
      f.x = front.x;
      f.z = front.y;
      f.yaw = inYaw;
      f.clip = "bosta";
      f.clipTime = local;
      break;
    default: {
      const s = smooth(local / ASLEEP.enter);
      f.x = front.x + (door.x - front.x) * s;
      f.z = front.y + (door.y - front.y) * s;
      f.yaw = inYaw;
      f.clip = "cadir";
      f.clipTime = (s * span) / CROUCH_STRIDE;
      f.hidden = s > 0.97;
    }
  }
  return f;
}

/** Çadırının önü yoksa (yoldaş kampındaki keçe çadır) kapıdan bu kadar dışarı çıkar. */
const YURT_STEP = 1.5;

/**
 * Yoldaşın seslenince tepkisi. Çadırında uyuyorsa kapısından eğilip çıkar, esner, el sallar, yine girer;
 * yatağında uyuyorsa doğrulur, esner, el sallar; oturuyorsa kalkar. Görünmüyor ve çadırı da yoksa tepki yok.
 * at: şu an çizildiği yer (kişisel alanla kaymış hâli).
 */
export function followerReaction(t: number, pose: Pick<YoldasPose, "hidden" | "clip" | "yaw" | "activity">, life: Pick<YoldasMember, "yurt" | "yurtFront"> | undefined, at: { x: number; z: number }, classId: ClassId, n: number): Reaction | null {
  if (pose.hidden) {
    const yurt = life?.yurt;
    if (!yurt) return null;
    const door = yurt.at;
    // Uyurken yüzü çadırın içine (yurt.yaw), sabah önüne çıkıp dışa döner: kapının önü o yönün tersinde.
    const front = life.yurtFront ?? { x: door.x - Math.sin(yurt.yaw) * YURT_STEP, y: door.y - Math.cos(yurt.yaw) * YURT_STEP };
    const inYaw = Math.atan2(door.x - front.x, door.y - front.y);
    return { start: t, asleep: true, sitting: false, anchor: { x: front.x, z: front.y, yaw: inYaw }, door, front, inYaw, line: pickFollowerLine(classId, pose.activity, true, n) };
  }
  const asleep = pose.clip === "uyu";
  return {
    start: t,
    asleep,
    sitting: !asleep && SEATED_CLIPS.has(pose.clip),
    anchor: { x: at.x, z: at.z, yaw: pose.yaw },
    line: pickFollowerLine(classId, pose.activity, asleep, n),
  };
}
