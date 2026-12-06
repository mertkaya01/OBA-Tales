/**
 * YOLDAŞ MODELLERİ — `public/models/yoldas-<sınıf>.glb` (Blender: `npm run blender:yoldaslar`).
 *
 *   · Her dosyada bir sınıfın bütün kademe parçaları (Sıradan…Efsanevi) ve 30 klip var; iskelet kahramanlarınkiyle
 *     aynı (rig "takipci"). Parçanın malzeme adı oyundaki parça kimliğidir ("okyeli-yay-destansi-efsanevi"): adın
 *     sonundaki kademe adları parçanın hangi kademelerde giyildiğini söyler, kademesiz ad her kademede.
 *   · Takipçi başına iskelet kopyası kurulmaz (binlercesi kare hızını düşürür). Onun yerine her klip açılışta saniyede
 *     30 karede örneklenir ve kemik matrisleri tek bir kayan nokta dokusuna yazılır (bakeBones). Ekran kartı her
 *     köşeyi o karenin matrisleriyle büker (yoldasRig.ts); bir sınıfın bir kademesi tek çizimdir.
 *   · Kişiye özel yoldaşların kendi dosyası var (yoldas-<model>.glb; content/specialFollowers.ts): tek kademe, kendi
 *     renkleri ve kendi gövde ölçüleri (BODY_SPECS).
 *   · Dosya yoksa ya da bozuksa takipçiler eskisi gibi kalabalık çiziminde (FollowerInstances) kalır.
 */
import { useEffect, useState } from "react";
import {
  AnimationMixer,
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  FloatType,
  Matrix4,
  NearestFilter,
  RGBAFormat,
  type AnimationClip,
  type Bone,
  type MeshStandardMaterial,
  type Object3D,
  type SkinnedMesh,
} from "three";
import { SPECIAL_MODEL_IDS, specialFollower, type SpecialModelId } from "../../content/specialFollowers";
import { resolveLook } from "../../game/sprites/composeSprite";
import type { Character } from "../../types";
import { kitChoice } from "../characters/characterKit";
import { FOLLOWER_TIERS, type FollowerTier } from "../characters/models/takipciler";
import { KEY_OFFSET } from "./heroModel";
import type { Hand } from "./weaponStow";

export type YoldasBody = "kalkaneri" | "okyeli" | "ocakcan" | "buyucu" | SpecialModelId;
export const YOLDAS_BODIES: readonly YoldasBody[] = ["kalkaneri", "okyeli", "ocakcan", "buyucu", ...SPECIAL_MODEL_IDS];

type Offset = readonly [x: number, y: number, z: number];

/** Modelin çizim ayrıntıları. */
export interface BodySpec {
  /** Eldeki silahın parça kimliği başları (balta tutarken gizlenir; okçuda yay sırta geçer). */
  weapon: readonly string[];
  /** Silahı tutan el: L +x yanı, R −x yanı (kahraman_iskelet.py ile aynı; bırakılan eşyalar: weaponStow.ts). */
  weaponHand: Hand;
  /** Öbür eldeki eşyanın (Kalkaneri'nin kalkanı) parça kimliği başları: bırakıldığı klipte gizlenir. */
  offhand?: readonly string[];
  /** Okçu: yay okçuluk kliplerinin dışında sırtta; nişanda elde ok ve gerilen kiriş (bowDraw.ts). */
  archer: boolean;
  /** Sepet ve kemerdeki avın asıldığı kalça yanı (toplayan elin karşısı). */
  basketSide: 1 | -1;
  /** Kademesiz model: bütün parçalar her kademede (büyücü-şifacı, kişiye özel yoldaşlar). */
  singleTier: boolean;
  /**
   * Gövdesi takipçi gövdesinden başka ölçüde olan modelde eşyaların kayması (model birimi): göğse bağlı olanlar (odun,
   * testi, omuzdaki geyik) ve kalçaya bağlı olanlar (sepet, av; x dışa doğru).
   */
  props?: { chest: Offset; hips: Offset };
  /** Sırttaki yayın ortası (model uzayı); yoksa takipçi gövdesine göre (bowDraw.ts). */
  backBow?: Offset;
}

export const BODY_SPECS: Readonly<Record<YoldasBody, BodySpec>> = {
  kalkaneri: { weapon: ["kalkaneri-kilic"], weaponHand: "R", offhand: ["kalkaneri-kalkan"], archer: false, basketSide: 1, singleTier: false },
  okyeli: { weapon: ["okyeli-yay"], weaponHand: "L", archer: true, basketSide: 1, singleTier: false },
  ocakcan: { weapon: ["ocakcan-asa", "ocakcan-parcaciklar"], weaponHand: "R", archer: false, basketSide: -1, singleTier: false },
  buyucu: { weapon: ["buyucu-asa"], weaponHand: "R", archer: false, basketSide: -1, singleTier: true },
  // Kutu gövde (omuz 2,6, kalça 1,0, iri kafa, sırtta davul): omuzdaki odun aşağıda ve kafanın arkasında, kalçadakiler
  // geniş gövdenin dışında; yay davulun ve pelerinin arkasında.
  utkumataraci: { weapon: ["utkumataraci-yay"], weaponHand: "L", archer: true, basketSide: 1, singleTier: true, props: { chest: [0, -0.3, -0.48], hips: [0.42, -0.6, 0] }, backBow: [0, 2.15, -1.34] },
};

/** Kemik dokusunda klibin yeri: ilk kare, kare sayısı (uçlar dahil), uzunluk (sn). */
export interface ClipInfo {
  start: number;
  /** Örneklenen kare sayısı: 0 … frames−1 (son kare klibin sonu; döngüde ilk kareyle aynı poz). */
  frames: number;
  length: number;
}

export interface BoneTexture {
  texture: DataTexture;
  /** Dokunun genişliği (texel). */
  width: number;
  /** Kemik sayısı. */
  bones: number;
  clips: ReadonlyMap<string, ClipInfo>;
  /** Ham veri (testler ve işlemci tarafı için): kare × kemik × 12 sayı (matrisin ilk üç satırı). */
  data: Float32Array;
}

export interface YoldasPart {
  /** Oyundaki parça kimliği (malzeme adı). */
  id: string;
  /** position, aBones, aWeights. */
  geometry: BufferGeometry;
  /** Hangi kademelerde giyilir (büyücü-şifacıda hepsi). */
  tiers: ReadonlySet<FollowerTier>;
  /** Blender'daki renk (oyunda parça listesinde rengi olmayanlar için yedek). */
  fallback: string;
}

export interface YoldasModel {
  body: YoldasBody;
  bones: BoneTexture;
  parts: readonly YoldasPart[];
  /** Kemik adı ("handR", "chest"…) → doku sırası. */
  boneIndex: ReadonlyMap<string, number>;
  /** Duruş pozunda kemiğin model uzayındaki yeri (eşyaları bağlamak için). */
  boneRest: readonly Matrix4[];
  /** Model uzayından geometri uzayına (eşya köşeleri buna göre yazılır; genelde birim matris). */
  modelToGeometry: Matrix4;
}

/** Bir karede her kemik için 3 texel (matrisin ilk üç satırı; dördüncü satır hep 0 0 0 1). */
export const TEXELS_PER_BONE = 3;
export const BONE_TEXTURE_WIDTH = 1024;
export const BAKE_FPS = 30;

/** Klibin t anındaki iki komşu karesi ve aradaki oran (dokudaki mutlak kare numaralarıyla). */
export function clipFrames(info: ClipInfo, t: number, loop: boolean, out: { f0: number; f1: number; frac: number } = { f0: 0, f1: 0, frac: 0 }) {
  const last = info.frames - 1;
  let local: number;
  if (loop) {
    const time = info.length > 0 ? ((t % info.length) + info.length) % info.length : 0;
    local = Math.min(last, (time / info.length) * last);
  } else local = Math.min(last, Math.max(0, (t / Math.max(1e-6, info.length)) * last));
  const f = Math.min(last, Math.floor(local));
  out.f0 = info.start + f;
  out.f1 = info.start + Math.min(last, f + 1);
  out.frac = local - f;
  return out;
}

/**
 * Kliplerin kemik matrislerini dokuya yazar. Matris, geometri uzayındaki köşeyi o karede model uzayına taşır:
 * köke göre (rootInverse) · ağın dünyası · bağlama tersi · kemiğin dünyası · kemik tersi · bağlama.
 */
export function bakeBones(root: Object3D, skinned: SkinnedMesh, clips: readonly AnimationClip[], fps = BAKE_FPS): BoneTexture {
  const { bones, boneInverses } = skinned.skeleton;
  const plan: { clip: AnimationClip; info: ClipInfo; name: string }[] = [];
  let total = 0;
  for (const clip of clips) {
    const length = Math.max(1 / fps, clip.duration - KEY_OFFSET);
    const frames = Math.max(2, Math.round(length * fps) + 1);
    plan.push({ clip, name: clip.name, info: { start: total, frames, length } });
    total += frames;
  }
  const floats = total * bones.length * TEXELS_PER_BONE * 4;
  const texels = floats / 4;
  const height = Math.max(1, Math.ceil(texels / BONE_TEXTURE_WIDTH));
  const data = new Float32Array(BONE_TEXTURE_WIDTH * height * 4);

  const mixer = new AnimationMixer(root);
  const rootInverse = new Matrix4();
  const meshPart = new Matrix4();
  const m = new Matrix4();
  for (const { clip, info } of plan) {
    mixer.stopAllAction();
    const action = mixer.clipAction(clip);
    action.reset().play();
    for (let k = 0; k < info.frames; k++) {
      const t = Math.min(info.length, (k / (info.frames - 1)) * info.length);
      action.time = t + KEY_OFFSET;
      mixer.update(0);
      root.updateMatrixWorld(true);
      rootInverse.copy(root.matrixWorld).invert();
      meshPart.multiplyMatrices(rootInverse, skinned.matrixWorld).multiply(skinned.bindMatrixInverse);
      for (let b = 0; b < bones.length; b++) {
        m.multiplyMatrices(meshPart, bones[b].matrixWorld).multiply(boneInverses[b]).multiply(skinned.bindMatrix);
        const e = m.elements; // sütun düzeninde
        const o = ((info.start + k) * bones.length + b) * TEXELS_PER_BONE * 4;
        // Satır 0, 1, 2 (dördüncü sütun öteleme).
        data[o] = e[0]; data[o + 1] = e[4]; data[o + 2] = e[8]; data[o + 3] = e[12];
        data[o + 4] = e[1]; data[o + 5] = e[5]; data[o + 6] = e[9]; data[o + 7] = e[13];
        data[o + 8] = e[2]; data[o + 9] = e[6]; data[o + 10] = e[10]; data[o + 11] = e[14];
      }
    }
    action.stop();
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(root);
  skinned.skeleton.pose();
  root.updateMatrixWorld(true);

  const texture = new DataTexture(data, BONE_TEXTURE_WIDTH, height, RGBAFormat, FloatType);
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return { texture, width: BONE_TEXTURE_WIDTH, bones: bones.length, clips: new Map(plan.map((p) => [p.name, p.info])), data };
}

const TIER_SET = new Set<string>(FOLLOWER_TIERS);

/** Parça kimliğinin sonundaki kademe adları ("okyeli-yay-destansi-efsanevi" → destansı, efsanevi); yoksa hepsi. */
export function partTiers(id: string): ReadonlySet<FollowerTier> {
  const tokens = id.split("-");
  const tiers: FollowerTier[] = [];
  while (tokens.length > 2 && TIER_SET.has(tokens[tokens.length - 1])) tiers.unshift(tokens.pop() as FollowerTier);
  return new Set(tiers.length ? tiers : FOLLOWER_TIERS);
}

const toHex = (m: MeshStandardMaterial) => `#${m.color.getHexString()}`;

/** Yüklenen sahneden modeli kurar: klipleri pişirir, parçaları ayırır. */
export function buildYoldasModel(body: YoldasBody, root: Object3D, clips: readonly AnimationClip[]): YoldasModel | null {
  const meshes: SkinnedMesh[] = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if ((o as SkinnedMesh).isSkinnedMesh) meshes.push(o as SkinnedMesh);
  });
  if (meshes.length === 0 || clips.length === 0) return null;
  const first = meshes[0];
  const bones = bakeBones(root, first, clips);
  const boneIndex = new Map(first.skeleton.bones.map((b: Bone, i) => [b.name, i]));
  const rootInverse = root.matrixWorld.clone().invert();
  const boneRest = first.skeleton.boneInverses.map((inv) => rootInverse.clone().multiply(inv.clone().invert()));
  const modelToGeometry = rootInverse.clone().multiply(first.matrixWorld).invert();
  const parts: YoldasPart[] = meshes.map((mesh) => {
    const source = mesh.geometry;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", source.getAttribute("position"));
    if (source.index) geometry.setIndex(source.index);
    const count = source.getAttribute("position").count;
    const index = source.getAttribute("skinIndex");
    const weight = source.getAttribute("skinWeight");
    const bonesArr = new Float32Array(count * 4);
    const weights = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 4; k++) {
        bonesArr[i * 4 + k] = index ? index.getComponent(i, k) : 0;
        weights[i * 4 + k] = weight ? weight.getComponent(i, k) : k === 0 ? 1 : 0;
      }
    }
    geometry.setAttribute("aBones", new BufferAttribute(bonesArr, 4));
    geometry.setAttribute("aWeights", new BufferAttribute(weights, 4));
    const material = mesh.material as MeshStandardMaterial;
    const id = material.name;
    return { id, geometry, tiers: BODY_SPECS[body].singleTier ? new Set(FOLLOWER_TIERS) : partTiers(id), fallback: toHex(material) };
  });
  return { body, bones, parts, boneIndex, boneRest, modelToGeometry };
}

/** Takipçinin giydiği model: kendi modeli, büyücü-şifacı ya da sınıfının modeli. */
export function yoldasBody(c: Character): YoldasBody {
  return specialFollower(c)?.model ?? (kitChoice(c, resolveLook(c)).wizard ? "buyucu" : c.class.id);
}

const isGlb = (data: ArrayBuffer) => data.byteLength > 20 && new TextDecoder().decode(new Uint8Array(data, 0, 4)) === "glTF";
const pending = new Map<YoldasBody, Promise<YoldasModel | null>>();

/** Sınıfın modelini bir kez indirir ve pişirir; dosya yoksa ya da bozuksa null. */
export function loadYoldasModel(body: YoldasBody): Promise<YoldasModel | null> {
  let promise = pending.get(body);
  if (!promise) {
    promise = (async () => {
      try {
        const response = await fetch(`${import.meta.env.BASE_URL}models/yoldas-${body}.glb`);
        if (!response.ok) return null;
        const data = await response.arrayBuffer();
        if (!isGlb(data)) return null;
        const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
        const gltf = await new GLTFLoader().parseAsync(data, "");
        return buildYoldasModel(body, gltf.scene, gltf.animations);
      } catch (error) {
        console.warn(`[OBA-Tales] yoldas-${body}.glb okunamadı, takipçiler kalabalık çiziminde kalıyor.`, error);
        return null;
      }
    })();
    pending.set(body, promise);
  }
  return promise;
}

const NO_MODELS: ReadonlyMap<YoldasBody, YoldasModel> = new Map();

/** İstenen sınıfların modellerini indirir; liste değişmedikçe aynı Map döner. */
export function useYoldasModels(bodies: readonly YoldasBody[]): ReadonlyMap<YoldasBody, YoldasModel> {
  const key = [...bodies].sort().join(",");
  const [models, setModels] = useState(NO_MODELS);
  useEffect(() => {
    if (!key) return;
    let live = true;
    const wanted = key.split(",") as YoldasBody[];
    void Promise.all(wanted.map((b) => loadYoldasModel(b))).then((loaded) => {
      if (!live) return;
      const map = new Map<YoldasBody, YoldasModel>();
      loaded.forEach((model, i) => {
        if (model) map.set(wanted[i], model);
      });
      setModels(map);
    });
    return () => {
      live = false;
    };
  }, [key]);
  return key ? models : NO_MODELS;
}
