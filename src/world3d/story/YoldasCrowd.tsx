/**
 * YOLDAŞ KALABALIĞI SAHNEDE — Kutada'da yaşayan takipçiler, gün düzenleriyle (yoldasLife.ts) ve iskeletli
 * animasyonlarıyla (yoldasModel.ts, yoldasRig.ts).
 *
 *   · Her karede her yoldaşın o anki yeri, yönü, klibi ve elindeki eşya çizelgesinden okunur; görüş alanındakiler
 *     kendi sınıf ve kademelerinin çiziminin başına yazılır (kalanlar hiç çizilmez).
 *   · Klip değişince eski klip 0,25 sn içinde söner (ekran kartında iki karenin karışımı).
 *   · Tıklanan yoldaş (her tıklamada) işini bırakıp kameraya döner, el sallar, bir söz söyler (reactions.ts):
 *     oturuyorsa kalkar, çadırında uyuyorsa eğilip çıkar, esner, selamdan sonra yine girer.
 *   · Her yoldaş çekmecedeki "Göster" ile işini bırakır, yakında önü açık bir yere koşar, yeteneğini oynar, sonra
 *     işine döner (combat.ts; efektleri SkillFx). Kişiye özel yoldaş (utkumataraci) kendi setini, takipçi sınıfının
 *     setini oynar (rengi nadirliğinden). Aynı anda tek takipçi gösteri yapar. Ellerinin yeri efektler için yazılır.
 *   · Avcı yoldaş vurduğu geyiği omzunda taşır (geyiğin donmuş kopyası, kahramandaki gibi).
 *   · Ad plakası, seçim halkası ve kamera izleme için canlı yer `placement.track`'e yazılır; tıklama görünmez
 *     kapsüllerle yakalanır.
 */
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  DynamicDrawUsage,
  Euler,
  Group as ThreeGroup,
  Frustum,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Sphere,
  Vector3,
  type Intersection,
  type Material,
  type Raycaster,
} from "three";
import { resolveLook } from "../../game/sprites/composeSprite";
import { useAppStore } from "../../state/useAppStore";
import type { Character } from "../../types";
import { HIT_GEOMETRY, PARTS, kitChoice } from "../characters/characterKit";
import type { FollowerTier } from "../characters/models/takipciler";
import type { CharacterPlacement } from "../living/placement";
import { groundY } from "../worldScale";
import type { HeroWorld } from "./AnimatedHero";
import { frozenCatch } from "./animalModel";
import { ANIMALS } from "./animals";
import { BOW_IN_HAND, BowFx, bowPhase, FINGER_REACH, GRIP_REACH, isBowString, stringEnds, type BowPoints } from "./bowDraw";
import type { PerformanceFrame } from "./combat";
import { guestPerformance, type GuestPhase, type GuestStage, type StagePose } from "./performStage";
import { clipRadius, WIDE_RADIUS } from "./personalSpace";
import { followerReaction, reactionFrame, type Reaction, type ReactionFrame } from "./reactions";
import { findGreetings, greetFrame, greetSides, type GreetFrame, type GreetSide, type Walker } from "./passingGreet";
import { crownHeight } from "./crown";
import { BODY_SPECS, clipFrames, yoldasBody, type BoneTexture, type YoldasBody, type YoldasModel } from "./yoldasModel";
import { PROP_BIT, tierGeometries, yoldasDepthMaterial, yoldasMaterial, yoldasPalette, type YoldasUniforms } from "./yoldasRig";
import { stowed } from "./weaponStow";
import { buildQueued, YOLDAS_ONE_SHOT, yoldasPoseAt, yoldasTimeline, type YoldasClip, type YoldasPlan, type YoldasPose } from "./yoldasLife";

/** Yoldaşların günü (StoryLayer kurar): üyeler ve o günün planı. */
export interface YoldasWorld {
  plan: () => YoldasPlan | null;
}

const PART_BY_ID = new Map(PARTS.map((p) => [p.id, p]));
/** Omuzda geyik: eşya maskesinin biti (yoldasLife.ts → MASK.geyik). */
const DEER_BIT = 1 << 10;
const CARRIERS = 4;
/** Omuzdaki geyiğin yeri (takipçi gövdesi). */
const DEER_SLOT = new Vector3(0, 3.31, -0.23);
const FADE = 0.25;
/** Tıklamadan sonra tepkinin başlaması (kamera uçarken), saniye. */
const CALL_DELAY = 0.6;

/** Kare başına en fazla bu kadar yeni çizelge kurulur (görünenler önce). */
const BUILD_PER_FRAME = 3;
/** Yay sırtta: eldeki yay ve kirişi gizlenir, sırttaki kopyası görünür. */
const KIRIS_BIT = 1 << PROP_BIT.kirisCekili;
const BACK_MASK = (1 << PROP_BIT.silahYok) | KIRIS_BIT;
const SILAH_BIT = 1 << PROP_BIT.silahYok;
const KALKAN_BIT = 1 << PROP_BIT.kalkanYok;
/** Aynı anda elinde ok tutan en fazla bu kadar okçu çizilir. */
const ARROWS = 64;
/** Bir kez oynayıp son karesinde kalan klipler: gündelik olanlar ve gösterinin dövüş klipleri. */
const ONE_SHOT: ReadonlySet<string> = new Set<string>([...YOLDAS_ONE_SHOT, "kacis", "yetenek", "koruma"]);

/** Okçu kademesinin yay noktaları (geometri uzayında) ve el kemikleri. */
type BowRig = BowPoints & { handL: number; handR: number };

interface Group {
  key: string;
  meshes: InstancedMesh[];
  /** Kopya başına bilgi (iki mesh aynı dizileri paylaşır). */
  animA: InstancedBufferAttribute;
  animB: InstancedBufferAttribute;
  meta: InstancedBufferAttribute;
  count: number;
  bow: BowRig | null;
}

/** Kademenin yay noktaları: kirişin uçları, kavrama yeri, çeken elin parmakları (geometri uzayı). */
function bowRig(model: YoldasModel, tier: FollowerTier): BowRig | null {
  const handL = model.boneIndex.get("handL");
  const handR = model.boneIndex.get("handR");
  if (handL === undefined || handR === undefined) return null;
  const g = model.modelToGeometry;
  const toModel = g.clone().invert();
  const along = (bone: number, reach: number) => {
    const m = model.boneRest[bone];
    const dir = new Vector3().setFromMatrixColumn(m, 1).normalize();
    if (dir.y > -0.5) dir.set(0, -1, 0);
    return { point: new Vector3().setFromMatrixPosition(m).addScaledVector(dir, reach).applyMatrix4(g), dir: dir.transformDirection(g) };
  };
  const grip = along(handL, GRIP_REACH).point;
  const fingers = along(handR, FINGER_REACH);
  const positions: number[] = [];
  for (const part of model.parts) {
    if (!part.tiers.has(tier) || !isBowString(part.id)) continue;
    positions.push(...Array.from(part.geometry.getAttribute("position").array as ArrayLike<number>));
  }
  const ends = stringEnds(positions, toModel) ?? { top: grip.clone().add(new Vector3(0, 1.2, 0)), bottom: grip.clone().add(new Vector3(0, -1.2, 0)) };
  return { ...ends, grip, nock: fingers.point, finger: fingers.dir, handL, handR };
}

/** Ellerin kemikleri ve dinlenme duruşundaki yerleri (geometri uzayı): gösteride efektler ellerden çıkar. */
interface HandRig {
  L: { bone: number; rest: Vector3 };
  R: { bone: number; rest: Vector3 };
}

function handRig(model: YoldasModel): HandRig | null {
  const l = model.boneIndex.get("handL");
  const r = model.boneIndex.get("handR");
  if (l === undefined || r === undefined) return null;
  const rest = (bone: number) => new Vector3().setFromMatrixPosition(model.boneRest[bone]).applyMatrix4(model.modelToGeometry);
  return { L: { bone: l, rest: rest(l) }, R: { bone: r, rest: rest(r) } };
}

/** Kemiğin o anki matrisi, ham kemik verisinden (gölgelendiricideki iki klip karesi ve geçiş karışımıyla aynı). */
const ROWS = new Float32Array(12);
function boneMatrix(bones: BoneTexture, a: { f0: number; f1: number; frac: number }, b: { f0: number; f1: number; frac: number } | null, fade: number, bone: number, out: Matrix4): Matrix4 {
  ROWS.fill(0);
  const add = (frame: number, w: number) => {
    if (w <= 0) return;
    const o = (Math.round(frame) * bones.bones + bone) * 12;
    for (let i = 0; i < 12; i++) ROWS[i] += bones.data[o + i] * w;
  };
  const keep = b ? 1 - fade : 1;
  add(a.f0, (1 - a.frac) * keep);
  add(a.f1, a.frac * keep);
  if (b) {
    add(b.f0, (1 - b.frac) * fade);
    add(b.f1, b.frac * fade);
  }
  return out.set(ROWS[0], ROWS[1], ROWS[2], ROWS[3], ROWS[4], ROWS[5], ROWS[6], ROWS[7], ROWS[8], ROWS[9], ROWS[10], ROWS[11], 0, 0, 0, 1);
}

interface Member {
  id: string;
  character: Character;
  model: YoldasModel;
  group: Group;
  row: number;
  placement: CharacterPlacement;
  hands: HandRig | null;
  // Klip geçişi.
  clip: string | null;
  clipTime: number;
  prev: string | null;
  prevTime: number;
  switchedAt: number;
  pose: YoldasPose | undefined;
}

interface Built {
  groups: Group[];
  members: Member[];
  dispose: () => void;
}

function build(characters: readonly Character[], models: ReadonlyMap<YoldasBody, YoldasModel>, placements: ReadonlyMap<string, CharacterPlacement>): Built {
  const byBody = new Map<YoldasBody, { model: YoldasModel; list: Character[] }>();
  for (const c of characters) {
    const body = yoldasBody(c);
    const model = models.get(body);
    if (!model || !placements.has(c.id)) continue;
    const entry = byBody.get(body) ?? { model, list: [] };
    entry.list.push(c);
    byBody.set(body, entry);
  }
  const groups: Group[] = [];
  const members: Member[] = [];
  const disposables: { dispose: () => void }[] = [];
  for (const [body, { model, list }] of byBody) {
    // Renk dokusu: satır başına bir takipçi.
    const rows = list.map((c) => {
      const look = resolveLook(c);
      return model.parts.map((part) => PART_BY_ID.get(part.id)?.color(look, c) ?? part.fallback);
    });
    const palette = yoldasPalette(model.parts.length, rows);
    const uniforms: YoldasUniforms = {
      uBones: { value: model.bones.texture },
      uBoneWidth: { value: model.bones.width },
      uBoneCount: { value: model.bones.bones },
      uPalette: { value: palette },
    };
    const lit = yoldasMaterial(uniforms, false);
    const glow = yoldasMaterial(uniforms, true);
    const depth = yoldasDepthMaterial(uniforms);
    disposables.push(palette, lit, glow, depth);

    const byTier = new Map<FollowerTier, Character[]>();
    for (const c of list) {
      const tier: FollowerTier = BODY_SPECS[body].singleTier ? "efsanevi" : (kitChoice(c, resolveLook(c)).model ?? "efsanevi");
      byTier.set(tier, [...(byTier.get(tier) ?? []), c]);
    }
    for (const [tier, tierList] of byTier) {
      const capacity = tierList.length;
      const animA = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
      const animB = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
      const meta = new InstancedBufferAttribute(new Float32Array(capacity * 2), 2).setUsage(DynamicDrawUsage);
      const group: Group = { key: `${body}:${tier}`, meshes: [], animA, animB, meta, count: 0, bow: BODY_SPECS[body].archer ? bowRig(model, tier) : null };
      for (const { geometry, glow: isGlow } of tierGeometries(model, tier, (id) => PART_BY_ID.get(id)?.glow ?? false)) {
        geometry.setAttribute("aAnimA", animA);
        geometry.setAttribute("aAnimB", animB);
        geometry.setAttribute("aMeta", meta);
        const mesh = new InstancedMesh(geometry, isGlow ? glow : lit, capacity);
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.count = 0;
        mesh.raycast = () => {};
        if (!isGlow) {
          mesh.castShadow = true;
          mesh.customDepthMaterial = depth;
        }
        group.meshes.push(mesh);
        disposables.push(geometry);
      }
      groups.push(group);
      for (const c of tierList) {
        members.push({
          id: c.id,
          character: c,
          model,
          group,
          row: list.indexOf(c),
          placement: placements.get(c.id)!,
          hands: handRig(model),
          clip: null,
          clipTime: 0,
          prev: null,
          prevTime: 0,
          switchedAt: -10,
          pose: undefined,
        });
      }
    }
  }
  return {
    groups,
    members,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
      for (const m of members) if (m.placement.track) m.placement.track.active = false;
    },
  };
}

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

interface YoldasCrowdProps {
  characters: readonly Character[];
  models: ReadonlyMap<YoldasBody, YoldasModel>;
  placements: ReadonlyMap<string, CharacterPlacement>;
  world: HeroWorld;
  yoldas: YoldasWorld;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}

export function YoldasCrowd({ characters, models, placements, world, yoldas, onSelect, onHover }: YoldasCrowdProps) {
  const { gl } = useThree();
  const built = useMemo(() => build(characters, models, placements), [characters, models, placements]);
  useEffect(() => built.dispose, [built]);
  // Geliştirmede konsoldan incelemek için: window.__kbYoldas.pose("kimlik").
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as { __kbYoldas?: unknown }).__kbYoldas = {
      members: built.members,
      plan: yoldas.plan,
      pose: (id: string) => built.members.find((m) => m.id === id)?.pose,
    };
  }, [built, yoldas]);
  const hitRef = useRef<InstancedMesh>(null);
  // Omuzda taşınan geyikler: sahnede birkaç hazır yuva, geyik modeli inince içine donmuş kopya konur.
  const carriers = useMemo(() => {
    const list = Array.from({ length: CARRIERS }, () => {
      const group = new ThreeGroup();
      const slot = new ThreeGroup();
      slot.position.copy(DEER_SLOT);
      group.add(slot);
      group.visible = false;
      return { group, slot, ready: false, dispose: () => {} };
    });
    return list;
  }, []);
  useEffect(() => () => carriers.forEach((c) => c.dispose()), [carriers]);
  const hitMaterial = useMemo(() => new MeshBasicMaterial({ visible: false }), []);
  useEffect(() => () => hitMaterial.dispose(), [hitMaterial]);
  const scratch = useMemo(
    () => ({
      frustum: new Frustum(),
      matrix: new Matrix4(),
      sphere: new Sphere(),
      position: new Vector3(),
      quaternion: new Quaternion(),
      scale: new Vector3(),
      up: new Vector3(0, 1, 0),
      frames: { f0: 0, f1: 0, frac: 0 },
      prevFrames: { f0: 0, f1: 0, frac: 0 },
      /** Seslenilen yoldaş ve tepkinin başlayacağı an (tıklamadan sonra kamera uçarken kısa bir bekleyiş). */
      call: { id: null as string | null, at: -100 },
      reaction: null as { id: string; r: Reaction } | null,
      reactionOut: undefined as ReactionFrame | undefined,
      reactions: 0,
      handL: new Matrix4(),
      handR: new Matrix4(),
      p0: new Vector3(),
      p1: new Vector3(),
      p2: new Vector3(),
      act: { clip: "hazir", clipTime: 0, turn: 0, ahead: 0, catchUp: 0 } as PerformanceFrame,
      body: { x: 0, z: 0, yaw: 0, clip: "bosta", clipTime: 0, lift: 0, hidden: false } as StagePose,
      spaced: { x: 0, z: 0 },
      /** Yolda selamlaşanlar: kimin hangi anda nerede durup kime döndüğü, en son ne zaman selamlaştığı. */
      greets: new Map<string, GreetSide>(),
      rested: new Map<string, number>(),
      greetCheck: -100,
      greetOut: {} as GreetFrame,
      walkers: [] as Walker[],
    }),
    [],
  );
  // Okçuların elindeki oklar ve gerilen kirişler.
  const fx = useMemo(() => new BowFx(ARROWS), []);
  useEffect(() => () => fx.dispose(), [fx]);

  // Tıklanan yoldaş el sallasın (her tıklamada; aynı yoldaşa yeniden de).
  useEffect(
    () =>
      useAppStore.subscribe((s, prev) => {
        const greet = s.greet !== prev.greet ? s.greet : null;
        if (greet && built.members.some((m) => m.id === greet.id)) scratch.call = { id: greet.id, at: world.uniforms.uTime.value + CALL_DELAY };
      }),
    [built, scratch, world],
  );

  useFrame(({ camera }) => {
    const plan = yoldas.plan();
    const { sites, terrain, story, uniforms } = world;
    const t = uniforms.uTime.value;
    const seconds = story.seconds;
    const { frustum, matrix, sphere, position, quaternion, scale, up, frames, prevFrames, call, handL, handR, p0, p1, p2 } = scratch;
    const toCamera = (px: number, pz: number) => Math.atan2(camera.position.x - px, camera.position.z - pz);
    let carrier = 0;
    fx.begin();
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const g of built.groups) g.count = 0;
    // Yolda karşılaşanlar selamlaşır (görünenler; saniyede birkaç kez bakılır, son karedeki yerlerinden).
    if (t - scratch.greetCheck > 0.25 || t < scratch.greetCheck) {
      scratch.greetCheck = t;
      const walkers = scratch.walkers;
      walkers.length = 0;
      for (const m of built.members) {
        const p = m.pose;
        const track = m.placement.track;
        if (!p || !track || track.hidden || scratch.greets.has(m.id) || scratch.reaction?.id === m.id || call.id === m.id || story.performances.has(m.id)) continue;
        sphere.center.set(track.x, track.y + 3, track.z);
        sphere.radius = 9;
        if (!frustum.intersectsSphere(sphere)) continue;
        walkers.push({ id: m.id, x: p.x, z: p.z, yaw: p.yaw, moving: p.moving, clip: p.clip, activity: p.activity, mask: p.mask });
      }
      for (const [a, b] of findGreetings(walkers, t, scratch.rested)) {
        const [sa, sb] = greetSides(a, b, t);
        scratch.greets.set(a.id, sa);
        scratch.greets.set(b.id, sb);
        scratch.rested.set(a.id, t);
        scratch.rested.set(b.id, t);
      }
    }
    let budget = BUILD_PER_FRAME;
    for (const m of built.members) {
      const placement = m.placement;
      const track = (placement.track ??= { active: true, x: placement.home.x, y: placement.groundY, z: placement.home.y, hidden: false, speech: null });
      track.active = true;
      // Çizelge: görünen ya da seçilen önce kurulur; kurulmamışsa yatağının ucunda oturur.
      let timeline = plan?.timelines.get(m.id) ?? null;
      const inView = (() => {
        sphere.center.set(track.x, track.y + 3, track.z);
        sphere.radius = 9;
        return frustum.intersectsSphere(sphere);
      })();
      if (!timeline && plan && (inView || call.id === m.id || scratch.reaction?.id === m.id) && budget > 0) {
        timeline = yoldasTimeline(plan, sites, m.id);
        budget--;
      }
      let pose: YoldasPose;
      if (timeline) pose = m.pose = yoldasPoseAt(timeline, seconds, m.pose);
      else {
        const bed = plan?.members.get(m.id)?.bed;
        pose = m.pose = Object.assign(m.pose ?? ({} as YoldasPose), {
          x: bed?.at.x ?? placement.home.x,
          z: bed?.at.y ?? placement.home.y,
          yaw: bed?.yaw ?? 0,
          clip: "otur" as YoldasClip,
          clipTime: t,
          mask: 0,
          moving: false,
          activity: "ates" as const,
          lift: 0,
          hidden: false,
        });
      }
      // Yetenek gösterisi (çekmecedeki "Göster"): yeri ve yönü başlarken bir kez seçilir, oraya koşar, oynar, işine döner.
      const body = scratch.body;
      const perf = story.performances.get(m.id);
      let phase: GuestPhase | null = null;
      if (perf) {
        const stage: GuestStage = {
          grid: sites.grid,
          // İki ocağın da dibi kapalı (Konuk obası ve yoldaş kampı): efekt ateşe düşmesin.
          fires: sites.yoldas ? [sites.center, sites.yoldas.fire] : [sites.center],
          front: pose.hidden ? (plan?.members.get(m.id)?.yurtFront ?? null) : null,
          groundY: (px, pz) => groundY(terrain, { x: px, y: pz }),
          toCamera,
          scale: placement.scale,
        };
        // Kubbe ve kalkan başın üstüne çıksın (yeri belirlenmeden yazılır: efektler yeriyle birlikte kurulur).
        if (perf.crown === 0) perf.crown = crownHeight(m.model.body, placement.scale);
        phase = guestPerformance(perf, t, pose, stage, body, scratch.act);
        if (phase === "bitti") story.performances.delete(m.id);
      } else {
        body.x = pose.x;
        body.z = pose.z;
        body.yaw = pose.yaw;
        body.clip = pose.clip;
        body.clipTime = pose.clipTime;
        body.lift = pose.lift;
        body.hidden = pose.hidden;
      }
      // Seslenince: kameraya döner, el sallar, söyler (oturuyorsa kalkar, çadırında uyuyorsa çıkar). Gösteri keser.
      if (call.id === m.id && t >= call.at) {
        call.id = null;
        const r = perf ? null : followerReaction(t, pose, plan?.members.get(m.id), track, m.character.class.id, scratch.reactions++);
        scratch.reaction = r ? { id: m.id, r } : null;
      }
      let speech: string | null = null;
      let facing = false;
      let reacting = false;
      if (scratch.reaction?.id === m.id) {
        const r = scratch.reaction.r;
        const f = perf ? null : reactionFrame(r, t, scratch.reactionOut);
        if (!f) scratch.reaction = null;
        else {
          scratch.reactionOut = f;
          speech = f.speech;
          if (f.catchUp === 0) {
            reacting = true;
            body.x = f.x;
            body.z = f.z;
            body.clip = f.clip;
            body.clipTime = f.clipTime;
            body.hidden = f.hidden;
            // Çadırından çıkan yerde yürür (kulenin tepesindeyse orada kalır).
            if (r.door) body.lift = 0;
            if (f.yaw === null) facing = true;
            else body.yaw = f.yaw;
          } else {
            // Tepki bitti: gün düzenindeki yerine yetişir (uzaksa koşarak).
            const k = f.catchUp;
            body.x = f.x + (pose.x - f.x) * k;
            body.z = f.z + (pose.z - f.z) * k;
            if (Math.hypot(pose.x - f.x, pose.z - f.z) > 2.5 && k < 0.95) {
              body.clip = "kos";
              body.yaw = Math.atan2(pose.x - f.x, pose.z - f.z);
            }
            body.hidden = pose.hidden && k > 0.95;
          }
        }
      }
      // Yolda selamlaşma: durur, döner, el sallar; sonra gün düzenindeki yerine yetişir (geride kaldıysa koşarak).
      const passing = !reacting && !perf && scratch.reaction?.id !== m.id ? scratch.greets.get(m.id) : undefined;
      if (passing) {
        const f = greetFrame(passing, t, scratch.greetOut);
        if (!f) scratch.greets.delete(m.id);
        else if (f.catchUp === 0) {
          reacting = true;
          body.x = f.x;
          body.z = f.z;
          body.clip = f.clip;
          body.clipTime = f.clipTime;
          body.yaw = f.yaw;
        } else {
          const k = f.catchUp;
          body.x = f.x + (pose.x - f.x) * k;
          body.z = f.z + (pose.z - f.z) * k;
          if (Math.hypot(pose.x - f.x, pose.z - f.z) > 2.5 && k < 0.95) {
            body.clip = "kos";
            body.yaw = Math.atan2(pose.x - f.x, pose.z - f.z);
          }
        }
      }
      const { lift, hidden } = body;
      let { x, z, clip, clipTime, yaw } = body;
      const acting = phase === "gosteri" || phase === "donus";
      const performing = acting || phase === "kosu";
      // Kişisel alan: başkasının içinde duruyorsa omuz omuza açılır (yürürken etrafından dolanır); gösteri yapan
      // yerinden kıpırdamaz. Çadırında ya da kulenin tepesindeyken yer tutmaz.
      if (hidden || lift > 0.5) world.space.leave(m.id);
      else {
        const mode = phase === "gosteri" ? "sabit" : phase === "kosu" || phase === "donus" || (!perf && !reacting && pose.moving) ? "yuru" : "dur";
        world.space.place(m.id, t, { x, z, yaw, radius: phase === "gosteri" ? WIDE_RADIUS : clipRadius(clip), mode }, scratch.spaced);
        x = scratch.spaced.x;
        z = scratch.spaced.z;
      }
      // Tepkide ekrana bakar (kameranın baktığı yönün tersi).
      if (facing && !performing) {
        const dir = position.set(0, 0, -1).applyQuaternion(camera.quaternion);
        yaw = Math.atan2(-dir.x, -dir.z);
      }
      // Kulenin tepesinde yerden yukarıda; çadırında uyurken görünmez.
      const y = groundY(terrain, { x, y: z }) + lift;
      track.x = x;
      track.y = y;
      track.z = z;
      track.hidden = hidden;
      track.speech = speech;
      if (!inView || hidden) continue;

      if (clip !== m.clip) {
        m.prev = m.clip;
        m.prevTime = m.clipTime;
        m.switchedAt = t;
        m.clip = clip;
      }
      m.clipTime = clipTime;
      const bones = m.model.bones;
      const info = bones.clips.get(clip) ?? bones.clips.get("bosta");
      if (!info) continue;
      clipFrames(info, clipTime, !ONE_SHOT.has(clip), frames);
      const fade = m.prev ? 1 - smooth((t - m.switchedAt) / FADE) : 0;
      const prevInfo = m.prev && fade > 0 ? bones.clips.get(m.prev) : undefined;
      if (prevInfo && m.prev) clipFrames(prevInfo, m.prevTime, !ONE_SHOT.has(m.prev), prevFrames);

      const g = m.group;
      const k = g.count++;
      position.set(x, y, z);
      quaternion.setFromAxisAngle(up, yaw);
      scale.setScalar(placement.scale);
      matrix.compose(position, quaternion, scale);
      for (const mesh of g.meshes) mesh.setMatrixAt(k, matrix);
      g.animA.setXYZW(k, frames.f0, frames.f1, frames.frac, prevInfo ? fade : 0);
      g.animB.setXYZW(k, prevInfo ? prevFrames.f0 : 0, prevInfo ? prevFrames.f1 : 0, prevInfo ? prevFrames.frac : 0, 0);
      // Gösteride ellerin dünyadaki yeri: ok, mühür ve ışık buradan çıkar.
      if (perf && acting && m.hands) {
        for (const side of ["L", "R"] as const) {
          const hand = m.hands[side];
          boneMatrix(bones, frames, prevInfo ? prevFrames : null, fade, hand.bone, handL).premultiply(matrix);
          const w = p0.copy(hand.rest).applyMatrix4(handL);
          const out = perf.hands[side];
          out.x = w.x;
          out.y = w.y;
          out.z = w.z;
        }
      }
      // Okçular: yay okçuluk kliplerinin dışında sırtta; nişanda elde ok, kiriş çekilince V çizerek gerilir.
      // Gösteride elinde iş eşyası yok (okçunun yayı elinde).
      const work = performing ? 0 : pose.mask;
      let mask = work;
      const bow = g.bow;
      if (bow) {
        if (!BOW_IN_HAND.has(clip)) mask |= BACK_MASK;
        else {
          const phase = bowPhase(clip, clipTime, ONE_SHOT.has(clip) ? null : info.length);
          if (phase.drawn) mask |= KIRIS_BIT;
          if (phase.arrow) {
            const s = placement.scale;
            const prev = prevInfo ? prevFrames : null;
            boneMatrix(bones, frames, prev, fade, bow.handR, handR).premultiply(matrix);
            const nock = p0.copy(bow.nock).applyMatrix4(handR);
            if (phase.drawn) {
              boneMatrix(bones, frames, prev, fade, bow.handL, handL).premultiply(matrix);
              fx.string(p1.copy(bow.top).applyMatrix4(handL), nock, s);
              fx.string(p1.copy(bow.bottom).applyMatrix4(handL), nock, s);
              const dir = p2.copy(bow.grip).applyMatrix4(handL).sub(nock).normalize();
              fx.arrow(p1.copy(nock).addScaledVector(dir, -0.06 * s), dir, s);
            } else fx.arrow(nock, p2.copy(bow.finger).transformDirection(handR), s);
          }
        }
        if (mask & 1) mask |= KIRIS_BIT;
      }
      // Eşyanın gövdeye gireceği günlük klipte (çömelip toplama, yıkanma…) eşya o klip boyunca bırakılır (weaponStow.ts).
      const spec = BODY_SPECS[m.model.body];
      if (stowed(m.model.body, spec.weaponHand, clip)) mask |= SILAH_BIT;
      if (spec.offhand && stowed(m.model.body, spec.weaponHand === "L" ? "R" : "L", clip)) mask |= KALKAN_BIT;
      g.meta.setXY(k, m.row, mask);
      if ((work & DEER_BIT) !== 0 && carrier < carriers.length) {
        const c = carriers[carrier++];
        if (!c.ready) {
          const model = world.animalModels().get("geyik");
          if (model) {
            const { object, materials, size } = frozenCatch(model);
            const s = (ANIMALS.geyik.scale / placement.scale) * 0.85;
            object.scale.setScalar(s);
            object.rotation.copy(new Euler(0, Math.PI / 2, Math.PI / 2, "YZX"));
            object.position.set(0, -size.x * s * 0.3, -0.28);
            c.slot.add(object);
            c.ready = true;
            c.dispose = () => materials.forEach((mat) => mat.dispose());
          }
        }
        c.group.visible = c.ready;
        // Omuzdaki geyik gövdenin ölçüsüne göre (kişiye özel gövdelerde aşağıda ve geride).
        const shift = BODY_SPECS[m.model.body].props?.chest;
        c.slot.position.set(0, DEER_SLOT.y + (shift?.[1] ?? 0), DEER_SLOT.z + (shift?.[2] ?? 0));
        c.group.position.set(x, y, z);
        c.group.rotation.set(0, yaw, 0);
        c.group.scale.setScalar(placement.scale);
      }
    }
    for (let k = carrier; k < carriers.length; k++) carriers[k].group.visible = false;
    fx.end();
    for (const g of built.groups) {
      for (const mesh of g.meshes) {
        mesh.count = g.count;
        if (g.count > 0) {
          mesh.instanceMatrix.clearUpdateRanges();
          mesh.instanceMatrix.addUpdateRange(0, g.count * 16);
          mesh.instanceMatrix.needsUpdate = true;
        }
      }
      if (g.count > 0) {
        for (const a of [g.animA, g.animB, g.meta]) {
          a.clearUpdateRanges();
          a.addUpdateRange(0, g.count * a.itemSize);
          a.needsUpdate = true;
        }
      }
    }
    // Görünmeyenlerin çizelgeleri de yavaş yavaş kurulsun (dünyadaki izler tamamlansın).
    if (plan && budget > 0) buildQueued(plan, sites, Math.min(budget, 1));
  });

  /** Işın testinden önce tıklama kapsüllerini yoldaşların şu anki yerine taşır. */
  const hitRaycast = useMemo(() => {
    const m4 = new Matrix4();
    return (raycaster: Raycaster, intersects: Intersection[]) => {
      const mesh = hitRef.current;
      if (!mesh) return;
      built.members.forEach((m, i) => {
        const track = m.placement.track;
        m4.makeScale(m.placement.scale, m.placement.scale, m.placement.scale).setPosition(track?.x ?? m.placement.home.x, track?.y ?? m.placement.groundY, track?.z ?? m.placement.home.y);
        mesh.setMatrixAt(i, m4);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      InstancedMesh.prototype.raycast.call(mesh, raycaster, intersects);
    };
  }, [built]);

  const idAt = (event: ThreeEvent<PointerEvent | MouseEvent>) => (event.instanceId === undefined ? undefined : built.members[event.instanceId]?.id);

  return (
    <group>
      {built.groups.flatMap((g) => g.meshes.map((mesh, i) => <primitive key={`${g.key}:${i}`} object={mesh} />))}
      {carriers.map((c, i) => (
        <primitive key={`tasinan-geyik:${i}`} object={c.group} />
      ))}
      <primitive object={fx.group} />
      {built.members.length > 0 && (
        <instancedMesh
          key={`yoldas-tiklama:${built.members.length}`}
          ref={hitRef}
          args={[HIT_GEOMETRY, hitMaterial as Material, built.members.length]}
          raycast={hitRaycast}
          onClick={(event) => {
            if (event.delta > 6) return;
            event.stopPropagation();
            const id = idAt(event);
            if (id) onSelect(id);
          }}
          onPointerMove={(event) => {
            event.stopPropagation();
            onHover(idAt(event) ?? null);
            gl.domElement.style.cursor = "pointer";
          }}
          onPointerOut={() => {
            onHover(null);
            gl.domElement.style.cursor = "";
          }}
        />
      )}
    </group>
  );
}
