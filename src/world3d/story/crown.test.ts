import { AnimationMixer, Vector3, type SkinnedMesh } from "three";
import { describe, expect, it } from "vitest";
import { ARRIVAL_ORDER } from "../../content/story";
import { CROWN, crownHeight, CROWN_MAX } from "./crown";
import { KEY_OFFSET } from "./heroModel";
import { YOLDAS_BODIES } from "./yoldasModel";

const { readFileSync } = (await import(/* @vite-ignore */ `node:${"fs"}`)) as { readFileSync: (path: string) => Uint8Array };

/** Koruma ve hazır kliplerinde baş kemiğine bağlı köşelerin en yükseği (model birimi). */
async function measure(file: string): Promise<number> {
  const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
  const bytes = readFileSync(`public/models/${file}.glb`);
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, "");
  const meshes: SkinnedMesh[] = [];
  gltf.scene.traverse((o) => {
    if ((o as SkinnedMesh).isSkinnedMesh) meshes.push(o as SkinnedMesh);
  });
  const head = meshes[0].skeleton.bones.findIndex((b) => b.name === "head");
  const mixer = new AnimationMixer(gltf.scene);
  const v = new Vector3();
  let top = -Infinity;
  for (const name of ["koruma", "hazir"]) {
    const clip = gltf.animations.find((a) => a.name === name)!;
    mixer.stopAllAction();
    mixer.clipAction(clip).reset().play();
    for (let f = 0; f <= 20; f++) {
      mixer.setTime((f / 20) * (clip.duration - KEY_OFFSET) + KEY_OFFSET);
      gltf.scene.updateMatrixWorld(true);
      for (const m of meshes) {
        const pos = m.geometry.getAttribute("position");
        const index = m.geometry.getAttribute("skinIndex");
        const weight = m.geometry.getAttribute("skinWeight");
        for (let i = 0; i < pos.count; i++) {
          let bone = 0;
          let most = 0;
          for (let c = 0; c < 4; c++) {
            if (weight.getComponent(i, c) > most) {
              most = weight.getComponent(i, c);
              bone = index.getComponent(i, c);
            }
          }
          if (bone !== head) continue;
          v.fromBufferAttribute(pos, i);
          m.applyBoneTransform(i, v);
          top = Math.max(top, v.applyMatrix4(m.matrixWorld).y);
        }
      }
    }
  }
  return top;
}

describe("başın tepesi (kubbe ve kalkan başın üstüne çıkar)", () => {
  const files = [...ARRIVAL_ORDER.map((id) => [id, `kahraman-${id}`] as const), ...YOLDAS_BODIES.map((b) => [b, `yoldas-${b}`] as const)];

  it.each(files)("%s: tablodaki değer modelin koruma ve hazır duruşundaki başına eşit", async (model, file) => {
    const top = await measure(file);
    // Tablo başın üstünde ya da çok az yukarısında: kubbe kimsenin başını kesmez, boşuna da büyümez.
    expect(CROWN[model]).toBeGreaterThanOrEqual(top - 0.02);
    expect(CROWN[model] - top).toBeLessThan(0.08);
  }, 30_000);

  it("bilinmeyen model en uzun boyu alır; ölçekle büyür", () => {
    expect(crownHeight("bilinmeyen", 1)).toBe(CROWN_MAX);
    expect(crownHeight("kalkaneri", 2)).toBeCloseTo(CROWN.kalkaneri * 2);
  });
});
