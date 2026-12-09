/**
 * YETENEK EFEKTLERİ — kahramanların gösterilerindeki 3D efektler (combat.ts → FxEvent).
 *
 *   · Her efekt yalnızca zamana bağlıdır (gösterinin başından geçen süre): kare atlansa, stüdyoda geri sarılsa da
 *     aynı an aynı görüntüyü verir. Kıvılcım, kor ve kırıklar da önceden belli yollarda uçar (karıştırıcıyla).
 *   · Okunaklılık: her efektin beyaz bir çekirdeği ve kahramanın renginde bir halesi var; izler şerit (ribbon) olarak
 *     kuyruğa doğru incelir; düşecek yıldızların yeri önceden yerde halkayla belli olur.
 *   · Işıklar toplanır (additive): piksel hattı onları dünya pikseline oturtur, gece kendiliğinden parlar.
 *   · Renkler kahramanın kendi rampasından (fxCatalog.ts → RAMPS): Gün Kılıcı güneş, lavanta, yıldız, alev; konuk
 *     okçu utkumataraci aynı okçu efektlerini fener sarısıyla (olaydaki ramp) çizer. Takipçilerin sınıf setleri
 *     nadirliğin rengiyle boyanır (gösterinin tint'i → tintFx): sıradan gri, nadir mavi, destansı mor, efsanevi altın.
 *   · Vuruşlarda ekran sarsılır (screenShake → piksel hattı), hareket azaltma açıkken sarsıntı yok.
 *
 * Bir gösteri bitince (ve son efekti de sönünce) bileşenleri kalkar; sahnede gösteri yokken hiçbir şey çizilmez.
 */
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AdditiveBlending,
  BoxGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  IcosahedronGeometry,
  InstancedMesh,
  LineBasicMaterial,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  Shape,
  ShaderMaterial,
  ShapeGeometry,
  SphereGeometry,
  BufferGeometry,
  Vector3,
  type Group,
  type LineSegments,
  type Mesh,
} from "three";
import { LANDMARKS } from "../../content/sites";
import { RAMPS } from "../../game/fx/fxCatalog";
import { CHARACTER_SIZE } from "../characters/instanceData";
import { screenShake } from "../screenShake";
import { merge } from "../geometryKit";
import { groundY } from "../worldScale";
import type { HeroWorld } from "./AnimatedHero";
import { crownHeight } from "./crown";
import { BLINK, CONSTELLATION, placeAt, shakeAt, SKILLS, starImpact, tintFx, type FxEvent, type Performance, type Ramp } from "./combat";
import { activePerformances } from "./performanceList";
import { Ribbon } from "./ribbon";
import { findWalk } from "./walkGrid";

// ── Yardımcılar ────────────────────────────────────────────────────

type Anchor = NonNullable<Performance["anchor"]>;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const easeOut = (x: number) => 1 - (1 - clamp01(x)) ** 3;
const easeIn = (x: number) => clamp01(x) ** 2;
const backOut = (x: number) => {
  const t = clamp01(x) - 1;
  return 1 + 2.70158 * t * t * t + 1.70158 * t * t;
};
/** 0–1 arası sabit karıştırıcı (aynı i hep aynı sayı). */
const hash = (i: number, k = 0) => {
  const s = Math.sin(i * 127.1 + k * 311.7 + 0.5) * 43758.5453;
  return s - Math.floor(s);
};

/** Rampanın i. tonu (0 koyu – 7 açık); daha kısa rampalar (nadir) aynı aralığa yayılır. */
const ramp = (r: Ramp, i: number) => {
  const list = RAMPS[r];
  return list[Math.min(list.length - 1, Math.round((i * (list.length - 1)) / 7))];
};

const glow = (color: string, opacity = 1, extra: Partial<ConstructorParameters<typeof MeshBasicMaterial>[0]> = {}) =>
  new MeshBasicMaterial({ color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false, ...extra });
/** Köşe renkli, saydamlığı köşede (şeritler, kalkan dolgusu). */
const glowVertex = (opacity = 1) =>
  new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });

/** Dört kollu yıldız: dikey ve yatay iki ince elmas (yıldız oku, takımyıldız, kutup yıldızı). */
const starGeometry = (size: number): BufferGeometry =>
  merge(new OctahedronGeometry(size, 0).scale(0.28, 1, 0.28), new OctahedronGeometry(size * 0.72, 0).scale(1, 0.28, 0.28));

const M = new Matrix4();
const Q = new Quaternion();
const P = new Vector3();
const S = new Vector3();
const UP = new Vector3(0, 1, 0);
const DIR = new Vector3();
const SIDE = new Vector3();
const HIDDEN = new Matrix4().makeScale(0, 0, 0);
const COLOR = new Color();

/** Parçacığın yeri, boyu ve (isteğe bağlı) dönüşü. */
function put(mesh: InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy = sx, sz = sx, q: Quaternion | null = null) {
  P.set(x, y, z);
  S.set(sx, sy, sz);
  mesh.setMatrixAt(i, M.compose(P, q ?? Q.identity(), S));
}
const hide = (mesh: InstancedMesh, i: number) => mesh.setMatrixAt(i, HIDDEN);

/** Efektin varlıklarını bir kez kurar (efektin olayı bileşen yaşadıkça değişmez), bileşen kalkınca bırakır. */
function useAssets<T extends Record<string, { dispose: () => void }>>(make: () => T): T {
  const [assets] = useState(make);
  useEffect(() => () => Object.values(assets).forEach((a) => a?.dispose()), [assets]);
  return assets;
}

interface FxProps<E extends FxEvent> {
  e: E;
  perf: Performance;
  anchor: Anchor;
  world: HeroWorld;
}

type Of<K extends FxEvent["kind"]> = Extract<FxEvent, { kind: K }>;

/** Efektin kendi zamanı (başlangıcından saniye). */
const localTime = (world: HeroWorld, perf: Performance, at: number) => world.uniforms.uTime.value - perf.start - at;

/** Gösteri çerçevesinde bir yer; y o noktadaki zeminin üstünden. */
function spot(world: HeroWorld, anchor: Anchor, ahead: number, left: number, up: number, turn = 0): Vector3 {
  const p = placeAt(anchor, ahead, left, 0, turn);
  return new Vector3(p.x, groundY(world.terrain, { x: p.x, y: p.z }) + up, p.z);
}

/** Elin canlı yeri; henüz yazılmadıysa göğüs hizası. */
function handOf(perf: Performance, anchor: Anchor, side: "L" | "R", out: Vector3): Vector3 {
  const h = perf.hands[side];
  if (h.x === 0 && h.y === 0 && h.z === 0) {
    const p = placeAt(anchor, 0.8, side === "L" ? 0.5 : -0.5, 4.4);
    return out.set(p.x, p.y, p.z);
  }
  return out.set(h.x, h.y, h.z);
}

/** Yerel eksenler: öne, sola, yukarı. */
function axes(anchor: Anchor, turn = 0) {
  const yaw = anchor.yaw + turn;
  return { f: new Vector3(Math.sin(yaw), 0, Math.cos(yaw)), l: new Vector3(Math.cos(yaw), 0, -Math.sin(yaw)) };
}

/** Kameraya dönük şerit kesiti: yolun yönü (tangent) ve kameraya bakışa dik yarı genişlik. */
function facingSide(tangent: Vector3, at: Vector3, camera: Vector3, half: number, out: Vector3): Vector3 {
  DIR.subVectors(camera, at);
  out.crossVectors(tangent, DIR);
  const len = out.length();
  return len < 1e-6 ? out.set(0, half, 0) : out.multiplyScalar(half / len);
}

// ── Sarsıntı ve gösteri listesi ────────────────────────────────────

/** Sahnedeki gösterilerin efektleri; vuruşlarda ekranı sarsar. */
export function SkillFx({ world, animate }: { world: HeroWorld; animate: boolean }) {
  const [list, setList] = useState<Performance[]>([]);
  const key = useRef("");

  useFrame(() => {
    const t = world.uniforms.uTime.value;
    const next = activePerformances(world.story, t);
    const k = next.map((p) => p.id).join(",");
    if (k !== key.current) {
      key.current = k;
      setList(next);
    }

    let amount = 0;
    for (const p of next) amount += shakeAt(SKILLS[p.skill], t - p.start);
    if (animate && amount > 0.05) {
      const step = Math.floor(t * 30);
      const r = Math.min(3, amount * 1.6);
      screenShake.x = Math.round((hash(step, 1) - 0.5) * 2 * r);
      screenShake.y = Math.round((hash(step, 2) - 0.5) * 2 * r);
    } else {
      screenShake.x = 0;
      screenShake.y = 0;
    }
  });
  useEffect(
    () => () => {
      screenShake.x = 0;
      screenShake.y = 0;
    },
    [],
  );

  return (
    <>
      {list.map((p) => (
        <PerformanceFx key={p.id} perf={p} world={world} />
      ))}
    </>
  );
}

function PerformanceFx({ perf, world }: { perf: Performance; world: HeroWorld }) {
  // Sınıf setleri takipçinin nadirliğiyle boyanır (gösteri boyunca aynı kalır).
  const fx = useMemo(() => tintFx(SKILLS[perf.skill].fx, perf.tint), [perf.skill, perf.tint]);
  const anchor = perf.anchor;
  if (!anchor) return null;
  return (
    <>
      {(perf.blink || perf.blinkBack) && <KutBlink perf={perf} anchor={anchor} world={world} />}
      {fx.map((e, i) => (
        <FxNode key={i} e={e} perf={perf} anchor={anchor} world={world} />
      ))}
    </>
  );
}

function FxNode(props: FxProps<FxEvent>) {
  const { e } = props;
  switch (e.kind) {
    case "darbe":
      return <Impact {...props} e={e} />;
    case "gun-yolu":
      return <SunPath {...props} e={e} />;
    case "toplama":
      return <Gather {...props} e={e} />;
    case "ok":
      return <Projectile {...props} e={e} />;
    case "takimyildiz":
      return <Constellation {...props} e={e} />;
    case "kubbe":
      return <Dome {...props} e={e} />;
    case "kalkan":
      return <LavenderShield {...props} e={e} />;
    case "buz-mermisi":
      return <IceShard {...props} e={e} />;
    case "kanat":
      return <Wings {...props} e={e} />;
    case "kor-halkasi":
      return <EmberRing {...props} e={e} />;
    case "goz":
      return <Eyes {...props} e={e} />;
    case "kutup":
      return <NorthStar {...props} e={e} />;
    case "sifa":
      return <Heal {...props} e={e} />;
    case "toz":
      return <Dust {...props} e={e} />;
    case "iz":
      return <Streaks {...props} e={e} />;
    case "muhur":
      return <Sigil {...props} e={e} />;
    case "gunes-carki":
      return <SunWheel {...props} e={e} />;
  }
}

// ── Darbe ──────────────────────────────────────────────────────────

const SPARKS = 30;
const DUST = 10;
const RAYS = 10;

function Impact({ e, perf, anchor, world }: FxProps<Of<"darbe">>) {
  const groupRef = useRef<Group>(null);
  const flashRef = useRef<Mesh>(null);
  const coreRef = useRef<Mesh>(null);
  const ringRef = useRef<Mesh>(null);
  const ring2Ref = useRef<Mesh>(null);
  const sparksRef = useRef<InstancedMesh>(null);
  const dustRef = useRef<InstancedMesh>(null);
  const pillarRef = useRef<Mesh>(null);
  const raysRef = useRef<InstancedMesh>(null);
  const a = useAssets(() => ({
    flashGeo: new IcosahedronGeometry(1, 1),
    flash: glow(ramp(e.ramp, 5), 0),
    core: glow("#ffffff", 0),
    ringGeo: new RingGeometry(0.8, 1, 36).rotateX(-Math.PI / 2),
    ring: glow(ramp(e.ramp, 6), 0, { side: DoubleSide }),
    ring2: glow(ramp(e.ramp, 3), 0, { side: DoubleSide }),
    sparkGeo: new OctahedronGeometry(0.24, 0),
    spark: glow(ramp(e.ramp, 6), 1),
    dustGeo: new IcosahedronGeometry(1, 0),
    dust: new MeshLambertMaterial({ color: "#b8a487", transparent: true, opacity: 0.55, depthWrite: false, flatShading: true }),
    pillarGeo: new CylinderGeometry(1, 1.4, 1, 14, 1, true).translate(0, 0.5, 0),
    pillar: glow(ramp(e.ramp, 5), 0, { side: DoubleSide }),
    rayGeo: new BoxGeometry(0.4, 0.05, 1).translate(0, 0, 0.5),
    ray: glow(ramp(e.ramp, 5), 0),
  }));
  const at = useMemo(() => spot(world, anchor, e.ahead, e.left ?? 0, 0.15, e.turn), [anchor, e, world]);
  const rot = useMemo(() => new Quaternion(), []);
  const n = Math.round(SPARKS * Math.min(1, 0.45 + e.power * 0.35));

  useFrame(() => {
    const g = groupRef.current;
    if (!g) return;
    const u = localTime(world, perf, e.at);
    const life = e.pillar ? 1.1 : 0.8;
    g.visible = u >= 0 && u < life;
    if (!g.visible) return;
    const pw = e.power;
    if (flashRef.current && coreRef.current) {
      const s = (0.6 + easeOut(u / 0.07) * 2.6) * Math.sqrt(pw);
      flashRef.current.position.set(at.x, at.y + 1.4, at.z);
      flashRef.current.scale.setScalar(s);
      a.flash.opacity = 0.75 * (1 - smooth((u - 0.03) / 0.22));
      coreRef.current.position.copy(flashRef.current.position);
      coreRef.current.scale.setScalar(s * 0.45);
      a.core.opacity = 1 - smooth((u - 0.02) / 0.12);
    }
    if (ringRef.current) {
      ringRef.current.position.copy(at);
      ringRef.current.scale.setScalar(1 + easeOut(u / 0.45) * 6.5 * pw);
      a.ring.opacity = 0.95 * (1 - smooth(u / 0.45));
    }
    if (ring2Ref.current) {
      const d = u - 0.08;
      ring2Ref.current.position.set(at.x, at.y + 0.05, at.z);
      ring2Ref.current.scale.setScalar(1 + easeOut(d / 0.55) * 4.5 * pw);
      a.ring2.opacity = d > 0 ? 0.6 * (1 - smooth(d / 0.5)) : 0;
    }
    const sparks = sparksRef.current;
    if (sparks) {
      for (let k = 0; k < SPARKS; k++) {
        const d = u - hash(k, 1) * 0.05;
        if (k >= n || d < 0 || d > 0.6) {
          hide(sparks, k);
          continue;
        }
        const ang = hash(k, 2) * Math.PI * 2;
        const sp = (6 + hash(k, 3) * 10) * Math.sqrt(pw);
        const vu = 4 + hash(k, 4) * 9;
        const y = Math.max(at.y, at.y + 0.6 + vu * d - 16 * d * d);
        const s = (1 - d / 0.6) * (0.7 + hash(k, 5) * 0.8);
        put(sparks, k, at.x + Math.cos(ang) * sp * d, y, at.z + Math.sin(ang) * sp * d, s);
      }
      sparks.instanceMatrix.needsUpdate = true;
    }
    const dust = dustRef.current;
    if (dust) {
      for (let k = 0; k < DUST; k++) {
        const d = u - hash(k, 6) * 0.08;
        if (d < 0 || d > 0.75) {
          hide(dust, k);
          continue;
        }
        const ang = (k / DUST) * Math.PI * 2 + hash(k, 7);
        const r = (1 + easeOut(d / 0.6) * (2.5 + hash(k, 8) * 2.5)) * Math.sqrt(pw);
        put(dust, k, at.x + Math.cos(ang) * r, at.y + 0.3 + d * 1.6, at.z + Math.sin(ang) * r, (0.5 + d * 1.6) * Math.sqrt(pw));
      }
      dust.instanceMatrix.needsUpdate = true;
      a.dust.opacity = 0.5 * (1 - smooth((u - 0.2) / 0.55));
    }
    if (pillarRef.current) {
      pillarRef.current.visible = !!e.pillar;
      if (e.pillar) {
        // İnce başlar, genişlerken söner: kahramanı örtmesin.
        pillarRef.current.position.copy(at);
        const w = 0.8 + easeOut(u / 0.25) * 1.4;
        pillarRef.current.scale.set(w, 46, w);
        a.pillar.opacity = 0.5 * (u < 0.05 ? u / 0.05 : 1 - smooth((u - 0.08) / 0.6));
      }
    }
    const rays = raysRef.current;
    if (rays) {
      rays.visible = !!e.pillar;
      if (e.pillar) {
        for (let k = 0; k < RAYS; k++) {
          rot.setFromAxisAngle(UP, (k / RAYS) * Math.PI * 2 + u * 0.6);
          put(rays, k, at.x, at.y + 0.08, at.z, 1 + hash(k, 9), 1, (3 + easeOut(u / 0.3) * (6 + hash(k, 10) * 5)) * pw * 0.7, rot);
        }
        rays.instanceMatrix.needsUpdate = true;
        a.ray.opacity = 0.75 * (1 - smooth((u - 0.2) / 0.8));
      }
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      <mesh ref={flashRef} geometry={a.flashGeo} material={a.flash} />
      <mesh ref={coreRef} geometry={a.flashGeo} material={a.core} />
      <mesh ref={ringRef} geometry={a.ringGeo} material={a.ring} />
      <mesh ref={ring2Ref} geometry={a.ringGeo} material={a.ring2} />
      <instancedMesh ref={sparksRef} args={[a.sparkGeo, a.spark, SPARKS]} frustumCulled={false} />
      <instancedMesh ref={dustRef} args={[a.dustGeo, a.dust, DUST]} frustumCulled={false} />
      <mesh ref={pillarRef} geometry={a.pillarGeo} material={a.pillar} />
      <instancedMesh ref={raysRef} args={[a.rayGeo, a.ray, RAYS]} frustumCulled={false} />
    </group>
  );
}

// ── Gün Kılıcı'nın yolu ────────────────────────────────────────────

const PATH_SAMPLES = 36;
const PATH_MOTES = 28;

function SunPath({ e, perf, anchor, world }: FxProps<Of<"gun-yolu">>) {
  const groupRef = useRef<Group>(null);
  const frontRef = useRef<Mesh>(null);
  const motesRef = useRef<InstancedMesh>(null);
  const a = useAssets(() => ({
    soft: new Ribbon(PATH_SAMPLES, 3),
    core: new Ribbon(PATH_SAMPLES, 3),
    // Yumuşak kat düz renk (gündüz toprağın üstünde de altın görünsün), çekirdek parlar.
    softMat: new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide }),
    coreMat: glowVertex(1),
    frontGeo: starGeometry(1.6),
    front: glow("#fffbe8", 1),
    moteGeo: new OctahedronGeometry(0.22, 0),
    mote: glow(ramp("gunes", 6), 0.95),
  }));
  // Yol boyunca zeminin noktaları (bir kez).
  const line = useMemo(
    () =>
      Array.from({ length: PATH_SAMPLES }, (_, i) => {
        const d = e.from + ((e.to - e.from) * i) / (PATH_SAMPLES - 1);
        return { d, p: spot(world, anchor, d, 0, 0.18) };
      }),
    [anchor, e, world],
  );
  const { l } = useMemo(() => axes(anchor), [anchor]);
  const gold = useMemo(() => new Color(ramp("gunes", 3)), []);
  const white = useMemo(() => new Color(ramp("gunes", 7)), []);

  useFrame(() => {
    const g = groupRef.current;
    if (!g) return;
    const u = localTime(world, perf, e.at);
    const total = e.dur + e.linger + 0.5;
    g.visible = u >= 0 && u < total;
    if (!g.visible) return;
    const t = world.uniforms.uTime.value;
    const reveal = easeOut(u / e.dur);
    const front = e.from + (e.to - e.from) * reveal;
    const fade = u < e.dur + e.linger ? 1 : 1 - (u - e.dur - e.linger) / 0.5;
    a.soft.begin();
    a.core.begin();
    for (const { d, p } of line) {
      if (d > front + 0.01) break;
      // Ön uca yakın parlar, geride sakin bir altın ışık; kenarlar dalgalanır.
      const near = Math.exp(-(front - d) * 0.35) * (u < e.dur + 0.2 ? 1 : 0.65);
      const shimmer = 0.85 + 0.15 * Math.sin(t * 9 - d * 1.3);
      const alpha = Math.min(1, (0.6 + near * 0.6) * shimmer) * fade;
      const halfSoft = 2.0 + near * 0.7;
      const halfCore = 0.8 + near * 0.35;
      // Kenarlar tamamen sönmez: yol bir şerit gibi okunur.
      a.soft.point(p.x + l.x * halfSoft, p.y, p.z + l.z * halfSoft, gold.r, gold.g, gold.b, alpha * 0.35);
      a.soft.point(p.x, p.y, p.z, gold.r, gold.g, gold.b, alpha * 0.95);
      a.soft.point(p.x - l.x * halfSoft, p.y, p.z - l.z * halfSoft, gold.r, gold.g, gold.b, alpha * 0.35);
      a.core.point(p.x + l.x * halfCore, p.y + 0.02, p.z + l.z * halfCore, white.r, white.g, white.b, alpha * 0.3);
      a.core.point(p.x, p.y + 0.02, p.z, white.r, white.g, white.b, alpha);
      a.core.point(p.x - l.x * halfCore, p.y + 0.02, p.z - l.z * halfCore, white.r, white.g, white.b, alpha * 0.3);
    }
    a.soft.end();
    a.core.end();
    if (frontRef.current) {
      const moving = u < e.dur + 0.15;
      frontRef.current.visible = moving;
      if (moving) {
        const p = spot(world, anchor, front, 0, 1.2);
        frontRef.current.position.copy(p);
        frontRef.current.rotation.y = t * 5;
        frontRef.current.scale.setScalar(1 + 0.2 * Math.sin(t * 30));
      }
    }
    const motes = motesRef.current;
    if (motes) {
      for (let k = 0; k < PATH_MOTES; k++) {
        const d = e.from + (e.to - e.from) * hash(k, 70);
        const c = (u * 0.8 + hash(k, 71)) % 1;
        if (d > front || fade <= 0) {
          hide(motes, k);
          continue;
        }
        const i = Math.min(PATH_SAMPLES - 1, Math.round(((d - e.from) / (e.to - e.from)) * (PATH_SAMPLES - 1)));
        const p = line[i].p;
        const side = (hash(k, 72) - 0.5) * 2.4;
        put(motes, k, p.x + l.x * side, p.y + c * 3.2, p.z + l.z * side, (1 - c) * 1.3 * fade);
      }
      motes.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      <mesh geometry={a.soft.geometry} material={a.softMat} frustumCulled={false} />
      <mesh geometry={a.core.geometry} material={a.coreMat} frustumCulled={false} />
      <mesh ref={frontRef} geometry={a.frontGeo} material={a.front} />
      <instancedMesh ref={motesRef} args={[a.moteGeo, a.mote, PATH_MOTES]} frustumCulled={false} />
    </group>
  );
}

// ── Güç toplama ────────────────────────────────────────────────────

const MOTES = 18;

function Gather({ e, perf, anchor, world }: FxProps<Of<"toplama">>) {
  const groupRef = useRef<Group>(null);
  const coreRef = useRef<Mesh>(null);
  const haloRef = useRef<Mesh>(null);
  const motesRef = useRef<InstancedMesh>(null);
  const columnRef = useRef<Mesh>(null);
  const starRef = useRef<Mesh>(null);
  const a = useAssets(() => ({
    geo: new IcosahedronGeometry(1, 1),
    core: glow("#ffffff", 1),
    halo: glow(ramp(e.ramp, 4), 0.4),
    moteGeo: new OctahedronGeometry(0.28, 0),
    mote: glow(ramp(e.ramp, 6), 0.9),
    columnGeo: new CylinderGeometry(1.3, 0.55, 1, 12, 1, true).translate(0, 0.5, 0),
    column: glow(ramp(e.ramp, 5), 0, { side: DoubleSide }),
    starGeo: starGeometry(1.1),
    star: glow(ramp(e.ramp, 7), 1),
  }));
  const hand = useMemo(() => new Vector3(), []);
  const dur = e.end - e.at;

  useFrame(() => {
    const g = groupRef.current;
    if (!g) return;
    const u = localTime(world, perf, e.at);
    g.visible = u >= 0 && u < dur + 0.1;
    if (!g.visible) return;
    const t = world.uniforms.uTime.value;
    handOf(perf, anchor, e.hand, hand);
    if (e.tip) hand.y += e.tip;
    const out = u > dur ? 1 - (u - dur) / 0.1 : 1;
    // Gökten inen yıldız önce ele konar, sonra güç toplanır.
    const land = e.sky ? 0.38 : 0;
    const grow = smooth((u - land) / Math.max(0.2, (dur - land) * 0.7)) * out;
    const flicker = 1 + Math.sin(t * 31) * 0.08 + Math.sin(t * 17.3) * 0.05;
    if (coreRef.current && haloRef.current) {
      coreRef.current.position.copy(hand);
      coreRef.current.scale.setScalar((0.25 + grow * 0.5) * e.size * flicker);
      haloRef.current.position.copy(hand);
      haloRef.current.scale.setScalar((0.5 + grow * 1.5) * e.size * flicker);
      a.halo.opacity = 0.18 + grow * 0.32;
    }
    const motes = motesRef.current;
    if (motes) {
      for (let k = 0; k < MOTES; k++) {
        const c = (u / 0.55 + hash(k, 30)) % 1;
        const r = (1 - c) * (3.2 + hash(k, 31) * 2.6) * e.size;
        const ang = hash(k, 32) * Math.PI * 2 + c * 2.4;
        const h = (hash(k, 33) - 0.5) * 3.2 * (1 - c);
        if (u < land || out < 1) {
          hide(motes, k);
          continue;
        }
        put(motes, k, hand.x + Math.cos(ang) * r, hand.y + h, hand.z + Math.sin(ang) * r, (0.4 + c * 0.8) * Math.min(1, e.size));
      }
      motes.instanceMatrix.needsUpdate = true;
    }
    if (columnRef.current) {
      columnRef.current.visible = !!e.column;
      if (e.column) {
        columnRef.current.position.copy(hand);
        const w = 0.8 + grow * 0.9;
        columnRef.current.scale.set(w, 40, w);
        a.column.opacity = 0.5 * smooth(u / 0.3) * out * (0.85 + 0.15 * Math.sin(t * 24));
      }
    }
    if (starRef.current) {
      const falling = e.sky && u < land;
      starRef.current.visible = !!falling;
      if (falling) {
        const k = easeIn(u / land);
        const { f } = axes(anchor);
        starRef.current.position.set(hand.x + f.x * 5 * (1 - k), hand.y + 26 * (1 - k), hand.z + f.z * 5 * (1 - k));
        starRef.current.scale.set(1, 1.6, 1);
        starRef.current.rotation.y = t * 6;
      }
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      <mesh ref={haloRef} geometry={a.geo} material={a.halo} />
      <mesh ref={coreRef} geometry={a.geo} material={a.core} />
      <instancedMesh ref={motesRef} args={[a.moteGeo, a.mote, MOTES]} frustumCulled={false} />
      <mesh ref={columnRef} geometry={a.columnGeo} material={a.column} />
      <mesh ref={starRef} geometry={a.starGeo} material={a.star} />
    </group>
  );
}

// ── Atış (ok, yıldız oku, kor, ateş küresi) ────────────────────────

const TRAIL = 22;
const LINGER = 26;
const TONGUES = 8;
const Z_AXIS = new Vector3(0, 0, 1);

function Projectile({ e, perf, anchor, world }: FxProps<Of<"ok">>) {
  const groupRef = useRef<Group>(null);
  const headRef = useRef<Mesh>(null);
  const coreRef = useRef<Mesh>(null);
  const haloRef = useRef<Mesh>(null);
  const shaftRef = useRef<Mesh>(null);
  const lingerRef = useRef<InstancedMesh>(null);
  const tonguesRef = useRef<InstancedMesh>(null);
  const burstRef = useRef<Mesh>(null);
  const style = e.style;
  const fire = style === "kor" || style === "ates";
  const r: Ramp = fire ? "alev" : (e.ramp ?? "yildiz");
  // Yıldız okunun gövdesi rampanın açık tonunda parlar (mhellingtr buz mavisi, konuk okçu fener sarısı).
  const glint = style === "yildiz" ? (e.ramp ? { color: ramp(r, 6), emissive: ramp(r, 2) } : { color: "#e8f6ff", emissive: "#3c7fb8" }) : { color: "#d9c08f", emissive: "#000000" };
  const a = useAssets(() => ({
    headGeo: style === "ates" ? new IcosahedronGeometry(1, 1) : style === "kor" ? new OctahedronGeometry(0.5, 0) : starGeometry(style === "yildiz" ? 1.15 : 0.6),
    head: glow(ramp(r, style === "ates" ? 5 : 6), 1),
    coreGeo: new IcosahedronGeometry(1, 1),
    core: glow("#ffffff", 1),
    haloGeo: new IcosahedronGeometry(1, 1),
    halo: glow(ramp(r, style === "ates" ? 3 : 4), style === "ates" ? 0.55 : 0.4),
    shaftGeo: new BoxGeometry(0.14, 0.14, 2.1).translate(0, 0, -1.05),
    shaft: new MeshLambertMaterial({ ...glint, flatShading: true }),
    trail: new Ribbon(TRAIL, 3),
    trailMat: glowVertex(1),
    lingerGeo: new OctahedronGeometry(0.32, 0),
    linger: glow(ramp(r, 6), 0.85),
    tongueGeo: new ConeGeometry(0.45, 1.6, 5).rotateX(-Math.PI / 2).translate(0, 0, -0.8),
    tongue: glow(ramp("alev", 4), 0.8),
    burstGeo: new IcosahedronGeometry(1, 1),
    burst: glow(ramp(r, 6), 0),
  }));
  const from = useMemo(() => new Vector3(), []);
  const launched = useRef(-1);
  const to = useMemo(() => spot(world, anchor, e.ahead, e.left ?? 0, e.up, e.turn), [anchor, e, world]);
  const arc = style === "ates" ? 1.4 : style === "kor" ? 0.5 : e.up > 10 ? 0 : 0.45;
  const pos = (k: number, out: Vector3) => out.lerpVectors(from, to, k).setY(from.y + (to.y - from.y) * k + arc * 4 * k * (1 - k));
  const work = useMemo(() => ({ a: new Vector3(), b: new Vector3(), c: new Vector3(), tan: new Vector3(), side: new Vector3() }), []);
  const linger = style === "yildiz" ? 1.0 : 0.5;
  const colors = useMemo(
    () => ({ head: new Color(ramp(r, 6)), tail: new Color(ramp(r, fire ? 2 : 3)) }),
    [fire, r],
  );
  const q = useMemo(() => new Quaternion(), []);

  useFrame(({ camera }) => {
    const g = groupRef.current;
    if (!g) return;
    const u = localTime(world, perf, e.at);
    g.visible = u >= 0 && u < e.dur + linger;
    if (!g.visible) {
      if (u < 0) launched.current = -1;
      return;
    }
    // Atıldığı anda elin yeri (sonra el oynasa da ok yolunda kalır).
    if (launched.current !== perf.start) {
      handOf(perf, anchor, e.hand, from);
      launched.current = perf.start;
    }
    const t = world.uniforms.uTime.value;
    const k = clamp01(u / e.dur);
    const flying = u < e.dur;
    const head = pos(k, work.a);
    const ahead = pos(Math.min(1, k + 0.02), work.b);
    work.tan.subVectors(ahead, head).normalize();
    const big = style === "ates" ? 1.6 : style === "yildiz" ? 1.35 : style === "kor" ? 0.75 : 0.7;
    if (headRef.current && haloRef.current && coreRef.current) {
      headRef.current.visible = haloRef.current.visible = coreRef.current.visible = flying;
      const flick = fire ? 1 + Math.sin(t * 28) * 0.1 : 1 + Math.sin(t * 14) * 0.06;
      headRef.current.position.copy(head);
      headRef.current.scale.setScalar(style === "ates" ? big * 0.7 * flick : flick);
      if (fire) headRef.current.rotation.set(t * 9, t * 7, 0);
      else {
        // Yıldız uçuş yönüne dik, kendi ekseninde döner.
        q.setFromUnitVectors(UP, work.tan);
        headRef.current.quaternion.copy(q);
        headRef.current.rotateY(t * 8);
      }
      coreRef.current.position.copy(head);
      coreRef.current.scale.setScalar(big * 0.32 * flick);
      haloRef.current.position.copy(head);
      haloRef.current.scale.setScalar(big * 1.25 * flick);
    }
    if (shaftRef.current) {
      const shaft = flying && (style === "ok" || style === "yildiz");
      shaftRef.current.visible = shaft;
      if (shaft) {
        shaftRef.current.position.copy(head);
        shaftRef.current.lookAt(ahead);
      }
    }
    // İz: başa doğru kalın ve parlak, kuyrukta incelir.
    a.trail.begin();
    if (flying) {
      const span = style === "ates" ? 0.5 : style === "yildiz" ? 0.65 : 0.45;
      for (let i = 0; i < TRAIL; i++) {
        const f = i / (TRAIL - 1);
        const kk = k - f * span;
        if (kk < 0) break;
        const p = pos(kk, work.c);
        const half = big * 0.55 * (1 - f) ** 1.2;
        facingSide(work.tan, p, camera.position, half, work.side);
        COLOR.copy(colors.head).lerp(colors.tail, f);
        const alpha = (1 - f) ** 1.5;
        a.trail.point(p.x + work.side.x, p.y + work.side.y, p.z + work.side.z, COLOR.r, COLOR.g, COLOR.b, 0);
        a.trail.point(p.x, p.y, p.z, COLOR.r, COLOR.g, COLOR.b, alpha);
        a.trail.point(p.x - work.side.x, p.y - work.side.y, p.z - work.side.z, COLOR.r, COLOR.g, COLOR.b, 0);
      }
    }
    a.trail.end();
    // Ateş küresinin arkasında dalgalanan alev dilleri.
    const tongues = tonguesRef.current;
    if (tongues) {
      tongues.visible = style === "ates" && flying;
      if (tongues.visible) {
        q.setFromUnitVectors(Z_AXIS, work.tan);
        for (let i = 0; i < TONGUES; i++) {
          const ang = (i / TONGUES) * Math.PI * 2 + t * 6;
          const len = 0.8 + 0.5 * Math.abs(Math.sin(t * 17 + i * 1.9));
          P.copy(head).addScaledVector(work.tan, -0.4);
          SIDE.set(Math.cos(ang), Math.sin(ang), 0).applyQuaternion(q).multiplyScalar(0.55);
          put(tongues, i, P.x + SIDE.x, P.y + SIDE.y, P.z + SIDE.z, 0.9, 0.9, len, q);
        }
        tongues.instanceMatrix.needsUpdate = true;
      }
    }
    // Yıldız oku geçtiği yeri bir süre aydınlatır.
    const lingerMesh = lingerRef.current;
    if (lingerMesh) {
      lingerMesh.visible = style === "yildiz";
      if (style === "yildiz") {
        for (let i = 0; i < LINGER; i++) {
          const kk = i / LINGER;
          const since = u - kk * e.dur;
          if (since < 0 || since > 1.0) {
            hide(lingerMesh, i);
            continue;
          }
          const p = pos(kk, work.b);
          const s = (1 - since) * (0.7 + 0.5 * Math.sin(t * 13 + i));
          put(lingerMesh, i, p.x + (hash(i, 40) - 0.5) * 0.6, p.y - since * 0.6, p.z + (hash(i, 41) - 0.5) * 0.6, s);
        }
        lingerMesh.instanceMatrix.needsUpdate = true;
      }
    }
    if (burstRef.current) {
      const d = u - e.dur;
      burstRef.current.visible = d >= 0;
      if (d >= 0) {
        burstRef.current.position.copy(to);
        burstRef.current.scale.setScalar(big * (0.6 + easeOut(d / 0.1) * 1.4));
        a.burst.opacity = 0.9 * (1 - smooth(d / 0.3));
      }
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      <mesh geometry={a.trail.geometry} material={a.trailMat} frustumCulled={false} />
      <mesh ref={haloRef} geometry={a.haloGeo} material={a.halo} />
      <mesh ref={headRef} geometry={a.headGeo} material={a.head} />
      <mesh ref={coreRef} geometry={a.coreGeo} material={a.core} />
      <mesh ref={shaftRef} geometry={a.shaftGeo} material={a.shaft} />
      <instancedMesh ref={tonguesRef} args={[a.tongueGeo, a.tongue, TONGUES]} frustumCulled={false} />
      <instancedMesh ref={lingerRef} args={[a.lingerGeo, a.linger, LINGER]} frustumCulled={false} />
      <mesh ref={burstRef} geometry={a.burstGeo} material={a.burst} />
    </group>
  );
}

// ── Takımyıldız ────────────────────────────────────────────────────

function Constellation({ e, perf, anchor, world }: FxProps<Of<"takimyildiz">>) {
  const groupRef = useRef<Group>(null);
  const starsRef = useRef<InstancedMesh>(null);
  const halosRef = useRef<InstancedMesh>(null);
  const linesRef = useRef<InstancedMesh>(null);
  const lineGlowRef = useRef<InstancedMesh>(null);
  const markRef = useRef<InstancedMesh>(null);
  const ringsRef = useRef<InstancedMesh>(null);
  const flashRef = useRef<InstancedMesh>(null);
  const originRef = useRef<Mesh>(null);
  const n = e.targets.length;
  const r: Ramp = e.ramp ?? "yildiz";
  const a = useAssets(() => ({
    starGeo: starGeometry(1.9),
    star: glow(ramp(r, 7), 1),
    haloGeo: new IcosahedronGeometry(1, 1),
    halo: glow(ramp(r, 4), 0.26),
    lineGeo: new BoxGeometry(1, 1, 1).translate(0, 0, 0.5),
    line: glow(ramp(r, 6), 0.9),
    lineGlow: glow(ramp(r, 3), 0.35),
    markGeo: new RingGeometry(0.82, 1, 32).rotateX(-Math.PI / 2),
    mark: glow(ramp(r, 5), 0.75, { side: DoubleSide }),
    ring: glow(ramp(r, 6), 0.85, { side: DoubleSide }),
    flash: glow("#ffffff", 0.9),
  }));
  const geo = useMemo(() => {
    const origin = spot(world, anchor, e.origin.ahead, 0, e.origin.up);
    // Gökteki yer: kahramandan hedeflere uzanan şeridin üstünde, yatay bir yay (kamera şeridi yandan görür: yıldızlar
    // ekranda yan yana dizilir, üst üste binmez). Her yıldız oradan kendi hedefine çapraz düşer.
    const far = Math.max(...e.targets.map((p) => p.ahead));
    const sky = e.targets.map((p, i) => {
      const k = i / Math.max(1, n - 1);
      return spot(world, anchor, far * (0.32 + 0.6 * k), p.left * 0.2, e.up + Math.sin(k * Math.PI) * 5 + (i % 2 ? 1.6 : -1.2));
    });
    const ground = e.targets.map((p) => spot(world, anchor, p.ahead, p.left, p.up));
    const floor = e.targets.map((p) => spot(world, anchor, p.ahead, p.left, 0.12));
    return { origin, sky, ground, floor };
  }, [anchor, e, n, world]);
  const q = useMemo(() => new Quaternion(), []);
  const p = useMemo(() => new Vector3(), []);
  const { burst, fall } = CONSTELLATION;

  useFrame(() => {
    const g = groupRef.current;
    const stars = starsRef.current;
    const halos = halosRef.current;
    const lines = linesRef.current;
    const lineGlow = lineGlowRef.current;
    const marks = markRef.current;
    const rings = ringsRef.current;
    const flashes = flashRef.current;
    if (!g || !stars || !halos || !lines || !lineGlow || !marks || !rings || !flashes) return;
    const u = localTime(world, perf, e.at);
    g.visible = u >= 0 && u < starImpact(n - 1) + 0.8;
    if (!g.visible) return;
    const t = world.uniforms.uTime.value;
    if (originRef.current) {
      originRef.current.position.copy(geo.origin);
      originRef.current.scale.setScalar(Math.max(0.001, (1 + easeOut(u / 0.12) * 4) * (1 - smooth(u / 0.35))));
    }
    for (let i = 0; i < n; i++) {
      const hit = starImpact(i);
      const fallFrom = hit - fall;
      const tw = 1 + 0.25 * Math.sin(t * 9 + i * 1.7);
      if (u < burst) p.lerpVectors(geo.origin, geo.sky[i], easeOut(u / burst));
      else if (u < fallFrom) p.copy(geo.sky[i]);
      else p.lerpVectors(geo.sky[i], geo.ground[i], easeIn((u - fallFrom) / fall));
      if (u < hit) {
        if (u >= fallFrom) {
          // Düşerken yönüne uzar (kuyruklu yıldız).
          DIR.subVectors(geo.ground[i], geo.sky[i]).normalize();
          q.setFromUnitVectors(UP, DIR);
          put(stars, i, p.x, p.y, p.z, 0.8, 3.4, 0.8, q);
          put(halos, i, p.x, p.y, p.z, 1.6, 3.2, 1.6, q);
        } else {
          q.setFromAxisAngle(UP, t * 1.5 + i);
          put(stars, i, p.x, p.y, p.z, tw, tw, tw, q);
          put(halos, i, p.x, p.y, p.z, 1.45 * tw);
        }
      } else {
        hide(stars, i);
        hide(halos, i);
      }
      // Hedef halkası: yıldızlar dizilince yerde belirir, yıldız düşene kadar daralır.
      if (u >= burst && u < hit) {
        const k = clamp01((u - burst) / (hit - burst));
        const f = geo.floor[i];
        put(marks, i, f.x, f.y, f.z, 2.4 - k * 1.2 + 0.1 * Math.sin(t * 12));
      } else hide(marks, i);
      // Değince halka ve parlama.
      const d = u - hit;
      if (d >= 0 && d < 0.6) {
        const f = geo.floor[i];
        put(rings, i, f.x, f.y + 0.05, f.z, 1 + easeOut(d / 0.5) * 4.5);
        put(flashes, i, geo.ground[i].x, geo.ground[i].y, geo.ground[i].z, Math.max(0.001, (0.8 + easeOut(d / 0.08) * 1.8) * (1 - smooth(d / 0.35))));
      } else {
        hide(rings, i);
        hide(flashes, i);
      }
    }
    // Yıldızlar arası çizgiler: dizilince belirir, düşüş başlayınca söner. İki kat: ince parlak, geniş hale.
    for (let i = 0; i < n - 1; i++) {
      const showFrom = burst + 0.05 + i * 0.06;
      const vis = u >= showFrom && u < starImpact(i) - fall;
      if (!vis) {
        hide(lines, i);
        hide(lineGlow, i);
        continue;
      }
      const s0 = geo.sky[i];
      const s1 = geo.sky[i + 1];
      DIR.subVectors(s1, s0);
      const len = Math.max(0.001, DIR.length() * easeOut((u - showFrom) / 0.18));
      q.setFromUnitVectors(Z_AXIS, DIR.normalize());
      put(lines, i, s0.x, s0.y, s0.z, 0.22, 0.22, len, q);
      put(lineGlow, i, s0.x, s0.y, s0.z, 0.75, 0.75, len, q);
    }
    for (const m of [stars, halos, lines, lineGlow, marks, rings, flashes]) m.instanceMatrix.needsUpdate = true;
  });

  return (
    <group ref={groupRef} visible={false}>
      <mesh ref={originRef} geometry={a.haloGeo} material={a.flash} />
      <instancedMesh ref={lineGlowRef} args={[a.lineGeo, a.lineGlow, Math.max(1, n - 1)]} frustumCulled={false} />
      <instancedMesh ref={linesRef} args={[a.lineGeo, a.line, Math.max(1, n - 1)]} frustumCulled={false} />
      <instancedMesh ref={halosRef} args={[a.haloGeo, a.halo, n]} frustumCulled={false} />
      <instancedMesh ref={starsRef} args={[a.starGeo, a.star, n]} frustumCulled={false} />
      <instancedMesh ref={markRef} args={[a.markGeo, a.mark, n]} frustumCulled={false} />
      <instancedMesh ref={ringsRef} args={[a.markGeo, a.ring, n]} frustumCulled={false} />
      <instancedMesh ref={flashRef} args={[a.haloGeo, a.flash, n]} frustumCulled={false} />
    </group>
  );
}

// ── Kubbe (Gök Kubbe, Davul Kubbesi, Kalkan Duvarı) ────────────────

const DOME_STARS = 12;
const FLAKES = 16;
const RUNES = 24;
/** Kubbenin tepesi başın bu kadar üstünde (dünya birimi): baş kubbenin içinde, tepeye değmeden durur. */
const DOME_CLEARANCE = 1.4;
/** Kubbenin yüzündeki ince yaylar: tepeden yere inen meridyenler ve iki enlem. */
const DOME_MERIDIANS = 8;

/**
 * Kubbenin biçimi: yerdeki çemberi (radius) ve tepesi (top) verilen küre parçası. Tepe başın üstünde olduğu için
 * yarım küreden yüksek olabilir: yere oturan bir köpük gibi, kenarı yuvarlak bir yay çizer. Yer y = 0.
 */
function domeShape(radius: number, top: number) {
  const r = (radius * radius + top * top) / (2 * top);
  const cy = top - r;
  const theta = Math.acos(Math.max(-1, Math.min(1, -cy / r)));
  /** Tepeden θ kadar inen (0 – theta), φ yönündeki nokta. */
  const at = (th: number, ph: number, out = new Vector3()) => out.set(Math.sin(th) * Math.cos(ph) * r, cy + Math.cos(th) * r, Math.sin(th) * Math.sin(ph) * r);
  /** y yüksekliğinde kubbenin yatay yarıçapı (çarpan taneciklerin durduğu yer). */
  const reach = (y: number) => Math.sqrt(Math.max(0, r * r - (y - cy) * (y - cy)));
  return { r, cy, theta, at, reach };
}

/** Pürüzsüz yüzey: küre parçası, tabanı yerde. */
function domeShell(shape: ReturnType<typeof domeShape>): BufferGeometry {
  return new SphereGeometry(shape.r, 48, 24, 0, Math.PI * 2, 0, shape.theta).translate(0, shape.cy, 0);
}

/** Yüzeydeki yaylar: meridyenler tepeden yere, iki enlem çemberi. */
function domeArcs(shape: ReturnType<typeof domeShape>, top: number): BufferGeometry {
  const seg: number[] = [];
  const a = new Vector3();
  const b = new Vector3();
  const STEPS = 24;
  for (let m = 0; m < DOME_MERIDIANS; m++) {
    const ph = (m / DOME_MERIDIANS) * Math.PI * 2;
    for (let s = 0; s < STEPS; s++) {
      shape.at((s / STEPS) * shape.theta, ph, a);
      shape.at(((s + 1) / STEPS) * shape.theta, ph, b);
      seg.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
  for (const k of [0.38, 0.72]) {
    const y = top * k;
    const rr = shape.reach(y);
    for (let s = 0; s < 48; s++) {
      const p0 = (s / 48) * Math.PI * 2;
      const p1 = ((s + 1) / 48) * Math.PI * 2;
      seg.push(Math.cos(p0) * rr, y, Math.sin(p0) * rr, Math.cos(p1) * rr, y, Math.sin(p1) * rr);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(seg, 3));
  return geometry;
}

/** Kubbenin yüzündeki takımyıldız (yıldız kubbesi): yüzeyde noktalar ve aralarındaki çizgiler. */
function domeConstellation(shape: ReturnType<typeof domeShape>) {
  const pts = Array.from({ length: DOME_STARS }, (_, i) => {
    const ph = (i / DOME_STARS) * Math.PI * 2 + hash(i, 80) * 0.5;
    // Tepeye yakın ile kubbenin yarısı arası (yere inmez).
    const th = (0.12 + hash(i, 81) * 0.5) * shape.theta;
    return shape.at(th, ph);
  });
  const seg: number[] = [];
  for (let i = 0; i < DOME_STARS; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % DOME_STARS];
    seg.push(a.x, a.y, a.z, b.x, b.y, b.z);
    if (i % 3 === 0) {
      const c = pts[(i + 5) % DOME_STARS];
      seg.push(a.x, a.y, a.z, c.x, c.y, c.z);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(seg, 3));
  return { pts, geometry };
}

const DOME_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vView;
  varying float vY;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vNormal = normalize(mat3(modelMatrix) * normal);
    vView = cameraPosition - world.xyz;
    vY = position.y;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

/**
 * Kubbenin dolgusu: kenarına doğru parlayan (yay gibi okunan) ışık, içi hafif dolu (içerideki karakter seçilir); dipte
 * yere yakın daha yoğun, yukarı doğru ağır ağır yükselen bir parıltı şeridi.
 */
const DOME_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uRim;
  uniform float uOpacity;
  uniform float uTop;
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vView;
  varying float vY;
  void main() {
    float facing = abs(dot(normalize(vNormal), normalize(vView)));
    float rim = pow(1.0 - facing, 2.2);
    float h = clamp(vY / uTop, 0.0, 1.0);
    float base = 1.0 - smoothstep(0.0, 0.3, h);
    float band = 1.0 - smoothstep(0.0, 0.06, abs(fract(h - uTime * 0.32) - 0.5));
    float a = (0.07 + 0.95 * rim + 0.22 * base + 0.1 * band) * uOpacity;
    gl_FragColor = vec4(mix(uColor, uRim, clamp(rim * 1.4, 0.0, 1.0)), a);
  }
`;

function domeMaterial(color: string, rim: string, top: number): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: DOME_VERTEX,
    fragmentShader: DOME_FRAGMENT,
    uniforms: { uColor: { value: new Color(color) }, uRim: { value: new Color(rim) }, uOpacity: { value: 0 }, uTop: { value: top }, uTime: { value: 0 } },
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });
}

function Dome({ e, perf, anchor, world }: FxProps<Of<"kubbe">>) {
  const groupRef = useRef<Group>(null);
  const shellRef = useRef<Mesh>(null);
  const arcsRef = useRef<LineSegments>(null);
  const linesRef = useRef<LineSegments>(null);
  const ringRef = useRef<Mesh>(null);
  const starsRef = useRef<InstancedMesh>(null);
  const flakesRef = useRef<InstancedMesh>(null);
  const runesRef = useRef<InstancedMesh>(null);
  // Tepesi başın üstünde: yeri belirlenirken modeli çizen başın yüksekliğini yazar (bilinmiyorsa en uzun boy).
  const top = (perf.crown || crownHeight("", CHARACTER_SIZE)) + DOME_CLEARANCE;
  const starry = e.ramp === "yildiz";
  const [shape] = useState(() => domeShape(e.radius, top));
  const [constellation] = useState(() => domeConstellation(shape));
  const a = useAssets(() => {
    return {
      shellGeo: domeShell(shape),
      shell: domeMaterial(ramp(e.ramp, 3), ramp(e.ramp, 6), top),
      arcsGeo: domeArcs(shape, top),
      arcs: new LineBasicMaterial({ color: ramp(e.ramp, 5), transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }),
      linesGeo: constellation.geometry,
      lines: new LineBasicMaterial({ color: ramp(e.ramp, 7), transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }),
      ringGeo: new RingGeometry(0.93, 1.03, 64).rotateX(-Math.PI / 2),
      ring: glow(ramp(e.ramp, 6), 0, { side: DoubleSide }),
      starGeo: starGeometry(0.55),
      star: glow(ramp(e.ramp, 7), 1),
      flakeGeo: new OctahedronGeometry(0.32, 0),
      flake: glow("#e9f7ff", 0.95),
      runeGeo: new BoxGeometry(0.7, 0.06, 0.18),
      rune: glow(ramp(e.ramp, 5), 0.8),
    };
  });
  const center = useMemo(() => new Vector3(anchor.x, anchor.y, anchor.z), [anchor]);
  const q = useMemo(() => new Quaternion(), []);
  const dur = e.end - e.at;

  useFrame(() => {
    const g = groupRef.current;
    if (!g) return;
    const u = localTime(world, perf, e.at);
    g.visible = u >= 0 && u < dur + 0.4;
    if (!g.visible) return;
    const t = world.uniforms.uTime.value;
    const open = backOut(u / 0.38);
    const close = u > dur ? 1 - smooth((u - dur) / 0.35) : 1;
    // Yerdeki çemberden açılır (bütün kubbe birlikte büyür), sönerken biraz içe çekilir.
    const k = Math.max(0.01, open * (u > dur ? 0.92 + 0.08 * close : 1));
    const spin = u * 0.25;
    // Ayaz tanecikleri kubbeye çarpınca kubbe bir an parlar.
    let ripple = 0;
    const flakes = flakesRef.current;
    if (flakes) {
      for (let f = 0; f < FLAKES; f++) {
        const c = (u / 1.1 + hash(f, 60)) % 1;
        const ang = anchor.yaw + (hash(f, 61) - 0.5) * 2.6;
        const h = 1.2 + hash(f, 62) * (top - 2.4);
        const reach = shape.reach(h);
        const far = reach + 10;
        const k2 = Math.min(1, c / 0.82);
        const dist = far - (far - reach) * k2;
        if (u < 0.3 || close < 1) {
          hide(flakes, f);
          continue;
        }
        let s = 1;
        if (c > 0.82) {
          const pop = (c - 0.82) / 0.18;
          s = (1 - pop) * 2.2;
          ripple = Math.max(ripple, 1 - pop);
        }
        put(flakes, f, center.x + Math.sin(ang) * dist, center.y + h, center.z + Math.cos(ang) * dist, s);
      }
      flakes.instanceMatrix.needsUpdate = true;
    }
    for (const m of [shellRef.current, arcsRef.current, linesRef.current]) {
      if (!m) continue;
      m.position.copy(center);
      m.scale.setScalar(k);
      m.rotation.y = spin;
    }
    const pulse = 0.88 + 0.12 * Math.sin(t * 4);
    const uniforms = a.shell.uniforms;
    uniforms.uOpacity.value = (0.62 + 0.45 * ripple + (u < 0.15 ? 0.8 * (1 - u / 0.15) : 0)) * close * pulse;
    uniforms.uTime.value = u;
    a.arcs.opacity = (0.32 + 0.3 * ripple) * close * smooth((u - 0.1) / 0.3);
    a.lines.opacity = starry ? 0.85 * close * smooth((u - 0.2) / 0.3) : 0;
    if (ringRef.current) {
      ringRef.current.position.set(center.x, center.y + 0.1, center.z);
      ringRef.current.scale.setScalar(e.radius * k);
      a.ring.opacity = 0.8 * close;
    }
    const stars = starsRef.current;
    if (stars) {
      stars.visible = starry;
      if (starry) {
        // Çizgilerin uçlarında yanıp sönen yıldızlar (kubbeyle birlikte döner: three'nin y dönüşüyle aynı yön).
        const c = Math.cos(spin);
        const s = Math.sin(spin);
        for (let i = 0; i < DOME_STARS; i++) {
          const v = constellation.pts[i];
          const x = v.x * c + v.z * s;
          const z = -v.x * s + v.z * c;
          const tw = Math.max(0.001, (0.7 + 0.5 * Math.max(0, Math.sin(t * (3 + hash(i, 65) * 4) + i * 2.1))) * close * smooth((u - 0.15) / 0.3));
          q.setFromAxisAngle(UP, t + i);
          put(stars, i, center.x + x * k, center.y + v.y * k, center.z + z * k, tw, tw, tw, q);
        }
        stars.instanceMatrix.needsUpdate = true;
      }
    }
    const runes = runesRef.current;
    if (runes) {
      for (let i = 0; i < RUNES; i++) {
        const ang = (i / RUNES) * Math.PI * 2 - u * 0.4;
        q.setFromAxisAngle(UP, -ang);
        const rr = e.radius * k * 1.08;
        put(runes, i, center.x + Math.cos(ang) * rr, center.y + 0.15, center.z + Math.sin(ang) * rr, Math.max(0.001, close), 1, 1, q);
      }
      runes.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      <mesh ref={shellRef} geometry={a.shellGeo} material={a.shell} />
      <lineSegments ref={arcsRef} geometry={a.arcsGeo} material={a.arcs} />
      <lineSegments ref={linesRef} geometry={a.linesGeo} material={a.lines} />
      <mesh ref={ringRef} geometry={a.ringGeo} material={a.ring} />
      <instancedMesh ref={starsRef} args={[a.starGeo, a.star, DOME_STARS]} frustumCulled={false} />
      <instancedMesh ref={runesRef} args={[a.runeGeo, a.rune, RUNES]} frustumCulled={false} />
      <instancedMesh ref={flakesRef} args={[a.flakeGeo, a.flake, FLAKES]} frustumCulled={false} />
    </group>
  );
}

// ── Lavanta Kalkanı ────────────────────────────────────────────────

/**
 * Kalkanın düzlemi: saldırıya (öne) bakar ama kameraya doğru yarı döner; yoksa yandan bakan kamera onu ince bir çizgi
 * görür. Merkez (taban), yüz yönü ve sağ ekseni; buz mermileri de bu düzleme çarpar (aynı hesap).
 */
function shieldPlane(world: HeroWorld, anchor: Anchor, ahead: number, camera: Vector3) {
  const { f } = axes(anchor);
  const base = spot(world, anchor, ahead, 0, SHIELD_LIFT);
  const c = new Vector3(camera.x - base.x, 0, camera.z - base.z).normalize();
  const n = f.clone().add(c.multiplyScalar(1.2)).normalize();
  const yaw = Math.atan2(n.x, n.z);
  return { base, yaw, normal: n, side: new Vector3(Math.cos(yaw), 0, -Math.sin(yaw)) };
}

const SHIELD_W = 5.8;
/** Kalkanın tepesi başın bu kadar üstünde (dünya birimi). */
const SHIELD_CLEARANCE = 1.1;
/** Kalkanın tabanı yerden bu kadar yukarıda (spot ile aynı). */
const SHIELD_LIFT = 0.15;
const PETALS = 26;
const SHIELD_SPARKS = 12;

/**
 * Kalkan biçimi (yerel XY, alt uç y = 0): üstü omuzdan omuza bir yay (tepesi h'de, başın üstünde), yanlar aşağıda
 * birleşip sivri uç olur.
 */
function shieldShape(w: number, h: number): Shape {
  const s = new Shape();
  const hw = w / 2;
  const rise = hw * 0.62;
  const shoulder = h - rise;
  s.moveTo(-hw, shoulder);
  s.absellipse(0, shoulder, hw, rise, Math.PI, 0, true, 0);
  s.lineTo(hw, h * 0.5);
  s.quadraticCurveTo(hw * 0.95, h * 0.16, 0, 0);
  s.quadraticCurveTo(-hw * 0.95, h * 0.16, -hw, h * 0.5);
  s.lineTo(-hw, shoulder);
  return s;
}

/** Kalkanın dolgusu: içi dolu, kenara doğru parlayan lavanta ışığı. */
function shieldFill(h: number): BufferGeometry {
  const g = new ShapeGeometry(shieldShape(SHIELD_W, h), 24);
  const pos = g.getAttribute("position");
  const colors: number[] = [];
  const c = new Color(ramp("lavanta", 5));
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / (SHIELD_W / 2);
    const y = (pos.getY(i) - h * 0.55) / (h * 0.55);
    const edge = Math.min(1, Math.hypot(x, y * 0.9));
    colors.push(c.r, c.g, c.b, 0.2 + edge * edge * 0.48);
  }
  g.setAttribute("color", new Float32BufferAttribute(colors, 4));
  return g;
}

/** Kalkanın kenar şeridi: dış biçimden ortadaki küçük biçim çıkar. */
function shieldBorder(width: number, h: number): BufferGeometry {
  const outer = shieldShape(SHIELD_W, h);
  const k = 1 - width / (SHIELD_W / 2);
  const inner = shieldShape(SHIELD_W * k, h * k);
  const lift = (h * (1 - k)) / 2;
  const hole = new Shape(inner.getPoints(24).map((p) => p.clone().setY(p.y + lift)).reverse());
  outer.holes.push(hole);
  return new ShapeGeometry(outer, 24);
}

/** Ortadaki lavanta işareti: sap, üstüne dizili çiçekler, iki yaprak. */
function lavenderEmblem(h: number): BufferGeometry {
  const mid = h * 0.5;
  const parts: BufferGeometry[] = [new BoxGeometry(0.12, 2.8, 0.06).translate(0, mid, 0.02)];
  for (let i = 0; i < 6; i++) parts.push(new OctahedronGeometry(0.26 - i * 0.02, 0).scale(1, 1.3, 0.4).translate(i % 2 ? 0.2 : -0.2, mid + 0.2 + i * 0.36, 0.04));
  parts.push(new OctahedronGeometry(0.34, 0).scale(1.8, 0.5, 0.3).rotateZ(0.6).translate(-0.45, mid - 0.6, 0.03));
  parts.push(new OctahedronGeometry(0.34, 0).scale(1.8, 0.5, 0.3).rotateZ(-0.6).translate(0.45, mid - 0.5, 0.03));
  return merge(...parts);
}

function LavenderShield({ e, perf, anchor, world }: FxProps<Of<"kalkan">>) {
  const groupRef = useRef<Group>(null);
  const bodyRef = useRef<Group>(null);
  const borderRef = useRef<Mesh>(null);
  const petalsRef = useRef<InstancedMesh>(null);
  const ripplesRef = useRef<InstancedMesh>(null);
  const sparksRef = useRef<InstancedMesh>(null);
  const groundRef = useRef<Mesh>(null);
  const hits = e.hits.length;
  // Tepesi başın üstünde (yeri belirlenirken modeli çizen başın yüksekliğini yazar).
  const shieldH = (perf.crown || crownHeight("", CHARACTER_SIZE)) + SHIELD_CLEARANCE - SHIELD_LIFT;
  const a = useAssets(() => ({
    fillGeo: shieldFill(shieldH),
    fill: glowVertex(1),
    borderGeo: shieldBorder(0.42, shieldH),
    border: glow(ramp("lavanta", 6), 0.9, { side: DoubleSide }),
    emblemGeo: lavenderEmblem(shieldH),
    emblem: glow(ramp("lavanta", 7), 0.9, { side: DoubleSide }),
    petalGeo: new PlaneGeometry(0.42, 0.75),
    petal: glow(ramp("lavanta", 5), 0.9, { side: DoubleSide }),
    rippleGeo: new RingGeometry(0.75, 1, 28),
    ripple: glow(ramp("lavanta", 7), 0.9, { side: DoubleSide }),
    sparkGeo: new OctahedronGeometry(0.2, 0),
    spark: glow(ramp("lavanta", 7), 1),
    groundGeo: new PlaneGeometry(SHIELD_W * 1.1, 1.2).rotateX(-Math.PI / 2),
    ground: glow(ramp("lavanta", 4), 0, { side: DoubleSide }),
  }));
  const camera = useThree((st) => st.camera);
  const plane = useMemo(() => shieldPlane(world, anchor, e.ahead, camera.position), [anchor, camera, e.ahead, world]);
  const base = plane.base;
  const turn = useMemo(() => new Quaternion().setFromAxisAngle(UP, plane.yaw), [plane]);
  const f = plane.normal;
  const l = plane.side;
  const hand = useMemo(() => new Vector3(), []);
  const q = useMemo(() => new Quaternion(), []);
  const dur = e.end - e.at;

  useFrame(() => {
    const g = groupRef.current;
    const body = bodyRef.current;
    if (!g || !body) return;
    const u = localTime(world, perf, e.at);
    g.visible = u >= 0 && u < dur + 0.45;
    if (!g.visible) return;
    const t = world.uniforms.uTime.value;
    // Yapraklar demetten kalkanın kenarına uçar, kalkan katılaşır; sonunda yapraklara dağılır.
    const form = backOut((u - 0.12) / 0.3);
    const gone = u > dur ? smooth((u - dur) / 0.4) : 0;
    const shown = clamp01(form) * (1 - gone);
    body.visible = shown > 0.01;
    body.position.set(base.x, base.y + 0.12 * Math.sin(t * 3), base.z);
    body.quaternion.copy(turn);
    body.scale.set(Math.max(0.01, 0.7 + 0.3 * form), Math.max(0.01, 0.7 + 0.3 * form), 1);
    let flare = 0;
    for (const h of e.hits) {
      const d = u - (h.at - e.at);
      if (d >= 0 && d < 0.3) flare = Math.max(flare, 1 - d / 0.3);
    }
    a.fill.opacity = (0.9 + 0.5 * flare) * shown;
    a.border.opacity = (0.8 + 0.08 * Math.sin(t * 6) + 0.4 * flare) * shown;
    a.emblem.opacity = 0.85 * shown;
    if (borderRef.current) borderRef.current.scale.setScalar(1 + flare * 0.04);
    if (groundRef.current) {
      groundRef.current.position.set(base.x, base.y + 0.05, base.z);
      groundRef.current.quaternion.copy(turn);
      a.ground.opacity = 0.45 * shown;
    }
    const petals = petalsRef.current;
    if (petals) {
      handOf(perf, anchor, "L", hand);
      for (let k = 0; k < PETALS; k++) {
        const along = k / PETALS;
        // Kalkanın kenarında bir nokta (yerel), dünyaya.
        const side = along < 0.5 ? 1 : -1;
        const tt = (along % 0.5) * 2;
        const lx = side * (SHIELD_W / 2) * Math.min(1, 1.2 - tt * 0.9);
        const tx = base.x + l.x * lx;
        const tz = base.z + l.z * lx;
        const ty = base.y + shieldH * (1 - tt);
        const fly = clamp01((u - hash(k, 90) * 0.1) / 0.32);
        if (fly <= 0 || (fly >= 1 && gone <= 0)) {
          hide(petals, k);
          continue;
        }
        let x: number;
        let y: number;
        let z: number;
        let s: number;
        if (gone > 0) {
          // Dağılırken yukarı süzülür.
          x = tx + (hash(k, 91) - 0.5) * 2 * gone;
          y = ty + gone * 3;
          z = tz - f.z * gone;
          s = Math.max(0.001, 1 - gone);
        } else {
          const k2 = easeOut(fly);
          x = hand.x + (tx - hand.x) * k2;
          y = hand.y + (ty - hand.y) * k2 + Math.sin(k2 * Math.PI) * 1.2;
          z = hand.z + (tz - hand.z) * k2;
          s = 1 - k2 * 0.3;
        }
        q.setFromAxisAngle(DIR.set(hash(k, 92) - 0.5, 1, hash(k, 93) - 0.5).normalize(), t * 5 + k);
        put(petals, k, x, y, z, s, s, s, q);
      }
      petals.instanceMatrix.needsUpdate = true;
    }
    // Çarpışmalar: duvarda büyüyen halka ve öne saçılan kıvılcımlar.
    const ripples = ripplesRef.current;
    const sparks = sparksRef.current;
    if (ripples && sparks) {
      e.hits.forEach((h, i) => {
        const d = u - (h.at - e.at);
        const px = base.x + f.x * 0.15 + l.x * h.left;
        const pz = base.z + f.z * 0.15 + l.z * h.left;
        const py = base.y + h.up;
        if (d >= 0 && d < 0.4) {
          const s = 0.4 + easeOut(d / 0.4) * 2.4;
          put(ripples, i, px, py, pz, s, s, 1, turn);
        } else hide(ripples, i);
        for (let k = 0; k < SHIELD_SPARKS; k++) {
          const j = i * SHIELD_SPARKS + k;
          if (d < 0 || d > 0.5) {
            hide(sparks, j);
            continue;
          }
          const ang = hash(j, 94) * Math.PI * 2;
          const sp = 5 + hash(j, 95) * 6;
          const sx = Math.cos(ang) * sp * d;
          const sy = Math.sin(ang) * sp * d - 6 * d * d;
          put(sparks, j, px + f.x * sp * 0.4 * d + l.x * sx, py + sy, pz + f.z * sp * 0.4 * d + l.z * sx, 1 - d / 0.5);
        }
      });
      ripples.instanceMatrix.needsUpdate = true;
      sparks.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      <group ref={bodyRef}>
        <mesh geometry={a.fillGeo} material={a.fill} />
        <mesh ref={borderRef} geometry={a.borderGeo} material={a.border} />
        <mesh geometry={a.emblemGeo} material={a.emblem} />
      </group>
      <mesh ref={groundRef} geometry={a.groundGeo} material={a.ground} />
      <instancedMesh ref={petalsRef} args={[a.petalGeo, a.petal, PETALS]} frustumCulled={false} />
      <instancedMesh ref={ripplesRef} args={[a.rippleGeo, a.ripple, Math.max(1, hits)]} frustumCulled={false} />
      <instancedMesh ref={sparksRef} args={[a.sparkGeo, a.spark, Math.max(1, hits) * SHIELD_SPARKS]} frustumCulled={false} />
    </group>
  );
}

// ── Buz mermisi (Lavanta Kalkanı'nda buz taşından gelir, geri seker) ─

const SHARD_TRAIL = 12;
const SHARD_BITS = 8;

function IceShard({ e, perf, anchor, world }: FxProps<Of<"buz-mermisi">>) {
  const groupRef = useRef<Group>(null);
  const shardRef = useRef<Mesh>(null);
  const haloRef = useRef<Mesh>(null);
  const chargeRef = useRef<Mesh>(null);
  const bitsRef = useRef<InstancedMesh>(null);
  const a = useAssets(() => ({
    shardGeo: new OctahedronGeometry(0.5, 0).scale(0.6, 0.6, 2.2),
    shard: glow("#e6fbff", 1),
    haloGeo: new IcosahedronGeometry(1, 1),
    halo: glow("#7fe6ff", 0.45),
    trail: new Ribbon(SHARD_TRAIL, 3),
    trailMat: glowVertex(1),
    bitGeo: new OctahedronGeometry(0.28, 0),
    bit: glow("#bff3ff", 1),
  }));
  const camera = useThree((st) => st.camera);
  const from = useMemo(() => spot(world, anchor, e.from.ahead, e.from.left, e.from.up), [anchor, e.from, world]);
  // Kalkanın (kameraya yarı dönük) düzlemindeki yer.
  const hit = useMemo(() => {
    const plane = shieldPlane(world, anchor, e.to.ahead, camera.position);
    return plane.base.clone().addScaledVector(plane.side, e.to.left).addScaledVector(plane.normal, 0.2).setY(plane.base.y + e.to.up);
  }, [anchor, camera, e.to, world]);
  // Geri seker: geldiği yöne, yukarı ve yana savrularak.
  const away = useMemo(() => {
    const { f, l } = axes(anchor);
    const side = (hash(Math.round(e.at * 100), 3) - 0.5) * 2;
    return new Vector3(hit.x + f.x * 9 + l.x * side * 5, hit.y + 5.5, hit.z + f.z * 9 + l.z * side * 5);
  }, [anchor, e.at, hit]);
  const work = useMemo(() => ({ p: new Vector3(), n: new Vector3(), tan: new Vector3(), side: new Vector3(), c: new Vector3() }), []);
  const cyan = useMemo(() => new Color("#9fefff"), []);

  const position = (u: number, out: Vector3) => {
    if (u < e.dur) {
      const k = u / e.dur;
      return out.lerpVectors(from, hit, k).setY(from.y + (hit.y - from.y) * k + Math.sin(k * Math.PI) * 0.8);
    }
    const k = clamp01((u - e.dur) / e.back);
    return out.lerpVectors(hit, away, easeOut(k)).setY(hit.y + (away.y - hit.y) * Math.sin(k * Math.PI * 0.5));
  };

  useFrame(({ camera }) => {
    const g = groupRef.current;
    if (!g) return;
    const u = localTime(world, perf, e.at);
    g.visible = u >= -0.3 && u < e.dur + e.back + 0.45;
    if (!g.visible) return;
    const t = world.uniforms.uTime.value;
    // Fırlamadan önce buz taşı parlar.
    if (chargeRef.current) {
      const c = u < 0 ? 1 + u / 0.3 : Math.max(0, 1 - u / 0.15);
      chargeRef.current.position.copy(from);
      chargeRef.current.scale.setScalar(0.6 + c * 1.4);
      chargeRef.current.visible = c > 0.01;
    }
    const alive = u >= 0 && u < e.dur + e.back;
    const p = position(Math.max(0, u), work.p);
    const n = position(Math.max(0, u) + 0.02, work.n);
    work.tan.subVectors(n, p).normalize();
    if (shardRef.current && haloRef.current) {
      shardRef.current.visible = haloRef.current.visible = alive;
      shardRef.current.position.copy(p);
      shardRef.current.lookAt(n);
      shardRef.current.rotateZ(t * 12);
      haloRef.current.position.copy(p);
      haloRef.current.scale.setScalar(0.9 + 0.1 * Math.sin(t * 20));
    }
    a.trail.begin();
    if (alive) {
      for (let i = 0; i < SHARD_TRAIL; i++) {
        const f = i / (SHARD_TRAIL - 1);
        const uu = u - f * 0.12;
        if (uu < 0) break;
        const q = position(uu, work.c);
        facingSide(work.tan, q, camera.position, 0.45 * (1 - f), work.side);
        const alpha = (1 - f) ** 1.4;
        a.trail.point(q.x + work.side.x, q.y + work.side.y, q.z + work.side.z, cyan.r, cyan.g, cyan.b, 0);
        a.trail.point(q.x, q.y, q.z, cyan.r, cyan.g, cyan.b, alpha);
        a.trail.point(q.x - work.side.x, q.y - work.side.y, q.z - work.side.z, cyan.r, cyan.g, cyan.b, 0);
      }
    }
    a.trail.end();
    // Sonunda kırılır: parçalar dağılır.
    const bits = bitsRef.current;
    if (bits) {
      const d = u - e.dur - e.back;
      for (let k = 0; k < SHARD_BITS; k++) {
        if (d < 0 || d > 0.45) {
          hide(bits, k);
          continue;
        }
        const ang = (k / SHARD_BITS) * Math.PI * 2;
        const sp = 4 + hash(k, 96) * 3;
        put(bits, k, away.x + Math.cos(ang) * sp * d, away.y + Math.sin(ang) * sp * d - 9 * d * d, away.z + Math.sin(ang * 1.7) * sp * d, 1 - d / 0.45);
      }
      bits.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      <mesh geometry={a.trail.geometry} material={a.trailMat} frustumCulled={false} />
      <mesh ref={haloRef} geometry={a.haloGeo} material={a.halo} />
      <mesh ref={shardRef} geometry={a.shardGeo} material={a.shard} />
      <mesh ref={chargeRef} geometry={a.haloGeo} material={a.halo} />
      <instancedMesh ref={bitsRef} args={[a.bitGeo, a.bit, SHARD_BITS]} frustumCulled={false} />
    </group>
  );
}

// ── Alev kanatları ─────────────────────────────────────────────────

const FEATHERS = 7;
const WIND = 26;

function Wings({ e, perf, anchor, world }: FxProps<Of<"kanat">>) {
  const groupRef = useRef<Group>(null);
  const feathersRef = useRef<InstancedMesh>(null);
  const windRef = useRef<InstancedMesh>(null);
  const ringRef = useRef<Mesh>(null);
  const a = useAssets(() => ({
    featherGeo: new OctahedronGeometry(1, 0),
    feather: glow("#ffffff", 0.9),
    emberGeo: new BoxGeometry(0.3, 0.3, 0.3),
    ember: glow(ramp("alev", 6), 0.9),
    ringGeo: new RingGeometry(0.75, 1, 40).rotateX(-Math.PI / 2),
    ring: glow(ramp("alev", 4), 0, { side: DoubleSide }),
  }));
  const { f, l } = useMemo(() => axes(anchor), [anchor]);
  const back = useMemo(() => spot(world, anchor, -0.75, 0, 0), [anchor, world]);
  const q = useMemo(() => new Quaternion(), []);
  const colorsSet = useRef(false);
  const dur = e.end - e.at;

  useFrame(() => {
    const g = groupRef.current;
    const feathers = feathersRef.current;
    const wind = windRef.current;
    if (!g || !feathers || !wind) return;
    const u = localTime(world, perf, e.at);
    g.visible = u >= 0 && u < dur + 0.4;
    if (!g.visible) return;
    if (!colorsSet.current) {
      // İç tüyler sarı-beyaz, dıştakiler turuncu-kırmızı.
      for (let k = 0; k < FEATHERS * 2; k++) feathers.setColorAt(k, new Color(ramp("alev", 6 - Math.min(3, Math.floor((k % FEATHERS) / 2)))));
      if (feathers.instanceColor) feathers.instanceColor.needsUpdate = true;
      colorsSet.current = true;
    }
    const t = world.uniforms.uTime.value;
    const open = backOut(u / 0.32) * (u > dur ? 1 - smooth((u - dur) / 0.4) : 1);
    const baseY = back.y + 5.0;
    for (let side = 0; side < 2; side++) {
      const s = side === 0 ? 1 : -1;
      for (let i = 0; i < FEATHERS; i++) {
        const k = side * FEATHERS + i;
        const flap = Math.sin(t * 7 + i * 0.4) * 0.07 * open;
        const alpha = ((18 + i * 15) * Math.PI) / 180;
        const ang = 0.14 + (alpha - 0.14) * open + flap;
        const len = Math.max(0.01, e.size * (6.4 - i * 0.55) * (0.3 + 0.7 * open));
        DIR.set(0, Math.cos(ang), 0).addScaledVector(l, s * Math.sin(ang)).addScaledVector(f, -0.28).normalize();
        q.setFromUnitVectors(UP, DIR);
        const flick = 1 + Math.sin(t * 23 + k * 1.7) * 0.12;
        const bx = back.x + l.x * s * 0.35;
        const bz = back.z + l.z * s * 0.35;
        put(feathers, k, bx + DIR.x * len * 0.5, baseY + DIR.y * len * 0.5, bz + DIR.z * len * 0.5, 0.42 * e.size * flick, len * 0.5, 0.12 * e.size, q);
      }
    }
    feathers.instanceMatrix.needsUpdate = true;
    // Sıcak rüzgâr: korlar sarmal çizerek dışa savrulur.
    for (let k = 0; k < WIND; k++) {
      const c = (u * 0.65 + hash(k, 70)) % 1;
      const r = (1.5 + c * 9) * e.size;
      const ang = hash(k, 71) * Math.PI * 2 + c * 3;
      if (u < 0.2 || open < 0.3) {
        hide(wind, k);
        continue;
      }
      put(wind, k, anchor.x + Math.cos(ang) * r, back.y + 1 + c * 5 + hash(k, 72) * 2, anchor.z + Math.sin(ang) * r, (1 - c) * 1.2);
    }
    wind.instanceMatrix.needsUpdate = true;
    if (ringRef.current) {
      ringRef.current.position.set(anchor.x, back.y + 0.1, anchor.z);
      ringRef.current.scale.setScalar((3 + easeOut(u / 1.2) * 7) * e.size);
      a.ring.opacity = 0.4 * open * (1 - smooth(u / (dur + 0.4)));
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      <instancedMesh ref={feathersRef} args={[a.featherGeo, a.feather, FEATHERS * 2]} frustumCulled={false} />
      <instancedMesh ref={windRef} args={[a.emberGeo, a.ember, WIND]} frustumCulled={false} />
      <mesh ref={ringRef} geometry={a.ringGeo} material={a.ring} />
    </group>
  );
}

// ── Kor halkası ────────────────────────────────────────────────────

const EMBERS = 48;
const FLAMES = 24;

function EmberRing({ e, perf, anchor, world }: FxProps<Of<"kor-halkasi">>) {
  const groupRef = useRef<Group>(null);
  const embersRef = useRef<InstancedMesh>(null);
  const flamesRef = useRef<InstancedMesh>(null);
  const ringRef = useRef<Mesh>(null);
  const a = useAssets(() => ({
    emberGeo: new BoxGeometry(0.42, 0.3, 0.42),
    ember: glow("#ffffff", 1),
    flameGeo: new ConeGeometry(0.32, 1, 5).translate(0, 0.5, 0),
    flame: glow(ramp("alev", 5), 0.75),
    ringGeo: new RingGeometry(0.86, 1.14, 56).rotateX(-Math.PI / 2),
    ring: glow(ramp("alev", 3), 0, { side: DoubleSide }),
  }));
  const spots = useMemo(
    () =>
      Array.from({ length: EMBERS }, (_, k) => {
        const ang = (k / EMBERS) * Math.PI * 2 + hash(k, 80) * 0.1;
        const r = e.radius * (0.9 + hash(k, 81) * 0.2);
        const x = anchor.x + Math.cos(ang) * r;
        const z = anchor.z + Math.sin(ang) * r;
        return new Vector3(x, groundY(world.terrain, { x, y: z }) + 0.16, z);
      }),
    [anchor, e.radius, world],
  );
  const from = useMemo(() => new Vector3(), []);
  const launched = useRef(-1);
  const colorsSet = useRef(false);
  const dur = e.end - e.at;

  useFrame(() => {
    const g = groupRef.current;
    const embers = embersRef.current;
    const flames = flamesRef.current;
    if (!g || !embers || !flames) return;
    const u = localTime(world, perf, e.at);
    g.visible = u >= 0 && u < dur + 0.7;
    if (!g.visible) {
      if (u < 0) launched.current = -1;
      return;
    }
    if (launched.current !== perf.start) {
      handOf(perf, anchor, e.hand, from);
      launched.current = perf.start;
    }
    if (!colorsSet.current) {
      for (let k = 0; k < EMBERS; k++) embers.setColorAt(k, new Color(ramp("alev", 4 + (k % 3))));
      if (embers.instanceColor) embers.instanceColor.needsUpdate = true;
      colorsSet.current = true;
    }
    const t = world.uniforms.uTime.value;
    const fade = u > dur ? 1 - smooth((u - dur) / 0.7) : 1;
    for (let k = 0; k < EMBERS; k++) {
      const flight = 0.32 + hash(k, 82) * 0.38;
      const start = hash(k, 83) * 0.18;
      const d = u - start;
      const to = spots[k];
      if (d < 0) {
        hide(embers, k);
        continue;
      }
      if (d < flight) {
        // Avuçtan yaylanarak halkadaki yerine uçar.
        const kk = d / flight;
        const h = 2 + hash(k, 84) * 2.6;
        P.lerpVectors(from, to, kk);
        put(embers, k, P.x, P.y + h * 4 * kk * (1 - kk), P.z, 1);
      } else {
        const pulse = Math.max(0.001, (0.85 + 0.25 * Math.sin(t * 6 + k * 1.3)) * fade);
        put(embers, k, to.x, to.y, to.z, pulse);
      }
    }
    embers.instanceMatrix.needsUpdate = true;
    for (let k = 0; k < FLAMES; k++) {
      const to = spots[k * 2];
      const landed = u - hash(k * 2, 83) * 0.18 - (0.32 + hash(k * 2, 82) * 0.38);
      if (landed < 0) {
        hide(flames, k);
        continue;
      }
      const h = Math.max(0.001, (0.8 + 0.9 * Math.abs(Math.sin(t * 9 + k * 2.3))) * smooth(landed / 0.3) * fade);
      put(flames, k, to.x, to.y, to.z, 0.9 + 0.2 * Math.sin(t * 13 + k), h, 0.9);
    }
    flames.instanceMatrix.needsUpdate = true;
    if (ringRef.current) {
      ringRef.current.position.set(anchor.x, anchor.y + 0.08, anchor.z);
      ringRef.current.scale.setScalar(e.radius);
      a.ring.opacity = 0.34 * smooth((u - 0.45) / 0.4) * fade * (0.8 + 0.2 * Math.sin(t * 3));
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      <instancedMesh ref={embersRef} args={[a.emberGeo, a.ember, EMBERS]} frustumCulled={false} />
      <instancedMesh ref={flamesRef} args={[a.flameGeo, a.flame, FLAMES]} frustumCulled={false} />
      <mesh ref={ringRef} geometry={a.ringGeo} material={a.ring} />
    </group>
  );
}

// ── Ocak şifası ────────────────────────────────────────────────────

const HEAL_MOTES = 44;
const HEAL_PLUS = 18;
const HEAL_WAVES = 3;
/** Zerrelerin göğe süzülme süresi; şifa boyunca yeniden doğarlar. */
const MOTE_LIFE = 1.5;

function Heal({ e, perf, anchor, world }: FxProps<Of<"sifa">>) {
  const camera = useThree((st) => st.camera);
  const groupRef = useRef<Group>(null);
  const motesRef = useRef<InstancedMesh>(null);
  const plusRef = useRef<InstancedMesh>(null);
  const discRef = useRef<Mesh>(null);
  const wave0 = useRef<Mesh>(null);
  const wave1 = useRef<Mesh>(null);
  const wave2 = useRef<Mesh>(null);
  const a = useAssets(() => ({
    moteGeo: new BoxGeometry(0.24, 0.24, 0.24),
    mote: glow("#ffffff", 1),
    // "+" kıvılcımı: kameraya döner, ortası beyaz değil rampanın açık yeşili
    plusGeo: merge(new BoxGeometry(0.7, 0.2, 0.08), new BoxGeometry(0.2, 0.7, 0.08)),
    plus: glow("#ffffff", 1),
    waveGeo: new RingGeometry(0.9, 1.0, 64).rotateX(-Math.PI / 2),
    wave0: glow(ramp("sifa", 5), 0, { side: DoubleSide }),
    wave1: glow(ramp("sifa", 4), 0, { side: DoubleSide }),
    wave2: glow(ramp("sifa", 3), 0, { side: DoubleSide }),
    discGeo: new CircleGeometry(1, 48).rotateX(-Math.PI / 2),
    disc: glow(ramp("sifa", 3), 0, { side: DoubleSide }),
  }));
  // Zerrelerin ve kıvılcımların yerdeki çıkış yerleri (zemine oturur).
  const motes = useMemo(
    () =>
      Array.from({ length: HEAL_MOTES }, (_, k) => {
        const ang = hash(k, 90) * Math.PI * 2;
        const r = e.radius * (0.15 + 0.85 * Math.sqrt(hash(k, 91)));
        const x = anchor.x + Math.cos(ang) * r;
        const z = anchor.z + Math.sin(ang) * r;
        return { ang, r, y: groundY(world.terrain, { x, y: z }) + 0.2, delay: hash(k, 92) * MOTE_LIFE, rise: 4.5 + hash(k, 93) * 3.5 };
      }),
    [anchor, e.radius, world],
  );
  const pluses = useMemo(
    () =>
      Array.from({ length: HEAL_PLUS }, (_, k) => {
        const ang = (k / HEAL_PLUS) * Math.PI * 2 + hash(k, 94) * 0.6;
        const r = e.radius * (0.35 + 0.55 * hash(k, 95));
        const x = anchor.x + Math.cos(ang) * r;
        const z = anchor.z + Math.sin(ang) * r;
        return { x, z, y: groundY(world.terrain, { x, y: z }) + 1.2, delay: 0.25 + hash(k, 96) * 1.1, size: 0.85 + hash(k, 97) * 0.5 };
      }),
    [anchor, e.radius, world],
  );
  const colorsSet = useRef(false);
  const dur = e.end - e.at;

  useFrame(() => {
    const g = groupRef.current;
    const moteMesh = motesRef.current;
    const plusMesh = plusRef.current;
    if (!g || !moteMesh || !plusMesh) return;
    const u = localTime(world, perf, e.at);
    g.visible = u >= 0 && u < dur + 0.9;
    if (!g.visible) return;
    if (!colorsSet.current) {
      for (let k = 0; k < HEAL_MOTES; k++) moteMesh.setColorAt(k, COLOR.set(ramp("sifa", 4 + (k % 4))));
      for (let k = 0; k < HEAL_PLUS; k++) plusMesh.setColorAt(k, COLOR.set(ramp("sifa", k % 3 === 0 ? 7 : 5 + (k % 2))));
      if (moteMesh.instanceColor) moteMesh.instanceColor.needsUpdate = true;
      if (plusMesh.instanceColor) plusMesh.instanceColor.needsUpdate = true;
      colorsSet.current = true;
    }
    const t = world.uniforms.uTime.value;
    const fade = u > dur ? 1 - smooth((u - dur) / 0.9) : 1;
    const grow = smooth(u / 0.35);

    // Göğe süzülen zerreler: hafif sarmal, yükseldikçe küçülür.
    for (let k = 0; k < HEAL_MOTES; k++) {
      const m = motes[k];
      const d = u - m.delay * 0.6;
      if (d < 0 || u > dur + 0.6) {
        hide(moteMesh, k);
        continue;
      }
      const life = (d % MOTE_LIFE) / MOTE_LIFE;
      const ang = m.ang + life * 0.9;
      const r = m.r * (1 - 0.25 * life);
      const s = Math.max(0.001, (1 - life) ** 0.7 * smooth(life / 0.12) * fade * grow);
      put(moteMesh, k, anchor.x + Math.cos(ang) * r, m.y + life * m.rise, anchor.z + Math.sin(ang) * r, s);
    }
    moteMesh.instanceMatrix.needsUpdate = true;

    // "+" kıvılcımları: yerden doğar, taşıp oturur, yükselerek söner (kameraya dönük).
    for (let k = 0; k < HEAL_PLUS; k++) {
      const p = pluses[k];
      const d = u - p.delay;
      const life = d / 1.4;
      if (d < 0 || life >= 1) {
        hide(plusMesh, k);
        continue;
      }
      const s = Math.max(0.001, p.size * backOut(Math.min(1, d / 0.3)) * (1 - smooth((life - 0.6) / 0.4)) * fade);
      put(plusMesh, k, p.x, p.y + easeOut(life) * 3.2 + 0.15 * Math.sin(t * 5 + k), p.z, s, s, s, camera.quaternion);
    }
    plusMesh.instanceMatrix.needsUpdate = true;

    // Yerde dışa yayılan halkalar ve ortada nabız gibi atan parıltı.
    const waves = [wave0.current, wave1.current, wave2.current];
    const mats = [a.wave0, a.wave1, a.wave2];
    for (let i = 0; i < HEAL_WAVES; i++) {
      const w = waves[i];
      if (!w) continue;
      const k = (u - i * 0.4) / 1.3;
      const on = k >= 0 && k < 1;
      w.visible = on;
      if (!on) continue;
      w.position.set(anchor.x, anchor.y + 0.1 + i * 0.01, anchor.z);
      w.scale.setScalar(0.6 + e.radius * 1.15 * easeOut(k));
      mats[i].opacity = 0.75 * (1 - k) ** 1.4 * fade;
    }
    if (discRef.current) {
      discRef.current.position.set(anchor.x, anchor.y + 0.07, anchor.z);
      discRef.current.scale.setScalar(e.radius * 0.8 * (0.6 + 0.4 * grow));
      a.disc.opacity = 0.3 * grow * fade * (0.8 + 0.2 * Math.sin(t * 4));
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      <mesh ref={discRef} geometry={a.discGeo} material={a.disc} />
      <mesh ref={wave0} geometry={a.waveGeo} material={a.wave0} />
      <mesh ref={wave1} geometry={a.waveGeo} material={a.wave1} />
      <mesh ref={wave2} geometry={a.waveGeo} material={a.wave2} />
      <instancedMesh ref={motesRef} args={[a.moteGeo, a.mote, HEAL_MOTES]} frustumCulled={false} />
      <instancedMesh ref={plusRef} args={[a.plusGeo, a.plus, HEAL_PLUS]} frustumCulled={false} />
    </group>
  );
}

// ── Uyumayan gözler ────────────────────────────────────────────────

const PULSES = 3;

function Eyes({ e, perf, anchor, world }: FxProps<Of<"goz">>) {
  const groupRef = useRef<Group>(null);
  const eyesRef = useRef<InstancedMesh>(null);
  const sweepRef = useRef<InstancedMesh>(null);
  const a = useAssets(() => ({
    eyeGeo: new OctahedronGeometry(0.3, 0),
    eye: glow(ramp("yildiz", 7), 1),
    // Yarım halka: kahramanın arkasını tarar.
    sweepGeo: new RingGeometry(0.88, 1, 28, 1, 0, Math.PI).rotateX(-Math.PI / 2),
    sweep: glow(ramp("yildiz", 5), 0.7, { side: DoubleSide }),
  }));
  const { f, l } = useMemo(() => axes(anchor), [anchor]);
  const sweepTurn = useMemo(() => new Quaternion().setFromAxisAngle(UP, anchor.yaw + Math.PI / 2), [anchor]);
  const dur = e.end - e.at;

  useFrame(() => {
    const g = groupRef.current;
    const eyes = eyesRef.current;
    const sweep = sweepRef.current;
    if (!g || !eyes || !sweep) return;
    const u = localTime(world, perf, e.at);
    g.visible = u >= 0 && u < dur + 0.4;
    if (!g.visible) return;
    const t = world.uniforms.uTime.value;
    const on = Math.max(0.001, (u < 0.25 ? backOut(u / 0.25) * 1.4 : 1) * (u > dur ? 1 - smooth((u - dur) / 0.4) : 1));
    for (let side = 0; side < 2; side++) {
      const s = side === 0 ? 1 : -1;
      const x = anchor.x - f.x * 0.62 + l.x * s * 0.34;
      const z = anchor.z - f.z * 0.62 + l.z * s * 0.34;
      put(eyes, side, x, anchor.y + 7.15, z, on * (1 + 0.15 * Math.sin(t * 12)));
    }
    eyes.instanceMatrix.needsUpdate = true;
    for (let k = 0; k < PULSES; k++) {
      const d = u - 0.1 - k * 0.42;
      if (d < 0 || d > 0.9 || u > dur) {
        hide(sweep, k);
        continue;
      }
      put(sweep, k, anchor.x, anchor.y + 0.15, anchor.z, 1 + easeOut(d / 0.9) * 11, 1, 1 + easeOut(d / 0.9) * 11, sweepTurn);
    }
    sweep.instanceMatrix.needsUpdate = true;
  });

  return (
    <group ref={groupRef} visible={false}>
      <instancedMesh ref={eyesRef} args={[a.eyeGeo, a.eye, 2]} frustumCulled={false} />
      <instancedMesh ref={sweepRef} args={[a.sweepGeo, a.sweep, PULSES]} frustumCulled={false} />
    </group>
  );
}

// ── Kutup yıldızı ──────────────────────────────────────────────────

const PATH_DOTS = 40;
const DOT_GAP = 2.3;

function NorthStar({ e, perf, anchor, world }: FxProps<Of<"kutup">>) {
  const groupRef = useRef<Group>(null);
  const coreRef = useRef<Mesh>(null);
  const haloRef = useRef<Mesh>(null);
  const raysRef = useRef<InstancedMesh>(null);
  const beamRef = useRef<Mesh>(null);
  const dotsRef = useRef<InstancedMesh>(null);
  const a = useAssets(() => ({
    coreGeo: starGeometry(1.6),
    core: glow(ramp("yildiz", 7), 1),
    haloGeo: new IcosahedronGeometry(1, 1),
    halo: glow(ramp("yildiz", 4), 0.38),
    rayGeo: new BoxGeometry(0.26, 1, 0.26),
    ray: glow(ramp("yildiz", 6), 0.85),
    beamGeo: new CylinderGeometry(0.35, 0.9, 1, 8, 1, true).translate(0, 0.5, 0),
    beam: glow(ramp("yildiz", 5), 0, { side: DoubleSide }),
    dotGeo: starGeometry(0.6),
    dot: glow(ramp("yildiz", 6), 0.95),
  }));
  // Obaya giden yol (yürüme ağıyla, çadırlara çarpmadan); oba dibindeyse Kut Kapısı'na doğru.
  const dots = useMemo(() => {
    const here = { x: anchor.x, y: anchor.z };
    const center = world.sites.center;
    const near = Math.hypot(center.x - here.x, center.y - here.y) < 12;
    const target = near ? LANDMARKS.kutKapisi : center;
    const path = findWalk(world.sites.grid, here, target);
    const out: Vector3[] = [];
    let carry = DOT_GAP;
    for (let i = 1; i < path.length && out.length < PATH_DOTS; i++) {
      const p0 = path[i - 1];
      const p1 = path[i];
      const len = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      let at = carry;
      while (at <= len && out.length < PATH_DOTS) {
        const x = p0.x + ((p1.x - p0.x) * at) / len;
        const z = p0.y + ((p1.y - p0.y) * at) / len;
        out.push(new Vector3(x, groundY(world.terrain, { x, y: z }) + 0.3, z));
        at += DOT_GAP;
      }
      carry = at - len;
    }
    return out;
  }, [anchor, world]);
  const from = useMemo(() => new Vector3(), []);
  const launched = useRef(-1);
  const star = useMemo(() => new Vector3(), []);
  const q = useMemo(() => new Quaternion(), []);
  const dur = e.end - e.at;

  useFrame(() => {
    const g = groupRef.current;
    const rays = raysRef.current;
    const dotMesh = dotsRef.current;
    if (!g || !rays || !dotMesh) return;
    const u = localTime(world, perf, e.at);
    g.visible = u >= 0 && u < dur + 0.7;
    if (!g.visible) {
      if (u < 0) launched.current = -1;
      return;
    }
    if (launched.current !== perf.start) {
      handOf(perf, anchor, e.hand, from);
      launched.current = perf.start;
    }
    const t = world.uniforms.uTime.value;
    const fade = u > dur ? 1 - smooth((u - dur) / 0.7) : 1;
    const rise = easeOut(u / 0.7);
    star.set(from.x, from.y + (anchor.y + 24 - from.y) * rise, from.z);
    const tw = Math.max(0.001, (1 + 0.12 * Math.sin(t * 7)) * fade);
    if (coreRef.current && haloRef.current) {
      coreRef.current.position.copy(star);
      coreRef.current.scale.setScalar(tw);
      coreRef.current.rotation.y = t * 1.5;
      haloRef.current.position.copy(star);
      haloRef.current.scale.setScalar((1.8 + rise * 1.4) * tw);
    }
    // Dört kollu ışın, yavaşça döner.
    const shine = smooth((u - 0.6) / 0.3) * fade;
    for (let k = 0; k < 4; k++) {
      q.setFromAxisAngle(DIR.set(0, 0, 1).applyAxisAngle(UP, anchor.yaw), (k * Math.PI) / 4 + t * 0.4);
      const len = (k % 2 === 0 ? 11 : 6) * shine * (1 + 0.15 * Math.sin(t * 5 + k));
      put(rays, k, star.x, star.y, star.z, 1, Math.max(0.001, len), 1, q);
    }
    rays.instanceMatrix.needsUpdate = true;
    if (beamRef.current) {
      beamRef.current.position.set(star.x, anchor.y, star.z);
      beamRef.current.scale.set(1, Math.max(0.01, star.y - anchor.y), 1);
      a.beam.opacity = 0.22 * shine;
    }
    // Işık yolu: yıldız yanınca kahramandan obaya doğru tek tek yanar.
    for (let k = 0; k < PATH_DOTS; k++) {
      const p = dots[k];
      const d = u - 0.75 - k * 0.045;
      if (!p || d < 0) {
        hide(dotMesh, k);
        continue;
      }
      const s = Math.max(0.001, backOut(d / 0.25) * fade * (0.85 + 0.2 * Math.sin(t * 5 - k * 0.6)));
      q.setFromAxisAngle(UP, t * 2 + k);
      put(dotMesh, k, p.x, p.y + 0.25 * Math.sin(t * 3 + k * 0.5), p.z, s, s, s, q);
    }
    dotMesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <group ref={groupRef} visible={false}>
      <mesh ref={haloRef} geometry={a.haloGeo} material={a.halo} />
      <mesh ref={coreRef} geometry={a.coreGeo} material={a.core} />
      <instancedMesh ref={raysRef} args={[a.rayGeo, a.ray, 4]} frustumCulled={false} />
      <mesh ref={beamRef} geometry={a.beamGeo} material={a.beam} />
      <instancedMesh ref={dotsRef} args={[a.dotGeo, a.dot, PATH_DOTS]} frustumCulled={false} />
    </group>
  );
}

// ── Toz ve hız çizgileri ───────────────────────────────────────────

const PUFFS = 8;

function Dust({ e, perf, anchor, world }: FxProps<Of<"toz">>) {
  const ref = useRef<InstancedMesh>(null);
  const a = useAssets(() => ({
    geo: new IcosahedronGeometry(1, 0),
    mat: new MeshLambertMaterial({ color: "#bba98c", transparent: true, opacity: 0.55, depthWrite: false, flatShading: true }),
  }));
  const at = useMemo(() => spot(world, anchor, e.ahead, e.left ?? 0, 0.2, e.turn), [anchor, e, world]);

  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const u = localTime(world, perf, e.at);
    mesh.visible = u >= 0 && u < 0.7;
    if (!mesh.visible) return;
    for (let k = 0; k < PUFFS; k++) {
      const ang = (k / PUFFS) * Math.PI * 2 + hash(k, 90);
      const r = (0.6 + easeOut(u / 0.6) * (1.6 + hash(k, 91) * 1.4)) * e.size;
      put(mesh, k, at.x + Math.cos(ang) * r, at.y + u * (0.8 + hash(k, 92)), at.z + Math.sin(ang) * r, (0.45 + u * 1.5) * e.size);
    }
    mesh.instanceMatrix.needsUpdate = true;
    a.mat.opacity = 0.55 * (1 - smooth(u / 0.7));
  });

  return <instancedMesh ref={ref} args={[a.geo, a.mat, PUFFS]} frustumCulled={false} visible={false} />;
}

const STREAKS = 10;

function Streaks({ e, perf, anchor, world }: FxProps<Of<"iz">>) {
  const ref = useRef<InstancedMesh>(null);
  const a = useAssets(() => ({ geo: new BoxGeometry(0.1, 0.1, 1), mat: glow(ramp("gunes", 6), 0.7) }));
  const { f, l } = useMemo(() => axes(anchor), [anchor]);
  const q = useMemo(() => new Quaternion().setFromAxisAngle(UP, anchor.yaw), [anchor]);
  const dur = e.end - e.at;

  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const u = localTime(world, perf, e.at);
    mesh.visible = u >= 0 && u < dur + 0.3;
    if (!mesh.visible) return;
    // Kahraman atılırken arkasında kalan çizgiler.
    const now = e.from + (e.to - e.from) * smooth(u / dur);
    const fade = u > dur ? 1 - (u - dur) / 0.3 : 1;
    for (let k = 0; k < STREAKS; k++) {
      const back = 1.2 + hash(k, 95) * 2.5;
      const len = (2 + hash(k, 96) * 3) * fade;
      const side = (hash(k, 97) - 0.5) * 2.6;
      const up = 1 + hash(k, 98) * 5.5;
      const c = now - back - len / 2;
      put(mesh, k, anchor.x + f.x * c + l.x * side, anchor.y + up, anchor.z + f.z * c + l.z * side, 1, 1, Math.max(0.01, len), q);
    }
    mesh.instanceMatrix.needsUpdate = true;
    a.mat.opacity = 0.7 * fade;
  });

  return <instancedMesh ref={ref} args={[a.geo, a.mat, STREAKS]} frustumCulled={false} visible={false} />;
}

// ── Kut ışığıyla geliş ve gidiş (uzaktaki kahraman koşmaz) ─────────

const BLINK_MOTES = 14;

/** Bir ışık sütununun parlaklığı: hızla yükselir, kısa durur, söner (u: sütunun başından saniye). */
const columnLight = (u: number, hold: number) => (u < 0 ? 0 : u < 0.12 ? u / 0.12 : u < 0.12 + hold ? 1 : Math.max(0, 1 - (u - 0.12 - hold) / 0.35));

function KutBlink({ perf, anchor, world }: { perf: Performance; anchor: Anchor; world: HeroWorld }) {
  const refs = useRef<(Group | null)[]>([]);
  const a = useAssets(() => ({
    columnGeo: new CylinderGeometry(1.4, 2.2, 1, 14, 1, true).translate(0, 0.5, 0),
    column: glow("#c9f6ff", 0, { side: DoubleSide }),
    coreGeo: new CylinderGeometry(0.5, 0.8, 1, 10, 1, true).translate(0, 0.5, 0),
    core: glow("#ffffff", 0, { side: DoubleSide }),
    ringGeo: new RingGeometry(0.8, 1, 36).rotateX(-Math.PI / 2),
    ring: glow("#ffe9a8", 0, { side: DoubleSide }),
    moteGeo: new OctahedronGeometry(0.3, 0),
    mote: glow("#ffe08a", 0.95),
  }));
  // Sütunlar: kaybolduğu yer (gidiş), belirdiği yer (şerit) ve dönüşte şeritten gidiş.
  const columns = useMemo(() => {
    const out: { at: Vector3; t0: number; hold: number }[] = [];
    const lead = perf.lead;
    if (perf.blink) {
      out.push({ at: spot(world, anchor, 0, 0, 0).set(perf.blink.x, groundY(world.terrain, { x: perf.blink.x, y: perf.blink.z }), perf.blink.z), t0: -lead, hold: BLINK.vanish });
      out.push({ at: spot(world, anchor, 0, 0, 0), t0: -BLINK.appear - 0.12, hold: BLINK.appear });
    }
    // Stüdyoda kahraman gösteriden sonra bir süre yerinde bekler (stay): dönüş ışığı ondan sonra.
    if (perf.blinkBack) out.push({ at: spot(world, anchor, 0, 0, 0), t0: SKILLS[perf.skill].length + (perf.stay?.after ?? 0), hold: BLINK.vanish });
    return out;
  }, [anchor, perf, world]);
  const motes = useRef<(InstancedMesh | null)[]>([]);
  // Her sütunun kendi saydamlığı: malzemeler sütun başına bir kez.
  const mats = useMemo(() => columns.map(() => ({ column: a.column.clone(), core: a.core.clone(), ring: a.ring.clone() })), [columns, a]);
  useEffect(() => () => mats.forEach((m) => Object.values(m).forEach((x) => x.dispose())), [mats]);

  useFrame(() => {
    const u = world.uniforms.uTime.value - perf.start;
    columns.forEach((c, i) => {
      const g = refs.current[i];
      if (!g) return;
      const d = u - c.t0;
      const light = columnLight(d, c.hold);
      g.visible = light > 0.01;
      if (!g.visible) return;
      g.position.copy(c.at);
      const [column, core, ring] = g.children as Mesh[];
      column.scale.set(1 + 0.4 * light, 34, 1 + 0.4 * light);
      core.scale.set(1, 34, 1);
      ring.scale.setScalar(2 + easeOut(d / 0.5) * 6);
      mats[i].column.opacity = 0.55 * light;
      mats[i].core.opacity = 0.8 * light;
      mats[i].ring.opacity = 0.8 * light * (1 - clamp01(d / 0.6));
      const m = motes.current[i];
      if (m) {
        for (let k = 0; k < BLINK_MOTES; k++) {
          const cyc = (d * 1.2 + hash(k, 110)) % 1;
          const ang = hash(k, 111) * Math.PI * 2 + d * 2;
          const r = 1.2 + hash(k, 112) * 1.6;
          put(m, k, Math.cos(ang) * r, 0.5 + cyc * 9, Math.sin(ang) * r, (1 - cyc) * light);
        }
        m.instanceMatrix.needsUpdate = true;
      }
    });
  });

  return (
    <>
      {columns.map((_, i) => (
        <group
          key={i}
          visible={false}
          ref={(g) => {
            refs.current[i] = g;
          }}
        >
          <mesh geometry={a.columnGeo} material={mats[i].column} />
          <mesh geometry={a.coreGeo} material={mats[i].core} />
          <mesh geometry={a.ringGeo} material={mats[i].ring} />
          <instancedMesh
            ref={(m) => {
              motes.current[i] = m;
            }}
            args={[a.moteGeo, a.mote, BLINK_MOTES]}
            frustumCulled={false}
          />
        </group>
      ))}
    </>
  );
}

// ── Yıldız mührü (mhellingtr: okun geçtiği çember) ────────────────

/** Mührün biçimi (birim, XY düzleminde): iki halka, sekiz köşeli yıldız, halkalar arasında rün çentikleri. */
function sigilGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [new RingGeometry(0.9, 1, 40), new RingGeometry(0.56, 0.62, 32)];
  // İki kare üst üste (45° dönük): sekiz köşeli yıldızın kenarları.
  for (let sq = 0; sq < 2; sq++) {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + (sq * Math.PI) / 4;
      const side = new BoxGeometry(1.06, 0.05, 0.02);
      side.rotateZ(a + Math.PI / 2);
      side.translate(Math.cos(a) * 0.53 * 0.7071 * 2 * 0.5, Math.sin(a) * 0.53 * 0.7071 * 2 * 0.5, 0);
      parts.push(side);
    }
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const tick = new BoxGeometry(0.04, i % 2 ? 0.14 : 0.22, 0.02);
    tick.rotateZ(a - Math.PI / 2);
    tick.translate(Math.cos(a) * 0.76, Math.sin(a) * 0.76, 0);
    parts.push(tick);
  }
  parts.push(new OctahedronGeometry(0.12, 0).scale(1, 1, 0.3));
  return merge(...parts);
}

function Sigil({ e, perf, anchor, world }: FxProps<Of<"muhur">>) {
  const groupRef = useRef<Group>(null);
  const discRef = useRef<Mesh>(null);
  const flashRef = useRef<Mesh>(null);
  const camera = useThree((st) => st.camera);
  const r: Ramp = e.ramp ?? "yildiz";
  const a = useAssets(() => ({
    geo: sigilGeometry(),
    mat: glow(ramp(r, 6), 0, { side: DoubleSide }),
    haloGeo: new RingGeometry(0, 1, 32),
    halo: glow(ramp(r, 3), 0, { side: DoubleSide }),
    flash: glow("#ffffff", 0, { side: DoubleSide }),
  }));
  const hand = useMemo(() => new Vector3(), []);
  const q = useMemo(() => new Quaternion(), []);
  const n = useMemo(() => new Vector3(), []);
  const spin = useMemo(() => new Quaternion(), []);
  const Z = useMemo(() => new Vector3(0, 0, 1), []);
  const { f } = useMemo(() => axes(anchor), [anchor]);

  useFrame(() => {
    const g = groupRef.current;
    if (!g) return;
    const u = localTime(world, perf, e.at);
    const life = Math.max(e.end, e.flare) - e.at;
    g.visible = u >= 0 && u < life + 0.4;
    if (!g.visible) return;
    const t = world.uniforms.uTime.value;
    handOf(perf, anchor, e.hand, hand);
    // Yüzü atışın yönüne ama kameraya yarı dönük (göğe atışta yukarı).
    if (e.sky) n.copy(f).multiplyScalar(0.35).add(UP).normalize();
    else n.set(camera.position.x - hand.x, 0, camera.position.z - hand.z).normalize().multiplyScalar(1.1).add(f).normalize();
    const center = e.sky ? hand.clone().addScaledVector(UP, 1.6).addScaledVector(f, 0.6) : hand.clone().addScaledVector(f, 1.8);
    g.position.copy(center);
    q.setFromUnitVectors(Z, n);
    spin.setFromAxisAngle(Z, t * 1.8);
    g.quaternion.copy(q).multiply(spin);
    const d = u - (e.flare - e.at);
    const open = backOut(u / 0.28);
    const burst = d >= 0 ? easeOut(d / 0.25) : 0;
    const fade = d >= 0 ? 1 - smooth(d / 0.35) : 1;
    g.scale.setScalar(Math.max(0.001, e.size * open * (1 + 0.5 * burst) * (1 + 0.04 * Math.sin(t * 9))));
    a.mat.opacity = 0.95 * fade * clamp01(u / 0.12);
    a.halo.opacity = 0.18 * fade;
    if (flashRef.current) {
      flashRef.current.visible = d >= 0 && d < 0.3;
      a.flash.opacity = 0.8 * (1 - d / 0.3);
      flashRef.current.scale.setScalar(0.4 + burst * 0.8);
    }
    if (discRef.current) discRef.current.scale.setScalar(1.02);
  });

  return (
    <group ref={groupRef} visible={false}>
      <mesh ref={discRef} geometry={a.haloGeo} material={a.halo} />
      <mesh geometry={a.geo} material={a.mat} />
      <mesh ref={flashRef} geometry={a.haloGeo} material={a.flash} />
    </group>
  );
}

// ── Güneş çarkı (Gün Kılıcı) ───────────────────────────────────────

const SUN_RAYS = 16;

function SunWheel({ e, perf, anchor, world }: FxProps<Of<"gunes-carki">>) {
  const groupRef = useRef<Group>(null);
  const raysRef = useRef<InstancedMesh>(null);
  const camera = useThree((st) => st.camera);
  const a = useAssets(() => ({
    discGeo: new RingGeometry(0, 1, 28),
    disc: glow(ramp("gunes", 6), 0, { side: DoubleSide }),
    ringGeo: new RingGeometry(1.25, 1.4, 40),
    ring: glow(ramp("gunes", 5), 0, { side: DoubleSide }),
    rayGeo: new BoxGeometry(0.34, 1, 0.02).translate(0, 0.5, 0),
    ray: glow(ramp("gunes", 5), 0.9, { side: DoubleSide }),
  }));
  const { f } = useMemo(() => axes(anchor), [anchor]);
  const q = useMemo(() => new Quaternion(), []);
  const r = useMemo(() => new Quaternion(), []);
  const Z = useMemo(() => new Vector3(0, 0, 1), []);
  const dur = e.end - e.at;

  useFrame(() => {
    const g = groupRef.current;
    const rays = raysRef.current;
    if (!g || !rays) return;
    const u = localTime(world, perf, e.at);
    g.visible = u >= 0 && u < dur + 0.3;
    if (!g.visible) return;
    const t = world.uniforms.uTime.value;
    // Kahramanın arkasında, başının üstünde; yüzü kameraya dönük.
    // Başın üstünde: kahraman çarkın altında seçilir kalsın.
    g.position.set(anchor.x - f.x * 1.4, anchor.y + 10, anchor.z - f.z * 1.4);
    const n = new Vector3(camera.position.x - g.position.x, 0, camera.position.z - g.position.z).normalize();
    q.setFromUnitVectors(Z, n);
    g.quaternion.copy(q);
    const rise = backOut(u / 0.5);
    // Kılıç inerken çark daralıp söner (ışığı kılıca akar).
    const sink = u > dur - 0.2 ? smooth((u - dur + 0.2) / 0.5) : 0;
    const size = e.size * 2.8 * rise * (1 - 0.8 * sink);
    g.scale.setScalar(Math.max(0.001, size));
    const pulse = 0.85 + 0.15 * Math.sin(t * 6);
    a.disc.opacity = 0.32 * pulse * (1 - sink);
    a.ring.opacity = 0.8 * (1 - sink);
    for (let k = 0; k < SUN_RAYS; k++) {
      const ang = (k / SUN_RAYS) * Math.PI * 2 + t * 0.9;
      r.setFromAxisAngle(Z, ang);
      const len = (k % 2 ? 1.0 : 1.6) * (1 + 0.15 * Math.sin(t * 8 + k));
      P.set(Math.cos(ang + Math.PI / 2) * 1.5, Math.sin(ang + Math.PI / 2) * 1.5, 0);
      S.set(1, len * (1 - sink), 1);
      rays.setMatrixAt(k, M.compose(P, r, S));
    }
    rays.instanceMatrix.needsUpdate = true;
  });

  return (
    <group ref={groupRef} visible={false}>
      <mesh geometry={a.discGeo} material={a.disc} />
      <mesh geometry={a.ringGeo} material={a.ring} />
      <instancedMesh ref={raysRef} args={[a.rayGeo, a.ray, SUN_RAYS]} frustumCulled={false} />
    </group>
  );
}
