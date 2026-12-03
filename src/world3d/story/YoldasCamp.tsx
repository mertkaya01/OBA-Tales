/**
 * YOLDAŞ KAMPI SAHNEDE — takipçilerin ocağı, yatakları ve iş yerleri; gün içinde değişen izleriyle.
 *
 *   · Ocak (taş halka, kütükler, titreyen alev, gece ışık lekesi), dolu yatakların kilimleri ve yastıkları.
 *   · İkinci kazan (biri karıştırırken buharı tüter), ot kurutma iskelesi, av asacağı (asılan tavşanlar).
 *   · Yoldaş korusu: kesilen ağaç sarsılır, devrilir, yarılır, kütük kalır, ertesi sabah fidandan büyür; istif büyür.
 *   · Tavşan tuzakları: kurulunca kazık ve ilmek görünür, tavşan düştüyse kontrol edilene kadar tuzakta yatar.
 *   · Kut ateşi töreni: efsanevi Ocakcan asasını kaldırınca ocaktan ışık sütunu yükselir.
 *   · Hepsi o günün yoldaş planından okunur (yoldasLife.ts); izleri worldMarks.ts'in işlevleri çizer.
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  AdditiveBlending,
  CircleGeometry,
  Color,
  CylinderGeometry,
  InstancedMesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  type Group,
  type Mesh,
} from "three";
import { box, cone, cylinder, dodeca, ico, merge, ring } from "../geometryKit";
import { groundY } from "../worldScale";
import type { HeroWorld } from "./AnimatedHero";
import type { DayPlan } from "./daySchedule";
import { yawTo } from "./kutadaSites";
import { stackCountAt, treeStateAt } from "./worldMarks";
import type { YoldasPlan } from "./yoldasLife";
import type { YoldasWorld } from "./YoldasCrowd";

const STONES = merge(...ring(9, 2.0).map((p, i) => dodeca(0.5 + (i % 3) * 0.07, { at: [p.x, 0.28, p.z], ry: i })));
const LOGS = merge(box(0.5, 0.45, 3.0, { at: [0, 0.3, 0], ry: 0.6 }), box(0.5, 0.45, 3.0, { at: [0, 0.34, 0], ry: -0.6 }), box(0.45, 0.4, 2.6, { at: [0, 0.6, 0], ry: 1.6 }));
const FLAME = cone(1.0, 2.8, 5, { at: [0, 1.4, 0] });
const FLAME_CORE = cone(0.55, 1.8, 5, { at: [0, 0.9, 0] });
const GLOW = new CircleGeometry(9, 20).rotateX(-Math.PI / 2).translate(0, 0.9, 0);
const BEDROLL = box(2.3, 0.16, 6.6, { at: [0, 0.08, 0] });
const PILLOW = box(1.5, 0.32, 0.9, { at: [0, 0.2, -3.0] });
const TRIPOD = merge(...ring(3, 1.0).map((p) => cylinder(0.08, 0.1, 3.0, 4, { at: [p.x * 0.5, 1.4, p.z * 0.5], rx: p.z * 0.3, rz: -p.x * 0.3 })));
const POT = merge(cylinder(0.8, 0.6, 1.0, 8, { at: [0, 1.0, 0] }), cylinder(0.85, 0.85, 0.14, 8, { at: [0, 1.52, 0] }));
const POST = cylinder(0.12, 0.15, 3.6, 5, { at: [0, 1.8, 0] });
const BAR = cylinder(0.09, 0.09, 4.0, 5, { at: [0, 3.4, 0], rz: Math.PI / 2 });
const HERB = cone(0.28, 1.0, 5, { at: [0, 2.75, 0], rx: Math.PI });
const HUNT_POST = cylinder(0.16, 0.2, 5.6, 6, { at: [0, 2.8, 0] });
const HUNT_BAR = cylinder(0.12, 0.12, 6.4, 6, { at: [0, 5.2, 0], rz: Math.PI / 2 });
const RABBIT_HUNG = merge(box(0.42, 0.95, 0.4, { at: [0, 4.2, 0] }), box(0.12, 0.5, 0.06, { at: [0.1, 4.95, 0] }), box(0.12, 0.5, 0.06, { at: [-0.1, 4.95, 0] }));
const BIRD_HUNG = merge(box(0.3, 0.55, 0.28, { at: [0, 4.55, 0] }), box(0.5, 0.3, 0.06, { at: [0, 4.45, 0.12], rz: 0.4 }));
const DEER_HUNG = merge(box(0.9, 2.6, 0.8, { at: [0, 3.6, 0] }), box(0.5, 0.9, 0.5, { at: [0, 2.0, 0.1] }), box(0.18, 1.0, 0.18, { at: [0.3, 5.3, 0] }), box(0.18, 1.0, 0.18, { at: [-0.3, 5.3, 0] }));
const HUNG_GEOMETRY = { tavsan: RABBIT_HUNG, kus: BIRD_HUNG, geyik: DEER_HUNG } as const;
const HUNG_KINDS = ["tavsan", "kus", "geyik"] as const;
const TREE_SIZE = 1.3;
const TRUNK = cylinder(0.32, 0.5, 2.2, 5, { at: [0, 1.1, 0] });
const LEAVES = merge(ico(2.1, { at: [0, 3.5, 0] }), ico(1.5, { at: [1.3, 3.0, 0.4] }), ico(1.4, { at: [-1.1, 3.25, -0.6] }), ico(1.2, { at: [0.2, 4.8, 0.1] }));
const STUMP = merge(cylinder(0.42, 0.55, 0.6, 6, { at: [0, 0.3, 0] }));
const LOG = new CylinderGeometry(0.24, 0.24, 2.0, 6).rotateZ(Math.PI / 2);
const STAKE = merge(cylinder(0.06, 0.08, 0.9, 4, { at: [0, 0.45, 0] }), cylinder(0.32, 0.32, 0.05, 8, { at: [0.45, 0.06, 0] }));
const RABBIT_LYING = merge(box(0.9, 0.4, 0.42, { at: [0.45, 0.22, 0] }), box(0.36, 0.34, 0.34, { at: [1.0, 0.25, 0] }), box(0.5, 0.08, 0.12, { at: [1.35, 0.2, 0.1] }));
const STEAM = ico(0.45);
const PILLAR = new CylinderGeometry(1.4, 2.2, 14, 10, 1, true).translate(0, 7, 0);
const STACK_SLOTS = (() => {
  const slots: [number, number, number][] = [];
  for (const offset of [-1.15, 1.15]) for (let layer = 0; layer < 6; layer++) for (let k = 0; k < 6 - layer; k++) slots.push([offset, 0.24 + layer * 0.42, (k - (5 - layer) / 2) * 0.5]);
  return slots.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
})();
const KILIM = ["#8f2f3a", "#2f5f7a", "#7a5a2a", "#4f6b3a", "#6a3f7a", "#a0522d", "#3a4f6b"];
const STEAM_COUNT = 6;

const lambert = (color: string) => new MeshLambertMaterial({ color, flatShading: true });

/** Yoldaş planını worldMarks işlevlerinin beklediği gün planı biçimine çevirir (yalnızca ağaçlar ve istif). */
function asDayPlan(plan: YoldasPlan | null): DayPlan {
  return { chops: plan?.chops ?? [], drops: plan?.drops ?? [], feeds: plan?.feeds ?? [] } as unknown as DayPlan;
}

export function YoldasCamp({ world, yoldas, yesterday }: { world: HeroWorld; yoldas: YoldasWorld; yesterday: () => YoldasPlan | null }) {
  const { sites, terrain, story, uniforms } = world;
  const camp = sites.yoldas;
  const m = useMemo(
    () => ({
      stone: lambert("#7d7a73"),
      log: lambert("#6e4a2c"),
      flame: new MeshLambertMaterial({ color: "#ff9a3d", emissive: "#ff6a1a", emissiveIntensity: 1.6, flatShading: true }),
      core: new MeshLambertMaterial({ color: "#ffd76a", emissive: "#ffb53d", emissiveIntensity: 1.8, flatShading: true }),
      glow: new MeshBasicMaterial({ color: "#ff9a4a", transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }),
      kilim: new MeshLambertMaterial({ flatShading: true }),
      pillow: lambert("#e6dcc8"),
      wood: lambert("#7a5232"),
      pot: lambert("#3a3a3e"),
      herb: [lambert("#6c9a4b"), lambert("#b9a35a")],
      rabbit: lambert("#b9a58c"),
      hung: { tavsan: lambert("#b9a58c"), kus: lambert("#5d6f8a"), geyik: lambert("#8a5a33") },
      trunk: lambert("#6b4a2e"),
      leaves: [lambert("#5f8f4a"), lambert("#6fa055"), lambert("#7aa860")],
      steam: new MeshBasicMaterial({ color: "#eef3f7", transparent: true, opacity: 0.5, depthWrite: false }),
      pillar: new MeshBasicMaterial({ color: "#ffcf6a", transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: 2 }),
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const v of Object.values(m)) {
        if (Array.isArray(v)) v.forEach((x) => x.dispose());
        else if ("dispose" in v) v.dispose();
        else Object.values(v).forEach((x) => x.dispose());
      }
    },
    [m],
  );

  const flameRef = useRef<Group>(null);
  const bedRef = useRef<InstancedMesh>(null);
  const pillowRef = useRef<InstancedMesh>(null);
  const stackRef = useRef<InstancedMesh>(null);
  const steamRef = useRef<InstancedMesh>(null);
  const pillarRef = useRef<Mesh>(null);
  const treeRefs = useRef<{ tilt: Group | null; stump: Group | null; logs: Group | null }[]>([]);
  const trapRefs = useRef<{ stake: Mesh | null; rabbit: Mesh | null }[]>([]);
  const hungRefs = useRef<Record<string, (Mesh | null)[]>>({});
  const scratch = useMemo(() => ({ obj: new Object3D(), color: new Color(), bedsKey: "" }), []);

  useEffect(() => {
    const mesh = stackRef.current;
    if (!mesh) return;
    STACK_SLOTS.forEach(([x, y, z], i) => {
      scratch.obj.position.set(x, y, z);
      scratch.obj.rotation.set(0, (Math.sin(i * 12.9) - 0.5) * 0.1, 0);
      scratch.obj.updateMatrix();
      mesh.setMatrixAt(i, scratch.obj.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.count = 0;
  }, [scratch]);

  useFrame(() => {
    if (!camp) return;
    const plan = yoldas.plan();
    const before = yesterday();
    const seconds = story.seconds;
    const t = uniforms.uTime.value;
    const { obj } = scratch;

    // Ocak: alev titrer; gece ışık lekesi.
    const night = seconds < 6 * 3600 || seconds > 19 * 3600;
    if (flameRef.current) flameRef.current.scale.set(1 + 0.08 * Math.sin(t * 9), 1 + 0.16 * Math.sin(t * 13 + 1), 1 + 0.08 * Math.cos(t * 11));
    m.glow.opacity = night ? 0.32 + 0.06 * Math.sin(t * 7) : 0.06;

    // Yataklar: yalnızca doluları (üyeler değişince yeniden yazılır); konuklar Konuk obasında kalır.
    const beds = plan ? [...plan.members.values()].filter((mem) => mem.home === "kamp").map((mem) => mem.bed) : [];
    const key = beds.map((b) => `${b.at.x.toFixed(1)},${b.at.y.toFixed(1)}`).join("|");
    if (key !== scratch.bedsKey && bedRef.current && pillowRef.current) {
      scratch.bedsKey = key;
      beds.forEach((b, i) => {
        const fx = Math.sin(b.yaw);
        const fz = Math.cos(b.yaw);
        const cx = b.at.x - fx * 3.1;
        const cz = b.at.y - fz * 3.1;
        obj.position.set(cx, groundY(terrain, { x: cx, y: cz }), cz);
        obj.rotation.set(0, b.yaw, 0);
        obj.scale.setScalar(1);
        obj.updateMatrix();
        bedRef.current!.setMatrixAt(i, obj.matrix);
        pillowRef.current!.setMatrixAt(i, obj.matrix);
        bedRef.current!.setColorAt(i, scratch.color.set(KILIM[i % KILIM.length]));
      });
      bedRef.current.count = beds.length;
      pillowRef.current.count = beds.length;
      bedRef.current.instanceMatrix.needsUpdate = true;
      pillowRef.current.instanceMatrix.needsUpdate = true;
      if (bedRef.current.instanceColor) bedRef.current.instanceColor.needsUpdate = true;
    }

    // Koru.
    const today = asDayPlan(plan);
    const yesterdayPlan = asDayPlan(before);
    camp.trees.forEach((_, i) => {
      const r = treeRefs.current[i];
      if (!r?.tilt || !r.stump || !r.logs) return;
      const st = treeStateAt(today, yesterdayPlan, i, seconds);
      const standing = st.kind === "ayakta" || st.kind === "devriliyor" || st.kind === "yatik" || st.kind === "fidan";
      r.tilt.visible = standing;
      r.tilt.rotation.x = st.fall * (Math.PI / 2 - 0.08) + st.shake * 0.07;
      r.tilt.rotation.z = st.shake * 0.04 * Math.sin(seconds * 40);
      r.tilt.scale.setScalar(st.kind === "fidan" ? st.grow : 1);
      r.stump.visible = st.kind === "kutuk" || st.kind === "yatik" || st.kind === "devriliyor";
      r.logs.visible = st.kind === "kutuk" && st.bundles > 0;
    });
    if (stackRef.current) stackRef.current.count = plan ? Math.min(STACK_SLOTS.length, stackCountAt(today, yesterdayPlan, seconds)) : 4;

    // Kazan buharı: biri karıştırırken (ya da yemek saatinde) tüter.
    const cooking = plan ? [...plan.timelines.values()].length > 0 && seconds > 6 * 3600 && seconds < 21 * 3600 : false;
    const steam = steamRef.current;
    if (steam) {
      for (let k = 0; k < STEAM_COUNT; k++) {
        const u = (t * 0.35 + k / STEAM_COUNT) % 1;
        obj.position.set(camp.cauldron.x + Math.sin(k * 2.1 + t) * 0.3, groundY(terrain, camp.cauldron) + 1.7 + u * 3.2, camp.cauldron.y + Math.cos(k * 1.7 + t) * 0.3);
        obj.rotation.set(t + k, t * 0.7, 0);
        obj.scale.setScalar(cooking ? 0.5 + u * 0.9 : 0);
        obj.updateMatrix();
        steam.setMatrixAt(k, obj.matrix);
      }
      steam.instanceMatrix.needsUpdate = true;
      m.steam.opacity = 0.45;
    }

    // Tuzaklar.
    camp.traps.forEach((_, i) => {
      const r = trapRefs.current[i];
      if (!r?.stake || !r.rabbit) return;
      const trap = plan?.traps.find((x) => x.index === i);
      const set = !!trap && seconds >= trap.set;
      r.stake.visible = set;
      r.rabbit.visible = set && !!trap?.caught && seconds >= trap.set + 3600 && seconds < trap.check;
    });

    // Asılan avlar (tuzaktan tavşanlar, avcıların kuşları ve geyiği): yerine türünün biçimi.
    const hung = plan ? plan.hangs.filter((h) => h.time <= seconds).slice(0, 4) : [];
    for (const kind of HUNG_KINDS) {
      (hungRefs.current[kind] ?? []).forEach((mesh, k) => {
        if (mesh) mesh.visible = hung[k]?.kind === kind;
      });
    }

    // Kut ateşi töreni.
    const ritual = plan?.rituals.find((r) => seconds >= r.time && seconds < r.time + 2.6);
    if (pillarRef.current) {
      const u = ritual ? (seconds - ritual.time) / 2.6 : 1;
      pillarRef.current.visible = !!ritual;
      pillarRef.current.scale.set(0.6 + u * 0.8, 0.3 + Math.min(1, u * 3) * 0.9, 0.6 + u * 0.8);
      m.pillar.opacity = ritual ? 0.75 * Math.sin(Math.PI * Math.min(1, u * 1.2)) : 0;
    }
  });

  if (!camp) return null;
  const ground = (p: { x: number; y: number }) => groundY(terrain, p);
  const fireY = ground(camp.fire);
  return (
    <group>
      <group position={[camp.fire.x, fireY, camp.fire.y]}>
        <mesh geometry={STONES} material={m.stone} castShadow />
        <mesh geometry={LOGS} material={m.log} castShadow />
        <group ref={flameRef}>
          <mesh geometry={FLAME} material={m.flame} />
          <mesh geometry={FLAME_CORE} material={m.core} />
        </group>
        <mesh geometry={GLOW} material={m.glow} renderOrder={2} />
        <mesh ref={pillarRef} geometry={PILLAR} material={m.pillar} visible={false} renderOrder={3} />
      </group>

      <instancedMesh ref={bedRef} args={[BEDROLL, m.kilim, Math.max(1, camp.beds.length)]} receiveShadow raycast={() => null} frustumCulled={false} />
      <instancedMesh ref={pillowRef} args={[PILLOW, m.pillow, Math.max(1, camp.beds.length)]} raycast={() => null} frustumCulled={false} />

      <group position={[camp.cauldron.x, ground(camp.cauldron), camp.cauldron.y]}>
        <mesh geometry={TRIPOD} material={m.wood} castShadow />
        <mesh geometry={POT} material={m.pot} castShadow />
      </group>
      <instancedMesh ref={steamRef} args={[STEAM, m.steam, STEAM_COUNT]} frustumCulled={false} raycast={() => null} />

      <group position={[camp.rack.x, ground(camp.rack), camp.rack.y]} rotation-y={yawTo(camp.rack, camp.fire) + Math.PI / 2}>
        <mesh geometry={POST} material={m.wood} position={[-1.8, 0, 0]} castShadow />
        <mesh geometry={POST} material={m.wood} position={[1.8, 0, 0]} castShadow />
        <mesh geometry={BAR} material={m.wood} castShadow />
        {[-1.2, -0.4, 0.4, 1.2].map((x, k) => (
          <mesh key={k} geometry={HERB} material={m.herb[k % 2]} position={[x, 0, 0]} castShadow />
        ))}
      </group>

      <group position={[camp.huntRack.x, ground(camp.huntRack), camp.huntRack.y]} rotation-y={yawTo(camp.huntRack, camp.fire) + Math.PI / 2}>
        <mesh geometry={HUNT_POST} material={m.wood} position={[-3.0, 0, 0]} castShadow />
        <mesh geometry={HUNT_POST} material={m.wood} position={[3.0, 0, 0]} castShadow />
        <mesh geometry={HUNT_BAR} material={m.wood} castShadow />
        {[-2, -0.7, 0.7, 2].flatMap((x, k) =>
          HUNG_KINDS.map((kind) => (
            <mesh
              key={`${kind}${k}`}
              ref={(el) => {
                (hungRefs.current[kind] ??= [])[k] = el;
              }}
              geometry={HUNG_GEOMETRY[kind]}
              material={m.hung[kind]}
              position={[x, 0, 0]}
              visible={false}
              castShadow
            />
          )),
        )}
      </group>

      <instancedMesh
        ref={stackRef}
        args={[LOG, m.log, STACK_SLOTS.length]}
        position={[camp.stack.x, ground(camp.stack), camp.stack.y]}
        rotation-y={yawTo(camp.stack, camp.fire) + Math.PI / 2}
        castShadow
        raycast={() => null}
      />

      {camp.trees.map((tree, i) => {
        const y = ground(tree.trunk);
        const fall = { x: Math.sin(tree.spot.yaw), y: Math.cos(tree.spot.yaw) };
        return (
          <group key={`yoldas-agac${i}`}>
            <group position={[tree.trunk.x, y, tree.trunk.y]} rotation-y={tree.spot.yaw}>
              <group
                ref={(el) => {
                  (treeRefs.current[i] ??= { tilt: null, stump: null, logs: null }).tilt = el;
                }}
              >
                <group scale={TREE_SIZE * tree.scale} rotation-y={tree.rotation}>
                  <mesh geometry={TRUNK} material={m.trunk} castShadow />
                  <mesh geometry={LEAVES} material={m.leaves[i % m.leaves.length]} castShadow />
                </group>
              </group>
            </group>
            <group
              ref={(el) => {
                (treeRefs.current[i] ??= { tilt: null, stump: null, logs: null }).stump = el;
              }}
              position={[tree.trunk.x, y, tree.trunk.y]}
              scale={TREE_SIZE * tree.scale}
              visible={false}
            >
              <mesh geometry={STUMP} material={m.trunk} castShadow />
            </group>
            <group
              ref={(el) => {
                (treeRefs.current[i] ??= { tilt: null, stump: null, logs: null }).logs = el;
              }}
              position={[tree.logs.x, ground(tree.logs), tree.logs.y]}
              rotation-y={Math.atan2(fall.x, fall.y) + Math.PI / 2}
              visible={false}
            >
              <mesh geometry={LOG} material={m.log} position={[0, 0.24, -0.26]} castShadow />
              <mesh geometry={LOG} material={m.log} position={[0, 0.24, 0.26]} castShadow />
              <mesh geometry={LOG} material={m.log} position={[0, 0.64, 0]} castShadow />
            </group>
          </group>
        );
      })}

      {camp.traps.map((trap, i) => (
        <group key={`tuzak${i}`} position={[trap.target.x, ground(trap.target), trap.target.y]} rotation-y={trap.yaw}>
          <mesh
            ref={(el) => {
              (trapRefs.current[i] ??= { stake: null, rabbit: null }).stake = el;
            }}
            geometry={STAKE}
            material={m.wood}
            visible={false}
          />
          <mesh
            ref={(el) => {
              (trapRefs.current[i] ??= { stake: null, rabbit: null }).rabbit = el;
            }}
            geometry={RABBIT_LYING}
            material={m.rabbit}
            visible={false}
            castShadow
          />
        </group>
      ))}
    </group>
  );
}
