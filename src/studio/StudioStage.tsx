/**
 * STÜDYO SAHNESİ — <Canvas> içinde iki görevli:
 *
 *   StudioDirector  her karede kamerayı senaryoya göre konumlar (yakınlaşma, yörünge, karakter takibi); takip edilen
 *                   karakter çekimin yalnızca bir ucundaysa kamera ona yumuşakça geçer. Günlük bölümde sahne sahne
 *                   gün saatini değiştirir.
 *   ReelPainter     piksel hattı çizdikten hemen sonra kareyi 1080×1920 kompozitör tuvaline aktarır ve
 *                   üstüne altyazı, kartlar, ad plakaları ve imzayı çizer
 *
 * Akın şablonunda yönetmen Akın Günü'nün saatini videoya kilitler (savaş hamleleri kayıtla aynı saniyede), ressam da
 * Öfke çubuğunu, perde başlığını ve anılan adları çizer.
 *
 * Karşılama şablonunda (ve günlük bölümün doğuş sahnesinde) yönetmen geliş sinemasının saatini videoya kilitler (kapı
 * parlar, küreler uçar) ve kahramanları küreleri inene kadar gizler (onHiddenHeroes). Yetenek sahnelerinde ressam
 * portre panelini çizer (skillShow). Dünyada yetenek sahnelerinde yönetmen kahramanın gösterisini videonun saatine
 * kilitler: geri sarınca efektler de o kareye döner.
 *
 * İkisi paylaşılan bir zaman çizelgesi nesnesini (Timeline) okur; arayüz onu değiştirir (oynat, durdur, sar, kaydet).
 */
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, type RefObject } from "react";
import { Vector3, type Camera, type OrthographicCamera } from "three";
import { LANDMARKS } from "../content/sites";
import { useWorldTime } from "../state/useWorldTime";
import type { Character } from "../types";
import { CHARACTER_SIZE } from "../world3d/characters/instanceData";
import { currentPosition, type WorldPoint } from "../world3d/living/placement";
import { actAt, fillAct, rageAt, raidCallouts, type Callout } from "../world3d/living/raidDay";
import { arrivalLength, orbAt } from "../world3d/story/arrival";
import { CATCH_UP, isSkillId, SKILLS, type Performance } from "../world3d/story/combat";
import { newPerformance, scheduledSpot } from "../world3d/story/storyRuntime";
import type { WorldScene } from "../world3d/useWorldScene";
import { cameraZoomFor, groundY, tiltForZoom } from "../world3d/worldScale";
import { REEL } from "./canvasKit";
import { drawReelFrame, type RaidOverlay } from "./compositor";
import type { ScreenTag } from "./episodeDraw";
import { hourAt, overlaysAt, tagWindowAt, timedCaptionAt, type TagWindow } from "./overlays";
import { cameraAt, cameraDirection, captionAt, cardAt, totalDuration, type CamPose, type RaidDayReel, type Timeline } from "./reel";
import { skillShowFor } from "./skillShow";

const DISTANCE = 1500;

/** Yönetmenin o karede baktığı nokta (ressam kadrajdakileri bulmak için okur). */
const looks = new WeakMap<Timeline, { x: number; z: number; zoom: number }>();

interface DirectorProps {
  timeline: RefObject<Timeline>;
  scene: WorldScene;
  /** Karşılamada henüz doğmamış kahramanlar (haritadan çıkarılır); değişince çağrılır. */
  onHiddenHeroes?: (ids: readonly string[]) => void;
}

/** Karşılama şablonunun geliş sinemasını videonun saatine bağlar; gizlenecek kahramanları döndürür. */
function driveArrival(tl: Timeline, scene: WorldScene): string[] {
  const reel = tl.script.arrival;
  const runtime = scene.arrival;
  if (!reel) {
    if (runtime.active) runtime.active = false;
    return [];
  }
  const n = reel.heroes.length;
  const local = tl.t - reel.at;
  // Küreler kahramanların o anki iş yerine iner (WorldView'daki sinemayla aynı).
  if (local < 0 || runtime.targets.length !== n) {
    const portal = LANDMARKS.kutKapisi;
    runtime.from = { x: portal.x, y: groundY(scene.terrain, portal) + 20, z: portal.y };
    runtime.targets = reel.heroes.map((id) => {
      const spot = scheduledSpot(scene, id) ?? scene.placements.get(id)?.home ?? portal;
      return { x: spot.x, y: groundY(scene.terrain, spot) + 1.5, z: spot.y };
    });
  }
  runtime.active = local >= 0 && local < arrivalLength(n);
  runtime.t = local;
  return reel.heroes.filter((_, i) => local < 0 || !orbAt(local, i).revealed);
}

/** Senaryonun gösterileri (senaryo değişince yenileri kurulur; yeri ve yönü kayıt boyunca aynı kalsın). */
const shows = new WeakMap<Timeline["script"], Map<number, Performance>>();

/** Günlük bölümün dünyada yetenek sahnelerini videonun saatine bağlar. */
function drivePerformances(tl: Timeline, scene: WorldScene) {
  const cues = tl.script.performances;
  if (!cues) return;
  let made = shows.get(tl.script);
  if (!made) {
    made = new Map();
    shows.set(tl.script, made);
  }
  const now = scene.motionUniforms.uTime.value;
  const live = scene.story.performances;
  cues.forEach((cue, i) => {
    if (!isSkillId(cue.skill)) return;
    const skill = SKILLS[cue.skill];
    const local = tl.t - cue.at;
    let perf = made.get(i);
    if (local >= 0 && local < (perf?.lead ?? 0) + skill.length + (perf?.back ?? CATCH_UP)) {
      if (!perf) {
        perf = newPerformance(skill.hero, skill.id, now - local);
        made.set(i, perf);
      }
      // Kahraman önce açık bir yere koşuyorsa gösteri koşudan sonra başlar.
      perf.start = now - local + perf.lead;
      if (live.get(skill.hero) !== perf) live.set(skill.hero, perf);
    } else if (perf && live.get(skill.hero) === perf) live.delete(skill.hero);
  });
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const NO_HOUR = Symbol("saat yok");

export function StudioDirector({ timeline, scene, onHiddenHeroes }: DirectorProps) {
  const { size } = useThree();
  const point: WorldPoint = { x: 0, y: 0, z: 0 };
  const hiddenKey = useRef("");
  const appliedHour = useRef<number | null | typeof NO_HOUR>(NO_HOUR);
  const lastScript = useRef<Timeline["script"] | null>(null);

  /** Çekimin bir ucu: takip edilen karakterin o anki yeri ya da sabit nokta. */
  const anchor = (p: CamPose) => {
    const placement = p.follow ? scene.placements.get(p.follow) : undefined;
    if (!placement) return { x: p.x, z: p.z, lift: 0 };
    currentPosition(placement, scene.terrain, scene.motionUniforms.uTime.value, point);
    return { x: point.x, z: point.z, lift: 4 };
  };

  useFrame(({ camera, clock }) => {
    const tl = timeline.current;
    const total = totalDuration(tl.script.shots);
    if (tl.restart) {
      tl.restart = false;
      tl.playing = true;
      tl.startedAt = clock.elapsedTime - Math.min(Math.max(0, tl.restartAt), total);
      tl.restartAt = 0;
    }
    if (tl.playing) {
      tl.t = Math.min(total, clock.elapsedTime - tl.startedAt);
      if (tl.t >= total) {
        tl.playing = false;
        const done = tl.onEnd;
        tl.onEnd = null;
        done?.();
      }
    }

    // Akın şablonu oynarken Akın Günü videonun saatiyle akar; durunca meydan kendi temposuna döner.
    const battle = scene.battle;
    const raid = tl.script.raidDay;
    if (raid && tl.playing) {
      battle.intense = true;
      battle.day = { t: raid.start + tl.t, loop: 0 };
    } else if (battle.intense) {
      battle.intense = false;
      battle.day = null;
    }

    // Karşılama: kapı, küreler ve doğan kahramanlar videonun saatiyle.
    drivePerformances(tl, scene);
    const hidden = driveArrival(tl, scene);
    const key = hidden.join(",");
    if (key !== hiddenKey.current) {
      hiddenKey.current = key;
      onHiddenHeroes?.(hidden);
    }

    // Günlük bölüm: sahne sahne gün saati (ör. düğüm sahnesi gece).
    if (tl.script !== lastScript.current) {
      lastScript.current = tl.script;
      appliedHour.current = NO_HOUR;
    }
    if (tl.script.hours?.length) {
      const hour = hourAt(tl.script.hours, tl.t);
      if (hour !== undefined && hour !== appliedHour.current) {
        appliedHour.current = hour;
        const { settings, setSettings } = useWorldTime.getState();
        setSettings({ ...settings, override: hour, lapse: null });
      }
    }

    const cam = cameraAt(tl.script.shots, tl.t);
    const { pose } = cam;
    let x = pose.x;
    let z = pose.z;
    let lift = 0;
    if (cam.from.follow || cam.to.follow) {
      const a = anchor(cam.from);
      const b = anchor(cam.to);
      x = lerp(a.x, b.x, cam.k);
      z = lerp(a.z, b.z, cam.k);
      lift = lerp(a.lift, b.lift, cam.k);
    }
    looks.set(tl, { x, z, zoom: pose.zoom });
    // Tam tepeden bakış (eğim 0) yönü belirsiz kılar: en az biraz eğik kalsın.
    const tilt = Math.max(0.02, pose.tilt ?? tiltForZoom(pose.zoom));
    const [dx, dy, dz] = cameraDirection(pose.yaw, tilt);
    const ground = groundY(scene.terrain, { x, y: z });
    const lookY = ground + lift;
    camera.position.set(x + dx * DISTANCE, lookY + dy * DISTANCE, z + dz * DISTANCE);
    camera.up.set(0, 1, 0);
    camera.lookAt(x, lookY, z);
    const ortho = camera as OrthographicCamera;
    ortho.zoom = cameraZoomFor(pose.zoom, size);
    ortho.updateProjectionMatrix();
  });

  return null;
}

const calloutCache = new WeakMap<RaidDayReel, Callout[]>();

/** Akın Günü'nün videodaki o anı: boss, Öfke, perde ve son 4,5 saniyede anılan en çok üç yoldaş. */
function raidOverlay(raid: RaidDayReel, t: number): RaidOverlay {
  const day = raid.start + t;
  let callouts = calloutCache.get(raid);
  if (!callouts) {
    callouts = raidCallouts(raid.raiders, 0);
    calloutCache.set(raid, callouts);
  }
  const { act } = actAt(day);
  return {
    boss: raid.boss,
    rage: rageAt(day),
    title: fillAct(act.title, raid.boss, raid.raiders.length),
    caption: fillAct(act.caption, raid.boss, raid.raiders.length),
    callouts: callouts
      .filter((c) => c.at <= day && day - c.at < 4.5)
      .slice(-3)
      .map((c) => ({ text: c.text, cls: c.cls, age: day - c.at })),
  };
}

// ── Ad plakaları ───────────────────────────────────────────────────

/** Kadrajda en çok bu kadar plaka (kalabalıkta yazılar birbirine girmesin). */
const MAX_TAGS = 10;
/** Başın üstü (dünya birimi). */
const HEAD = CHARACTER_SIZE * 4.6;

const lookupCache = new WeakMap<readonly Character[], Map<string, Character>>();
function characterLookup(characters: readonly Character[]): Map<string, Character> {
  let map = lookupCache.get(characters);
  if (!map) {
    map = new Map();
    for (const c of characters) {
      map.set(c.id, c);
      map.set(c.handle.toLowerCase(), c);
    }
    lookupCache.set(characters, map);
  }
  return map;
}

const projected = new Vector3();

/** Tag penceresindeki karakterlerin tuvaldeki yerleri. */
function screenTags(window: TagWindow, tl: Timeline, scene: WorldScene, characters: readonly Character[], camera: Camera): ScreenTag[] {
  const time = scene.motionUniforms.uTime.value;
  const point: WorldPoint = { x: 0, y: 0, z: 0 };
  const toScreen = (c: Character): (ScreenTag & { d: number }) | null => {
    const placement = scene.placements.get(c.id);
    if (!placement) return null;
    currentPosition(placement, scene.terrain, time, point);
    projected.set(point.x, point.y + HEAD, point.z).project(camera);
    if (Math.abs(projected.x) > 0.95 || Math.abs(projected.y) > 0.92 || projected.z > 1) return null;
    return {
      x: ((projected.x + 1) / 2) * REEL.width,
      y: ((1 - projected.y) / 2) * REEL.height,
      name: c.displayName,
      handle: c.handle,
      cls: c.class.id,
      d: projected.x ** 2 + (projected.y + 0.1) ** 2,
    };
  };

  if (window.mode === "secilen") {
    const lookup = characterLookup(characters);
    return window.handles.map((h) => lookup.get(h.toLowerCase())).flatMap((c) => (c ? (toScreen(c) ?? []) : []));
  }

  // Kadrajdakiler: bakılan noktaya yakın olanlardan ekranın ortasına en yakın MAX_TAGS kişi.
  const look = looks.get(tl);
  if (!look) return [];
  const radius = 700 / Math.max(1, look.zoom);
  const near: { c: Character; d: number }[] = [];
  for (const c of characters) {
    const home = scene.placements.get(c.id)?.home;
    if (!home) continue;
    const d = (home.x - look.x) ** 2 + (home.y - look.z) ** 2;
    if (d < radius * radius) near.push({ c, d });
  }
  near.sort((a, b) => a.d - b.d);
  return near
    .slice(0, MAX_TAGS * 4)
    .flatMap(({ c }) => toScreen(c) ?? [])
    .sort((a, b) => a.d - b.d)
    .slice(0, MAX_TAGS);
}

interface PainterProps {
  timeline: RefObject<Timeline>;
  scene: WorldScene;
  /** Sahnedeki karakterler (henüz doğmamış kahramanlar hariç): ad plakaları bunlardan. */
  characters: readonly Character[];
}

/** Piksel hattından (öncelik 1) sonra çalışır: tuvalde o karenin son hâli vardır. */
export function ReelPainter({ timeline, scene, characters }: PainterProps) {
  useFrame(({ gl, camera }) => {
    const tl = timeline.current;
    const canvas = tl.compositor;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const script = tl.script;
    const total = totalDuration(script.shots);
    const skills = script.skills;
    const overlays = script.overlays && tl.showCards ? overlaysAt(script.overlays, tl.t) : [];
    const tagState = script.tags ? tagWindowAt(script.tags, tl.t) : null;
    drawReelFrame(ctx, gl.domElement, {
      caption: script.timedCaptions ? timedCaptionAt(script.timedCaptions, tl.t) : captionAt(script.captions, tl.t, total),
      card: tl.showCards ? cardAt(script.cards, tl.t) : null,
      signature: tl.signature,
      raid: script.raidDay ? raidOverlay(script.raidDay, tl.t) : null,
      extra: skills ? (c) => skillShowFor(skills).draw(c, tl.t) : null,
      episode:
        script.template === "gunluk"
          ? {
              overlays,
              tags: tagState ? { list: screenTags(tagState.window, tl, scene, characters, camera), presence: tagState.presence } : null,
              hideStamp: overlays.some((o) => o.content.kind === "kapak"),
            }
          : null,
    });
  }, 2);
  return null;
}

/** Geliştirme sırasında konsoldan incelemek için: window.__kbStudio */
export function StudioDevHandle({ timeline }: { timeline: RefObject<Timeline> }) {
  const state = useThree();
  useEffect(() => {
    if (import.meta.env.DEV) Object.assign(window, { __kbStudio: { state, timeline } });
  }, [state, timeline]);
  return null;
}
