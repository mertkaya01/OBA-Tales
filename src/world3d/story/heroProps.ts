/**
 * KAHRAMANIN ELİNDEKİLER — balta, sırtta odun bağı, su testisi, belde toplama sepeti; ateş başında kopuz, yapıda
 * çekiç, kazan başında kepçe (yoldaşlarınkiyle aynı biçim: yoldasRig.ts).
 *
 *   · Her eşya iskeletin bir kemiğine bağlanır (balta sağ ele, odun ve testi göğse, sepet kalçaya); kemik
 *     oynadıkça eşya da onunla gider. Yeri model biriminde, duruş pozunda verilir; kemiğe göre yerel konuma
 *     bir kez çevrilir.
 *   · Balta eldeyken kahramanın kendi silahı (egetunce'nin kılıcı, mhellingtr'nin yayı) görünmez.
 */
import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  OctahedronGeometry,
  Quaternion,
  Vector2,
  Vector3,
  type Material,
  type Object3D,
  type SkinnedMesh,
} from "three";
import type { ArrivalHeroId } from "../../content/story";
import { backBowMatrix, FINGER_REACH, GRIP_REACH, stringEnds, type BowPoints } from "./bowDraw";
import type { Carry } from "./daySchedule";
import type { Hand } from "./weaponStow";

/** Elde tutulan eşyalar: tutulurken kahramanın kendi silahı görünmez (kılıçla kopuz üst üste binmesin). */
export const HANDHELD: ReadonlySet<Carry> = new Set<Carry>(["kopuz", "cekic", "kepce"]);

export interface HeroPropSet {
  axe: Object3D | null;
  carry: Record<Exclude<Carry, null>, Object3D | null>;
  /** Balta eldeyken gizlenen silah parçaları. */
  weapon: Object3D[];
  /** Silahtan başka elde tutulanlar (lavanta, ateş küresi), ele göre: bırakıldığı klipte gizlenir (weaponStow.ts). */
  held: Record<Hand, Object3D[]>;
  /** Odun taşırken gizlenen parçalar (mhellingtr'nin yayı omzuna takılmasın). */
  hideWhileCarrying: Object3D[];
  /** Okçu: sırttaki yay (okçuluk kliplerinin dışında görünür), yayın düz kirişi ve elde ok için noktalar. */
  bow: HeroBow | null;
  dispose: () => void;
}

/** Yay ve çeken elin noktaları, kemiklerin kendi uzayında (her karede dünyaya çevrilir). */
export interface HeroBow extends BowPoints {
  handL: Object3D;
  handR: Object3D;
  back: Object3D[];
  string: Object3D[];
}

/** İskelet türüne göre eşyaların duruş pozundaki yeri (model birimi; ayak tabanı y = 0, yüz +z). */
const ANCHORS: Readonly<Record<"takipci" | "bintas", { wood: [number, number, number]; jug: [number, number, number]; basketX: number; basketY: number; kopuz: [number, number, number] }>> = {
  takipci: { wood: [0, 3.36, -0.28], jug: [0.42, 3.2, -0.2], basketX: 0.66, basketY: 1.92, kopuz: [0.05, 2.3, 0.62] },
  bintas: { wood: [0, 3.05, -0.42], jug: [0.48, 3.0, -0.3], basketX: 0.95, basketY: 1.72, kopuz: [0.05, 2.1, 0.86] },
};

/** Sepet, toplama yapmayan elin tarafındaki kalçada: x > 0 sol taraf. */
const BASKET_SIDE: Readonly<Record<ArrivalHeroId, 1 | -1>> = { mhellingtr: 1, egetunce: -1, bintas: 1 };
const BASKET_FILL: Readonly<Record<ArrivalHeroId, string>> = { mhellingtr: "#7b2d5b", egetunce: "#7a64b8", bintas: "#5f8f3a" };


function boneOf(root: Object3D, name: string): Object3D | null {
  // glTF yükleyici adlardaki noktayı atar: "hand.R" → "handR".
  return root.getObjectByName(name.replace(".", "")) ?? root.getObjectByName(name) ?? null;
}

/** Eşyayı model uzayındaki dönüşümüyle kemiğe bağlar (duruş pozunda bir kez hesaplanır). */
function attach(bone: Object3D, object: Object3D, position: Vector3, rotation: Quaternion) {
  const desired = new Matrix4().compose(position, rotation, new Vector3(1, 1, 1));
  const local = bone.matrixWorld.clone().invert().multiply(desired);
  local.decompose(object.position, object.quaternion, object.scale);
  bone.add(object);
}

function build(geometries: BufferGeometry[], materials: Material[], parts: [BufferGeometry, Material, [number, number, number], [number, number, number]?][]): Group {
  const group = new Group();
  for (const [geometry, material, at, rot] of parts) {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(...at);
    if (rot) mesh.rotation.set(...rot);
    mesh.castShadow = true;
    group.add(mesh);
    if (!geometries.includes(geometry)) geometries.push(geometry);
    if (!materials.includes(material)) materials.push(material);
  }
  return group;
}

/**
 * Okçu kahramanın yayı: sırta çapraz asılı kopyası (göğüs kemiğine bağlı, düz ağ) ve elde ok için noktalar.
 * Duruş pozunda kurulur: silah ağlarının köşeleri model uzayına (bağlama matrisiyle) çevrilir.
 */
function heroBow(root: Object3D, chest: Object3D | null, weapon: Object3D[], geometries: BufferGeometry[]): HeroBow | null {
  const handL = boneOf(root, "hand.L");
  const handR = boneOf(root, "hand.R");
  if (!handL || !handR || !chest || weapon.length === 0) return null;
  const meshes = weapon.filter((o): o is SkinnedMesh => (o as SkinnedMesh).isSkinnedMesh === true);
  const box = new Box3();
  const v = new Vector3();
  for (const mesh of meshes) {
    const pos = mesh.geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i++) box.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(mesh.bindMatrix));
  }
  if (box.isEmpty()) return null;
  const toBack = backBowMatrix(box.getCenter(new Vector3()));
  const back: Object3D[] = [];
  for (const mesh of meshes) {
    const geometry = mesh.geometry.clone();
    geometry.deleteAttribute("skinIndex");
    geometry.deleteAttribute("skinWeight");
    geometry.applyMatrix4(mesh.bindMatrix).applyMatrix4(toBack);
    geometries.push(geometry);
    const copy = new Mesh(geometry, mesh.material);
    copy.castShadow = mesh.castShadow;
    attach(chest, copy, new Vector3(), new Quaternion());
    copy.visible = false;
    back.push(copy);
  }
  // Kirişin uçları (model uzayında en üst ve en alt köşe), yay elinin kavrayışı, çeken elin parmakları.
  const string = meshes.filter((m) => typeof m.userData.oba === "string" && m.userData.oba.startsWith("silah-kiris"));
  const positions: number[] = [];
  const toModel = new Matrix4();
  for (const mesh of string) {
    const pos = mesh.geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i++) positions.push(...v.fromBufferAttribute(pos, i).applyMatrix4(mesh.bindMatrix).toArray());
  }
  const along = (bone: Object3D, reach: number) => {
    const dir = new Vector3().setFromMatrixColumn(bone.matrixWorld, 1).normalize();
    if (dir.y > -0.5) dir.set(0, -1, 0);
    return { point: new Vector3().setFromMatrixPosition(bone.matrixWorld).addScaledVector(dir, reach), dir };
  };
  const grip = along(handL, GRIP_REACH).point;
  const fingers = along(handR, FINGER_REACH);
  const ends = stringEnds(positions, toModel) ?? { top: grip.clone().add(new Vector3(0, 1.2, 0)), bottom: grip.clone().add(new Vector3(0, -1.2, 0)) };
  const invL = handL.matrixWorld.clone().invert();
  const invR = handR.matrixWorld.clone().invert();
  return {
    handL,
    handR,
    back,
    string,
    top: ends.top.applyMatrix4(invL),
    bottom: ends.bottom.applyMatrix4(invL),
    grip: grip.applyMatrix4(invL),
    nock: fingers.point.applyMatrix4(invR),
    finger: fingers.dir.transformDirection(invR),
  };
}

export function attachHeroProps(root: Object3D, hero: ArrivalHeroId): HeroPropSet {
  root.updateMatrixWorld(true);
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const lambert = (color: string) => new MeshLambertMaterial({ color, flatShading: true });
  const wood = lambert("#7a4e2a");
  const bark = lambert("#5d3b22");
  const iron = lambert("#a7b0ba");
  const rig = hero === "bintas" ? ANCHORS.bintas : ANCHORS.takipci;

  const hand = boneOf(root, "hand.R");
  const chest = boneOf(root, "chest");
  const hips = boneOf(root, "hips");

  // Sapı elden aşağı-öne uzanan eşyaların (balta, çekiç, kepçe) kavrayışı ve dönüşü.
  const grip = hand ? new Vector3().setFromMatrixPosition(hand.matrixWorld).add(new Vector3(0, -0.24, 0.04)) : null;
  const gripTurn = (() => {
    const down = new Vector3(0, -1, 0.42).normalize(); // sapın gittiği yön
    const y = down.clone().negate();
    const z = new Vector3(0, 0.42, 1).normalize();
    const x = new Vector3().crossVectors(y, z).normalize();
    return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
  })();

  // ── Balta: sap kolun uzantısı gibi aşağı-öne; ağız öne bakar (Alev Hatun'da da: ateş başında baltasını biler) ──
  let axe: Object3D | null = null;
  if (hand && grip) {
    const handle = new CylinderGeometry(0.065, 0.075, 1.4, 6).translate(0, -0.52, 0);
    const head = new BoxGeometry(0.09, 0.34, 0.5).translate(0, -1.08, 0.2);
    const edge = new BoxGeometry(0.05, 0.46, 0.12).translate(0, -1.08, 0.47);
    axe = build(geometries, materials, [
      [handle, wood, [0, 0, 0]],
      [head, iron, [0, 0, 0]],
      [edge, iron, [0, 0, 0]],
    ]);
    attach(hand, axe, grip, gripTurn);
  }

  // ── Çekiç (yapı iskelesi, kukla kazığı) ve kepçe (kazan başı): balta gibi elde ──
  let hammer: Object3D | null = null;
  let ladle: Object3D | null = null;
  if (hand && grip) {
    hammer = build(geometries, materials, [
      [new CylinderGeometry(0.06, 0.07, 1.1, 6).translate(0, -0.38, 0), wood, [0, 0, 0]],
      [new BoxGeometry(0.26, 0.26, 0.62).translate(0, -0.9, 0.08), lambert("#6d737b"), [0, 0, 0]],
    ]);
    attach(hand, hammer, grip, gripTurn);
    ladle = build(geometries, materials, [
      [new CylinderGeometry(0.045, 0.05, 1.7, 5).translate(0, -0.6, 0), lambert("#8a5a32"), [0, 0, 0]],
      [new CylinderGeometry(0.2, 0.12, 0.16, 7).translate(0, -1.46, 0.08), lambert("#6d6f73"), [0, 0, 0]],
    ]);
    attach(hand, ladle, grip, gripTurn);
  }

  // ── Kopuz: oturunca kucağında, göğse bağlı (sol el sapta, sağ el tellerde) ──
  let lute: Object3D | null = null;
  if (chest) {
    lute = build(geometries, materials, [
      [new OctahedronGeometry(0.34, 0).scale(1, 1.25, 0.45).translate(0, -0.15, 0), lambert("#8a5a2b"), [0, 0, 0]],
      [new BoxGeometry(0.1, 1.0, 0.08).translate(0, 0.62, 0), lambert("#3d2a1a"), [0, 0, 0]],
      [new BoxGeometry(0.16, 0.18, 0.1).translate(0, 1.15, 0), lambert("#2b1d12"), [0, 0, 0]],
    ]);
    attach(chest, lute, new Vector3(...rig.kopuz), new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.75));
  }

  // ── Sırtta odun bağı: üç kütük, omuzların üstünde ──
  let woodBundle: Object3D | null = null;
  if (chest) {
    const log = new CylinderGeometry(0.17, 0.17, 1.6, 7).rotateZ(Math.PI / 2);
    woodBundle = build(geometries, materials, [
      [log, bark, [0, 0, -0.16]],
      [log, bark, [0.06, 0, 0.16]],
      [log, bark, [-0.04, 0.27, 0]],
    ]);
    attach(chest, woodBundle, new Vector3(...rig.wood), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.12));
  }

  // ── Su testisi (Alev Hatun): omzunda ──
  let jug: Object3D | null = null;
  if (chest && hero === "bintas") {
    const profile = [
      [0, 0],
      [0.18, 0.02],
      [0.27, 0.18],
      [0.25, 0.42],
      [0.12, 0.6],
      [0.1, 0.72],
      [0.14, 0.76],
      [0, 0.76],
    ].map(([a, b]) => new Vector2(a, b));
    jug = build(geometries, materials, [[new LatheGeometry(profile, 8).translate(0, -0.38, 0), lambert("#b5653a"), [0, 0, 0]]]);
    attach(chest, jug, new Vector3(...rig.jug), new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -0.5));
  }

  // ── Toplama sepeti: toplayan elin karşı kalçasında ──
  let basket: Object3D | null = null;
  if (hips) {
    basket = build(geometries, materials, [
      [new CylinderGeometry(0.3, 0.24, 0.42, 8), lambert("#c19a5b"), [0, 0, 0]],
      [new CylinderGeometry(0.27, 0.27, 0.08, 8), lambert(BASKET_FILL[hero]), [0, 0.2, 0]],
    ]);
    attach(hips, basket, new Vector3(rig.basketX * BASKET_SIDE[hero], rig.basketY, 0.12), new Quaternion());
  }

  // ── Sırtlanan av: göğüste boş bir yuva; avlanan hayvanın kopyası oyunda içine konur (AnimatedHero) ──
  let catchSlot: Object3D | null = null;
  if (chest) {
    catchSlot = new Group();
    catchSlot.name = "av-yuvasi";
    attach(chest, catchSlot, new Vector3(0, rig.wood[1] - 0.05, rig.wood[2] + 0.05), new Quaternion());
  }

  // Silah parçaları birleşince "silah" ve "silah-parilti" ağlarında toplanır (heroModel.ts → dressHero).
  const weapon: Object3D[] = [];
  const held: Record<Hand, Object3D[]> = { L: [], R: [] };
  root.traverse((o) => {
    const group = (o as Mesh).isMesh && typeof o.userData.oba === "string" ? (o.userData.oba as string) : "";
    if (group.startsWith("silah")) weapon.push(o);
    else if (group.startsWith("elde-L")) held.L.push(o);
    else if (group.startsWith("elde-R")) held.R.push(o);
  });

  const bow = hero === "mhellingtr" ? heroBow(root, chest, weapon, geometries) : null;

  for (const o of [axe, woodBundle, jug, basket, catchSlot, hammer, ladle, lute]) if (o) o.visible = false;
  return {
    axe,
    carry: { odun: woodBundle, testi: jug, sepet: basket, av: catchSlot, kopuz: lute, cekic: hammer, kepce: ladle },
    weapon,
    held,
    hideWhileCarrying: hero === "mhellingtr" ? weapon : [],
    bow,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
