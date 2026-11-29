/**
 * TALİM MEYDANI SAHNEDE — obanın yanındaki alan (yeri: kutadaSites.ts → training, düzeni: training.ts).
 *
 *   · Ezilmiş toprak zemin, üç yanda alçak çit, girişte iki sancak, her şeridin durulan yerinde taş halka.
 *   · Saman kuklalar (direğe çakılı, kollu, çuval başlı, göğsünde kırmızı hedef), okçuluk hedefi (renkli halkalı
 *     tahta), buz taşı (tepesinde parlayan kristal: Lavanta Kalkanı'na buz fırlatır).
 *   · Kuklalar gösterilerin isabetlerine tepki verir (training.ts → dummyState): vuruşta tabanından sallanır, ateşte
 *     alev alır ve kararır, oklar gövdeye ya da hedefe saplanıp bir süre kalır, buz değince kırağı tutar.
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  ConeGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OctahedronGeometry,
  Quaternion,
  Vector3,
  BufferGeometry,
  type Mesh,
} from "three";
import { box, cylinder, merge, place } from "../geometryKit";
import { groundY } from "../worldScale";
import type { HeroWorld } from "./AnimatedHero";
import { placeAt, SKILLS } from "./combat";
import type { TrainingProp, TrainingSite } from "./kutadaSites";
import { activePerformances } from "./performanceList";
import { ARROW_STAY, dummyState, emptyState, FIELD, fieldPoint, type DummyState, type WorldImpact } from "./training";

// ── Geometriler (renk köşelerde, her biri tek çizim) ───────────────

/** Parçayı tek renge boyar (birleştirmeden önce). */
function paint(g: BufferGeometry, hex: string): BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  const c = new Color(hex);
  const n = geo.getAttribute("position").count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute("color", new Float32BufferAttribute(colors, 3));
  return geo;
}

const WOOD = "#7a5434";
const DARK_WOOD = "#4e3523";
const STRAW = "#d9b45e";
const ROPE = "#8a5a2b";

/** Saman kukla (taban y = 0, yüzü +z): taban, direk, saman gövde, ip bantlar, kollar, çuval baş, göğüste hedef. */
function dummyGeometry(): BufferGeometry {
  return merge(
    paint(cylinder(1.1, 1.25, 0.35, 8, { at: [0, 0.17, 0] }), DARK_WOOD),
    paint(cylinder(0.24, 0.28, 5.6, 6, { at: [0, 2.8, 0] }), WOOD),
    paint(cylinder(0.95, 1.05, 2.6, 8, { at: [0, 3.5, 0] }), STRAW),
    paint(cylinder(1.0, 1.08, 0.18, 8, { at: [0, 2.5, 0] }), ROPE),
    paint(cylinder(1.0, 1.06, 0.18, 8, { at: [0, 4.4, 0] }), ROPE),
    paint(box(3.8, 0.34, 0.34, { at: [0, 4.55, 0] }), WOOD),
    paint(cylinder(0.34, 0.34, 0.55, 6, { rz: Math.PI / 2, at: [1.95, 4.55, 0] }), STRAW),
    paint(cylinder(0.34, 0.34, 0.55, 6, { rz: Math.PI / 2, at: [-1.95, 4.55, 0] }), STRAW),
    paint(place(new IcosahedronGeometry(0.8, 1), { at: [0, 5.75, 0] }), "#c8a877"),
    paint(box(0.16, 0.16, 0.06, { at: [-0.26, 5.86, 0.74] }), "#3a2a1e"),
    paint(box(0.16, 0.16, 0.06, { at: [0.26, 5.86, 0.74] }), "#3a2a1e"),
    paint(box(0.72, 0.72, 0.08, { rz: Math.PI / 4, at: [0, 3.7, 1.03] }), "#b8322a"),
    paint(box(0.3, 0.3, 0.1, { rz: Math.PI / 4, at: [0, 3.7, 1.06] }), "#f0e6d0"),
  );
}

/** Okçuluk hedefi (yüzü +z): iki ayak ve arka destek, saman tahta, renkli halkalar. */
const TARGET_CENTER = 3.7;
function targetGeometry(): BufferGeometry {
  return merge(
    paint(box(0.26, 5.0, 0.26, { rz: 0.16, at: [-1.0, 2.3, 0.1] }), WOOD),
    paint(box(0.26, 5.0, 0.26, { rz: -0.16, at: [1.0, 2.3, 0.1] }), WOOD),
    paint(box(0.24, 4.4, 0.24, { rx: -0.45, at: [0, 2.0, -1.0] }), WOOD),
    paint(cylinder(1.95, 1.95, 0.4, 18, { rx: Math.PI / 2, at: [0, TARGET_CENTER, 0] }), "#efe6cf"),
    paint(cylinder(1.5, 1.5, 0.08, 18, { rx: Math.PI / 2, at: [0, TARGET_CENTER, 0.22] }), "#2f5fb0"),
    paint(cylinder(1.05, 1.05, 0.08, 18, { rx: Math.PI / 2, at: [0, TARGET_CENTER, 0.26] }), "#c03a2c"),
    paint(cylinder(0.52, 0.52, 0.08, 14, { rx: Math.PI / 2, at: [0, TARGET_CENTER, 0.3] }), "#f2c84b"),
  );
}

/** Buz taşı: altıgen taş, rün bandı (kristal ayrı, kendi ışığıyla). */
function totemGeometry(): BufferGeometry {
  return merge(
    paint(cylinder(0.85, 1.15, 3.8, 6, { at: [0, 1.9, 0] }), "#6e7c8f"),
    paint(cylinder(0.9, 0.9, 0.22, 6, { at: [0, 3.1, 0] }), "#9fb3c8"),
    paint(cylinder(0.6, 0.85, 0.4, 6, { at: [0, 4.0, 0] }), "#56637a"),
  );
}

// ── Kuklalar ───────────────────────────────────────────────────────

const FLAMES_PER = 9;
const ARROWS_PER = 6;
const UP = new Vector3(0, 1, 0);
const M = new Matrix4();
const L = new Matrix4();
const Q = new Quaternion();
const P = new Vector3();
const S = new Vector3();
const AXIS = new Vector3();
const YAW = new Quaternion();
const HIDDEN = new Matrix4().makeScale(0, 0, 0);

const hash = (i: number, k = 0) => {
  const s = Math.sin(i * 127.1 + k * 311.7 + 0.5) * 43758.5453;
  return s - Math.floor(s);
};

interface PropView {
  prop: TrainingProp;
  ground: number;
  state: DummyState;
}

export function TrainingGround({ world }: { world: HeroWorld }) {
  const site = world.sites.training;
  if (!site) return null;
  return <TrainingField site={site} world={world} />;
}

function TrainingField({ site, world }: { site: TrainingSite; world: HeroWorld }) {
  const { terrain } = world;
  const assets = useMemo(() => {
    const lambert = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
    return {
      lambert,
      dummy: dummyGeometry(),
      target: targetGeometry(),
      totem: totemGeometry(),
      crystalGeo: new OctahedronGeometry(0.8, 0).scale(1, 1.7, 1),
      crystal: new MeshBasicMaterial({ color: "#bdf4ff" }),
      haloGeo: new IcosahedronGeometry(1, 1),
      halo: new MeshBasicMaterial({ color: "#7fe6ff", transparent: true, opacity: 0.35, blending: AdditiveBlending, depthWrite: false }),
      ground: groundPatch(site, terrain),
      groundMat: new MeshLambertMaterial({ vertexColors: true, flatShading: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      fence: fenceGeometry(site, terrain),
      // Alev gündüz de seçilsin: dışta düz kırmızı-turuncu, içte parlayan sarı, üstte duman.
      flameGeo: new ConeGeometry(0.55, 1, 5).translate(0, 0.5, 0),
      flame: new MeshBasicMaterial({ color: "#e8461c" }),
      flameCore: new MeshBasicMaterial({ color: "#ffe066", transparent: true, opacity: 0.95, blending: AdditiveBlending, depthWrite: false }),
      smokeGeo: new IcosahedronGeometry(1, 0),
      smoke: new MeshLambertMaterial({ color: "#4a4440", transparent: true, opacity: 0.55, depthWrite: false, flatShading: true }),
      charGeo: merge(cylinder(1.02, 1.12, 2.7, 8, { at: [0, 3.5, 0] }), place(new IcosahedronGeometry(0.84, 1), { at: [0, 5.75, 0] }), box(3.9, 0.4, 0.4, { at: [0, 4.55, 0] })),
      char: new MeshLambertMaterial({ color: "#24160e", transparent: true, opacity: 0, depthWrite: false, flatShading: true }),
      frost: new MeshBasicMaterial({ color: "#bff3ff", transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }),
      shaftGeo: new BoxGeometry(0.11, 0.11, 1.9).translate(0, 0, 0.55),
      shaft: new MeshLambertMaterial({ color: "#d9c08f", flatShading: true }),
      fletchGeo: new BoxGeometry(0.34, 0.34, 0.3).translate(0, 0, 1.35),
      fletch: new MeshLambertMaterial({ color: "#f4f1e6", flatShading: true }),
    };
  }, [site, terrain]);
  useEffect(
    () => () => {
      for (const value of Object.values(assets)) value.dispose();
    },
    [assets],
  );

  const views = useMemo<PropView[]>(
    () => site.props.map((prop) => ({ prop, ground: groundY(terrain, prop.at), state: emptyState() })),
    [site, terrain],
  );
  const reactive = useMemo(() => views.filter((v) => v.prop.kind !== "buz-tasi"), [views]);
  const groups = useRef<(Group | null)[]>([]);
  const chars = useRef<(Mesh | null)[]>([]);
  const frosts = useRef<(Mesh | null)[]>([]);
  const flamesRef = useRef<InstancedMesh>(null);
  const coresRef = useRef<InstancedMesh>(null);
  const smokeRef = useRef<InstancedMesh>(null);
  const shaftsRef = useRef<InstancedMesh>(null);
  const fletchRef = useRef<InstancedMesh>(null);
  const crystalRef = useRef<Mesh>(null);
  const haloRef = useRef<Mesh>(null);
  const impacts = useRef<WorldImpact[]>([]);
  const totem = views.find((v) => v.prop.kind === "buz-tasi");
  const charMaterials = useMemo(() => reactive.map(() => assets.char.clone()), [reactive, assets]);
  const frostMaterials = useMemo(() => reactive.map(() => assets.frost.clone()), [reactive, assets]);
  useEffect(
    () => () => {
      charMaterials.forEach((m) => m.dispose());
      frostMaterials.forEach((m) => m.dispose());
    },
    [charMaterials, frostMaterials],
  );

  useFrame(() => {
    const t = world.uniforms.uTime.value;
    // Gösterilerin isabetleri dünyada (kukla kendine yakın düşenlere tepki verir).
    const list = impacts.current;
    list.length = 0;
    for (const perf of activePerformances(world.story, t)) {
      const a = perf.anchor;
      if (!a) continue;
      for (const h of SKILLS[perf.skill].impacts) {
        const p = placeAt(a, h.ahead, h.left, h.up);
        list.push({ at: perf.start + h.at, x: p.x, z: p.z, power: h.power, kind: h.kind, dur: h.dur, fromX: a.x, fromZ: a.z });
      }
    }
    const flames = flamesRef.current;
    const cores = coresRef.current;
    const smoke = smokeRef.current;
    const shafts = shaftsRef.current;
    const fletches = fletchRef.current;
    if (!flames || !cores || !smoke || !shafts || !fletches) return;
    reactive.forEach((v, i) => {
      const g = groups.current[i];
      if (!g) return;
      const st = dummyState({ x: v.prop.at.x, z: v.prop.at.y }, list, t, v.state);
      // Tabandan, vuruşun geldiği yönün tersine sallanır.
      AXIS.set(st.dirZ, 0, -st.dirX).normalize();
      Q.setFromAxisAngle(AXIS, st.wobble);
      YAW.setFromAxisAngle(UP, v.prop.yaw);
      g.quaternion.copy(Q).multiply(YAW);
      g.updateMatrixWorld();
      charMaterials[i].opacity = st.char * 0.8;
      frostMaterials[i].opacity = st.frost * 0.55;
      const charMesh = chars.current[i];
      if (charMesh) charMesh.visible = st.char > 0.01 && v.prop.kind === "kukla";
      const frostMesh = frosts.current[i];
      if (frostMesh) frostMesh.visible = st.frost > 0.01;
      // Alevler gövdenin çevresinde dalgalanır, içlerinde sarı çekirdek; üstte kara duman yükselir.
      for (let k = 0; k < FLAMES_PER; k++) {
        const j = i * FLAMES_PER + k;
        if (st.fire <= 0.01) {
          flames.setMatrixAt(j, HIDDEN);
          cores.setMatrixAt(j, HIDDEN);
          smoke.setMatrixAt(j, HIDDEN);
          continue;
        }
        const ang = (k / FLAMES_PER) * Math.PI * 2 + t * 1.5;
        const h = (1.4 + 1.8 * Math.abs(Math.sin(t * 9 + k * 2.1))) * st.fire;
        const y = k % 3 === 0 ? 5.1 : 2.2 + (k % 3) * 0.8;
        P.set(Math.cos(ang) * 0.95, y, Math.sin(ang) * 0.95).applyMatrix4(g.matrixWorld);
        S.set(1, h, 1);
        flames.setMatrixAt(j, M.compose(P, Q.identity(), S));
        S.set(0.55, h * 0.75, 0.55);
        cores.setMatrixAt(j, M.compose(P, Q.identity(), S));
        const c = (t * 0.7 + hash(k, 20)) % 1;
        P.set((hash(k, 21) - 0.5) * 1.6, 6.2 + c * 6, (hash(k, 22) - 0.5) * 1.6).applyMatrix4(g.matrixWorld);
        const r = (0.5 + c * 1.4) * st.fire;
        S.set(r, r, r);
        smoke.setMatrixAt(j, M.compose(P, Q.identity(), S));
      }
      // Saplanan oklar: kuklada gövdeye, hedefte tahtaya; yerleri karıştırıcıdan.
      for (let k = 0; k < ARROWS_PER; k++) {
        const j = i * ARROWS_PER + k;
        const arrow = st.arrows[k];
        if (!arrow || t - arrow.at > ARROW_STAY) {
          shafts.setMatrixAt(j, HIDDEN);
          fletches.setMatrixAt(j, HIDDEN);
          continue;
        }
        const isTarget = v.prop.kind === "hedef";
        const rx = (hash(arrow.seed, 1) - 0.5) * (isTarget ? 2.0 : 1.0);
        const ry = (hash(arrow.seed, 2) - 0.5) * (isTarget ? 2.0 : 1.3) + (isTarget ? TARGET_CENTER : 3.6);
        const rz = isTarget ? 0.34 : 0.95;
        L.compose(P.set(rx, ry, rz), Q.setFromAxisAngle(AXIS.set(hash(arrow.seed, 3) - 0.5, hash(arrow.seed, 4) - 0.5, 0).normalize(), 0.18), S.set(1, 1, 1));
        M.multiplyMatrices(g.matrixWorld, L);
        shafts.setMatrixAt(j, M);
        fletches.setMatrixAt(j, M);
      }
    });
    flames.instanceMatrix.needsUpdate = true;
    cores.instanceMatrix.needsUpdate = true;
    smoke.instanceMatrix.needsUpdate = true;
    shafts.instanceMatrix.needsUpdate = true;
    fletches.instanceMatrix.needsUpdate = true;
    // Buz taşının kristali yavaşça döner ve nabız gibi parlar.
    if (crystalRef.current && haloRef.current && totem) {
      crystalRef.current.rotation.y = t * 0.8;
      crystalRef.current.position.y = totem.ground + 5.0 + 0.15 * Math.sin(t * 2);
      haloRef.current.position.copy(crystalRef.current.position);
      haloRef.current.scale.setScalar(1.3 + 0.15 * Math.sin(t * 3));
    }
  });

  return (
    <group>
      <mesh geometry={assets.ground} material={assets.groundMat} receiveShadow />
      <mesh geometry={assets.fence} material={assets.lambert} castShadow />
      {reactive.map((v, i) => (
        <group
          key={i}
          ref={(g) => {
            groups.current[i] = g;
          }}
          position={[v.prop.at.x, v.ground - 0.1, v.prop.at.y]}
          rotation={[0, v.prop.yaw, 0]}
        >
          <mesh geometry={v.prop.kind === "hedef" ? assets.target : assets.dummy} material={assets.lambert} castShadow />
          {v.prop.kind === "kukla" && (
            <mesh
              ref={(m) => {
                chars.current[i] = m;
              }}
              geometry={assets.charGeo}
              material={charMaterials[i]}
              visible={false}
            />
          )}
          <mesh
            ref={(m) => {
              frosts.current[i] = m;
            }}
            geometry={assets.charGeo}
            material={frostMaterials[i]}
            visible={false}
          />
        </group>
      ))}
      {totem && (
        <group position={[totem.prop.at.x, totem.ground - 0.1, totem.prop.at.y]}>
          <mesh geometry={assets.totem} material={assets.lambert} castShadow />
        </group>
      )}
      {totem && <mesh ref={crystalRef} position={[totem.prop.at.x, totem.ground + 5, totem.prop.at.y]} geometry={assets.crystalGeo} material={assets.crystal} />}
      {totem && <mesh ref={haloRef} position={[totem.prop.at.x, totem.ground + 5, totem.prop.at.y]} geometry={assets.haloGeo} material={assets.halo} />}
      <instancedMesh ref={flamesRef} args={[assets.flameGeo, assets.flame, Math.max(1, reactive.length * FLAMES_PER)]} frustumCulled={false} />
      <instancedMesh ref={coresRef} args={[assets.flameGeo, assets.flameCore, Math.max(1, reactive.length * FLAMES_PER)]} frustumCulled={false} />
      <instancedMesh ref={smokeRef} args={[assets.smokeGeo, assets.smoke, Math.max(1, reactive.length * FLAMES_PER)]} frustumCulled={false} />
      <instancedMesh ref={shaftsRef} args={[assets.shaftGeo, assets.shaft, Math.max(1, reactive.length * ARROWS_PER)]} frustumCulled={false} />
      <instancedMesh ref={fletchRef} args={[assets.fletchGeo, assets.fletch, Math.max(1, reactive.length * ARROWS_PER)]} frustumCulled={false} />
    </group>
  );
}

// ── Zemin ve çit ───────────────────────────────────────────────────

const GRID = 2.4;

/** Ezilmiş toprak: alanın üstünde araziyi izleyen ızgara, renkler hafif dalgalı, kenarları çimene karışır. */
function groundPatch(site: TrainingSite, terrain: HeroWorld["terrain"]): BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const dirt = new Color("#a48c62");
  const dark = new Color("#8a7350");
  const c = new Color();
  const back = FIELD.back - 1;
  const front = FIELD.front + 1;
  const side = FIELD.side + 1;
  const cols = Math.ceil((front - back) / GRID);
  const rows = Math.ceil((2 * side) / GRID);
  const vertex = (i: number, j: number) => {
    const a = back + (i / cols) * (front - back);
    const l = -side + (j / rows) * 2 * side;
    const w = fieldPoint(site.field, a, l);
    const y = groundY(terrain, { x: w.x, y: w.z }) + 0.06;
    c.copy(dirt).lerp(dark, hash(i * 31 + j, 5) * 0.6);
    return { x: w.x, y, z: w.z, r: c.r, g: c.g, b: c.b };
  };
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const q = [vertex(i, j), vertex(i + 1, j), vertex(i + 1, j + 1), vertex(i, j + 1)];
      for (const k of [0, 1, 2, 0, 2, 3]) {
        positions.push(q[k].x, q[k].y, q[k].z);
        colors.push(q[k].r, q[k].g, q[k].b);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

/** Çit: önde ve iki yanda direkler ve iki kat kiriş; arkası (obaya bakan yan) açık, girişte iki sancak. */
function fenceGeometry(site: TrainingSite, terrain: HeroWorld["terrain"]): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const at = (a: number, l: number) => {
    const w = fieldPoint(site.field, a, l);
    return { x: w.x, z: w.z, y: groundY(terrain, { x: w.x, y: w.z }) };
  };
  const run = (a0: number, l0: number, a1: number, l1: number) => {
    const len = Math.hypot(a1 - a0, l1 - l0);
    const n = Math.max(1, Math.round(len / 4.4));
    const pts = Array.from({ length: n + 1 }, (_, i) => at(a0 + ((a1 - a0) * i) / n, l0 + ((l1 - l0) * i) / n));
    for (const p of pts) parts.push(paint(box(0.34, 2.3, 0.34, { at: [p.x, p.y + 1.1, p.z] }), "#6b4a2a"));
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const q = pts[i + 1];
      const dx = q.x - p.x;
      const dz = q.z - p.z;
      const d = Math.hypot(dx, dz);
      const yaw = Math.atan2(dx, dz);
      for (const h of [0.85, 1.65]) {
        const pitch = Math.atan2(q.y - p.y, d);
        parts.push(paint(box(0.14, 0.16, d, { rx: -pitch, ry: yaw, at: [(p.x + q.x) / 2, (p.y + q.y) / 2 + h, (p.z + q.z) / 2] }), WOOD));
      }
    }
  };
  run(FIELD.front, FIELD.side, FIELD.front, -FIELD.side);
  run(FIELD.back, FIELD.side, FIELD.front, FIELD.side);
  run(FIELD.back, -FIELD.side, FIELD.front, -FIELD.side);
  // Girişte iki sancak: direk ve mor-altın bayrak.
  for (const l of [FIELD.side, -FIELD.side]) {
    const p = at(FIELD.back, l);
    parts.push(paint(box(0.32, 7.5, 0.32, { at: [p.x, p.y + 3.75, p.z] }), DARK_WOOD));
    parts.push(paint(box(0.12, 2.6, 1.6, { at: [p.x, p.y + 6.0, p.z + 0.85] }), "#5a3a9a"));
    parts.push(paint(box(0.14, 0.4, 1.6, { at: [p.x, p.y + 4.6, p.z + 0.85] }), "#ffd23f"));
  }
  // Her şeridin durulan yerinde taş halka.
  for (const stand of Object.values(site.stands)) {
    for (let k = 0; k < 7; k++) {
      const ang = (k / 7) * Math.PI * 2;
      const x = stand.at.x + Math.cos(ang) * 1.7;
      const z = stand.at.y + Math.sin(ang) * 1.7;
      parts.push(paint(box(0.5, 0.25, 0.4, { ry: ang, at: [x, groundY(terrain, { x, y: z }) + 0.12, z] }), "#9a958c"));
    }
  }
  return merge(...parts);
}

