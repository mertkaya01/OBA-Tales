/**
 * YOLDAŞ KAMPI — takipçilerin yaşadığı ve çalıştığı yerler (Konuk obasının yanında, Kut Kapısı'na doğru).
 *
 *   · Ortada ocak; çevresinde halka halka yataklar: ayak ucu ocağa bakar, gece herkes yatağında uyur, akşam yatağının
 *     ucunda oturup sohbet eder. Kalabalık arttıkça yeni halkalar açılır.
 *   · Yoldaş korusu (kesilebilir ağaçlar) ve istifi, ikinci kazan ve karıştırma yerleri, ot kurutma iskelesi, av
 *     asacağı, dere boyunca su noktaları, av çayırının kıyısında tavşan tuzağı yerleri, Kut Kapısı'nın ve kampın
 *     çevresinde nöbet yerleri, talim meydanının kenarında talim yerleri.
 *   · Yerler kutadaSites.ts içinde, yürüme ağı kurulmadan önce bulunur: kamp eşyaları yürüme engeli olur.
 *
 * Saf fonksiyondur; kutadaSites ile birlikte arazi başına bir kez hesaplanır.
 */
import { LANDMARKS } from "../../content/sites";
import { distance } from "../../lib/geometry";
import { hashString } from "../../lib/random";
import type { Coordinates } from "../../types";
import type { Obstacle } from "../living/placement";
import { FIELD, fieldPoint, type Field } from "./training";
import type { ChopTree, WorkSpot } from "./kutadaSites";

export interface YoldasCamp {
  fire: Coordinates;
  /** Yataklar (ayak ucu, ocağa dönük): içten dışa sıralı; takipçi kimliğinden birine yerleşir. */
  beds: WorkSpot[];
  trees: ChopTree[];
  stack: Coordinates;
  stackSpot: WorkSpot;
  cauldron: Coordinates;
  stirSpots: WorkSpot[];
  rack: Coordinates;
  rackSpots: WorkSpot[];
  huntRack: Coordinates;
  huntRackSpot: WorkSpot;
  waters: WorkSpot[];
  /** Tuzağın kurulduğu yer (target) ve diz çökülen yer (at). */
  traps: WorkSpot[];
  /** Nöbet yerleri: önce Kut Kapısı'nın çevresi, sonra kampın kenarı (dışarı bakar). */
  posts: WorkSpot[];
  /** Talim yerleri (efsanevi Kalkaneriler kılıç çalışır). */
  drills: WorkSpot[];
  /** Yürüme ağına engel olarak eklenecekler. */
  obstacles: Obstacle[];
}

export interface CampContext {
  center: Coordinates;
  villageRadius: number;
  free: (p: Coordinates, pad: number) => boolean;
  forest: readonly Coordinates[];
  /** Başka işlerin tuttuğu yerler (koru, çalılar, istif…). */
  taken: readonly Coordinates[];
  meadow: { center: Coordinates; radius: number; rim: readonly WorkSpot[] };
  training: { field: Field } | null;
  /** En yakın su kıyısı noktaları (dışarıdan bulunur). */
  waterSpots: readonly WorkSpot[];
  onTrail: (p: Coordinates) => boolean;
}

const TAU = Math.PI * 2;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
export const CAMP_TREE_COUNT = 16;
/** Yatak halkalarının yarıçapı ve yataklar arası boşluk (yatan karakter ≈ 7 birim boyunda, ayakları ocağa). */
const BED_RINGS = [11, 20, 29, 38, 47];
const BED_GAP = 3.3;

const yawTo = (from: Coordinates, to: Coordinates) => Math.atan2(to.x - from.x, to.y - from.y);
const polar = (c: Coordinates, angle: number, r: number): Coordinates => ({ x: c.x + Math.cos(angle) * r, y: c.y + Math.sin(angle) * r });
const toward = (from: Coordinates, to: Coordinates, d: number): Coordinates => {
  const len = distance(from, to) || 1;
  return { x: from.x + ((to.x - from.x) / len) * d, y: from.y + ((to.y - from.y) / len) * d };
};
const spot = (at: Coordinates, target: Coordinates): WorkSpot => ({ at, target, yaw: yawTo(at, target) });

export function findYoldasCamp(ctx: CampContext): YoldasCamp | null {
  const { center, free, forest, taken, meadow } = ctx;
  const portal: Coordinates = LANDMARKS.kutKapisi;
  const clearArea = (p: Coordinates, r: number) =>
    free(p, r) && forest.every((t) => distance(t, p) > r + 2) && taken.every((q) => distance(q, p) > r + 4) && distance(p, meadow.center) > meadow.radius + r + 8 && !inField(ctx, p, r);

  // ── Kamp: obanın dışında, Kut Kapısı'na dönük yönden başlayarak, ocağın çevresi 24 birim boş ──
  const toPortal = Math.atan2(portal.y - center.y, portal.x - center.x);
  let fire: Coordinates | null = null;
  search: for (const dist of [ctx.villageRadius + 34, ctx.villageRadius + 46, ctx.villageRadius + 60, ctx.villageRadius + 76, ctx.villageRadius + 92]) {
    for (let k = 0; k < 24; k++) {
      const angle = toPortal + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (TAU / 24);
      const p = polar(center, angle, dist);
      if (clearArea(p, 24)) {
        fire = p;
        break search;
      }
    }
  }
  if (!fire) return null;
  const campFire = fire;
  const inCamp = (p: Coordinates, pad = 0) => distance(p, campFire) < 24 + pad;

  // ── Yataklar: halkalar; ayak ucu ocağa dönük ──
  const beds: WorkSpot[] = [];
  const turn = ((hashString("yoldas-yatak") % 360) * Math.PI) / 180;
  for (const r of BED_RINGS) {
    const count = Math.floor((TAU * r) / BED_GAP);
    for (let k = 0; k < count; k++) {
      const feet = polar(campFire, turn + (k / count) * TAU, r);
      const head = toward(feet, campFire, -7);
      if (!free(feet, 0.5) || !free(head, 0.5)) continue;
      beds.push(spot(feet, campFire));
    }
  }

  // ── Ocağın yanında kazan ve kurutma iskelesi (kampın içinde, yatakların arasındaki boşlukta) ──
  const cauldron = polar(campFire, turn + 0.5 * (TAU / Math.floor((TAU * BED_RINGS[0]) / BED_GAP)), 5.2);
  // Karıştıranlar kazanın ocağa uzak yanında (ocağın çevresi yürüme ağında kapalı).
  const away = Math.atan2(cauldron.y - campFire.y, cauldron.x - campFire.x);
  const stirSpots = [-1.1, 0, 1.1].map((a) => spot(polar(cauldron, away + a, 3.2), cauldron));
  const rack = polar(campFire, turn + Math.PI, 6);
  const rackSpots = [-1, 1].map((s) => spot(polar(rack, turn + Math.PI + (s * Math.PI) / 2, 3.0), rack));

  // ── Yoldaş korusu ve istifi: kampın dışında, en çok ağacın sığdığı yön ──
  let trees: ChopTree[] = [];
  let groveAngle = 0;
  for (let a = 0; a < 16 && trees.length < CAMP_TREE_COUNT; a++) {
    const angle = toPortal + Math.PI / 2 + a * (TAU / 16);
    const gc = polar(campFire, angle, 46);
    const picked: ChopTree[] = [];
    for (let k = 0; k < 50 && picked.length < CAMP_TREE_COUNT; k++) {
      const trunk = polar(gc, k * GOLDEN, 3.4 * Math.sqrt(k + 0.5));
      if (inCamp(trunk, 6) || !free(trunk, 4) || ctx.onTrail(trunk) || taken.some((q) => distance(q, trunk) < 6)) continue;
      if (picked.some((t) => distance(t.trunk, trunk) < 6) || forest.some((t) => distance(t, trunk) < 4)) continue;
      const at = toward(trunk, campFire, 2.7);
      if (!free(at, 1) || picked.some((t) => distance(t.trunk, at) < 3)) continue;
      const chop = spot(at, trunk);
      const fall = { x: Math.sin(chop.yaw), y: Math.cos(chop.yaw) };
      const logs = { x: trunk.x + fall.x * 5.5, y: trunk.y + fall.y * 5.5 };
      const side = { x: fall.y, y: -fall.x };
      const logAt = { x: logs.x + side.x * 2.4, y: logs.y + side.y * 2.4 };
      if (!free(logs, 1.5) || !free(logAt, 0.5) || inCamp(logs, 2)) continue;
      const h = hashString(`yoldas-koru:${k}:${a}`);
      picked.push({ trunk, spot: chop, logs, logSpot: spot(logAt, logs), scale: 0.9 + (h % 100) / 400, rotation: ((h >> 7) % 628) / 100 });
    }
    if (picked.length > trees.length) {
      trees = picked;
      groveAngle = angle;
    }
  }
  let stack = polar(campFire, groveAngle, 27);
  for (let k = 1; k < 10 && !free(stack, 2.6); k++) stack = polar(campFire, groveAngle + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.2, 27);
  const stackSpot = spot(toward(stack, campFire, 3.8), stack);

  // ── Av asacağı: kampın kenarında, korunun karşısında ──
  let huntRack = polar(campFire, groveAngle + Math.PI, 26);
  for (let k = 1; k < 10 && !free(huntRack, 2); k++) huntRack = polar(campFire, groveAngle + Math.PI + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.2, 26);
  const huntRackSpot = spot(toward(huntRack, campFire, 2.6), huntRack);

  // ── Su: kıyı noktaları (yoksa kazan) ──
  const waters = ctx.waterSpots.length ? [...ctx.waterSpots] : stirSpots.slice(0, 1);

  // ── Tuzaklar: av çayırının kıyısında, dışa doğru ──
  const traps: WorkSpot[] = [];
  for (const rim of meadow.rim) {
    const target = toward(meadow.center, rim.at, distance(meadow.center, rim.at) + 4);
    const at = toward(target, meadow.center, -1.6);
    if (!free(target, 0.6) || !free(at, 0.5) || forest.some((t) => distance(t, target) < 2)) continue;
    traps.push(spot(at, target));
    if (traps.length >= 6) break;
  }

  // ── Nöbet: Kut Kapısı'nın meydanının kıyısı (dışarı bakar), sonra kampın kenarı ──
  const posts: WorkSpot[] = [];
  for (let k = 0; k < 8; k++) {
    const p = polar(portal, (k / 8) * TAU + 0.2, 48);
    if (free(p, 0.8)) posts.push(spot(p, polar(portal, (k / 8) * TAU + 0.2, 80)));
  }
  for (let k = 0; k < 6; k++) {
    const p = polar(campFire, (k / 6) * TAU + turn, 56);
    if (free(p, 0.8) && !forest.some((t) => distance(t, p) < 2.5)) posts.push(spot(p, polar(campFire, (k / 6) * TAU + turn, 90)));
  }

  // ── Talim: talim meydanının arka kenarı (kahramanların şeritlerine bakar); yoksa kampın yanı ──
  const drills: WorkSpot[] = [];
  if (ctx.training) {
    for (let k = 0; k < 7; k++) {
      const w = fieldPoint(ctx.training.field, FIELD.back - 6, -FIELD.side + 4 + k * ((FIELD.side * 2 - 8) / 6));
      const p = { x: w.x, y: w.z };
      const look = fieldPoint(ctx.training.field, FIELD.front, -FIELD.side + 4 + k * ((FIELD.side * 2 - 8) / 6));
      if (free(p, 0.8)) drills.push(spot(p, { x: look.x, y: look.z }));
    }
  }
  if (drills.length === 0) for (let k = 0; k < 4; k++) drills.push(spot(polar(campFire, turn + Math.PI / 2 + k * 0.3, 30), campFire));

  const obstacles: Obstacle[] = [
    { x: campFire.x, y: campFire.y, r: 2.2 },
    { x: cauldron.x, y: cauldron.y, r: 1.0 },
    { x: rack.x, y: rack.y, r: 0.8 },
    { x: huntRack.x, y: huntRack.y, r: 1.6 },
    { x: stack.x, y: stack.y, r: 1.6 },
    ...trees.map((t) => ({ x: t.trunk.x, y: t.trunk.y, r: 1.3 })),
  ];
  return { fire: campFire, beds, trees, stack, stackSpot, cauldron, stirSpots, rack, rackSpots, huntRack, huntRackSpot, waters, traps, posts, drills, obstacles };
}

function inField(ctx: CampContext, p: Coordinates, pad: number): boolean {
  if (!ctx.training) return false;
  for (let a = FIELD.back - 8; a <= FIELD.front; a += 6) {
    for (let l = -FIELD.side; l <= FIELD.side; l += 6) {
      const w = fieldPoint(ctx.training.field, a, l);
      if (Math.hypot(w.x - p.x, w.z - p.y) < pad + 3) return true;
    }
  }
  return false;
}
