/**
 * İSKELETLİ KAHRAMANLAR SAHNEDE — Blender'da iskelet ve kliplerle hazırlanan kahramanlar (heroModel.ts).
 *
 *   · Yer, yön, klip ve elindeki eşya gün düzeninden gelir (daySchedule.ts): odun keser, taşır, toplar, avlanır,
 *     ateş başında oturur, gece çadırında uyur.
 *   · Seslenilince (arama, tıklama, geliş) gün düzeninin üstüne tepki biner (reactions.ts): kameraya döner,
 *     el sallar, balonda bir söz söyler; uyuyorsa çadırından çıkıp geri girer.
 *   · Yetenek gösterisi (combat.ts) ikisinin de üstüne biner: kahraman talim meydanındaki şeridine koşar (uzaksa
 *     hızlanır), klip dizisini oynar (atılışta ileri kayar), sonra işine koşarak döner. Ellerin dünyadaki yeri efektler
 *     için gösteriye yazılır; egetunce'nin kılıcı savrulurken arkasında ışık izi kalır (swordTrail.ts).
 *   · Klipler arasında 0,25 sn yumuşak geçiş olur. Aynı klip sürerken zamanı kesintisiz akar.
 *   · Canlı yer placement.track'e yazılır: ad plakası, seçim halkası, kamera ve konuşma balonu onu izler.
 *   · Görünmez bir silindir tıklamayı yakalar (uyurken çadırın kapısında durur).
 */
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  AdditiveBlending,
  AnimationMixer,
  Color,
  Euler,
  LoopOnce,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  Vector3,
  type AnimationAction,
  type Group,
  type Object3D,
  type SkinnedMesh,
} from "three";
import { pickLine } from "../../content/heroLines";
import type { ArrivalHeroId } from "../../content/story";
import type { Terrain } from "../../game/terrain";
import type { Character } from "../../types";
import { auraColor, hasAura } from "../characters/aura";
import { HIT_GEOMETRY, SUN_SWORD_SPEC } from "../characters/characterKit";
import type { CharacterUniforms } from "../characters/characterMaterials";
import type { CharacterPlacement } from "../living/placement";
import { groundY } from "../worldScale";
import { ANIMALS, type AnimalKind } from "./animals";
import { frozenCatch, type AnimalModel } from "./animalModel";
import { BOW_IN_HAND, BowFx, bowPhase } from "./bowDraw";
import { BLINK, BLINK_FROM, blinkLead, CATCH_UP, chooseStage, performanceFrame, SKILLS, trainingStand, type PerformanceFrame } from "./combat";
import { poseAt, type DayPlan, type HeroProps, type SchedulePose } from "./daySchedule";
import { dressHero, KEY_OFFSET, ONE_SHOT_CLIPS, WEAPON_HAND, type HeroClip, type HeroModel } from "./heroModel";
import { attachHeroProps, HANDHELD, type HeroPropSet } from "./heroProps";
import type { KutadaSites } from "./kutadaSites";
import { reactionFrame, SEATED_CLIPS, type Reaction, type ReactionFrame } from "./reactions";
import { alongRun, RUN_SPEED, sprint, stageOpen, stageRun } from "./performStage";
import { crownHeight } from "./crown";
import { clipRadius, WIDE_RADIUS, type PersonalSpace } from "./personalSpace";
import { newPerformance, type StoryRuntime } from "./storyRuntime";
import { SwordTrail } from "./swordTrail";
import { stowed, type Hand } from "./weaponStow";

const HANDS: readonly Hand[] = ["L", "R"];

/** Klipler arası geçiş (saniye). */
const FADE = 0.25;
/** Kare atlanınca (sekme döndü) klip bundan fazla ilerlemez. */
const MAX_STEP = 0.1;
/** Dönüş hızı (radyan/sn çarpanı). */
const TURN_RATE = 9;

const SWORD_BASE = new Vector3();
const SWORD_TIP = new Vector3();

/** Gösteride elde eşya yok: kahramanın kendi silahı görünür. */
const BARE: HeroProps = { axe: false, carry: null };
const CARRY_KEYS = ["odun", "testi", "sepet", "av", "kopuz", "cekic", "kepce"] as const;

const HIT_MATERIAL = new MeshBasicMaterial({ visible: false });
const AURA_RING = new RingGeometry(1.15, 1.75, 14).rotateX(-Math.PI / 2).translate(0, 0.12, 0);

const TAU = Math.PI * 2;
const wrapAngle = (a: number) => a - TAU * Math.floor((a + Math.PI) / TAU);

interface HeroRig {
  root: Object3D;
  mixer: AnimationMixer;
  actions: ReadonlyMap<HeroClip, AnimationAction>;
  /** Kliplerin bu kahramandaki uzunluğu (dövüş klipleri donanımla değişir). */
  lengths: ReadonlyMap<HeroClip, number>;
  /** El kemikleri (gösteride efektler ellerden çıkar). */
  hands: { L: Object3D | null; R: Object3D | null };
  /** Gün Kılıcı'nın siperi ve ucu, sağ el kemiğinin uzayında (yalnızca egetunce). */
  sword: { bone: Object3D; base: Vector3; tip: Vector3 } | null;
  trail: SwordTrail | null;
  props: HeroPropSet;
  /** Sırttaki avın türü ve malzemelerini bırakma işlevi (av yuvasına konduğunda). */
  carried: { kind: AnimalKind | null; dispose: () => void };
  dispose: () => void;
}

function buildRig(model: HeroModel, character: Character, hero: ArrivalHeroId): HeroRig {
  const root = model.instantiate();
  const materials = dressHero(root, character);
  const props = attachHeroProps(root, hero);
  const mixer = new AnimationMixer(root);
  const actions = new Map<HeroClip, AnimationAction>();
  for (const [name, clip] of model.clips) {
    const action = mixer.clipAction(clip);
    // Zamanı biz veririz (gün düzeni ve tepki): mikser kendiliğinden ilerletmez.
    action.timeScale = 0;
    if (ONE_SHOT_CLIPS.has(name)) {
      action.setLoop(LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    actions.set(name, action);
  }
  const carried = { kind: null as AnimalKind | null, dispose: () => {} };
  // glTF yükleyici adlardaki noktayı atar: "hand.L" → "handL".
  const hands = { L: root.getObjectByName("handL") ?? null, R: root.getObjectByName("handR") ?? null };
  const sword = hero === "egetunce" ? swordInHand(root) : null;
  const trail = sword ? new SwordTrail() : null;
  return {
    root,
    mixer,
    actions,
    lengths: model.lengths,
    hands,
    sword,
    trail,
    props,
    carried,
    // Kopya ve mikser bileşenle birlikte çöpe gider. uncacheRoot bilerek yok: React geliştirmede (StrictMode) temizliği
    // bir kez erken çalıştırır, bağlar silinirse sonraki play() düşer. Durdurmak ve ekran kartı kaynağını bırakmak yeter.
    dispose: () => {
      mixer.stopAllAction();
      materials.forEach((m) => m.dispose());
      props.dispose();
      carried.dispose();
      trail?.dispose();
    },
  };
}

/** Kılıcın siperi ve ucu (oyundaki yerinden, characterKit.ts → SUN_SWORD_SPEC) el kemiğinin bağlama uzayına. */
function swordInHand(root: Object3D): HeroRig["sword"] {
  let found: HeroRig["sword"] = null;
  root.traverse((o) => {
    const mesh = o as SkinnedMesh;
    if (found || !mesh.isSkinnedMesh) return;
    const i = mesh.skeleton.bones.findIndex((b) => b.name === "handR");
    if (i < 0) return;
    const toBone = new Matrix4().multiplyMatrices(mesh.skeleton.boneInverses[i], mesh.bindMatrix);
    const { at, tilt, base, tip } = SUN_SWORD_SPEC;
    const dir = new Vector3(-Math.sin(tilt), Math.cos(tilt), 0);
    const grip = new Vector3(...at);
    found = {
      bone: mesh.skeleton.bones[i],
      base: grip.clone().addScaledVector(dir, base).applyMatrix4(toBone),
      tip: grip.clone().addScaledVector(dir, tip).applyMatrix4(toBone),
    };
  });
  return found;
}

export interface HeroWorld {
  terrain: Terrain;
  sites: KutadaSites;
  story: StoryRuntime;
  uniforms: CharacterUniforms;
  /** O günün ve bir önceki günün planı (gün değişince yenisi). */
  plan: () => DayPlan;
  yesterday: () => DayPlan;
  /** Yüklenmiş hayvan modelleri (sırtlanan ve asılan av için). */
  animalModels: () => ReadonlyMap<AnimalKind, AnimalModel>;
  /** Kişisel alan: kahramanlar ve kalabalık birbirinin içine girmez (personalSpace.ts). */
  space: PersonalSpace;
}

interface AnimatedHeroProps {
  hero: ArrivalHeroId;
  character: Character;
  model: HeroModel;
  placement: CharacterPlacement;
  world: HeroWorld;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}

interface HeroState {
  clip: HeroClip | null;
  clipTime: number;
  last: number;
  x: number;
  z: number;
  yaw: number;
  placed: boolean;
  reaction: Reaction | null;
  reactions: number;
}

function AnimatedHero({ hero, character, model, placement, world, onSelect, onHover }: AnimatedHeroProps) {
  const { gl } = useThree();
  const outer = useRef<Group>(null);
  const body = useRef<Group>(null);
  const aura = useRef<Mesh>(null);
  const rig = useMemo(() => buildRig(model, character, hero), [model, character, hero]);
  useEffect(() => rig.dispose, [rig]);
  // Okçu kahramanın elindeki ok ve gerilen kiriş (dünya uzayında).
  const fx = useMemo(() => new BowFx(2), []);
  useEffect(() => () => fx.dispose(), [fx]);
  const fxPoints = useMemo(() => ({ nock: new Vector3(), a: new Vector3(), dir: new Vector3() }), []);

  const auraMaterial = useMemo(
    () =>
      hasAura(character)
        ? new MeshBasicMaterial({ color: new Color(auraColor(character)), transparent: true, opacity: 0.6, blending: AdditiveBlending, depthWrite: false })
        : null,
    [character],
  );
  useEffect(() => () => auraMaterial?.dispose(), [auraMaterial]);

  const state = useRef<HeroState>({ clip: null, clipTime: 0, last: Number.NaN, x: 0, z: 0, yaw: 0, placed: false, reaction: null, reactions: 0 });
  const live = useRef<SchedulePose | null>(null);
  const reactionScratch = useRef<ReactionFrame | null>(null);
  const performScratch = useRef<PerformanceFrame | null>(null);
  const spaced = useMemo(() => ({ x: 0, z: 0 }), []);

  // Yeni kopya gelince klip baştan seçilsin; kahraman kalkınca canlı yer bırakılır.
  useEffect(() => {
    state.current.clip = null;
    state.current.placed = false;
    const track = placement.track;
    return () => {
      if (track) {
        track.active = false;
        track.speech = null;
      }
    };
  }, [rig, placement]);

  useFrame(({ camera }) => {
    const group = outer.current;
    const model = body.current;
    if (!group || !model) return;
    const s = state.current;
    const { story, uniforms, terrain, sites } = world;
    const t = uniforms.uTime.value;
    const dt = Number.isNaN(s.last) ? 0 : Math.min(MAX_STEP, Math.max(0, t - s.last));
    s.last = t;

    const timeline = world.plan().timelines.get(hero);
    if (!timeline) return;
    const pose = (live.current = poseAt(timeline, story.seconds, live.current ?? undefined));

    // Talim saati (gün düzeni): şeridinde sıradaki yeteneği dener. Gösteri günün saatine bağlı kurulur, herkes aynı anı
    // görür; çekmeceden ya da stüdyodan gelen bir gösteri sürerken ona dokunulmaz.
    const current = story.performances.get(hero);
    if (pose.drill && sites.training && (!current || current.drill !== null)) {
      const start = t - (story.seconds - pose.drillStart);
      if (current && current.drill === pose.drillStart) current.start = start;
      else {
        const drill = newPerformance(hero, pose.drill, start);
        drill.drill = pose.drillStart;
        story.performances.set(hero, drill);
      }
    }

    // Gösteri sürerken seslenme beklemez (gösteri tepkiyi keser).
    const perf = story.performances.get(hero);
    if (perf) story.calls.delete(hero);

    // Seslenildiyse tepki başlar (uyuyorsa çadırdan çıkar).
    const callAt = story.calls.get(hero);
    if (callAt !== undefined && t >= callAt) {
      story.calls.delete(hero);
      const home = sites.homes[hero];
      // Çadırında uyuyorsa kapısından çıkar; açıkta (öğle şekerlemesi) uyuyorsa yerinde doğrulur; oturuyorsa kalkar.
      const inTent = pose.hidden;
      const asleep = inTent || pose.clip === "uyu";
      s.reaction = {
        start: t,
        asleep,
        sitting: !asleep && SEATED_CLIPS.has(pose.clip),
        anchor: s.placed ? { x: s.x, z: s.z, yaw: s.yaw } : { x: pose.x, z: pose.z, yaw: pose.yaw },
        ...(inTent ? { door: home.door, front: home.front, inYaw: home.inYaw } : {}),
        line: pickLine(hero, pose.activity, asleep, s.reactions++),
      };
    }
    const frame = s.reaction ? reactionFrame(s.reaction, t, reactionScratch.current ?? undefined) : null;
    if (s.reaction && !frame) s.reaction = null;
    if (frame) reactionScratch.current = frame;
    const toCamera = (px: number, pz: number) => Math.atan2(camera.position.x - px, camera.position.z - pz);

    // Gösteri: başlayınca yeri ve yönü bir kez belirlenir: talim meydanındaki şeridi (yoksa yakında önü açık bir yer).
    // Kahraman oraya koşar, gösteri koşudan sonra başlar; bitince kayıt silinir.
    let act: PerformanceFrame | null = null;
    let running: { x: number; z: number; yaw: number } | null = null;
    let blinking: { x: number; z: number; yaw: number; hidden: boolean } | null = null;
    let waiting: { x: number; z: number; yaw: number } | null = null;
    let rate = 1;
    if (perf) {
      const skill = SKILLS[perf.skill];
      // Stüdyonun bekleyen gösterisi yerini hemen alır (başlamadan önce orada durur).
      if (!perf.anchor && (t - perf.start >= 0 || perf.stay)) {
        // Uyuyorsa çadırının önünde belirir.
        const at = pose.hidden ? { x: sites.homes[hero].front.x, z: sites.homes[hero].front.y } : s.placed ? { x: s.x, z: s.z } : { x: pose.x, z: pose.z };
        let stage: { x: number; z: number; yaw: number };
        if (sites.training) stage = trainingStand(sites.training.field, hero, skill);
        else {
          // Ocak başı da kapalı: efekt ateşin içine düşmesin.
          stage = chooseStage(at.x, at.z, toCamera, skill, stageOpen(sites.grid, [sites.center]));
        }
        const away = Math.hypot(stage.x - at.x, stage.z - at.z);
        if (perf.stay) {
          // Stüdyo: koşmaz, ışıkla da gelmez; sahne geçişinin ardında yerinde belirir.
        } else if (away > BLINK_FROM) {
          // Çok uzak: Kut ışığıyla gelir (ışıkta kaybolur, şeridinde belirir).
          perf.blink = { x: at.x, z: at.z };
          perf.lead = blinkLead();
          perf.start += perf.lead;
        } else if (away > 0.6) {
          const run = stageRun(sites.grid, { x: at.x, y: at.z }, { x: stage.x, y: stage.z });
          const lead = Math.max(0.4, run.cum[run.cum.length - 1] / run.speed);
          perf.run = run;
          perf.lead = lead;
          perf.start += lead;
        }
        // İşine dönüş: gün düzenindeki yerine koşarak; çok uzaksa yine ışıkla.
        const home = Math.hypot(pose.x - stage.x, pose.z - stage.z);
        perf.blinkBack = home > BLINK_FROM;
        perf.back = perf.blinkBack ? BLINK.vanish + BLINK.gap : Math.max(CATCH_UP, home / sprint(home));
        perf.anchor = { x: stage.x, y: groundY(terrain, { x: stage.x, y: stage.z }), z: stage.z, yaw: stage.yaw };
        perf.crown = crownHeight(hero, placement.scale);
        s.reaction = null;
      }
      const u = t - perf.start;
      if (perf.anchor && perf.run && u < 0 && u >= -perf.lead) {
        // Açık yere koşu: yolu boyunca, adımlar yerde kaymayacak hızda.
        const { cum } = perf.run;
        running = alongRun(perf.run, cum[cum.length - 1] * (1 + u / perf.lead));
        rate = perf.run.speed / RUN_SPEED;
      }
      if (perf.anchor && perf.blink && u < 0 && u >= -perf.lead) {
        // Işıkla geliş: önce yerinde ışığa karışır, kısa bir an görünmez, sonra şeridinde ışıktan çıkar.
        const since = u + perf.lead;
        const there = since >= BLINK.vanish + BLINK.gap;
        const p = there ? perf.anchor : perf.blink;
        blinking = { x: p.x, z: p.z, yaw: there ? perf.anchor.yaw : s.yaw, hidden: since >= BLINK.vanish * 0.8 && since < BLINK.vanish + BLINK.gap + BLINK.appear * 0.25 };
      }
      // Stüdyo: başlamadan önce ve bitince (after saniye) gösteri yerinde hazır bekler; dönüş ondan sonra.
      const after = perf.stay?.after ?? 0;
      if (perf.anchor && perf.stay && (u < 0 || (u >= skill.length && u < skill.length + after))) {
        const a = perf.anchor;
        const done = u >= skill.length;
        const ahead = done ? skill.dashes.reduce((sum, d) => sum + d.distance, 0) : 0;
        const turn = done ? (skill.steps[skill.steps.length - 1]?.turn ?? 0) : 0;
        waiting = { x: a.x + Math.sin(a.yaw) * ahead, z: a.z + Math.cos(a.yaw) * ahead, yaw: a.yaw + turn };
      }
      const uAct = perf.stay && u >= skill.length ? u - after : u;
      act = perf.anchor && !waiting ? performanceFrame(skill, uAct, performScratch.current ?? undefined, perf.back) : null;
      if (act) performScratch.current = act;
      else if (perf.anchor && !waiting && uAct >= 0) story.performances.delete(hero);
    }

    // Bu karenin duruşu: tepki (varsa) gün düzeninin üstüne biner.
    let x = pose.x;
    let z = pose.z;
    let clip = pose.clip;
    let clipTime = pose.clipTime;
    let hidden = pose.hidden;
    let targetYaw: number = pose.yaw;
    let speech: string | null = null;
    if (frame && s.reaction && !act && !running && !blinking) {
      speech = frame.speech;
      if (frame.catchUp === 0) {
        x = frame.x;
        z = frame.z;
        clip = frame.clip;
        clipTime = frame.clipTime;
        hidden = frame.hidden;
        // Oturuyorsa da önce kalkar (reactions.ts): kameraya tam döner.
        targetYaw = frame.yaw ?? toCamera(x, z);
      } else {
        // Tepki bitti: gün düzenindeki yerine yetişir (uzaksa koşarak).
        const k = frame.catchUp;
        x = frame.x + (pose.x - frame.x) * k;
        z = frame.z + (pose.z - frame.z) * k;
        const far = Math.hypot(pose.x - frame.x, pose.z - frame.z) > 2.5;
        if (far && k < 0.95) {
          clip = "kos";
          targetYaw = Math.atan2(pose.x - s.x, pose.z - s.z);
        }
        hidden = pose.hidden && k > 0.95;
      }
    }

    if (running) {
      x = running.x;
      z = running.z;
      clip = "kos";
      hidden = false;
      targetYaw = running.yaw;
      speech = null;
    }
    if (blinking) {
      x = blinking.x;
      z = blinking.z;
      clip = "hazir";
      clipTime = 0;
      hidden = blinking.hidden;
      targetYaw = blinking.yaw;
      speech = null;
    }
    if (waiting) {
      x = waiting.x;
      z = waiting.z;
      clip = "hazir";
      hidden = false;
      targetYaw = waiting.yaw;
      speech = null;
    }
    if (act && perf?.anchor) {
      const a = perf.anchor;
      const px = a.x + Math.sin(a.yaw) * act.ahead;
      const pz = a.z + Math.cos(a.yaw) * act.ahead;
      if (act.catchUp === 0) {
        x = px;
        z = pz;
        clip = act.clip;
        clipTime = act.clipTime;
        hidden = false;
        targetYaw = a.yaw + act.turn;
      } else {
        // Gösteri bitti: gün düzenindeki yerine yetişir (uzaksa koşarak, adımlar hıza uyar; çok uzaksa ışıkla gider).
        const k = act.catchUp;
        if (perf.blinkBack) {
          const gone = k * perf.back > BLINK.vanish * 0.8;
          x = gone ? pose.x : px;
          z = gone ? pose.z : pz;
          clip = gone ? pose.clip : "hazir";
          hidden = gone ? pose.hidden || k < 0.999 : false;
          speech = null;
        }
        if (!perf.blinkBack) {
        x = px + (pose.x - px) * k;
        z = pz + (pose.z - pz) * k;
        const far = Math.hypot(pose.x - px, pose.z - pz);
        if (far > 2.5 && k < 0.95) {
          clip = "kos";
          targetYaw = Math.atan2(pose.x - s.x, pose.z - s.z);
          rate = Math.max(1, far / Math.max(0.1, perf.back) / RUN_SPEED);
        }
        hidden = pose.hidden && k > 0.95;
        }
      }
      speech = null;
    }

    // Sahne (karşılama): gün düzeni ve tepki yerine kapının önünde durur, kameraya bakar, istenince el sallar.
    const staged = story.stage.get(hero);
    if (staged) {
      x = staged.x;
      z = staged.z;
      hidden = false;
      speech = null;
      clip = staged.wave ? "selam" : "bosta";
      targetYaw = toCamera(x, z);
    }

    // Klip: değişince yumuşak geçiş ve belirlenen yerden başlar; sürüyorsa zamanı akar.
    const oneShot = ONE_SHOT_CLIPS.has(clip);
    if (clip !== s.clip) {
      const next = rig.actions.get(clip) ?? rig.actions.get("bosta");
      const prev = s.clip ? rig.actions.get(s.clip) : undefined;
      if (next) {
        next.reset().play();
        if (prev && prev !== next) next.crossFadeFrom(prev, s.clip === null ? 0 : FADE, false);
      }
      s.clip = clip;
      s.clipTime = clipTime;
    } else if (oneShot) s.clipTime = clipTime;
    else s.clipTime += dt * (pose.moving && !frame && !act && !running ? 0.95 : rate);
    const action = rig.actions.get(clip);
    if (action) {
      const length = rig.lengths.get(clip) ?? 1;
      action.time = KEY_OFFSET + (oneShot ? Math.min(Math.max(0, s.clipTime), length) : s.clipTime % length);
    }
    // Klip zamanları elle verildi (eylemlerin hızı 0); mikser yine de ilerler ki geçişlerin ağırlığı akabilsin.
    rig.mixer.update(dt);

    // Yer ve yön.
    if (!s.placed) {
      s.yaw = targetYaw;
      s.placed = true;
    } else s.yaw += wrapAngle(targetYaw - s.yaw) * Math.min(1, dt * TURN_RATE);
    s.x = x;
    s.z = z;
    // Kişisel alan: başkasının içinde duruyorsa omuz omuza açılır (yürürken etrafından dolanır); gösteride ve sahnede
    // yerinden kıpırdamaz, ötekiler ona yer açar.
    if (hidden) world.space.leave(hero);
    else {
      const performing = act !== null && act.catchUp === 0;
      const walking = running !== null || pose.moving || (frame !== null && frame.catchUp > 0) || (act !== null && act.catchUp > 0);
      const mode = performing || staged || blinking ? "sabit" : walking ? "yuru" : "dur";
      world.space.place(hero, t, { x, z, yaw: s.yaw, radius: performing ? WIDE_RADIUS : clipRadius(clip), mode }, spaced);
      x = spaced.x;
      z = spaced.z;
    }
    const y = groundY(terrain, { x, y: z });
    group.position.set(x, y, z);
    model.rotation.y = s.yaw;
    model.visible = !hidden;

    // Eşyalar (gösteride yalnızca kahramanın kendi silahı).
    const props = running || blinking || (act && act.catchUp < 0.5) ? BARE : pose.props;
    const { axe, carry, weapon, held, hideWhileCarrying } = rig.props;
    if (axe) axe.visible = props.axe;
    for (const key of CARRY_KEYS) {
      const prop = carry[key];
      if (prop) prop.visible = props.carry === key;
    }
    const hideWeapon = props.axe || HANDHELD.has(props.carry) || ((props.carry === "odun" || props.carry === "av") && hideWhileCarrying.length > 0);
    const bow = rig.props.bow;
    // Okçu: yay yalnızca okçuluk kliplerinde elde, öbür vakit sırtta (omzunda yük varken sırtta da görünmez).
    const inHand = !hideWeapon && (!bow || BOW_IN_HAND.has(clip));
    // Eşyanın gövdeye gireceği günlük klipte (çömelip toplama, yıkanma…) eşya o klip boyunca bırakılır (weaponStow.ts).
    for (const w of weapon) w.visible = inHand && !stowed(hero, WEAPON_HAND[hero] ?? "R", clip);
    for (const side of HANDS) for (const o of held[side]) o.visible = !stowed(hero, side, clip);
    fx.begin();
    if (bow) {
      const shouldered = props.carry === "odun" || props.carry === "av";
      for (const b of bow.back) b.visible = !inHand && !shouldered && !hidden;
      const phase = inHand ? bowPhase(clip, s.clipTime, oneShot ? null : (rig.lengths.get(clip) ?? null)) : { arrow: false, drawn: false };
      for (const w of bow.string) w.visible = inHand && !phase.drawn;
      if (phase.arrow && !hidden) {
        bow.handL.updateWorldMatrix(true, false);
        bow.handR.updateWorldMatrix(true, false);
        const scale = placement.scale;
        const nock = fxPoints.nock.copy(bow.nock).applyMatrix4(bow.handR.matrixWorld);
        if (phase.drawn) {
          fx.string(fxPoints.a.copy(bow.top).applyMatrix4(bow.handL.matrixWorld), nock, scale);
          fx.string(fxPoints.a.copy(bow.bottom).applyMatrix4(bow.handL.matrixWorld), nock, scale);
          const dir = fxPoints.dir.copy(bow.grip).applyMatrix4(bow.handL.matrixWorld).sub(nock).normalize();
          fx.arrow(fxPoints.a.copy(nock).addScaledVector(dir, -0.06 * scale), dir, scale);
        } else fx.arrow(nock, fxPoints.dir.copy(bow.finger).transformDirection(bow.handR.matrixWorld), scale);
      }
    }
    fx.end();
    // Sırtlanan av: günün avının donmuş bir kopyası omuzlarda (bacakları iki yana sarkar).
    const slot = carry.av;
    const kill = props.carry === "av" ? world.plan().kill : null;
    if (slot && kill && rig.carried.kind !== kill.kind) {
      const model = world.animalModels().get(kill.kind);
      if (model) {
        rig.carried.dispose();
        slot.clear();
        const { object, materials, size } = frozenCatch(model);
        const scale = (ANIMALS[kill.kind].scale / placement.scale) * 0.85;
        object.scale.setScalar(scale);
        object.rotation.copy(new Euler(0, Math.PI / 2, Math.PI / 2, "YZX"));
        // Bacaklar aşağı sarkınca kutunun üst yarısı gövdedir: gövde omuzlara otursun, başın biraz arkasında kalsın.
        object.position.set(0, -size.x * scale * 0.3, -0.28);
        slot.add(object);
        rig.carried.kind = kill.kind;
        rig.carried.dispose = () => materials.forEach((m) => m.dispose());
      }
    }

    // Aura: ayak altında nabız gibi atar; çadırdayken söner.
    if (aura.current) {
      aura.current.visible = !hidden;
      aura.current.scale.setScalar(1 + 0.14 * Math.sin(t * 2.4 + hero.length * 3.1));
    }

    // Kılıç izi: gösteride kılıcın siperi ve ucu kaydedilir; gösteri bitince iz söner.
    const swinging = !!(act && act.catchUp === 0);
    if (rig.trail && rig.sword) {
      if (swinging) {
        const bone = rig.sword.bone;
        bone.updateWorldMatrix(true, false);
        SWORD_BASE.copy(rig.sword.base).applyMatrix4(bone.matrixWorld);
        SWORD_TIP.copy(rig.sword.tip).applyMatrix4(bone.matrixWorld);
        rig.trail.push(t, SWORD_BASE, SWORD_TIP);
      }
      rig.trail.draw(t, swinging);
    }

    // Ellerin dünyadaki yeri: efektler (ok, ateş küresi, kılıçta toplanan ışık) buradan çıkar.
    if (perf && act) {
      for (const side of ["L", "R"] as const) {
        const bone = rig.hands[side];
        if (!bone) continue;
        bone.updateWorldMatrix(true, false);
        const e = bone.matrixWorld.elements;
        const out = perf.hands[side];
        out.x = e[12];
        out.y = e[13];
        out.z = e[14];
      }
    }

    const track = placement.track;
    if (track) {
      track.active = true;
      track.x = x;
      track.y = y;
      track.z = z;
      track.hidden = hidden;
      track.speech = speech;
    }
  });

  const id = character.id;
  return (
    <>
      {rig.trail && <mesh geometry={rig.trail.ribbon.geometry} material={rig.trail.material} frustumCulled={false} raycast={() => null} />}
      {rig.trail && <mesh geometry={rig.trail.ribbon.geometry} material={rig.trail.glow} frustumCulled={false} raycast={() => null} />}
      {rig.props.bow && <primitive object={fx.group} />}
    <group ref={outer}>
      <group scale={placement.scale}>
        <group ref={body}>
          <primitive object={rig.root} />
        </group>
        {auraMaterial && <mesh ref={aura} geometry={AURA_RING} material={auraMaterial} raycast={() => null} />}
        <mesh
          geometry={HIT_GEOMETRY}
          material={HIT_MATERIAL}
          onClick={(event: ThreeEvent<MouseEvent>) => {
            if (event.delta > 6) return;
            event.stopPropagation();
            onSelect(id);
          }}
          onPointerMove={(event: ThreeEvent<PointerEvent>) => {
            event.stopPropagation();
            onHover(id);
            gl.domElement.style.cursor = "pointer";
          }}
          onPointerOut={() => {
            onHover(null);
            gl.domElement.style.cursor = "";
          }}
        />
      </group>
    </group>
    </>
  );
}

interface AnimatedHeroesProps {
  /** Modeli yüklenmiş, haritada görünen kahramanlar. */
  characters: readonly Character[];
  models: ReadonlyMap<string, HeroModel>;
  placements: ReadonlyMap<string, CharacterPlacement>;
  world: HeroWorld;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}

export function AnimatedHeroes({ characters, models, placements, world, onSelect, onHover }: AnimatedHeroesProps) {
  return (
    <>
      {characters.map((c) => {
        const model = models.get(c.id);
        const placement = placements.get(c.id);
        const hero = c.id as ArrivalHeroId;
        if (!model || !placement || !world.plan().timelines.has(hero)) return null;
        return <AnimatedHero key={c.id} hero={hero} character={c} model={model} placement={placement} world={world} onSelect={onSelect} onHover={onHover} />;
      })}
    </>
  );
}

