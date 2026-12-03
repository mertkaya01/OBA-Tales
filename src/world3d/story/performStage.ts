/**
 * GÖSTERİNİN YERİ — kahraman (AnimatedHero) ya da yetenekli bir konuk yoldaş (YoldasCrowd) yeteneğini gösterirken
 * talim meydanı yoksa yakında önü açık bir yer seçilir (combat.ts → chooseStage), oraya koşulur.
 *
 *   · Açık yer: yürünebilir, Kut Kapısı'nın ardında değil, ocakların çevresinde değil (efekt ateşe düşmesin).
 *   · Koşu yürüme ağında en kısa yoldan; uzak yoldan gelirken hızlanır, gösteri ~5 saniyeden çok beklemesin.
 *   · Konuk yoldaşın bütün gösterisi (yer seçimi, koşu, oyun, dönüş) guestPerformance'ta: saf, test edilir.
 */
import { LANDMARKS } from "../../content/sites";
import type { Coordinates } from "../../types";
import { CHARACTER_SIZE } from "../characters/instanceData";
import { CATCH_UP, chooseStage, performanceFrame, SKILLS, type Performance, type PerformanceFrame } from "./combat";
import { RUN_CLIP_SPEED } from "./heroMotion";
import { findWalk, isWalkable, type WalkGrid } from "./walkGrid";

/**
 * Kut Kapısı yürüme ağında engel değil ama yüksek: meydanı ve kameradan bakınca arkasında kalan şerit (kuzeyi)
 * gösterinin efektlerine kapalı, yoksa buz duvarı kapının ardında kaybolur.
 */
const PORTAL = LANDMARKS.kutKapisi;
/** Ocağın çevresi (dünya birimi). */
export const FIRE_CLEAR = 9;
export const behindPortal = (x: number, z: number) => Math.abs(x - PORTAL.x) < 32 && z - PORTAL.y > -58 && z - PORTAL.y < 32;

/** Gösteriden önce açık yere koşu hızı (dünya birimi/sn): koşu klibinin adımıyla. */
export const RUN_SPEED = RUN_CLIP_SPEED * CHARACTER_SIZE * 0.95;
/** Uzak yoldan gelirken koşu hızlanır (en çok iki katı, adımlar da hızlanır): gösteri ~5 saniyeden çok beklemesin. */
export const sprint = (distance: number) => Math.min(RUN_SPEED * 2, Math.max(RUN_SPEED, distance / 5));

/** Gösteriye açık yer mi: yürünebilir, kapının ardında değil, verilen ocakların hiçbirinin dibinde değil. */
export function stageOpen(grid: WalkGrid, fires: readonly Coordinates[]): (x: number, z: number) => boolean {
  return (x, z) => isWalkable(grid, { x, y: z }) && !behindPortal(x, z) && fires.every((f) => Math.hypot(x - f.x, z - f.y) > FIRE_CLEAR);
}

/** Gösteri yerine koşu: yol, yol boyunca birikmiş uzunluk ve koşu hızı. */
export function stageRun(grid: WalkGrid, from: Coordinates, to: Coordinates): { path: Coordinates[]; cum: number[]; speed: number } {
  const path = findWalk(grid, from, to);
  const cum = [0];
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
  return { path, cum, speed: sprint(cum[cum.length - 1]) };
}

/** Koşu yolunda d kadar ilerideki yer ve yön. */
export function alongRun(run: { path: Coordinates[]; cum: number[] }, d: number): { x: number; z: number; yaw: number } {
  const { path, cum } = run;
  if (path.length < 2) return { x: path[0]?.x ?? 0, z: path[0]?.y ?? 0, yaw: 0 };
  let i = 1;
  while (i < cum.length - 1 && cum[i] < d) i++;
  const a = path[i - 1];
  const b = path[Math.min(i, path.length - 1)];
  const seg = Math.max(1e-6, cum[i] - cum[i - 1]);
  const k = Math.min(1, Math.max(0, (d - cum[i - 1]) / seg));
  return { x: a.x + (b.x - a.x) * k, z: a.y + (b.y - a.y) * k, yaw: Math.atan2(b.x - a.x, b.y - a.y) };
}

/** Gösteride duruş: gün düzenindeki duruşun yerine geçen yer, yön ve klip. */
export interface StagePose {
  x: number;
  z: number;
  yaw: number;
  clip: string;
  clipTime: number;
  /** Yerden yükseklik (kule tepesi). */
  lift: number;
  hidden: boolean;
}

/** Konuk yoldaşın gösterisi için sahnenin bilgisi. */
export interface GuestStage {
  grid: WalkGrid;
  /** Dibi kapalı ocaklar (Konuk obası ve yoldaş kampı). */
  fires: readonly Coordinates[];
  /** Yurdunda uyuyorsa kapısının önü (oradan çıkar). */
  front: Coordinates | null;
  groundY: (x: number, z: number) => number;
  toCamera: (x: number, z: number) => number;
  /** Modelin ölçüsü: koşu klibinin adımı buna göre. */
  scale: number;
}

/** bekliyor: kamera yaklaşırken işinde · kosu: açık yere koşuyor · gosteri · donus: işine yetişiyor · bitti: kayıt silinir. */
export type GuestPhase = "bekliyor" | "kosu" | "gosteri" | "donus" | "bitti";

const copyPose = (from: StagePose, out: StagePose) => {
  out.x = from.x;
  out.z = from.z;
  out.yaw = from.yaw;
  out.clip = from.clip;
  out.clipTime = from.clipTime;
  out.lift = from.lift;
  out.hidden = from.hidden;
  return out;
};

/**
 * Yetenekli konuk yoldaşın gösterisinin bu karesi (YoldasCrowd): ilk karede yeri seçilir ve kayda yazılır (yer, koşu,
 * dönüş süresi); sonra koşu, gösteri ve dönüş boyunca gün düzenindeki duruşun yerine geçen duruş out'a yazılır.
 * Yurdunda uyuyorsa kapısının önünden çıkar; dönüşte yine yurduna girer. Kahramanınkiyle aynı (AnimatedHero) ama
 * Kut ışığıyla gelmez: gösteri yeri en çok birkaç adım ötededir.
 */
export function guestPerformance(perf: Performance, t: number, pose: StagePose, stage: GuestStage, out: StagePose, scratch?: PerformanceFrame): GuestPhase {
  copyPose(pose, out);
  const skill = SKILLS[perf.skill];
  if (!perf.anchor) {
    if (t < perf.start) return "bekliyor";
    const at = pose.hidden && stage.front ? { x: stage.front.x, z: stage.front.y } : { x: pose.x, z: pose.z };
    const spot = chooseStage(at.x, at.z, stage.toCamera, skill, stageOpen(stage.grid, stage.fires));
    if (Math.hypot(spot.x - at.x, spot.z - at.z) > 0.6) {
      const run = stageRun(stage.grid, { x: at.x, y: at.z }, { x: spot.x, y: spot.z });
      perf.run = run;
      perf.lead = Math.max(0.4, run.cum[run.cum.length - 1] / run.speed);
      perf.start += perf.lead;
    }
    const home = Math.hypot(pose.x - spot.x, pose.z - spot.z);
    perf.back = Math.max(CATCH_UP, home / sprint(home));
    perf.anchor = { x: spot.x, y: stage.groundY(spot.x, spot.z), z: spot.z, yaw: spot.yaw };
  }
  const a = perf.anchor;
  const u = t - perf.start;
  if (u < 0) {
    const run = perf.run;
    if (!run) return "bekliyor";
    // Açık yere koşu: adımlar yerde kaymasın diye klip zamanı alınan yoldan.
    const d = run.cum[run.cum.length - 1] * Math.max(0, 1 + u / perf.lead);
    const p = alongRun(run, d);
    out.x = p.x;
    out.z = p.z;
    out.yaw = p.yaw;
    out.clip = "kos";
    out.clipTime = d / (RUN_CLIP_SPEED * stage.scale * 0.95);
    out.lift = 0;
    out.hidden = false;
    return "kosu";
  }
  const act = performanceFrame(skill, u, scratch, perf.back);
  if (!act) return "bitti";
  const px = a.x + Math.sin(a.yaw) * act.ahead;
  const pz = a.z + Math.cos(a.yaw) * act.ahead;
  if (act.catchUp === 0) {
    out.x = px;
    out.z = pz;
    out.yaw = a.yaw + act.turn;
    out.clip = act.clip;
    out.clipTime = act.clipTime;
    out.lift = 0;
    out.hidden = false;
    return "gosteri";
  }
  // Bitti: gün düzenindeki yerine yetişir (uzaksa koşarak), uyuyorsa yurduna girer.
  const k = act.catchUp;
  out.x = px + (pose.x - px) * k;
  out.z = pz + (pose.z - pz) * k;
  const far = Math.hypot(pose.x - px, pose.z - pz);
  if (far > 2.5 && k < 0.95) {
    out.clip = "kos";
    out.clipTime = t * Math.max(1, far / Math.max(0.1, perf.back) / RUN_SPEED);
    out.yaw = Math.atan2(pose.x - px, pose.z - pz);
  }
  out.lift = pose.lift * k;
  out.hidden = pose.hidden && k > 0.95;
  return "donus";
}
