/**
 * ORTAM EFEKTLERİ — işlerin küçük izleri:
 *
 *   · İstife bir bağ odun bırakılınca kütüklerin arasından kısa bir toz bulutu kalkar (obanın ve kampın istifi).
 *   · Ocağa odun atılınca ateşten kıvılcımlar yükselir (Konuk obasının ve kampın ocağı).
 *   · Ateş başında sohbet eden eşler gülüşünce ikisinin başının üstünde "ha ha!" yükselip söner (fireChat.ts).
 *
 * Anlar gün düzenlerinden gelir (drops, feeds, sohbet anları); efektler yalnızca süsü çizer, kimsenin yerini
 * değiştirmez. Parçacıkların ömrü gerçek zamanla sayılır (hızlı zamanda da göz kırpar gibi geçmez).
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BoxGeometry, CanvasTexture, InstancedMesh, MeshBasicMaterial, MeshLambertMaterial, NearestFilter, Object3D, Sprite, SpriteMaterial } from "three";
import type { CharacterPlacement } from "../living/placement";
import { groundY } from "../worldScale";
import type { HeroWorld } from "./AnimatedHero";
import { laughAge, LAUGH_SECONDS, pairKey } from "./fireChat";
import { eventsBetween } from "./worldMarks";
import { yoldasPoseAt } from "./yoldasLife";
import type { YoldasWorld } from "./YoldasCrowd";

// Karakterler ~8,5 birim boyunda: toz öbekleri bir avuç, kıvılcımlar uzaktan da seçilecek kadar iri.
const DUST = new BoxGeometry(1.1, 0.9, 1.1);
const SPARK = new BoxGeometry(0.45, 0.45, 0.45);
const DUST_COUNT = 48;
const SPARK_COUNT = 64;
const DUST_LIFE = 1.2;
const SPARK_LIFE = 1.3;
const LAUGHS = 8;

interface Particle {
  born: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
}

const pool = (n: number): Particle[] => Array.from({ length: n }, () => ({ born: -100, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0 }));

function laughTexture(text: string): CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 96;
  canvas.height = 32;
  const g = canvas.getContext("2d");
  if (!g) return null;
  g.font = "bold 22px monospace";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineWidth = 5;
  g.strokeStyle = "#2a1606";
  g.strokeText(text, 48, 17);
  g.fillStyle = "#ffe7a3";
  g.fillText(text, 48, 17);
  const texture = new CanvasTexture(canvas);
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  return texture;
}

export function AmbientFx({ world, yoldas, placements }: { world: HeroWorld; yoldas: YoldasWorld; placements: ReadonlyMap<string, CharacterPlacement> }) {
  const { terrain, sites, story, uniforms } = world;
  const dustRef = useRef<InstancedMesh>(null);
  const sparkRef = useRef<InstancedMesh>(null);
  const laughRefs = useRef<(Sprite | null)[]>([]);
  const materials = useMemo(
    () => ({
      dust: new MeshLambertMaterial({ color: "#c2ab88", flatShading: true }),
      spark: new MeshBasicMaterial({ color: "#ffe08a", toneMapped: false }),
    }),
    [],
  );
  // Her balon kendi saydamlığıyla söner: iki söz ("ha ha!", "hah!"), balon başına bir malzeme.
  const laughMaterials = useMemo(() => {
    const maps = [laughTexture("ha ha!"), laughTexture("hah!")];
    if (!maps[0] || !maps[1]) return null;
    return Array.from({ length: LAUGHS }, (_, i) => new SpriteMaterial({ map: maps[i % 2], transparent: true, depthWrite: false }));
  }, []);
  useEffect(
    () => () => {
      materials.dust.dispose();
      materials.spark.dispose();
      laughMaterials?.[0]?.map?.dispose();
      laughMaterials?.[1]?.map?.dispose();
      laughMaterials?.forEach((m) => m.dispose());
    },
    [materials, laughMaterials],
  );
  const state = useMemo(() => ({ last: Number.NaN, dust: pool(DUST_COUNT), sparks: pool(SPARK_COUNT), nextDust: 0, nextSpark: 0, obj: new Object3D() }), []);

  useFrame(() => {
    const seconds = story.seconds;
    const now = uniforms.uTime.value;
    const from = state.last;
    state.last = seconds;
    const today = world.plan();
    const camp = yoldas.plan();
    const ground = (p: { x: number; y: number }) => groundY(terrain, p);

    const puff = (at: { x: number; y: number }, n: number) => {
      const base = ground(at) + 1.1;
      for (let k = 0; k < 6 * n; k++) {
        const p = state.dust[state.nextDust++ % DUST_COUNT];
        const a = Math.random() * Math.PI * 2;
        const speed = 2 + Math.random() * 2.4;
        Object.assign(p, { born: now, life: DUST_LIFE * (0.8 + Math.random() * 0.4), x: at.x, y: base, z: at.y, vx: Math.cos(a) * speed, vy: 0.7 + Math.random() * 0.8, vz: Math.sin(a) * speed, spin: Math.random() * 3 });
      }
    };
    const sparks = (at: { x: number; y: number }, n: number) => {
      const base = ground(at) + 1.2;
      for (let k = 0; k < 16 * n; k++) {
        const p = state.sparks[state.nextSpark++ % SPARK_COUNT];
        const a = Math.random() * Math.PI * 2;
        const spread = Math.random() * 2;
        Object.assign(p, { born: now + Math.random() * 0.25, life: SPARK_LIFE * (0.6 + Math.random() * 0.6), x: at.x, y: base, z: at.y, vx: Math.cos(a) * spread, vy: 4.5 + Math.random() * 4.5, vz: Math.sin(a) * spread, spin: 6 + Math.random() * 8 });
      }
    };
    if (!Number.isNaN(from)) {
      const heroDrops = eventsBetween(today.drops, from, seconds);
      if (heroDrops) puff(sites.stack, heroDrops);
      const heroFeeds = eventsBetween(today.feeds, from, seconds);
      if (heroFeeds) sparks(sites.fire, heroFeeds);
      if (camp && sites.yoldas) {
        const campDrops = eventsBetween(camp.drops, from, seconds);
        if (campDrops) puff(sites.yoldas.stack, campDrops);
        const campFeeds = eventsBetween(camp.feeds, from, seconds);
        if (campFeeds) sparks(sites.yoldas.fire, campFeeds);
      }
    }

    const { obj } = state;
    const draw = (mesh: InstancedMesh | null, list: Particle[], fly: (p: Particle, age: number, u: number) => void) => {
      if (!mesh) return;
      list.forEach((p, i) => {
        const age = now - p.born;
        if (age < 0 || age > p.life) obj.scale.setScalar(0);
        else fly(p, age, age / p.life);
        obj.updateMatrix();
        mesh.setMatrixAt(i, obj.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    };
    // Toz: dışa doğru yayılır, yavaşlar, önce şişer sonra söner.
    draw(dustRef.current, state.dust, (p, age, u) => {
      const drift = 1 - Math.exp(-age * 2.2);
      obj.position.set(p.x + (p.vx / 2.2) * drift, p.y + p.vy * age, p.z + (p.vz / 2.2) * drift);
      obj.rotation.set(0, p.spin * age, 0);
      obj.scale.setScalar(Math.sin(Math.min(1, u * 1.15) * Math.PI) * (1 + u * 0.8));
    });
    // Kıvılcım: yükselir, savrulur, titreyerek küçülür.
    draw(sparkRef.current, state.sparks, (p, age, u) => {
      obj.position.set(p.x + p.vx * age + Math.sin(age * 7 + p.spin) * 0.25, p.y + p.vy * age - 1.2 * age * age, p.z + p.vz * age);
      obj.rotation.set(age * p.spin, age * p.spin * 0.7, 0);
      obj.scale.setScalar((1 - u) * (0.75 + 0.25 * Math.sin(age * 40 + p.spin)));
    });

    // Gülüşmeler: sohbet eden eşin ikisinin de başının üstünde (ikincisi bir an sonra).
    let used = 0;
    if (camp && laughMaterials) {
      for (const [id, partner] of camp.chat.partners) {
        if (used >= LAUGHS) break;
        const windows = camp.chat.windows.get(pairKey(id, partner));
        if (!windows) continue;
        const age = laughAge(windows, seconds - (id < partner ? 0 : 0.35));
        if (age === null) continue;
        const placement = placements.get(id);
        const track = placement?.track;
        const timeline = camp.timelines.get(id);
        if (!placement || !track?.active || track.hidden || !timeline || yoldasPoseAt(timeline, seconds).clip !== "sohbet") continue;
        const sprite = laughRefs.current[used];
        const material = laughMaterials[used++];
        if (!sprite) continue;
        const u = age / LAUGH_SECONDS;
        sprite.visible = true;
        sprite.position.set(track.x + Math.sin(u * 6 + id.length) * 0.3, track.y + (5.6 + u * 1.8) * placement.scale, track.z);
        sprite.scale.set(5.4 * (0.85 + u * 0.3), 1.8 * (0.85 + u * 0.3), 1);
        material.opacity = Math.min(1, Math.min(u * 6, (1 - u) * 3));
      }
    }
    for (let i = used; i < LAUGHS; i++) {
      const sprite = laughRefs.current[i];
      if (sprite) sprite.visible = false;
    }
  });

  return (
    <group>
      <instancedMesh ref={dustRef} args={[DUST, materials.dust, DUST_COUNT]} frustumCulled={false} raycast={() => null} />
      <instancedMesh ref={sparkRef} args={[SPARK, materials.spark, SPARK_COUNT]} frustumCulled={false} raycast={() => null} />
      {laughMaterials?.map((material, i) => (
        <sprite
          key={i}
          ref={(el) => {
            laughRefs.current[i] = el;
          }}
          material={material}
          visible={false}
          renderOrder={10}
        />
      ))}
    </group>
  );
}
