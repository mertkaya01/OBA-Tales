import { AnimationMixer, Matrix4, Vector3, type SkinnedMesh } from "three";
import { describe, expect, it } from "vitest";
import { PARTS } from "../characters/characterKit";
import { KEY_OFFSET } from "./heroModel";
import { YOLDAS_CLIP_LENGTH, YOLDAS_COMBAT_LENGTH } from "./yoldasLife";
import { createStarterCharacter } from "../../lib/rules";
import { BAKE_FPS, BODY_SPECS, buildYoldasModel, clipFrames, partTiers, TEXELS_PER_BONE, YOLDAS_BODIES, yoldasBody, type YoldasBody } from "./yoldasModel";

const { readFileSync } = (await import(/* @vite-ignore */ `node:${"fs"}`)) as { readFileSync: (path: string) => Uint8Array };
const PART_IDS = new Set(PARTS.map((p) => p.id));
const KIT: Record<YoldasBody, keyof typeof YOLDAS_COMBAT_LENGTH> = { kalkaneri: "kilic", okyeli: "yay", ocakcan: "asa", buyucu: "asa", utkumataraci: "yay" };

function readGlb(body: YoldasBody) {
  const bytes = readFileSync(`public/models/yoldas-${body}.glb`);
  const jsonLength = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength))) as {
    animations: { name: string; samplers: { input: number }[] }[];
    accessors: { max?: number[] }[];
    materials: { name: string }[];
  };
  return { json, data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer };
}

describe("yoldaş modelleri (npm run blender:yoldaslar)", () => {
  it.each(YOLDAS_BODIES)("%s: bütün yoldaş klipleri var, uzunlukları gün düzeniyle aynı, parçalar oyundaki listede", (body) => {
    const { json } = readGlb(body);
    const names = new Set(json.animations.map((a) => a.name));
    for (const clip of Object.keys(YOLDAS_CLIP_LENGTH)) expect(names.has(clip), clip).toBe(true);
    const length = new Map(json.animations.map((a) => [a.name, Math.max(...a.samplers.map((s) => json.accessors[s.input].max?.[0] ?? 0)) - KEY_OFFSET]));
    for (const [clip, seconds] of Object.entries(YOLDAS_CLIP_LENGTH)) {
      if (clip === "saldiri1" || clip === "saldiri2") continue;
      expect(Math.abs((length.get(clip) ?? 0) - seconds), clip).toBeLessThan(1 / 30 + 1e-6);
    }
    const combat = YOLDAS_COMBAT_LENGTH[KIT[body]];
    expect(Math.abs((length.get("saldiri1") ?? 0) - combat.saldiri1)).toBeLessThan(1 / 30 + 1e-6);
    expect(Math.abs((length.get("saldiri2") ?? 0) - combat.saldiri2)).toBeLessThan(1 / 30 + 1e-6);
    expect(json.materials.map((m) => m.name).filter((n) => !PART_IDS.has(n))).toEqual([]);
  });

  it("kemik dokusu iskeletin kendi bükmesiyle aynı köşeyi verir", async () => {
    const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
    const gltf = await new GLTFLoader().parseAsync(readGlb("okyeli").data, "");
    const model = buildYoldasModel("okyeli", gltf.scene, gltf.animations)!;
    expect(model).toBeTruthy();
    // Aynı klibi aynı anda iskelete uygula, birkaç köşeyi iki yoldan da bük.
    const clip = gltf.animations.find((a) => a.name === "yuru")!;
    const info = model.bones.clips.get("yuru")!;
    const k = 9;
    const t = (k / (info.frames - 1)) * info.length;
    const mixer = new AnimationMixer(gltf.scene);
    mixer.clipAction(clip).play();
    mixer.setTime(t + KEY_OFFSET);
    gltf.scene.updateMatrixWorld(true);
    let skinned: SkinnedMesh | null = null;
    gltf.scene.traverse((o) => {
      if (!skinned && (o as SkinnedMesh).isSkinnedMesh) skinned = o as SkinnedMesh;
    });
    const mesh = skinned as unknown as SkinnedMesh;
    const position = mesh.geometry.getAttribute("position");
    const index = mesh.geometry.getAttribute("skinIndex");
    const weight = mesh.geometry.getAttribute("skinWeight");
    const data = model.bones.data;
    const boneMatrix = (bone: number) => {
      const o = ((info.start + k) * model.bones.bones + bone) * TEXELS_PER_BONE * 4;
      return new Matrix4().set(data[o], data[o + 1], data[o + 2], data[o + 3], data[o + 4], data[o + 5], data[o + 6], data[o + 7], data[o + 8], data[o + 9], data[o + 10], data[o + 11], 0, 0, 0, 1);
    };
    for (const v of [0, Math.floor(position.count / 3), position.count - 1]) {
      const expected = new Vector3().fromBufferAttribute(position, v);
      mesh.applyBoneTransform(v, expected);
      expected.applyMatrix4(mesh.matrixWorld);
      const p = new Vector3().fromBufferAttribute(position, v);
      const got = new Vector3();
      for (let c = 0; c < 4; c++) {
        const w = weight.getComponent(v, c);
        if (w > 0) got.addScaledVector(p.clone().applyMatrix4(boneMatrix(index.getComponent(v, c))), w);
      }
      expect(got.distanceTo(expected)).toBeLessThan(1e-3);
    }
  });
});

describe("yoldaş modeli yardımcıları", () => {
  it("parçanın kademeleri adının sonundan okunur", () => {
    expect([...partTiers("okyeli-yay-destansi-efsanevi")]).toEqual(["destansi", "efsanevi"]);
    expect([...partTiers("kalkaneri-kilic-isigi-efsanevi")]).toEqual(["efsanevi"]);
    expect(partTiers("ocakcan-kafa").size).toBe(4);
  });

  it("klip zamanı komşu iki kareye çevrilir (döngüde başa sarar, tek seferlikte sonda kalır)", () => {
    const info = { start: 100, frames: 31, length: 1 };
    expect(clipFrames(info, 0.5, true)).toEqual({ f0: 115, f1: 116, frac: expect.closeTo(0, 5) });
    expect(clipFrames(info, 1.25, true).f0).toBe(107);
    expect(clipFrames(info, 5, false)).toEqual({ f0: 130, f1: 130, frac: 0 });
    expect(BAKE_FPS).toBe(30);
  });

  it("kişiye özel yoldaş kendi gövdesini giyer: tek kademeli okçu, yay sırtta davulun arkasında", () => {
    const make = (handle: string, roleType: "follower" | "side" = "follower") => ({
      ...createStarterCharacter({ handle, platform: "instagram", region: "kutada", coordinates: { x: 1600, y: 1150 }, now: new Date("2026-12-03T12:00:00Z") }),
      rarity: "efsanevi" as const,
      roleType,
    });
    expect(yoldasBody(make("utkumataraci"))).toBe("utkumataraci");
    expect(yoldasBody(make("utkumataraci", "side"))).toBe("kalkaneri");
    expect(yoldasBody(make("baska"))).toBe("kalkaneri");
    expect(BODY_SPECS.utkumataraci).toMatchObject({ archer: true, singleTier: true, weapon: ["utkumataraci-yay"] });
    expect(BODY_SPECS.utkumataraci.backBow![2]).toBeLessThan(-1.13);
  });
});
