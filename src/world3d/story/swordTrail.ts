/**
 * KILIÇ İZİ — egetunce'nin Gün Kılıcı savrulurken arkasında kalan ışık (aura).
 *
 *   · Kılıcın siperi ve ucu her karede kaydedilir (AnimatedHero: el kemiğinden). Son ~0,2 saniyenin kesitleri bir
 *     şerit olur: yeni kısım beyaz-altın ve parlak, eskisi lavantaya döner ve söner. Uç tarafı parlak, siper tarafı
 *     saydam; ucun biraz ötesine taşan yumuşak bir hale de var.
 *   · İki kat: düz renkli iz gündüz de seçilir, üstündeki ışık gece parlar (AnimatedHero ikisini de çizer).
 *   · Kılıç durunca kesitler üst üste biner, iz kendiliğinden kaybolur: yalnızca hızlı savuruşta görünür.
 */
import { AdditiveBlending, Color, DoubleSide, MeshBasicMaterial, type Vector3 } from "three";
import { Ribbon } from "./ribbon";

const SAMPLES = 20;
/** İzin ömrü (saniye). */
const LIFE = 0.22;
/** Hale ucun bu kadar ötesine taşar (kılıç boyunun oranı). */
const OVERSHOOT = 0.18;

const NEW = new Color("#fff7d6");
const OLD = new Color("#9f7ff0");
const C = new Color();

interface Sample {
  t: number;
  bx: number;
  by: number;
  bz: number;
  tx: number;
  ty: number;
  tz: number;
}

export class SwordTrail {
  readonly ribbon = new Ribbon(SAMPLES, 3);
  readonly material = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false, side: DoubleSide });
  readonly glow = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.7, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
  private readonly samples: Sample[] = [];

  /** Bu karenin kesiti (dünya). */
  push(t: number, base: Vector3, tip: Vector3): void {
    const last = this.samples[0];
    if (last && t - last.t < 1e-4) return;
    const s = this.samples.length >= SAMPLES ? this.samples.pop()! : ({} as Sample);
    s.t = t;
    s.bx = base.x;
    s.by = base.y;
    s.bz = base.z;
    s.tx = tip.x;
    s.ty = tip.y;
    s.tz = tip.z;
    this.samples.unshift(s);
  }

  /** Şeridi yeniden yazar; active değilse iz söner (eski kesitler ömrünü doldurur). */
  draw(now: number, active: boolean): void {
    if (!active) while (this.samples.length && now - this.samples[this.samples.length - 1].t > LIFE) this.samples.pop();
    const r = this.ribbon;
    r.begin();
    for (const s of this.samples) {
      const age = (now - s.t) / LIFE;
      if (age > 1) break;
      const a = (1 - age) ** 1.3;
      C.copy(NEW).lerp(OLD, Math.min(1, age * 1.4));
      const ox = s.tx + (s.tx - s.bx) * OVERSHOOT;
      const oy = s.ty + (s.ty - s.by) * OVERSHOOT;
      const oz = s.tz + (s.tz - s.bz) * OVERSHOOT;
      r.point(s.bx, s.by, s.bz, C.r, C.g, C.b, a * 0.12);
      r.point(s.tx, s.ty, s.tz, C.r, C.g, C.b, a);
      r.point(ox, oy, oz, C.r, C.g, C.b, 0);
    }
    r.end();
  }

  dispose(): void {
    this.ribbon.dispose();
    this.material.dispose();
    this.glow.dispose();
  }
}
