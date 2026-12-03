/**
 * OKÇUNUN YAYI — yay ne zaman elde, ne zaman sırtta; elde ok ve gerilen kiriş.
 *
 *   · Yay yalnızca okçuluk kliplerinde (nişan, sinsi yürüyüş, pusu, dövüş) eldedir; yürürken, çalışırken, otururken
 *     sırtında çapraz asılı durur (kılıç gibi elde sallanmaz).
 *   · Nişan kliplerinin evreleri kahraman_iskelet.py ile aynı: sadaktan ok alınır (grab), yaya yerleştirilir (nock),
 *     bırakılır (release). Ok alındığı andan bırakılana kadar çeken elde görünür; yerleştirildikten sonra kiriş iki
 *     uçtan çeken ele V çizerek gerilir (yayın düz kirişi o arada gizlenir).
 *   · Ok ve kiriş kopya başına tek çizimde (BowFx): okçu kahraman da avcı yoldaşlar da aynı nesneye yazar.
 */
import {
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export interface BowPhase {
  /** Sadaktan okun alındığı, yaya yerleştirildiği ve bırakıldığı an (klibin başından, saniye). */
  grab: number;
  nock: number;
  release: number;
}

/** Ok çeken eldeyken (kahraman_iskelet.py'deki anahtar kareler). Hazır, sinsi ve pusuda ok baştan yayda. */
export const BOW_PHASES: Readonly<Record<string, BowPhase>> = {
  yay: { grab: 0.32, nock: 0.62, release: 1.85 },
  "diz-nisan": { grab: 0.4, nock: 0.8, release: 2.6 },
  "gok-nisan": { grab: 0.28, nock: 0.55, release: 1.95 },
  "cabuk-atis": { grab: 0.18, nock: 0.32, release: 0.66 },
  saldiri1: { grab: 0, nock: 0, release: 0.43 },
  saldiri2: { grab: 0, nock: 0, release: 1.31 },
  yetenek: { grab: 0.35, nock: 0.65, release: 1.77 },
  hazir: { grab: 0, nock: 0, release: Number.POSITIVE_INFINITY },
  sinsi: { grab: 0, nock: 0, release: Number.POSITIVE_INFINITY },
  pusu: { grab: 0, nock: 0, release: Number.POSITIVE_INFINITY },
};

/** Yayın elde olduğu klipler; öbürlerinde yay sırtta. */
export const BOW_IN_HAND: ReadonlySet<string> = new Set([...Object.keys(BOW_PHASES), "zafer", "koruma", "kacis"]);

/** Klibin o anında elde ok var mı, kiriş gergin mi? length: döngülü klibin boyu (tek seferlikte null). */
export function bowPhase(clip: string, time: number, length: number | null): { arrow: boolean; drawn: boolean } {
  const phase = BOW_PHASES[clip];
  if (!phase) return NONE;
  const t = length && length > 0 ? ((time % length) + length) % length : time;
  if (t >= phase.release) return NONE;
  return t >= phase.nock ? DRAWN : t >= phase.grab ? HELD : NONE;
}
const NONE = { arrow: false, drawn: false } as const;
const HELD = { arrow: true, drawn: false } as const;
const DRAWN = { arrow: true, drawn: true } as const;

/** Yayın kirişi (ve efsanevi yayın ışık kirişi): çekilince gizlenir. */
export const isBowString = (id: string) => id.includes("yay-kirisi") || id.includes("yay-isigi");

/**
 * Sırttaki yay: elde (duruş pozu) dik duran yayı sırta, sol omuzdan sağ kalçaya çapraz taşıyan dönüşüm (model uzayı).
 * grip: yayın duruş pozundaki ortası; at: sırtta durduğu yer (kişiye özel gövdelerde başka).
 */
export function backBowMatrix(grip: Vector3, at: Vector3 = BACK_BOW_AT): Matrix4 {
  const tilt = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -0.45);
  return new Matrix4().compose(at, tilt, new Vector3(1, 1, 1)).multiply(new Matrix4().makeTranslation(-grip.x, -grip.y, -grip.z));
}
/** Sırtta yayın ortası (sadağın arkasında). */
const BACK_BOW_AT = new Vector3(0.02, 2.4, -0.9);

/** Okun boyu ve kirişin kalınlığı (model birimi). */
export const ARROW_LENGTH = 1.55;
const STRING_WIDTH = 0.035;

function arrowGeometry(): BufferGeometry {
  // +z boyunca: gez (0) → uç (ARROW_LENGTH); tüyler gezin önünde.
  const shaft = new BoxGeometry(0.045, 0.045, ARROW_LENGTH).translate(0, 0, ARROW_LENGTH / 2);
  const head = new ConeGeometry(0.07, 0.2, 4).rotateX(Math.PI / 2).translate(0, 0, ARROW_LENGTH + 0.08);
  const fletchA = new BoxGeometry(0.16, 0.012, 0.26).translate(0, 0, 0.2);
  const fletchB = new BoxGeometry(0.012, 0.16, 0.26).translate(0, 0, 0.2);
  const parts = [shaft, head, fletchA, fletchB].map((g) => g.toNonIndexed());
  const colors = ["#c8b58c", "#a7b0ba", "#e9e2d0", "#e9e2d0"];
  parts.forEach((g, i) => {
    const c = colorOf(colors[i]);
    const n = g.getAttribute("position").count;
    g.setAttribute("color", new Float32BufferAttribute(Array.from({ length: n * 3 }, (_, k) => c[k % 3]), 3));
  });
  return mergeGeometries(parts)!;
}

function colorOf(hex: string): [number, number, number] {
  const v = Number.parseInt(hex.slice(1), 16);
  // Doğrusal renk uzayı (Lambert köşe rengi).
  const lin = (c: number) => Math.pow(c / 255, 2.2);
  return [lin((v >> 16) & 255), lin((v >> 8) & 255), lin(v & 255)];
}

/** Elde ok ve gerilen kirişler: dünya uzayında kopyalar (her karede baştan yazılır). */
export class BowFx {
  readonly group = new Group();
  private readonly arrows: InstancedMesh;
  private readonly strings: InstancedMesh;
  private arrowCount = 0;
  private stringCount = 0;
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly s = new Vector3();
  private readonly d = new Vector3();
  private readonly z = new Vector3(0, 0, 1);

  constructor(capacity: number) {
    this.arrows = new InstancedMesh(arrowGeometry(), new MeshLambertMaterial({ vertexColors: true, flatShading: true }), capacity);
    this.strings = new InstancedMesh(new BoxGeometry(1, 1, 1).translate(0, 0, 0.5), new MeshBasicMaterial({ color: "#efe8d6" }), capacity * 2);
    for (const mesh of [this.arrows, this.strings]) {
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.raycast = () => {};
      this.group.add(mesh);
    }
    this.arrows.castShadow = true;
  }

  begin(): void {
    this.arrowCount = 0;
    this.stringCount = 0;
  }

  /** Gezi `nock`ta, yönü `dir` olan ok; scale: okçunun ölçeği. */
  arrow(nock: Vector3, dir: Vector3, scale: number): void {
    if (this.arrowCount >= this.arrows.instanceMatrix.count) return;
    this.q.setFromUnitVectors(this.z, this.d.copy(dir).normalize());
    this.m.compose(nock, this.q, this.s.setScalar(scale));
    this.arrows.setMatrixAt(this.arrowCount++, this.m);
  }

  /** a'dan b'ye kiriş parçası. */
  string(a: Vector3, b: Vector3, scale: number): void {
    if (this.stringCount >= this.strings.instanceMatrix.count) return;
    this.d.subVectors(b, a);
    const length = this.d.length();
    if (length < 1e-4) return;
    this.q.setFromUnitVectors(this.z, this.d.divideScalar(length));
    this.m.compose(a, this.q, this.s.set(STRING_WIDTH * scale, STRING_WIDTH * scale, length));
    this.strings.setMatrixAt(this.stringCount++, this.m);
  }

  end(): void {
    for (const [mesh, count] of [
      [this.arrows, this.arrowCount],
      [this.strings, this.stringCount],
    ] as const) {
      mesh.count = count;
      if (count > 0) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const mesh of [this.arrows, this.strings]) {
      mesh.geometry.dispose();
      (mesh.material as MeshBasicMaterial).dispose();
    }
  }
}

/**
 * Yay ve çeken elin noktaları (bir kemiğin duruş uzayında ya da modelin duruş pozunda): kirişin iki ucu, yayın ortası
 * (okun yaslandığı yer), çeken elin parmakları ve parmakların yönü.
 */
export interface BowPoints {
  top: Vector3;
  bottom: Vector3;
  grip: Vector3;
  nock: Vector3;
  finger: Vector3;
}

/** Kirişin köşelerinden iki uç: modelin duruş pozunda en üstteki ve en alttaki (model uzayına çeviren matrisle). */
export function stringEnds(positions: ArrayLike<number>, toModel: Matrix4): { top: Vector3; bottom: Vector3 } | null {
  const v = new Vector3();
  let top: Vector3 | null = null;
  let bottom: Vector3 | null = null;
  let hi = -Infinity;
  let lo = Infinity;
  for (let i = 0; i + 2 < positions.length; i += 3) {
    v.set(positions[i], positions[i + 1], positions[i + 2]).applyMatrix4(toModel);
    if (v.y > hi) {
      hi = v.y;
      top = new Vector3(positions[i], positions[i + 1], positions[i + 2]);
    }
    if (v.y < lo) {
      lo = v.y;
      bottom = new Vector3(positions[i], positions[i + 1], positions[i + 2]);
    }
  }
  return top && bottom ? { top, bottom } : null;
}

/** Çeken elin parmak ucu: el kemiğinin başından, kemik boyunca (duruşta aşağı) bu kadar. */
export const FINGER_REACH = 0.26;
/** Yayın kavrandığı yer: yay elinin başından, kemik boyunca. */
export const GRIP_REACH = 0.16;
