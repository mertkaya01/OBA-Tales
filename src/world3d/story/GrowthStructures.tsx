/**
 * OBA BÜYÜMESİNİN YAPILARI SAHNEDE — gözcü kulesi, demirci ocağı, ikinci ocak, keçe çadırlar ve Kadim Kemer'in onarımı
 * (content/growth.ts, growthState.ts; yerleri yoldasSites.ts → growth).
 *
 *   · Her yapının üç hâli var: arsa (sıradaki yapının yeri: kazıklar, gerili ip, tabela, birkaç kütük), yapımda
 *     (açıldıktan sonraki ilk saatler: yarım iskelet, iskele, kalas yığını; kurucular yoldasLife.ts → build) ve tamam.
 *   · Demircinin koru titrer, örse vurulunca kıvılcım saçılır (demircinin çizelgesinden: cekic klibinin vuruş anı).
 *   · Kadim Kemer'in Kutada yakasında kırık taş ayağı; kalaslar takipçi sayısıyla karşı kıyıya doğru uzar. Pusluada
 *     açılınca onarılmış taş köprüyü Landmarks çizer, bu iskele kalkar.
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { AdditiveBlending, CircleGeometry, Color, InstancedMesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, type Group, type Mesh } from "three";
import type { Coordinates } from "../../types";
import { box, cone, cylinder, dodeca, merge, ring } from "../geometryKit";
import { groundY } from "../worldScale";
import type { HeroWorld } from "./AnimatedHero";
import type { GrowthView } from "./growthState";
import { yawTo } from "./kutadaSites";
import { YOLDAS_CLIP_LENGTH, yoldasPoseAt } from "./yoldasLife";
import type { YoldasWorld } from "./YoldasCrowd";
import { CAMP_YURT_RADIUS, TOWER_HEIGHT, type GrowthSites } from "./yoldasSites";

// ── Geometriler (yerel: +z ocağa doğru) ────────────────────────────

const H = TOWER_HEIGHT;
const TOWER_LEGS = merge(...[-1.8, 1.8].flatMap((x) => [-1.8, 1.8].map((z) => cylinder(0.26, 0.32, H + 1.6, 5, { at: [x, (H + 1.6) / 2, z] }))));
const TOWER_BRACES = merge(
  box(0.16, 0.16, 5.2, { at: [1.8, H * 0.45, 0], rx: 0.95 }),
  box(0.16, 0.16, 5.2, { at: [-1.8, H * 0.45, 0], rx: -0.95 }),
  box(5.2, 0.16, 0.16, { at: [0, H * 0.45, -1.8], rz: 0.95 }),
  box(5.2, 0.16, 0.16, { at: [0, H * 0.45, 1.8], rz: -0.95 }),
);
const TOWER_DECK = box(4.8, 0.34, 4.8, { at: [0, H - 0.17, 0] });
const TOWER_RAIL = merge(
  box(4.8, 0.14, 0.14, { at: [0, H + 1.0, -2.3] }),
  box(0.14, 0.14, 4.8, { at: [-2.3, H + 1.0, 0] }),
  box(0.14, 0.14, 4.8, { at: [2.3, H + 1.0, 0] }),
  box(1.4, 0.14, 0.14, { at: [-1.7, H + 1.0, 2.3] }),
  box(1.4, 0.14, 0.14, { at: [1.7, H + 1.0, 2.3] }),
);
const TOWER_ROOF_POSTS = merge(...[-2.1, 2.1].flatMap((x) => [-2.1, 2.1].map((z) => cylinder(0.1, 0.12, 3.2, 4, { at: [x, H + 1.6, z] }))));
const TOWER_ROOF = cone(3.9, 2.4, 4, { at: [0, H + 4.4, 0], ry: Math.PI / 4 });
const TOWER_FLAG = merge(cylinder(0.05, 0.05, 2.2, 4, { at: [0, H + 6.5, 0] }), box(0.06, 0.6, 1.1, { at: [0, H + 7.2, 0.55] }));
/** Merdiven: ayağı yerde (6,5 birim ocağa doğru), başı platformun kenarında. */
const LADDER = (() => {
  const bottom = { y: 0, z: 6.5 };
  const top = { y: H, z: 2.2 };
  const length = Math.hypot(top.y - bottom.y, top.z - bottom.z);
  const angle = Math.atan2(bottom.z - top.z, top.y - bottom.y);
  const mid = { y: (top.y + bottom.y) / 2, z: (top.z + bottom.z) / 2 };
  const rails = [-0.5, 0.5].map((x) => box(0.12, length, 0.12, { at: [x, mid.y, mid.z], rx: angle }));
  const rungs = Array.from({ length: 9 }, (_, k) => {
    const u = (k + 0.5) / 9;
    return box(1.0, 0.08, 0.1, { at: [0, bottom.y + (top.y - bottom.y) * u, bottom.z + (top.z - bottom.z) * u] });
  });
  return merge(...rails, ...rungs);
})();
const SCAFFOLD = merge(
  ...[-2.6, 2.6].flatMap((x) => [-2.6, 2.6].map((z) => cylinder(0.07, 0.07, H * 0.8, 4, { at: [x, H * 0.4, z] }))),
  box(5.4, 0.1, 0.1, { at: [0, H * 0.55, -2.6] }),
  box(0.1, 0.1, 5.4, { at: [2.6, H * 0.55, 0] }),
);
const LUMBER = merge(...[0, 1, 2, 3].map((k) => box(4.2, 0.3, 0.5, { at: [0, 0.15 + Math.floor(k / 2) * 0.3, (k % 2) * 0.55 - 0.27 + Math.floor(k / 2) * 0.27] })));

const FORGE = merge(box(2.6, 1.3, 2.2, { at: [0, 0.65, 0] }), box(1.0, 4.2, 1.0, { at: [0, 2.1, -1.2] }), box(1.3, 0.25, 1.3, { at: [0, 4.3, -1.2] }));
const FORGE_HALF = box(2.6, 0.7, 2.2, { at: [0, 0.35, 0] });
const COALS = box(1.8, 0.2, 1.4, { at: [0, 1.36, 0.25] });
const ANVIL = merge(cylinder(0.55, 0.65, 0.9, 7, { at: [0, 0.45, 0] }), box(0.5, 0.36, 1.05, { at: [0, 1.08, 0] }), cone(0.18, 0.5, 4, { at: [0, 1.12, 0.75], rx: Math.PI / 2 }));
const BELLOWS = merge(box(0.9, 0.35, 1.4, { at: [1.75, 0.95, 0.1], rx: 0.15 }), box(0.9, 0.08, 1.2, { at: [1.75, 0.72, 0.1] }));
const LEAN_POSTS = merge(cylinder(0.12, 0.14, 3.4, 5, { at: [-1.9, 1.7, 2.3] }), cylinder(0.12, 0.14, 3.4, 5, { at: [1.9, 1.7, 2.3] }));
const LEAN_ROOF = box(4.8, 0.2, 4.8, { at: [0, 3.55, 0.4], rx: -0.22 });
const TOOL_RACK = merge(box(0.12, 2.2, 0.12, { at: [-1.9, 1.1, -0.9] }), box(0.08, 0.9, 0.08, { at: [-1.75, 1.6, -0.75], rz: 0.2 }), box(0.3, 0.2, 0.2, { at: [-1.67, 1.18, -0.75] }));

const STONES = merge(...ring(9, 2.0).map((p, i) => dodeca(0.5 + (i % 3) * 0.07, { at: [p.x, 0.28, p.z], ry: i })));
const LOGS = merge(box(0.5, 0.45, 3.0, { at: [0, 0.3, 0], ry: 0.6 }), box(0.5, 0.45, 3.0, { at: [0, 0.34, 0], ry: -0.6 }), box(0.45, 0.4, 2.6, { at: [0, 0.6, 0], ry: 1.6 }));
const FLAME = cone(1.0, 2.8, 5, { at: [0, 1.4, 0] });
const FLAME_CORE = cone(0.55, 1.8, 5, { at: [0, 0.9, 0] });
const GLOW = new CircleGeometry(9, 20).rotateX(-Math.PI / 2).translate(0, 0.9, 0);
const FORGE_GLOW = new CircleGeometry(6, 18).rotateX(-Math.PI / 2).translate(0, 0.6, 0.6);

const R = CAMP_YURT_RADIUS;
const YURT_WALL = cylinder(R, R, 2.6, 12, { at: [0, 1.3, 0] });
const YURT_ROOF = merge(cone(R + 0.4, 2.3, 12, { at: [0, 3.75, 0] }), cylinder(0.5, 0.6, 0.35, 8, { at: [0, 4.95, 0] }));
const YURT_DOOR = box(1.4, 2.0, 0.3, { at: [0, 1.0, R] });
const YURT_BAND = cylinder(R + 0.04, R + 0.04, 0.32, 12, { at: [0, 2.15, 0] });
const YURT_FRAME = merge(
  ...ring(10, R).map((p) => box(0.1, 2.6, 0.1, { at: [p.x, 1.3, p.z] })),
  ...ring(8, R * 0.5).map((p) => box(0.08, 0.08, R * 1.15, { at: [p.x, 3.7, p.z], ry: Math.atan2(p.x, p.z), rx: 0.45 })),
);

const STAKES = merge(...ring(4, 3.4, Math.PI / 4).map((p) => cylinder(0.08, 0.1, 1.2, 4, { at: [p.x, 0.6, p.z] })));
const ROPE = merge(
  box(4.8, 0.04, 0.04, { at: [0, 1.0, -2.4] }),
  box(4.8, 0.04, 0.04, { at: [0, 1.0, 2.4] }),
  box(0.04, 0.04, 4.8, { at: [-2.4, 1.0, 0] }),
  box(0.04, 0.04, 4.8, { at: [2.4, 1.0, 0] }),
);
const SIGN = merge(cylinder(0.07, 0.08, 1.8, 4, { at: [3.2, 0.9, 3.2] }), box(1.2, 0.7, 0.1, { at: [3.2, 1.7, 3.25] }));
const PLOT_LOGS = merge(...[0, 1, 2].map((k) => cylinder(0.24, 0.24, 2.4, 6, { at: [-0.5 + k * 0.5, 0.24 + (k === 1 ? 0.4 : 0), -0.6], rz: Math.PI / 2 })));

const SPARKS = 10;
const SPARK = box(0.12, 0.12, 0.12);

// ── Kadim Kemer onarımı: Landmarks → Bridge ile aynı kavis ─────────

const BRIDGE_SEGMENTS = 12;
function bridgeSegments(world: HeroWorld, from: Coordinates, to: Coordinates) {
  const y1 = groundY(world.terrain, from);
  const y2 = groundY(world.terrain, to);
  const deckY = (t: number) => y1 + (y2 - y1) * t + Math.sin(Math.PI * t) * 5 + 0.6;
  return Array.from({ length: BRIDGE_SEGMENTS }, (_, i) => {
    const t0 = i / BRIDGE_SEGMENTS;
    const t1 = (i + 1) / BRIDGE_SEGMENTS;
    const x0 = from.x + (to.x - from.x) * t0;
    const x1 = from.x + (to.x - from.x) * t1;
    const z0 = from.y + (to.y - from.y) * t0;
    const z1 = from.y + (to.y - from.y) * t1;
    const yA = deckY(t0);
    const yB = deckY(t1);
    const run = Math.hypot(x1 - x0, z1 - z0);
    return {
      position: [(x0 + x1) / 2, (yA + yB) / 2, (z0 + z1) / 2] as [number, number, number],
      length: Math.hypot(run, yB - yA) + 0.25,
      pitch: Math.atan2(yB - yA, run),
      heading: Math.atan2(x1 - x0, z1 - z0),
      low: Math.min(yA, yB),
    };
  });
}

// ── Bileşen ────────────────────────────────────────────────────────

export function GrowthStructures({ world, growth, yoldas }: { world: HeroWorld; growth: GrowthView; yoldas: YoldasWorld }) {
  const g: GrowthSites | null = world.sites.yoldas?.growth ?? null;
  const camp = world.sites.yoldas;
  const m = useMemo(
    () => ({
      wood: new MeshLambertMaterial({ color: "#7a5634", flatShading: true }),
      darkWood: new MeshLambertMaterial({ color: "#5d3b22", flatShading: true }),
      plank: new MeshLambertMaterial({ color: "#9a6f42", flatShading: true }),
      fresh: new MeshLambertMaterial({ color: "#c9a46a", flatShading: true }),
      stone: new MeshLambertMaterial({ color: "#8d8a86", flatShading: true }),
      darkStone: new MeshLambertMaterial({ color: "#5f5b58", flatShading: true }),
      iron: new MeshLambertMaterial({ color: "#4a4f57", flatShading: true }),
      leather: new MeshLambertMaterial({ color: "#6b4528", flatShading: true }),
      roof: new MeshLambertMaterial({ color: "#8a3b2e", flatShading: true }),
      banner: new MeshLambertMaterial({ color: "#c4413a", flatShading: true }),
      rope: new MeshLambertMaterial({ color: "#d8c79b", flatShading: true }),
      felt: new MeshLambertMaterial({ color: "#e8dcc4", flatShading: true }),
      feltRoof: new MeshLambertMaterial({ color: "#c9b48c", flatShading: true }),
      door: new MeshLambertMaterial({ color: "#8f2f3a", flatShading: true }),
      band: new MeshLambertMaterial({ color: "#ffffff", flatShading: true }),
      coals: new MeshBasicMaterial({ color: "#ff8a2b" }),
      flame: new MeshBasicMaterial({ color: "#ffb347", transparent: true, opacity: 0.9 }),
      core: new MeshBasicMaterial({ color: "#fff1b8" }),
      glow: new MeshBasicMaterial({ color: "#ff9a40", transparent: true, opacity: 0.22, blending: AdditiveBlending, depthWrite: false }),
      spark: new MeshBasicMaterial({ color: "#ffd27a" }),
    }),
    [],
  );
  useEffect(() => () => Object.values(m).forEach((x) => x.dispose()), [m]);

  const ground = (p: Coordinates) => groundY(world.terrain, p);
  const yurtWalls = useRef<InstancedMesh>(null);
  const yurtRoofs = useRef<InstancedMesh>(null);
  const yurtDoors = useRef<InstancedMesh>(null);
  const yurtBands = useRef<InstancedMesh>(null);
  const yurtFrames = useRef<InstancedMesh>(null);
  const forgeGlow = useRef<Mesh>(null);
  const coals = useRef<Mesh>(null);
  const flame2 = useRef<Group>(null);
  const sparks = useRef<InstancedMesh>(null);
  const scratch = useMemo(() => ({ obj: new Object3D(), color: new Color(), yurtsKey: "", pose: undefined as ReturnType<typeof yoldasPoseAt> | undefined }), []);
  const segments = useMemo(() => (g ? bridgeSegments(world, g.bridge.from, g.bridge.to) : []), [g, world]);

  useFrame(() => {
    if (!g || !camp) return;
    const t = world.uniforms.uTime.value;
    const plan = yoldas.plan();
    // Çadırlar: kullanılanlar (yoldaşların çadır kapılarından).
    const tents = growth.phase.cadirlar;
    if (yurtWalls.current && yurtRoofs.current && yurtDoors.current && yurtBands.current && yurtFrames.current) {
      const used = new Set<number>();
      if ((tents === "tamam" || tents === "yapim") && plan) {
        for (const mem of plan.members.values()) {
          if (!mem.yurt) continue;
          const k = g.yurts.findIndex((y) => y.door === mem.yurt);
          if (k >= 0) used.add(k);
        }
      }
      const list = [...used].sort((a, b) => a - b);
      const key = `${tents}:${list.join(",")}`;
      if (key !== scratch.yurtsKey) {
        scratch.yurtsKey = key;
        const { obj, color } = scratch;
        const building = tents === "yapim";
        list.forEach((k, i) => {
          const y = g.yurts[k];
          obj.position.set(y.center.x, ground(y.center), y.center.y);
          obj.rotation.set(0, y.yaw, 0);
          obj.updateMatrix();
          for (const mesh of [yurtWalls.current!, yurtRoofs.current!, yurtDoors.current!, yurtBands.current!, yurtFrames.current!]) mesh.setMatrixAt(i, obj.matrix);
          yurtBands.current!.setColorAt(i, color.set(BAND_COLORS[k % BAND_COLORS.length]));
        });
        // Yapımdayken ilk üç çadır yalnızca kafes, gerisi henüz yok; tamamlanınca hepsi keçe.
        const felt = building ? 0 : list.length;
        const frames = building ? Math.min(3, list.length) : 0;
        for (const mesh of [yurtWalls.current, yurtRoofs.current, yurtDoors.current, yurtBands.current]) {
          mesh.count = felt;
          mesh.instanceMatrix.needsUpdate = true;
        }
        if (yurtBands.current.instanceColor) yurtBands.current.instanceColor.needsUpdate = true;
        yurtFrames.current.count = frames;
        yurtFrames.current.instanceMatrix.needsUpdate = true;
      }
    }
    // Demirci: kor titrer; örse vurunca kıvılcım.
    const flick = 0.85 + 0.15 * Math.sin(t * 9.1) * Math.sin(t * 5.3 + 1.2);
    if (coals.current) coals.current.scale.y = flick;
    if (forgeGlow.current) (forgeGlow.current.material as MeshBasicMaterial).opacity = 0.16 + 0.08 * flick;
    if (flame2.current) {
      flame2.current.scale.set(1 + 0.08 * Math.sin(t * 7.3), 0.9 + 0.18 * Math.sin(t * 11.1) * Math.sin(t * 3.7), 1 + 0.08 * Math.cos(t * 6.1));
      flame2.current.rotation.y = t * 0.6;
    }
    const sp = sparks.current;
    if (sp) {
      let strike = -1;
      if (growth.phase.demirci === "tamam" && plan) {
        const smith = [...plan.growthJobs].filter(([, j]) => j.kind === "demirci").map(([id]) => id).sort()[0];
        const tl = smith ? plan.timelines.get(smith) : undefined;
        if (tl) {
          const pose = (scratch.pose = yoldasPoseAt(tl, world.story.seconds, scratch.pose));
          if (pose.clip === "cekic" && Math.hypot(pose.x - g.smithy.smith.at.x, pose.z - g.smithy.smith.at.y) < 1.5) {
            const phase = pose.clipTime % YOLDAS_CLIP_LENGTH.cekic;
            if (phase >= 0.34 && phase < 0.75) strike = phase - 0.34;
          }
        }
      }
      sp.visible = strike >= 0;
      if (strike >= 0) {
        const { obj } = scratch;
        const base = { x: g.smithy.anvil.x, y: ground(g.smithy.anvil) + 1.3, z: g.smithy.anvil.y };
        for (let k = 0; k < SPARKS; k++) {
          const a = (k / SPARKS) * Math.PI * 2 + k * 0.7;
          const v = 2.2 + (k % 3) * 0.9;
          obj.position.set(base.x + Math.cos(a) * v * strike, base.y + 4.5 * strike - 9 * strike * strike, base.z + Math.sin(a) * v * strike);
          obj.scale.setScalar(Math.max(0.1, 1 - strike * 2));
          obj.updateMatrix();
          sp.setMatrixAt(k, obj.matrix);
        }
        sp.instanceMatrix.needsUpdate = true;
      }
    }
  });

  if (!g || !camp) return null;
  const phase = growth.phase;
  const toFire = (p: Coordinates) => yawTo(p, camp.fire);

  /** Sıradaki yapının yeri: kazıklar, ip, tabela, kütükler. */
  const plot = (at: Coordinates, yaw: number) => (
    <group position={[at.x, ground(at), at.y]} rotation-y={yaw}>
      <mesh geometry={STAKES} material={m.wood} castShadow />
      <mesh geometry={ROPE} material={m.rope} />
      <mesh geometry={SIGN} material={m.plank} castShadow />
      <mesh geometry={PLOT_LOGS} material={m.darkWood} castShadow />
    </group>
  );

  const tower = g.tower;
  const smithy = g.smithy;
  const towerYaw = toFire(tower.center);
  const smithYaw = toFire(smithy.forge);
  const bridgeOn = !growth.pusluadaOpen && (phase["kemer-onarimi"] !== "yok" || phase.pusluada !== "yok");
  const laid = phase["kemer-onarimi"] === "yapim" || phase["kemer-onarimi"] === "tamam" ? growth.bridge * BRIDGE_SEGMENTS : 0;

  return (
    <group>
      {/* Gözcü kulesi */}
      {phase.kule === "arsa" && plot(tower.center, towerYaw)}
      {(phase.kule === "yapim" || phase.kule === "tamam") && (
        <group position={[tower.center.x, ground(tower.center), tower.center.y]} rotation-y={towerYaw}>
          {phase.kule === "tamam" ? (
            <>
              <mesh geometry={TOWER_LEGS} material={m.wood} castShadow />
              <mesh geometry={TOWER_BRACES} material={m.darkWood} castShadow />
              <mesh geometry={TOWER_DECK} material={m.plank} castShadow receiveShadow />
              <mesh geometry={TOWER_RAIL} material={m.darkWood} castShadow />
              <mesh geometry={TOWER_ROOF_POSTS} material={m.wood} castShadow />
              <mesh geometry={TOWER_ROOF} material={m.roof} castShadow />
              <mesh geometry={TOWER_FLAG} material={m.banner} castShadow />
              <mesh geometry={LADDER} material={m.wood} castShadow />
            </>
          ) : (
            <>
              <mesh geometry={TOWER_LEGS} material={m.fresh} scale={[1, 0.72, 1]} castShadow />
              <mesh geometry={TOWER_BRACES} material={m.fresh} scale={[1, 0.72, 1]} castShadow />
              <mesh geometry={SCAFFOLD} material={m.darkWood} castShadow />
              <mesh geometry={LUMBER} material={m.fresh} position={[4.6, 0, -1]} castShadow />
            </>
          )}
        </group>
      )}

      {/* Demirci ocağı */}
      {phase.demirci === "arsa" && plot(smithy.forge, smithYaw)}
      {(phase.demirci === "yapim" || phase.demirci === "tamam") && (
        <group position={[smithy.forge.x, ground(smithy.forge), smithy.forge.y]} rotation-y={smithYaw}>
          {phase.demirci === "tamam" ? (
            <>
              <mesh geometry={FORGE} material={m.stone} castShadow receiveShadow />
              <mesh ref={coals} geometry={COALS} material={m.coals} />
              <mesh ref={forgeGlow} geometry={FORGE_GLOW} material={m.glow} renderOrder={2} />
              <mesh geometry={BELLOWS} material={m.leather} castShadow />
              <mesh geometry={LEAN_POSTS} material={m.wood} castShadow />
              <mesh geometry={LEAN_ROOF} material={m.darkWood} castShadow />
              <mesh geometry={TOOL_RACK} material={m.iron} castShadow />
              <mesh geometry={ANVIL} material={m.iron} position={[0, 0, 3.2]} castShadow />
            </>
          ) : (
            <>
              <mesh geometry={FORGE_HALF} material={m.stone} castShadow />
              <mesh geometry={LEAN_POSTS} material={m.fresh} castShadow />
              <mesh geometry={LUMBER} material={m.fresh} position={[3.6, 0, -1.5]} castShadow />
            </>
          )}
        </group>
      )}
      <instancedMesh ref={sparks} args={[SPARK, m.spark, SPARKS]} visible={false} frustumCulled={false} raycast={() => null} />

      {/* İkinci ocak */}
      {phase["ikinci-ocak"] === "arsa" && plot(g.camp2.fire, toFire(g.camp2.fire))}
      {(phase["ikinci-ocak"] === "yapim" || phase["ikinci-ocak"] === "tamam") && (
        <group position={[g.camp2.fire.x, ground(g.camp2.fire), g.camp2.fire.y]}>
          <mesh geometry={STONES} material={m.darkStone} castShadow />
          <mesh geometry={LOGS} material={m.darkWood} castShadow />
          {phase["ikinci-ocak"] === "tamam" ? (
            <>
              <group ref={flame2}>
                <mesh geometry={FLAME} material={m.flame} />
                <mesh geometry={FLAME_CORE} material={m.core} />
              </group>
              <mesh geometry={GLOW} material={m.glow} renderOrder={2} />
            </>
          ) : (
            <mesh geometry={LUMBER} material={m.fresh} position={[4.5, 0, 0]} castShadow />
          )}
        </group>
      )}

      {/* Keçe çadırlar */}
      {phase.cadirlar === "arsa" && g.yurts[0] && plot(g.yurts[0].center, g.yurts[0].yaw)}
      <instancedMesh ref={yurtWalls} args={[YURT_WALL, m.felt, Math.max(1, g.yurts.length)]} castShadow receiveShadow frustumCulled={false} raycast={() => null} />
      <instancedMesh ref={yurtRoofs} args={[YURT_ROOF, m.feltRoof, Math.max(1, g.yurts.length)]} castShadow frustumCulled={false} raycast={() => null} />
      <instancedMesh ref={yurtDoors} args={[YURT_DOOR, m.door, Math.max(1, g.yurts.length)]} frustumCulled={false} raycast={() => null} />
      <instancedMesh ref={yurtBands} args={[YURT_BAND, m.band, Math.max(1, g.yurts.length)]} frustumCulled={false} raycast={() => null} />
      <instancedMesh ref={yurtFrames} args={[YURT_FRAME, m.fresh, Math.max(1, g.yurts.length)]} castShadow frustumCulled={false} raycast={() => null} />

      {/* Kadim Kemer onarımı */}
      {phase["kemer-onarimi"] === "arsa" && plot(g.bridge.head.at, g.bridge.head.yaw)}
      {bridgeOn && (
        <group>
          <mesh material={m.darkStone} position={[g.bridge.from.x, ground(g.bridge.from) + 0.6, g.bridge.from.y]} rotation-y={segments[0]?.heading ?? 0} castShadow>
            <boxGeometry args={[4.8, 2.0, 3.0]} />
          </mesh>
          {segments.map((s, i) => {
            const part = Math.max(0, Math.min(1, laid - i));
            if (part <= 0) return null;
            return (
              <group key={i} position={s.position} rotation={[0, s.heading, 0]}>
                <mesh material={i + 1 > laid ? m.fresh : m.plank} rotation-x={-s.pitch} position={[0, 0, -(1 - part) * s.length * 0.5]} scale={[1, 1, part]} castShadow receiveShadow>
                  <boxGeometry args={[4.2, 0.4, s.length]} />
                </mesh>
                {i % 2 === 0 && (
                  <mesh material={m.darkWood} position={[0, (s.low - s.position[1] - 7) / 2, 0]} castShadow>
                    <boxGeometry args={[3.6, Math.max(1, s.position[1] - s.low + 7), 0.3]} />
                  </mesh>
                )}
              </group>
            );
          })}
          <group position={[g.bridge.pile.x, ground(g.bridge.pile), g.bridge.pile.y]} rotation-y={g.bridge.head.yaw}>
            <mesh geometry={LUMBER} material={m.fresh} castShadow />
            <mesh geometry={LUMBER} material={m.plank} position={[0, 0.6, 0.2]} castShadow />
          </group>
        </group>
      )}
    </group>
  );
}

const BAND_COLORS = ["#8f2f3a", "#2f5f7a", "#7a5a2a", "#4f6b3a", "#6a3f7a", "#a0522d", "#3a4f6b"];
