/**
 * IŞIK ŞERİDİ — her karede yeniden yazılan ince şerit: ok ve yıldız izleri, güneş yolu, kılıç izi.
 *
 * Her örnek (sample) şeridin bir kesitidir; kesit `lanes` köşeden oluşur (2: iki kenar, 3: kenar-orta-kenar). Her köşenin
 * kendi rengi ve saydamlığı var (köşe renginde 4. bileşen): kenarlar söner, orta parlar; iz kuyruğa doğru incelir.
 * Önceden ayrılmış tamponlar kullanılır, karede bellek ayrılmaz.
 */
import { BufferAttribute, BufferGeometry, DynamicDrawUsage } from "three";

export class Ribbon {
  readonly geometry = new BufferGeometry();
  readonly max: number;
  readonly lanes: number;
  private readonly position: BufferAttribute;
  private readonly color: BufferAttribute;
  private samples = 0;
  private vertex = 0;

  constructor(max: number, lanes = 2) {
    this.max = max;
    this.lanes = lanes;
    this.position = new BufferAttribute(new Float32Array(max * lanes * 3), 3).setUsage(DynamicDrawUsage);
    this.color = new BufferAttribute(new Float32Array(max * lanes * 4), 4).setUsage(DynamicDrawUsage);
    const index: number[] = [];
    for (let s = 0; s < max - 1; s++) {
      for (let l = 0; l < lanes - 1; l++) {
        const a = s * lanes + l;
        const b = a + 1;
        const c = a + lanes;
        const d = c + 1;
        index.push(a, c, b, b, c, d);
      }
    }
    this.geometry.setAttribute("position", this.position);
    this.geometry.setAttribute("color", this.color);
    this.geometry.setIndex(index);
    this.geometry.setDrawRange(0, 0);
  }

  begin(): void {
    this.samples = 0;
    this.vertex = 0;
  }

  /** Kesitin sıradaki köşesi. Bir kesit `lanes` köşe yazınca biter. */
  point(x: number, y: number, z: number, r: number, g: number, b: number, a: number): void {
    if (this.samples >= this.max) return;
    const i = this.samples * this.lanes + this.vertex;
    this.position.setXYZ(i, x, y, z);
    this.color.setXYZW(i, r, g, b, a);
    if (++this.vertex === this.lanes) {
      this.vertex = 0;
      this.samples++;
    }
  }

  get count(): number {
    return this.samples;
  }

  end(): void {
    this.position.needsUpdate = true;
    this.color.needsUpdate = true;
    this.geometry.setDrawRange(0, Math.max(0, this.samples - 1) * (this.lanes - 1) * 6);
    if (this.samples > 1) this.geometry.computeBoundingSphere();
  }

  dispose(): void {
    this.geometry.dispose();
  }
}
