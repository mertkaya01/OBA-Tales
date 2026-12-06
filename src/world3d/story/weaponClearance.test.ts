import { AnimationMixer, Triangle, Vector3, type SkinnedMesh } from "three";
import { describe, expect, it } from "vitest";
import { ARRIVAL_ORDER } from "../../content/story";
import { BOW_IN_HAND } from "./bowDraw";
import { KEY_OFFSET, WEAPON_PARTS } from "./heroModel";
import { stowed, type Hand } from "./weaponStow";
import { BODY_SPECS, YOLDAS_BODIES } from "./yoldasModel";

const { readFileSync } = (await import(/* @vite-ignore */ `node:${"fs"}`)) as { readFileSync: (path: string, encoding?: string) => Uint8Array | string };

/*
 * Eldeki eşya gövdeye girmez: pişmiş her modelde, oyunda elde göründüğü her klipte eşyanın köşeleri gövdenin içine
 * en çok SINIR kadar girer. Ölçü Blender'daki silah açıklığıyla aynıdır (scripts/blender/kahraman_iskelet.py):
 *   · Eşya: elde tutulan parçalar (kılıç, asa, yay, kalkan, lavanta, ateş küresi); yanı, bağlı olduğu el.
 *   · Gövde: eşyalar ve eşyayı tutan kolun kendisi (üst kol, ön kol, el) dışındaki bütün parçalar.
 *   · Köşe içeride: en yakın yüzün (eşit uzaklıktaki bütün yüzlerin) arkasında ve altı eksen ışınından en az dördü
 *     ilk önce bir yüzün arkasına çarpıyor. Derinlik, en yakın yüze uzaklık.
 * Silah alet tutulan kliplerde (CLEAR_SKIP) gizlenir; okçunun yayı yalnızca BOW_IN_HAND kliplerinde eldedir; bırakılan
 * eşya (weaponStow.ts) ölçülmez. Öbür eldeki eşya her klipte ölçülür. Okçu olmayan model okçuluk kliplerini oynamaz.
 */

/** Blender'la aynı listeler (aşağıdaki test kahraman_iskelet.py'deki karşılıklarıyla karşılaştırır). */
const CLEAR_SKIP = new Set(["balta", "kopuz", "cekic", "kazan"]);
/** Yalnızca okçuların oynadığı av ve okçuluk klipleri (yoldasJobs.ts → Okyeli'nin işleri, kişiye özel okçular,
 *  daySchedule.ts → mhellingtr'nin avı). Kılıçlı, asalı ve ateşli modellerde pişer ama hiç oynamaz. */
const ARCHERY_ONLY = new Set(["yay", "diz-nisan", "gok-nisan", "cabuk-atis", "pusu"]);
const NEVER_STOW = new Set(["bosta", "yuru", "kos", "hazir", "sinsi", "kacis", "zafer", "saldiri1", "saldiri2", "yetenek", "koruma", "isinma", "nobet"]);
/** Blender bırakma sınırı 0,12; kareler arası ara pozlar için pay. Bırakılamayan (dövüş, yürüyüş) kliplerde biraz daha. */
const LIMIT = 0.15;
const LIMIT_NEVER_STOW = 0.17;
const FRAMES = 12;
const RAY_REACH = 4.0;
const RAY_BACK = 4;

const PREFIXES = ["okyeli-", "kalkaneri-", "ocakcan-", "bintas-", "mhellingtr-", "egetunce-", "buyucu-", "utkumataraci-"];
const HELD_KEYS = ["kilic", "lavanta", "yay", "kalkan", "asa", "alev-kuresi", "kure-cekirdegi", "kor-parcalari", "fener", "kopuz", "parcacik"];
const CAPE_KEYS = ["uzun-pelerin", "pelerin", "takimyildiz"];
const ARM_CHAIN = ["upper_arm", "forearm", "hand"];

/** Parça elde tutulan sınıfından mı (part_class → "held"; kemerdeki fener gibi elle başka yere bağlananlar elde değil). */
function heldName(name: string): boolean {
  const prefix = PREFIXES.find((p) => name.startsWith(p));
  const n = prefix ? name.slice(prefix.length) : name;
  if (n.includes("uzak-") || CAPE_KEYS.some((k) => n.includes(k))) return false;
  return HELD_KEYS.some((k) => n.includes(k));
}

interface Part {
  mesh: SkinnedMesh;
  /** Elde tutulan parçanın eli; gövde parçasında null. */
  hand: Hand | null;
  /** Köşenin en ağır kemiği. */
  top: Int32Array;
}

interface Body {
  /** Gövde üçgenleri (dünya uzayında, her karede yeniden). */
  tri: Float32Array;
  /** Üçgen o elin kolunda mı (bit 0: L, bit 1: R): o elin eşyası için ölçülmez. */
  arm: Uint8Array;
  normal: Float32Array;
}

const sideBit = (s: Hand) => (s === "L" ? 1 : 2);

async function load(file: string) {
  const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
  const bytes = readFileSync(`public/models/${file}.glb`) as Uint8Array;
  return new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, "");
}

function dominant(mesh: SkinnedMesh): Int32Array {
  const index = mesh.geometry.getAttribute("skinIndex");
  const weight = mesh.geometry.getAttribute("skinWeight");
  const count = mesh.geometry.getAttribute("position").count;
  const top = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    let most = -1;
    for (let c = 0; c < 4; c++) {
      if (weight.getComponent(i, c) > most) {
        most = weight.getComponent(i, c);
        top[i] = index.getComponent(i, c);
      }
    }
  }
  return top;
}

function triangles(mesh: SkinnedMesh): number[] {
  const index = mesh.geometry.index;
  const count = mesh.geometry.getAttribute("position").count;
  return index ? Array.from(index.array as ArrayLike<number>) : Array.from({ length: count }, (_, i) => i);
}

/** Eksene paralel doğrunun (x, y, z: 0, 1, 2) ızgarası: üçgenler öbür iki eksendeki kutularına göre gözlere düşer. */
class LineGrid {
  private cells = new Map<number, number[]>();
  private readonly u: number;
  private readonly v: number;
  private readonly axis: number;
  private readonly body: Body;
  private readonly size: number;
  constructor(axis: number, body: Body, size = 0.1) {
    this.axis = axis;
    this.body = body;
    this.size = size;
    this.u = (axis + 1) % 3;
    this.v = (axis + 2) % 3;
    const t = body.tri;
    for (let k = 0; k < t.length / 9; k++) {
      const o = k * 9;
      const u0 = Math.floor(Math.min(t[o + this.u], t[o + 3 + this.u], t[o + 6 + this.u]) / size);
      const u1 = Math.floor(Math.max(t[o + this.u], t[o + 3 + this.u], t[o + 6 + this.u]) / size);
      const v0 = Math.floor(Math.min(t[o + this.v], t[o + 3 + this.v], t[o + 6 + this.v]) / size);
      const v1 = Math.floor(Math.max(t[o + this.v], t[o + 3 + this.v], t[o + 6 + this.v]) / size);
      for (let a = u0; a <= u1; a++)
        for (let b = v0; b <= v1; b++) {
          const key = a * 100_003 + b;
          let list = this.cells.get(key);
          if (!list) this.cells.set(key, (list = []));
          list.push(k);
        }
    }
  }

  /** Noktadan eksen boyunca iki yöne ilk çarpılan yüzlerin kaçının arkası (ışın yüzün arkasından çarpıyor). */
  backHits(p: Vector3, skip: number): number {
    const P = [p.x, p.y, p.z];
    const key = Math.floor(P[this.u] / this.size) * 100_003 + Math.floor(P[this.v] / this.size);
    const list = this.cells.get(key);
    if (!list) return 0;
    let plus = Infinity;
    let minus = -Infinity;
    let plusBack = false;
    let minusBack = false;
    const { tri: t, normal: n, arm } = this.body;
    const { u, v, axis } = this;
    for (const k of list) {
      if (arm[k] & skip) continue;
      const o = k * 9;
      // Doğrunun (u, v) düzlemindeki noktası üçgenin izdüşümünün içinde mi (ağırlık merkezi koordinatları).
      const ax = t[o + u] - P[u];
      const ay = t[o + v] - P[v];
      const bx = t[o + 3 + u] - P[u];
      const by = t[o + 3 + v] - P[v];
      const cx = t[o + 6 + u] - P[u];
      const cy = t[o + 6 + v] - P[v];
      const w0 = bx * cy - by * cx;
      const w1 = cx * ay - cy * ax;
      const w2 = ax * by - ay * bx;
      const sum = w0 + w1 + w2;
      if (sum === 0) continue;
      if (!((w0 >= 0 && w1 >= 0 && w2 >= 0) || (w0 <= 0 && w1 <= 0 && w2 <= 0))) continue;
      const hit = (w0 * t[o + axis] + w1 * t[o + 3 + axis] + w2 * t[o + 6 + axis]) / sum - P[axis];
      if (Math.abs(hit) > RAY_REACH) continue;
      const facing = n[k * 3 + axis];
      if (hit > 0 && hit < plus) {
        plus = hit;
        plusBack = facing > 0;
      } else if (hit < 0 && hit > minus) {
        minus = hit;
        minusBack = facing < 0;
      }
    }
    return (plusBack ? 1 : 0) + (minusBack ? 1 : 0);
  }
}

const triangle = new Triangle();
const closest = new Vector3();
const nrm = new Vector3();
const a = new Vector3();
const b = new Vector3();
const c = new Vector3();

/** Köşenin en yakın yüzün altındaki derinliği; eşit uzaklıktaki yüzlerden biri "dışarıda" diyorsa 0. */
function depthUnder(body: Body, p: Vector3, skip: number): number {
  const t = body.tri;
  let best = Infinity;
  const near: number[] = [];
  const dist = new Float32Array(t.length / 9);
  for (let k = 0; k < t.length / 9; k++) {
    if (body.arm[k] & skip) {
      dist[k] = Infinity;
      continue;
    }
    const o = k * 9;
    triangle.set(a.fromArray(t, o), b.fromArray(t, o + 3), c.fromArray(t, o + 6));
    triangle.closestPointToPoint(p, closest);
    dist[k] = closest.distanceTo(p);
    best = Math.min(best, dist[k]);
  }
  for (let k = 0; k < dist.length; k++) if (dist[k] <= best + 1e-4) near.push(k);
  let d = Infinity;
  for (const k of near) {
    const o = k * 9;
    triangle.set(a.fromArray(t, o), b.fromArray(t, o + 3), c.fromArray(t, o + 6));
    triangle.closestPointToPoint(p, closest);
    nrm.fromArray(body.normal, k * 3);
    d = Math.min(d, closest.sub(p).dot(nrm));
    if (d <= 0) return 0;
  }
  return d === Infinity ? 0 : d;
}

interface Result {
  hand: Hand;
  clip: string;
  depth: number;
}

/** Modelin her (el, klip) için oyunda görünen eşyasının en derin gömülmesi. */
async function measure(model: string, file: string, weaponPrefixes: readonly string[]): Promise<Result[]> {
  const gltf = await load(file);
  const meshes: SkinnedMesh[] = [];
  gltf.scene.traverse((o) => {
    if ((o as SkinnedMesh).isSkinnedMesh) meshes.push(o as SkinnedMesh);
  });
  const bones = meshes[0].skeleton.bones;
  const handBone = new Map<number, Hand>();
  const chain = new Map<number, number>();
  bones.forEach((bone, i) => {
    for (const s of ["L", "R"] as const) {
      if (bone.name === `hand${s}`) handBone.set(i, s);
      if (ARM_CHAIN.some((k) => bone.name === `${k}${s}`)) chain.set(i, (chain.get(i) ?? 0) | sideBit(s));
    }
  });
  const parts: Part[] = meshes.map((mesh) => {
    const top = dominant(mesh);
    const name = (mesh.material as { name: string }).name;
    const hands = new Set(Array.from(top, (bone) => handBone.get(bone) ?? null));
    const hand = heldName(name) && hands.size === 1 ? [...hands][0] : null;
    return { mesh, hand, top };
  });
  const weapons = parts.filter((p) => p.hand && weaponPrefixes.some((w) => (p.mesh.material as { name: string }).name.startsWith(w)));
  const weaponSides = new Set(weapons.map((p) => p.hand));
  expect(weaponSides.size).toBeLessThanOrEqual(1);
  const weaponHand = [...weaponSides][0] ?? null;
  const archer = weapons.some((p) => heldName((p.mesh.material as { name: string }).name) && (p.mesh.material as { name: string }).name.includes("-yay"));
  const sides = (["L", "R"] as const).filter((s) => parts.some((p) => p.hand === s));

  // Gövde üçgenleri ve kol bitleri (karelerden bağımsız).
  const bodyParts = parts.filter((p) => !p.hand);
  const tris = bodyParts.map((p) => triangles(p.mesh));
  const total = tris.reduce((n, t) => n + t.length / 3, 0);
  const body: Body = { tri: new Float32Array(total * 9), arm: new Uint8Array(total), normal: new Float32Array(total * 3) };
  {
    let k = 0;
    bodyParts.forEach((p, j) => {
      const t = tris[j];
      for (let i = 0; i < t.length; i += 3, k++) body.arm[k] = (chain.get(p.top[t[i]]) ?? 0) | (chain.get(p.top[t[i + 1]]) ?? 0) | (chain.get(p.top[t[i + 2]]) ?? 0);
    });
  }

  const mixer = new AnimationMixer(gltf.scene);
  const v = new Vector3();
  const posed = (p: Part, i: number) => {
    v.fromBufferAttribute(p.mesh.geometry.getAttribute("position"), i);
    p.mesh.applyBoneTransform(i, v);
    return v.applyMatrix4(p.mesh.matrixWorld);
  };
  const out: Result[] = [];
  for (const clip of gltf.animations) {
    const name = clip.name;
    if (!archer && ARCHERY_ONLY.has(name)) continue;
    const measured = sides.filter((s) => {
      if (stowed(model, s, name)) return false;
      if (s !== weaponHand) return true;
      if (CLEAR_SKIP.has(name)) return false;
      return !archer || BOW_IN_HAND.has(name);
    });
    if (measured.length === 0) continue;
    mixer.stopAllAction();
    mixer.clipAction(clip).reset().play();
    const worst: Record<Hand, number> = { L: 0, R: 0 };
    for (let f = 0; f < FRAMES; f++) {
      mixer.setTime((f / (FRAMES - 1)) * (clip.duration - KEY_OFFSET) + KEY_OFFSET);
      gltf.scene.updateMatrixWorld(true);
      let k = 0;
      bodyParts.forEach((p, j) => {
        const t = tris[j];
        for (let i = 0; i < t.length; i++, k++) {
          posed(p, t[i]);
          body.tri[k * 3] = v.x;
          body.tri[k * 3 + 1] = v.y;
          body.tri[k * 3 + 2] = v.z;
        }
      });
      for (let q = 0; q < total; q++) {
        triangle.set(a.fromArray(body.tri, q * 9), b.fromArray(body.tri, q * 9 + 3), c.fromArray(body.tri, q * 9 + 6));
        triangle.getNormal(nrm).toArray(body.normal, q * 3);
      }
      const grids = [0, 1, 2].map((axis) => new LineGrid(axis, body));
      const p = new Vector3();
      for (const s of measured) {
        const skip = sideBit(s);
        for (const part of parts) {
          if (part.hand !== s) continue;
          const count = part.mesh.geometry.getAttribute("position").count;
          for (let i = 0; i < count; i++) {
            p.copy(posed(part, i));
            let back = 0;
            for (const g of grids) back += g.backHits(p, skip);
            if (back < RAY_BACK) continue;
            worst[s] = Math.max(worst[s], depthUnder(body, p, skip));
          }
        }
      }
    }
    for (const s of measured) out.push({ hand: s, clip: name, depth: worst[s] });
  }
  return out;
}

describe("eldeki eşya gövdeye girmez (silah açıklığı)", () => {
  const models = [
    ...ARRIVAL_ORDER.map((id) => [id, `kahraman-${id}`, WEAPON_PARTS] as const),
    ...YOLDAS_BODIES.map((body) => [body, `yoldas-${body}`, BODY_SPECS[body].weapon] as const),
  ];

  it.each(models)("%s: görünen her eşya her klipte gövdenin dışında", async (model, file, weapon) => {
    const results = await measure(model, file, weapon);
    expect(results.length).toBeGreaterThan(0);
    const bad = results
      .filter((r) => r.depth > (NEVER_STOW.has(r.clip) ? LIMIT_NEVER_STOW : LIMIT))
      .map((r) => `${r.clip} ${r.hand} ${r.depth.toFixed(3)}`);
    expect(bad).toEqual([]);
  }, 120_000);

  it("listeler Blender'dakilerle aynı", () => {
    const source = readFileSync("scripts/blender/kahraman_iskelet.py", "utf8") as string;
    const set = (name: string) => {
      const m = new RegExp(`^${name} = \\{([^}]*)\\}`, "m").exec(source);
      expect(m, name).not.toBeNull();
      return new Set([...m![1].matchAll(/"([^"]+)"/g)].map((x) => x[1]));
    };
    expect(set("CLEAR_SKIP")).toEqual(CLEAR_SKIP);
    expect(set("NEVER_STOW")).toEqual(NEVER_STOW);
    expect(set("ARCHERY_ONLY")).toEqual(ARCHERY_ONLY);
    expect(set("BOW_IN_HAND")).toEqual(new Set(BOW_IN_HAND));
  });
});
