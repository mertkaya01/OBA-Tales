/**
 * KİŞİSEL ALAN — sahnedeki karakterler birbirinin içine girmez.
 *
 *   · Her kare herkes çizelgedeki yerini bildirir (kahramanlar, konuklar, takipçiler). Aynı yere düşen ya da çok yakın
 *     duranlar omuz omuza açılır: duran ikisi yarı yarıya, yürüyen durana yol verir (etrafından dolanır), gösteri
 *     yapan yerinden kıpırdamaz (ötekiler ona yer açar).
 *   · Tam üst üste düşenler (aynı iş yeri) baktıkları yöne dik açılır: yan yana aynı işe bakarlar.
 *   · Yarıçaplar karakterin dünyadaki boyuna göre: modeller CHARACTER_SIZE katı büyük çizilir (≈ 8,5 birim boy,
 *     omuzlar ≈ 2,6 birim). Geniş hareketli kliplerde (kılıç savurma, kaçış, alev dansı) daha geniş, omzunda yük
 *     taşırken biraz geniş, yatarken yatak aralığı kadar yer tutulur.
 *   · Açılma birden olmaz, yumuşakça kayar. Açılan yer yürünmez bir yere (ateş, çadır, ağaç, istif) düşüyorsa, ya da
 *     gövdenin bir yanı oraya taşıyorsa o yöne açılmaz.
 *   · Çizelgeler değişmez (herkes aynı anı görür); yalnızca görünen yer birkaç adım kayar.
 *
 * solveSpace saf fonksiyondur; testleri personalSpace.test.ts içinde.
 */
import type { Clip } from "./clips";

/** Karakterlerin modele göre büyüklüğü: characters/instanceData.ts → CHARACTER_SIZE (ağır karakter kitini buraya
 * çekmemek için kopya; eşitliğini personalSpace.test.ts denetler). */
export const SPACE_SCALE = 1.8;
/** Gövde yarıçapı (dünya birimi, modelde 0,75): iki kişi en az iki katı kadar uzakta durur, omuzları değmez. */
export const BODY_RADIUS = 0.75 * SPACE_SCALE;
/** Omzunda odun bağı, kova ya da av taşırken (yük yanlara taşar). */
export const CARRY_RADIUS = 0.95 * SPACE_SCALE;
/** Kol ve silah savrulan kliplerde tutulan yarıçap. */
export const WIDE_RADIUS = 1.45 * SPACE_SCALE;
/** Yatarken: yan yana yataklar (3,3 birim arayla) birbirini itmez. */
export const LYING_RADIUS = 0.88 * SPACE_SCALE;
/** Bir karakterin yerinden en fazla bu kadar kayar (kalabalıkta bile işinden kopmasın): üç kişilik yer. */
export const MAX_SHIFT = 3 * BODY_RADIUS;
/** Açılırken gövdenin yanlarına da bakılır (merkezden bu oranda uzak dört nokta yürünebilir olmalı). */
const CORE = 0.6;

const WIDE: ReadonlySet<string> = new Set<Clip>(["saldiri1", "saldiri2", "kacis", "zafer", "yetenek", "koruma", "alev-dansi", "balta", "cabuk-atis"]);
const CARRY: ReadonlySet<string> = new Set<Clip>(["tasi"]);

/** Klibin tuttuğu yarıçap. */
export function clipRadius(clip: Clip | (string & {})): number {
  if (clip === "uyu") return LYING_RADIUS;
  if (CARRY.has(clip)) return CARRY_RADIUS;
  return WIDE.has(clip) ? WIDE_RADIUS : BODY_RADIUS;
}

/** dur: yerinde iş yapan; yuru: yolda; sabit: gösteri ya da sahne (hiç kaymaz). */
export type SpaceMode = "dur" | "yuru" | "sabit";

export interface SpaceBody {
  x: number;
  z: number;
  /** Baktığı yön (ileri = sin yaw, cos yaw). */
  yaw: number;
  radius: number;
  mode: SpaceMode;
  /** Üst üste düşenlerin hangi yana açılacağı (kimlikten, sabit). */
  key: number;
}

/** Kayma payı: duran 1, yürüyen 6 (yürüyen yolun hemen hepsini kendisi açar), sabit 0. */
const SHARE: Readonly<Record<SpaceMode, number>> = { dur: 1, yuru: 6, sabit: 0 };
const ITERATIONS = 6;
/** Tam üst üste düşenlerde yana açılma yönünün ağırlığı (yakınlarda yön sürekli değişsin, birden dönmesin). */
const SIDE_BIAS = 0.06;
/** Açılma yönü kapalıysa denenen dönüşler: önce kendisi, sonra 45°, 90°, 135° iki yana, en son geri. */
const TURNS: readonly (readonly [number, number])[] = [0, 45, -45, 90, -90, 135, -135, 180].map((deg) => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)] as const);

/**
 * Herkesin kayması (out[i] = {dx, dz}). free verilirse yürünemez yere kaydırılmaz.
 * Izgara ile yalnızca komşulara bakılır: kalabalıkta da kare başına ucuz kalır.
 */
export function solveSpace(bodies: readonly SpaceBody[], out: { dx: number; dz: number }[], free?: (x: number, z: number) => boolean): void {
  const n = bodies.length;
  while (out.length < n) out.push({ dx: 0, dz: 0 });
  for (let i = 0; i < n; i++) {
    out[i].dx = 0;
    out[i].dz = 0;
  }
  if (n < 2) return;
  // free yoksa her yer açık sayılır ama hiç denetlenmez (check yanlış kalır).
  const open = (x: number, z: number) => free !== undefined && free(x, z);
  const fits = (x: number, z: number, core: number) => open(x, z) && open(x + core, z) && open(x - core, z) && open(x, z + core) && open(x, z - core);
  const cell = WIDE_RADIUS * 2;
  const px = new Float64Array(n);
  const pz = new Float64Array(n);
  const ax = new Float64Array(n);
  const az = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    px[i] = bodies[i].x;
    pz[i] = bodies[i].z;
  }
  const grid = new Map<number, number[]>();
  const cellKey = (cx: number, cz: number) => cx * 73856093 + cz * 19349663;
  for (let it = 0; it < ITERATIONS; it++) {
    grid.clear();
    for (let i = 0; i < n; i++) {
      const k = cellKey(Math.floor(px[i] / cell), Math.floor(pz[i] / cell));
      const list = grid.get(k);
      if (list) list.push(i);
      else grid.set(k, [i]);
      ax[i] = 0;
      az[i] = 0;
    }
    let moved = false;
    for (let i = 0; i < n; i++) {
      const a = bodies[i];
      const cx = Math.floor(px[i] / cell);
      const cz = Math.floor(pz[i] / cell);
      for (let ox = -1; ox <= 1; ox++) {
        for (let oz = -1; oz <= 1; oz++) {
          const list = grid.get(cellKey(cx + ox, cz + oz));
          if (!list) continue;
          for (const j of list) {
            if (j <= i) continue;
            const b = bodies[j];
            const sa = SHARE[a.mode];
            const sb = SHARE[b.mode];
            if (sa + sb === 0) continue;
            const min = a.radius + b.radius;
            let dx = px[j] - px[i];
            let dz = pz[j] - pz[i];
            if (dx * dx + dz * dz >= min * min) continue;
            // Yön: aradaki çizgi; üst üste düşünce (ya da çok yakınken) baktığı yöne dik, kimliğe göre sağa ya da sola.
            const first = a.key <= b.key ? a : b;
            const sign = first === a ? 1 : -1;
            dx += Math.cos(first.yaw) * SIDE_BIAS * sign;
            dz += -Math.sin(first.yaw) * SIDE_BIAS * sign;
            const len = Math.hypot(dx, dz) || 1;
            const overlap = min - Math.hypot(px[j] - px[i], pz[j] - pz[i]);
            const nx = dx / len;
            const nz = dz / len;
            const wa = sa / (sa + sb);
            const wb = sb / (sa + sb);
            ax[i] -= nx * overlap * wa;
            az[i] -= nz * overlap * wa;
            ax[j] += nx * overlap * wb;
            az[j] += nz * overlap * wb;
            moved = true;
          }
        }
      }
    }
    if (!moved) break;
    for (let i = 0; i < n; i++) {
      if (ax[i] === 0 && az[i] === 0) continue;
      // Yürünemez yere kaymaz (çalı, ateş, çadır, istif): o yön kapalıysa yana dönerek açık bir yön arar. Gövdesi
      // asıl yerinde sığıyorsa kaydığı yerde de sığmalı (yanları eşyaya girmez); asıl yeri zaten yürünemez bir yerse
      // (ör. ocağın dibinde iş yapıyorsa) bakılmaz.
      // Dar yerde (kazanın, ateşin dibi) gövdenin sığdığı yön yoksa merkezi açık olan yöne kayar.
      const core = bodies[i].radius * CORE;
      const check = open(bodies[i].x, bodies[i].z);
      for (let pass = fits(bodies[i].x, bodies[i].z, core) ? 0 : 1; pass < 2; pass++) {
        let moved = false;
        for (const [cos, sin] of TURNS) {
          let tx = px[i] + ax[i] * cos - az[i] * sin;
          let tz = pz[i] + ax[i] * sin + az[i] * cos;
          // En fazla MAX_SHIFT kadar kayar.
          const sx = tx - bodies[i].x;
          const sz = tz - bodies[i].z;
          const shift = Math.hypot(sx, sz);
          if (shift > MAX_SHIFT) {
            tx = bodies[i].x + (sx / shift) * MAX_SHIFT;
            tz = bodies[i].z + (sz / shift) * MAX_SHIFT;
          }
          if (check && !(pass === 0 ? fits(tx, tz, core) : open(tx, tz))) continue;
          px[i] = tx;
          pz[i] = tz;
          moved = true;
          break;
        }
        if (moved) break;
      }
    }
  }
  for (let i = 0; i < n; i++) {
    out[i].dx = px[i] - bodies[i].x;
    out[i].dz = pz[i] - bodies[i].z;
  }
}

/** Kaymanın yumuşaklığı (1/sn): duran yeni yerine yarım saniyede büyük ölçüde varır, yürüyen iki katı çabuk. */
const EASE = 5;
/** Bu kadar süre bildirilmeyen (çadırına giren, sahneden çıkan) unutulur. */
const FORGET = 1;

interface Entry extends SpaceBody {
  seen: number;
  ox: number;
  oz: number;
}

/**
 * Sahnenin kişisel alanı: kahramanlar ve kalabalık her kare yerini bildirir (place), kayması alınmış yerini geri
 * alır. Çözüm karede bir kez, bir önceki karenin bildirimleriyle yapılır (bir kare gecikme görünmez).
 */
export class PersonalSpace {
  private readonly entries = new Map<string, Entry>();
  private readonly list: Entry[] = [];
  private readonly shifts: { dx: number; dz: number }[] = [];
  private solvedAt = Number.NaN;
  /** Yürünebilir mi (dünya kurulunca verilir); yoksa her yere kayabilir. */
  readonly free?: (x: number, z: number) => boolean;

  constructor(free?: (x: number, z: number) => boolean) {
    this.free = free;
  }

  /** Bu karede burada (x, z) olmak istiyor; kayması eklenmiş yer out'a yazılır. */
  place(id: string, t: number, body: Omit<SpaceBody, "key">, out: { x: number; z: number }): void {
    if (t !== this.solvedAt) this.solve(t);
    let e = this.entries.get(id);
    if (!e) {
      e = { ...body, key: keyOf(id), seen: t, ox: 0, oz: 0 };
      this.entries.set(id, e);
    } else Object.assign(e, body);
    e.seen = t;
    out.x = body.x + e.ox;
    out.z = body.z + e.oz;
  }

  /** Artık sahnede değil (çadırında, gizli): yer tutmaz. */
  leave(id: string): void {
    this.entries.delete(id);
  }

  private solve(t: number): void {
    const dt = Number.isNaN(this.solvedAt) ? 1 : Math.min(0.1, Math.max(0, t - this.solvedAt));
    this.solvedAt = t;
    const list = this.list;
    list.length = 0;
    for (const [id, e] of this.entries) {
      if (t - e.seen > FORGET || t < e.seen) this.entries.delete(id);
      else list.push(e);
    }
    solveSpace(list, this.shifts, this.free);
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      // Yürüyen daha çabuk yol açar (duranın içinden geçmesin).
      const k = Math.min(1, dt * (e.mode === "yuru" ? EASE * 2 : EASE));
      e.ox += (this.shifts[i].dx - e.ox) * k;
      e.oz += (this.shifts[i].dz - e.oz) * k;
    }
  }
}

function keyOf(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}
