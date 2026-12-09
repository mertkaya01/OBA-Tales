/**
 * TALİM MEYDANI — Konuk obasının yanında kahramanların yeteneklerini denediği alan (yeri: kutadaSites.ts → training).
 *
 *   · Her kahramanın bir şeridi var: durduğu yer ve önündeki hedefler. Şeritler yan yana (kuzeyden güneye mhellingtr,
 *     egetunce, Alev Hatun); hedefler obadan uzağa bakar, kamera onları yandan görür.
 *       egetunce   : yakın kukla (kılıç), uzak kukla (Gün Kılıcı'nın yolu), arkada kukla (Uyumayan Gözler), buz taşı
 *                    (Lavanta Kalkanı'na buz fırlatır)
 *       mhellingtr : okçuluk hedefi, iki yanda kukla (Takımyıldız Atışı)
 *       Alev Hatun     : uzak kukla (ateş küresi, korlar)
 *   · Kuklalar vuruşta sallanır, ateşte yanar (sonra kararır), oklar hedefte bir süre kalır, buz değince kırağı tutar.
 *     Hepsi gösterinin anlarından hesaplanır (dummyState): kare atlansa, stüdyoda geri sarılsa da aynı görüntü.
 *
 * Saf veri ve fonksiyonlardır; testleri training.test.ts içinde.
 */
import type { ArrivalHeroId } from "../../content/story";

export type PropKind = "kukla" | "hedef" | "buz-tasi";

/** Şeritteki yer: durulan yerden öne (ahead) ve sola (left), dünya birimi. */
export interface LanePoint {
  ahead: number;
  left: number;
}

export interface LaneProp extends LanePoint {
  kind: PropKind;
}

/** Şeritlerin yan yana aralığı (dünya birimi) ve kahramanın şeridi (sola, kuzeye doğru +). */
export const LANE_GAP = 13;
export const LANE_SIDE: Readonly<Record<ArrivalHeroId, number>> = { mhellingtr: 1, egetunce: 0, bintas: -1 };

/** egetunce'nin şeridi. */
export const EGETUNCE_LANE = {
  near: { ahead: 5.5, left: 0 },
  far: { ahead: 13, left: 0 },
  /** Arkada, solda: Uyumayan Gözler'in döndüğü kukla. */
  back: { ahead: -4.5, left: 3.6 },
  totem: { ahead: 20, left: 0 },
} as const;
/** mhellingtr'nin şeridi. */
export const MHELLINGTR_LANE = {
  target: { ahead: 24, left: 0 },
  leftDummy: { ahead: 21, left: 7 },
  rightDummy: { ahead: 21, left: -7 },
} as const;
/** Alev Hatun'un şeridi. */
export const BINTAS_LANE = { dummy: { ahead: 16, left: 0 } } as const;

export const LANE_PROPS: Readonly<Record<ArrivalHeroId, readonly LaneProp[]>> = {
  egetunce: [
    { kind: "kukla", ...EGETUNCE_LANE.near },
    { kind: "kukla", ...EGETUNCE_LANE.far },
    { kind: "kukla", ...EGETUNCE_LANE.back },
    { kind: "buz-tasi", ...EGETUNCE_LANE.totem },
  ],
  mhellingtr: [
    { kind: "hedef", ...MHELLINGTR_LANE.target },
    { kind: "kukla", ...MHELLINGTR_LANE.leftDummy },
    { kind: "kukla", ...MHELLINGTR_LANE.rightDummy },
  ],
  bintas: [{ kind: "kukla", ...BINTAS_LANE.dummy }],
};

/** Alanın şerit çerçevesindeki sınırı (egetunce'nin durduğu yere göre): arkası, önü ve iki yanı. */
export const FIELD = { back: -9, front: 28, side: LANE_GAP + 9 } as const;

/** Bir şeridin yeri: alanın durulan noktası (egetunce) ve şeritlerin baktığı yön. */
export interface Field {
  origin: { x: number; z: number };
  yaw: number;
}

/** Şerit çerçevesinden dünyaya (x, z): yaw yönünde öne, solunda yana. */
export function fieldPoint(field: Field, ahead: number, left: number): { x: number; z: number } {
  const fx = Math.sin(field.yaw);
  const fz = Math.cos(field.yaw);
  // Modelin solu yerelde +x: yaw kadar dönünce (cos, −sin).
  const lx = Math.cos(field.yaw);
  const lz = -Math.sin(field.yaw);
  return { x: field.origin.x + fx * ahead + lx * left, z: field.origin.z + fz * ahead + lz * left };
}

/** Kahramanın şeridinde bir nokta (şeridin durulan yerine göre). */
export const lanePoint = (field: Field, hero: ArrivalHeroId, p: LanePoint) => fieldPoint(field, p.ahead, p.left + LANE_SIDE[hero] * LANE_GAP);

// ── Kuklaların tepkisi ─────────────────────────────────────────────

export type ImpactKind = "vurus" | "yanma" | "ok" | "buz";

/** Dünyadaki bir isabet: an (dünya saati), yer, güç, türü; yanmada süresi. */
export interface WorldImpact {
  at: number;
  x: number;
  z: number;
  power: number;
  kind: ImpactKind;
  dur: number;
  /** Vuruşun geldiği yer (kukla ondan uzağa sallanır). */
  fromX: number;
  fromZ: number;
}

export interface DummyState {
  /** Sallanma açısı (radyan) ve devrilme yönü (dünyada, birim). */
  wobble: number;
  dirX: number;
  dirZ: number;
  /** Alev (0–1), yanmış kararma (0–1), kırağı (0–1). */
  fire: number;
  char: number;
  frost: number;
  /** Saplanmış oklar: saplandığı an ve kuklanın gövdesindeki yeri (karıştırıcıdan). */
  arrows: { at: number; seed: number }[];
}

/** İsabet kuklanın bu kadar yakınındaysa ona değmiş sayılır (dünya birimi). */
export const HIT_RADIUS = 3.2;
/** Saplanan oklar bu kadar kalır (saniye). */
export const ARROW_STAY = 9;
/** Yanan kukla bu sürede eski rengine döner. */
const CHAR_FADE = 7;

export const emptyState = (): DummyState => ({ wobble: 0, dirX: 0, dirZ: 1, fire: 0, char: 0, frost: 0, arrows: [] });

/** Kuklanın şimdiki hâli (now: dünya saati): yakınına düşen isabetlerden. */
export function dummyState(at: { x: number; z: number }, impacts: readonly WorldImpact[], now: number, out: DummyState = emptyState()): DummyState {
  out.wobble = 0;
  out.fire = 0;
  out.char = 0;
  out.frost = 0;
  out.arrows.length = 0;
  let strongest = 0;
  for (const h of impacts) {
    const d = now - h.at;
    if (d < 0) continue;
    if (Math.hypot(h.x - at.x, h.z - at.z) > HIT_RADIUS) continue;
    if (h.kind === "ok" && d < ARROW_STAY) out.arrows.push({ at: h.at, seed: Math.round(h.at * 1000) % 997 });
    if (h.kind === "yanma") {
      if (d < h.dur) out.fire = Math.max(out.fire, Math.min(1, d / 0.15) * Math.min(1, (h.dur - d) / 0.4));
      out.char = Math.max(out.char, Math.min(1, d / Math.max(0.3, h.dur)) * (d < h.dur ? 1 : Math.max(0, 1 - (d - h.dur) / CHAR_FADE)));
    }
    if (h.kind === "buz" && d < 3) out.frost = Math.max(out.frost, Math.min(1, d / 0.1) * (1 - d / 3));
    // Sallanma: söndükçe azalan salınım; en güçlü son vuruşun yönünde.
    if (d < 2.6) {
      const swing = h.power * 0.32 * Math.exp(-d * 3.2) * Math.sin(d * 13 + 0.6);
      out.wobble += swing;
      const weight = h.power * Math.exp(-d * 3.2);
      if (weight > strongest) {
        strongest = weight;
        const len = Math.hypot(at.x - h.fromX, at.z - h.fromZ) || 1;
        out.dirX = (at.x - h.fromX) / len;
        out.dirZ = (at.z - h.fromZ) / len;
      }
    }
  }
  out.wobble = Math.max(-0.6, Math.min(0.6, out.wobble));
  return out;
}
