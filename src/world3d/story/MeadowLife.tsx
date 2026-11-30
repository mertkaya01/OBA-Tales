/**
 * HAYVANLAR VE AV SAHNEDE — av çayırının geyikleri, tavşanları, kuşları; mhellingtr'nin okları; kamptaki asacakta
 * günün avı.
 *
 *   · Her hayvan kendi iskeletli kopyası ve mikseriyle çizilir (toplam 16). Yer, yön ve klip animals.ts'ten gelir;
 *     klipler arasında yumuşak geçiş olur.
 *   · Ok yayın bırakıldığı anda çıkar, hafif bir kavisle uçar, arkasında soluk bir iz bırakır (uçan kuşa göğe doğru).
 *     Iskalanırsa toprağa saplanıp bir süre kalır; isabet ederse hayvan yere yığılır (kan yok): kuş vurulunca tüyleri
 *     dağılır, geyik yığılınca toz kalkar.
 *   · Avın olayları avlanan hayvana, ürküp kaçma ve havalanma aynı türün bütün hayvanlarına işler.
 *   · Asılan av o akşam ve ertesi sabah 07:00'ye kadar asacakta durur.
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  AdditiveBlending,
  AnimationMixer,
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LoopOnce,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  type AnimationAction,
} from "three";
import { groundY } from "../worldScale";
import type { HeroWorld } from "./AnimatedHero";
import { dressAnimal, frozenCatch, type AnimalModel } from "./animalModel";
import { ANIMAL_KINDS, ANIMAL_ONE_SHOT, ANIMALS, animalKey, animalPose, type AnimalEvent, type AnimalKind, type AnimalPose, type EpisodeCache } from "./animals";
import { arrowFlight, type DayPlan, type Kill } from "./daySchedule";
import { huntOrder, type YoldasPlan } from "./yoldasLife";
import type { YoldasWorld } from "./YoldasCrowd";
import { BODY_HEIGHT } from "./huntScenes";
import { yawTo } from "./kutadaSites";
import { at } from "./storyClock";

const FADE = 0.2;
const MAX_STEP = 0.1;
const TURN_RATE = 7;
const NO_EVENTS: readonly AnimalEvent[] = [];
const TAU = Math.PI * 2;
const wrapAngle = (a: number) => a - TAU * Math.floor((a + Math.PI) / TAU);

/** Yayın yüksekliği (kahraman göğsü). */
const BOW_HEIGHT = 4.3;
/** Iskalanan ok toprakta bu kadar kalır (saniye). */
const STUCK_SECONDS = 8;

// ── Hayvan ─────────────────────────────────────────────────────────

interface AnimalRig {
  root: Object3D;
  mixer: AnimationMixer;
  actions: ReadonlyMap<string, AnimationAction>;
  dispose: () => void;
}

function buildAnimal(model: AnimalModel, kind: AnimalKind, index: number): AnimalRig {
  const root = model.instantiate();
  const materials = dressAnimal(root, { antlers: kind !== "geyik" || index === 0, shadow: kind !== "kus" });
  const mixer = new AnimationMixer(root);
  const actions = new Map<string, AnimationAction>();
  for (const [name, clip] of model.clips) {
    const action = mixer.clipAction(clip);
    action.timeScale = 0;
    if (name === ANIMAL_ONE_SHOT) {
      action.setLoop(LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    actions.set(name, action);
  }
  return {
    root,
    mixer,
    actions,
    dispose: () => {
      mixer.stopAllAction();
      materials.forEach((m) => m.dispose());
    },
  };
}

/**
 * Bir hayvanın o günkü olayları: kahramanın avıysa onunkiler, avcı yoldaşın avıysa onunkiler; ürküp kaçma ve havalanma
 * aynı türün öteki hayvanlarına da işler. Kaynak listeler büyüdükçe yeniden birleştirilir.
 */
function eventsFor(kind: AnimalKind, index: number, plan: DayPlan, yoldasPlan: YoldasPlan | null, memo: { key: string; list: readonly AnimalEvent[] }): readonly AnimalEvent[] {
  const id = animalKey(kind, index);
  const own = plan.hunt.kind === kind && plan.hunt.index === index ? plan.huntEvents : NO_EVENTS;
  const heroHerd = plan.hunt.kind === kind && own === NO_EVENTS ? plan.herdEvents : NO_EVENTS;
  const yoldasOwn = yoldasPlan?.huntEvents.get(id) ?? NO_EVENTS;
  // Bölüklerin sürü olayları: kahramanın avına hiç, bir bölüğün avına yalnızca ondan önce hesaplananlarınki işler.
  const order = yoldasPlan ? huntOrder(yoldasPlan, kind, index) : null;
  const yoldasHerd = own !== NO_EVENTS ? [] : (yoldasPlan?.herdEvents.get(kind) ?? []).filter((h) => h.source !== id && (order === null || h.order < order));
  const key = `${plan.day}:${own.length}:${heroHerd.length}:${yoldasOwn.length}:${yoldasHerd.map((h) => h.events.length).join(",")}`;
  if (memo.key !== key) {
    memo.key = key;
    const all = [...own, ...heroHerd, ...yoldasOwn, ...yoldasHerd.flatMap((h) => h.events)];
    memo.list = all.length ? all : NO_EVENTS;
  }
  return memo.list;
}

function Animal({ kind, index, model, world, yoldas, cache }: { kind: AnimalKind; index: number; model: AnimalModel; world: HeroWorld; yoldas: YoldasWorld; cache: EpisodeCache }) {
  const eventMemo = useRef({ key: "", list: NO_EVENTS });
  const group = useRef<Group>(null);
  const rig = useMemo(() => buildAnimal(model, kind, index), [model, kind, index]);
  useEffect(() => rig.dispose, [rig]);
  const spec = ANIMALS[kind];
  const state = useRef({ clip: null as string | null, clipTime: 0, lastPoseTime: 0, last: Number.NaN, yaw: 0, placed: false });
  const pose = useRef<AnimalPose | undefined>(undefined);

  useEffect(() => {
    state.current.clip = null;
    state.current.placed = false;
  }, [rig]);

  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const s = state.current;
    const { story, sites, terrain, uniforms } = world;
    const t = uniforms.uTime.value;
    const dt = Number.isNaN(s.last) ? 0 : Math.min(MAX_STEP, Math.max(0, t - s.last));
    s.last = t;
    const plan = world.plan();
    const events = eventsFor(kind, index, plan, yoldas.plan(), eventMemo.current);
    const p = (pose.current = animalPose(sites, story.day, kind, index, story.seconds, events, cache, pose.current));
    g.visible = !p.hidden;
    if (p.hidden) return;

    const oneShot = p.clip === ANIMAL_ONE_SHOT;
    if (p.clip !== s.clip) {
      const next = rig.actions.get(p.clip) ?? rig.actions.get(spec.idle);
      const prev = s.clip ? rig.actions.get(s.clip) : undefined;
      if (next) {
        next.reset().play();
        if (prev && prev !== next) next.crossFadeFrom(prev, s.clip === null ? 0 : FADE, false);
      }
      s.clip = p.clip;
      s.clipTime = p.clipTime;
    } else if (oneShot) s.clipTime = p.clipTime;
    else s.clipTime += p.clipTime >= s.lastPoseTime ? Math.min(p.clipTime - s.lastPoseTime, 1) : dt;
    s.lastPoseTime = p.clipTime;
    const action = rig.actions.get(p.clip);
    const length = spec.lengths[p.clip] ?? 1;
    if (action) action.time = oneShot ? Math.min(s.clipTime, length - 1e-3) : s.clipTime % length;
    rig.mixer.update(dt);

    if (!s.placed) {
      s.yaw = p.yaw;
      s.placed = true;
    } else s.yaw += wrapAngle(p.yaw - s.yaw) * Math.min(1, dt * TURN_RATE);
    g.position.set(p.x, groundY(terrain, { x: p.x, y: p.z }) + p.h, p.z);
    g.rotation.y = s.yaw;
  });

  return (
    <group ref={group} scale={spec.scale}>
      <primitive object={rig.root} />
    </group>
  );
}

// ── Oklar ──────────────────────────────────────────────────────────

const ARROW_SHAFT = new CylinderGeometry(0.05, 0.05, 2.2, 5).rotateX(Math.PI / 2);
const ARROW_HEAD = new ConeGeometry(0.12, 0.34, 5).rotateX(Math.PI / 2).translate(0, 0, 1.25);
const ARROW_FLETCH = new CylinderGeometry(0.0, 0.16, 0.42, 3).rotateX(Math.PI / 2).translate(0, 0, -0.95);
/** Uçan okun arkasındaki soluk iz (okun gerisine uzanır). */
const ARROW_STREAK = new BoxGeometry(0.08, 0.08, 1).translate(0, 0, -0.5);
// Av vaktinde bölükler birlikte atar: aynı anda havada birçok ok olabilir.
const ARROW_POOL = 24;

function Arrows({ world, yoldas }: { world: HeroWorld; yoldas: YoldasWorld }) {
  const refs = useRef<(Group | null)[]>([]);
  const streaks = useRef<(Object3D | null)[]>([]);
  const m = useMemo(
    () => ({
      shaft: new MeshLambertMaterial({ color: "#c9a46a", flatShading: true }),
      head: new MeshLambertMaterial({ color: "#a7b0ba", flatShading: true }),
      fletch: new MeshLambertMaterial({ color: "#e8ecf2", flatShading: true }),
      streak: new MeshBasicMaterial({ color: "#fff6dc", transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false }),
    }),
    [],
  );
  useEffect(() => () => Object.values(m).forEach((x) => x.dispose()), [m]);

  useFrame(() => {
    const { story, terrain } = world;
    const seconds = story.seconds;
    const plan = world.plan();
    let used = 0;
    const yoldasShots = yoldas.plan()?.shots ?? [];
    for (const shot of plan.shots.length && yoldasShots.length ? [...plan.shots, ...yoldasShots] : plan.shots.length ? plan.shots : yoldasShots) {
      if (used >= ARROW_POOL) break;
      const flight = arrowFlight(shot.from, shot.to);
      const end = shot.at + flight + (shot.hit ? 0 : STUCK_SECONDS);
      if (seconds < shot.at || seconds > end) continue;
      const g = refs.current[used++];
      if (!g) continue;
      g.visible = true;
      const u = Math.min(1, (seconds - shot.at) / flight);
      const fromY = groundY(terrain, shot.from) + BOW_HEIGHT;
      const toY = groundY(terrain, shot.to) + (shot.height ?? (shot.hit ? BODY_HEIGHT[plan.hunt.kind] : 0.25));
      const arc = shot.height !== undefined ? 0.4 : Math.min(1.2, flight * 1.6);
      const y = fromY + (toY - fromY) * u + arc * 4 * u * (1 - u);
      g.position.set(shot.from.x + (shot.to.x - shot.from.x) * u, y, shot.from.y + (shot.to.y - shot.from.y) * u);
      // Uçuş yönü: yatayda hedefe, dikeyde kavisin eğimi; toprağa saplanınca son eğimde kalır.
      const uu = Math.min(u, 0.999);
      const slope = (toY - fromY + arc * 4 * (1 - 2 * uu)) / Math.max(0.1, Math.hypot(shot.to.x - shot.from.x, shot.to.y - shot.from.y));
      g.rotation.set(-Math.atan(slope), yawTo(shot.from, shot.to), 0, "YXZ");
      // İz uçarken uzar, saplanınca söner.
      const streak = streaks.current[used - 1];
      if (streak) {
        streak.visible = u < 1;
        streak.scale.set(1, 1, Math.min(6, (seconds - shot.at) * 30));
      }
    }
    for (let k = used; k < ARROW_POOL; k++) {
      const g = refs.current[k];
      if (g) g.visible = false;
    }
  });

  return (
    <>
      {Array.from({ length: ARROW_POOL }, (_, k) => (
        <group
          key={k}
          ref={(el) => {
            refs.current[k] = el;
          }}
          visible={false}
        >
          <mesh geometry={ARROW_SHAFT} material={m.shaft} />
          <mesh geometry={ARROW_HEAD} material={m.head} />
          <mesh geometry={ARROW_FLETCH} material={m.fletch} />
          <mesh
            ref={(el) => {
              streaks.current[k] = el;
            }}
            geometry={ARROW_STREAK}
            material={m.streak}
            position={[0, 0, -1.1]}
          />
        </group>
      ))}
    </>
  );
}

// ── Vuruş anı: tüy ve toz ──────────────────────────────────────────

const PUFF = new IcosahedronGeometry(0.5, 0);
const FEATHER = new BoxGeometry(0.34, 0.04, 0.14);
const PUFF_COUNT = 10;
const FEATHER_COUNT = 12;
const PUFF_LIFE = 1.6;
const FEATHER_LIFE = 2.4;

/** Kuş vurulunca tüyler dağılıp süzülerek iner; geyik yığılınca toz kalkar (zamandan hesaplanır, herkes aynı görür). */
function HuntFx({ world, yoldas }: { world: HeroWorld; yoldas: YoldasWorld }) {
  const puffRef = useRef<InstancedMesh>(null);
  const featherRef = useRef<InstancedMesh>(null);
  const m = useMemo(
    () => ({
      puff: new MeshLambertMaterial({ color: "#c8b48a", transparent: true, opacity: 0.6, depthWrite: false, flatShading: true }),
      feather: new MeshLambertMaterial({ color: "#e9eef5", flatShading: true }),
    }),
    [],
  );
  useEffect(() => () => Object.values(m).forEach((x) => x.dispose()), [m]);
  const obj = useMemo(() => new Object3D(), []);

  useFrame(() => {
    const { story, terrain } = world;
    const seconds = story.seconds;
    const plan = world.plan();
    // Şu an izi süren av (kahramanın ya da bir avcı yoldaşın): en son vurulan.
    const candidates: { kill: Kill; event: AnimalEvent | undefined }[] = [];
    if (plan.kill) candidates.push({ kill: plan.kill, event: plan.huntEvents.find((e) => e.type === "kill") });
    const yp = yoldas.plan();
    for (const k of yp?.kills ?? []) candidates.push({ kill: k, event: yp?.huntEvents.get(animalKey(k.kind, k.index))?.find((e) => e.type === "kill") });
    const active = candidates.filter((c) => c.kill.time <= seconds && seconds < c.kill.time + 6).sort((a, b) => b.kill.time - a.kill.time)[0];
    const kill = active?.kill ?? null;
    const event = active?.event;
    const puff = puffRef.current;
    const feather = featherRef.current;
    if (!puff || !feather) return;
    // Toz: geyik ya da tavşan yığıldığı anda (koşusunun sonunda).
    const settle = event && event.type === "kill" ? (event.run?.until ?? event.at) : -1;
    const dustAge = kill && kill.kind !== "kus" ? seconds - settle - 0.5 : -1;
    for (let i = 0; i < PUFF_COUNT; i++) {
      if (!kill || dustAge < 0 || dustAge > PUFF_LIFE) obj.scale.setScalar(0);
      else {
        const a = (i / PUFF_COUNT) * Math.PI * 2;
        const r = 0.6 + dustAge * (1.4 + (i % 3) * 0.4);
        const big = kill.kind === "geyik" ? 1 : 0.4;
        obj.position.set(kill.at.x + Math.cos(a) * r * big * 1.6, groundY(terrain, kill.at) + 0.3 + dustAge * 0.6, kill.at.y + Math.sin(a) * r * big * 1.6);
        obj.scale.setScalar(big * (0.6 + dustAge * 0.9) * (1 - dustAge / PUFF_LIFE));
      }
      obj.updateMatrix();
      puff.setMatrixAt(i, obj.matrix);
    }
    puff.instanceMatrix.needsUpdate = true;
    // Tüyler: kuşun vurulduğu yerden (havada) dağılır, sallanarak iner.
    const fall = event && event.type === "kill" ? event.fall : undefined;
    const featherAge = fall && event ? seconds - event.at : -1;
    for (let i = 0; i < FEATHER_COUNT; i++) {
      if (!fall || featherAge < 0 || featherAge > FEATHER_LIFE) obj.scale.setScalar(0);
      else {
        const a = (i / FEATHER_COUNT) * Math.PI * 2 + i;
        const out = 1 - Math.exp(-featherAge * 3);
        const base = groundY(terrain, fall.from) + fall.height;
        obj.position.set(
          fall.from.x + Math.cos(a) * out * (1.2 + (i % 4) * 0.3) + Math.sin(featherAge * 4 + i) * 0.3,
          Math.max(groundY(terrain, fall.from) + 0.1, base + out * 0.6 - featherAge * 1.6),
          fall.from.y + Math.sin(a) * out * (1.2 + (i % 4) * 0.3),
        );
        obj.rotation.set(featherAge * 3 + i, featherAge * 2, Math.sin(featherAge * 5 + i) * 0.8);
        obj.scale.setScalar(1 - Math.max(0, featherAge - FEATHER_LIFE * 0.7) / (FEATHER_LIFE * 0.3));
      }
      obj.updateMatrix();
      feather.setMatrixAt(i, obj.matrix);
    }
    feather.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh ref={puffRef} args={[PUFF, m.puff, PUFF_COUNT]} frustumCulled={false} raycast={() => null} />
      <instancedMesh ref={featherRef} args={[FEATHER, m.feather, FEATHER_COUNT]} frustumCulled={false} raycast={() => null} />
    </>
  );
}

// ── Asacak ─────────────────────────────────────────────────────────

const POST = new CylinderGeometry(0.16, 0.2, 6.4, 6).translate(0, 3.2, 0);
const BAR = new CylinderGeometry(0.12, 0.12, 8.2, 6).rotateZ(Math.PI / 2).translate(0, 5.9, 0);
const BAR_HEIGHT = 5.9;

function HangingCatch({ world, models }: { world: HeroWorld; models: ReadonlyMap<AnimalKind, AnimalModel> }) {
  const { sites, terrain } = world;
  const wood = useMemo(() => new MeshLambertMaterial({ color: "#7a5232", flatShading: true }), []);
  useEffect(() => () => wood.dispose(), [wood]);
  // Tür başına bir donmuş kopya: bacakları yukarıda, sırtı aşağıda, gövdesi direğe paralel.
  const catches = useMemo(() => {
    const out = new Map<AnimalKind, { object: Object3D; dispose: () => void }>();
    for (const kind of ANIMAL_KINDS) {
      const model = models.get(kind);
      if (!model) continue;
      const { object, materials, size } = frozenCatch(model);
      const scale = ANIMALS[kind].scale;
      object.scale.setScalar(scale);
      object.rotation.copy(new Euler(0, Math.PI / 2, -Math.PI / 2, "YZX"));
      object.position.set(0, BAR_HEIGHT - 0.15 - (size.x * scale) / 2, 0);
      object.visible = false;
      out.set(kind, { object, dispose: () => materials.forEach((m) => m.dispose()) });
    }
    return out;
  }, [models]);
  useEffect(() => () => catches.forEach((c) => c.dispose()), [catches]);

  useFrame(() => {
    const seconds = world.story.seconds;
    const today = world.plan();
    const yesterday = world.yesterday();
    const shown: Kill | null = today.kill && seconds >= today.kill.hang ? today.kill : yesterday.kill && seconds < at(7) ? yesterday.kill : null;
    for (const [kind, c] of catches) c.object.visible = shown?.kind === kind;
  });

  const yaw = yawTo(sites.huntRack, sites.center) + Math.PI / 2;
  return (
    <group position={[sites.huntRack.x, groundY(terrain, sites.huntRack), sites.huntRack.y]} rotation-y={yaw}>
      <mesh geometry={POST} material={wood} position={[-3.8, 0, 0]} castShadow />
      <mesh geometry={POST} material={wood} position={[3.8, 0, 0]} castShadow />
      <mesh geometry={BAR} material={wood} castShadow />
      {[...catches.values()].map((c, i) => (
        <primitive key={i} object={c.object} />
      ))}
    </group>
  );
}

// ── Hepsi ──────────────────────────────────────────────────────────

export function MeadowLife({ world, models, yoldas }: { world: HeroWorld; models: ReadonlyMap<AnimalKind, AnimalModel>; yoldas: YoldasWorld }) {
  const cache = useMemo<EpisodeCache>(() => new Map(), []);
  return (
    <>
      {ANIMAL_KINDS.flatMap((kind) => {
        const model = models.get(kind);
        if (!model) return [];
        return Array.from({ length: ANIMALS[kind].count }, (_, index) => <Animal key={`${kind}-${index}`} kind={kind} index={index} model={model} world={world} yoldas={yoldas} cache={cache} />);
      })}
      <Arrows world={world} yoldas={yoldas} />
      <HuntFx world={world} yoldas={yoldas} />
      <HangingCatch world={world} models={models} />
    </>
  );
}

