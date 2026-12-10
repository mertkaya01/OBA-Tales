/**
 * STÜDYO SAHNESİ — <Canvas> içinde iki görevli:
 *
 *   StudioDirector  her karede kamerayı senaryoya göre konumlar (yakınlaşma, yörünge, karakter takibi); takip edilen
 *                   karakter çekimin yalnızca bir ucundaysa kamera ona yumuşakça geçer. Günlük bölümde sahne sahne
 *                   gün saatini değiştirir. Çekimde mercek (lens) varsa ortografik harita kamerasından perspektif
 *                   sinema kamerasına geçer (göz hizası, omuz üstü, alçak açı, havadan); mercek bitince geri döner.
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
import { useEffect, useMemo, useRef, type RefObject } from "react";
import { PerspectiveCamera, Vector3, type Camera, type OrthographicCamera } from "three";
import { LANDMARKS } from "../content/sites";
import { heroTagTitle } from "../content/story";
import { useWorldTime } from "../state/useWorldTime";
import type { Character } from "../types";
import { CHARACTER_SIZE } from "../world3d/characters/instanceData";
import { currentPosition, type WorldPoint } from "../world3d/living/placement";
import { actAt, fillAct, rageAt, raidCallouts, type Callout } from "../world3d/living/raidDay";
import { arrivalLength, orbAt } from "../world3d/story/arrival";
import { CATCH_UP, isSkillId, SKILLS, type Performance } from "../world3d/story/combat";
import { newPerformance, scheduledSpot } from "../world3d/story/storyRuntime";
import type { WorldScene } from "../world3d/useWorldScene";
import { cameraWorldZoom, setCinemaFocus } from "../world3d/cameraView";
import { cameraZoomFor, groundY, tiltForZoom, WATER_LEVEL } from "../world3d/worldScale";
import { YURT_SIZE, yurtPlacements } from "../world3d/layout";
import { clearedHeight, type Blocker } from "./cameraClearance";
import { REEL } from "./canvasKit";
import { drawReelFrame, type RaidOverlay } from "./compositor";
import type { ScreenTag } from "./episodeDraw";
import { barAt, hourAt, overlaysAt, peopleAt, portalAt, tagWindowAt, timedCaptionAt, type PeopleMode, type TagWindow } from "./overlays";
import { cameraAt, cameraDirection, captionAt, cardAt, totalDuration, type CamPose, type CinemaLens, type RaidDayReel, type Timeline } from "./reel";
import { skillShowFor } from "./skillShow";

const DISTANCE = 1500;
/** Sinema kamerasının uzak düzlemi: ufka kadar (pus dünyanın ve denizin kenarını örter). */
const CINEMA_FAR = 9000;
/** Sinema kamerası zeminin ve suyun en az bu kadar üstünde kalır. */
const CINEMA_CLEARANCE = 1.2;

/** Yönetmenin o karede baktığı nokta (ressam kadrajdakileri bulmak için okur); sinemada kameranın ona uzaklığı. */
const looks = new WeakMap<Timeline, { x: number; z: number; zoom: number; cinema?: number }>();

interface DirectorProps {
  timeline: RefObject<Timeline>;
  scene: WorldScene;
  /** Karşılamada henüz doğmamış kahramanlar (haritadan çıkarılır); değişince çağrılır. */
  onHiddenHeroes?: (ids: readonly string[]) => void;
  /** Günlük bölümde sahnede kimlerin görüneceği (herkes, yalnızca kahramanlar, kimse); değişince çağrılır. */
  onPeople?: (mode: PeopleMode) => void;
}

/** Çadırın tepesi (Landmarks: duvar 2,6 + çatı 2,4, YURT_SIZE ile büyür) ve sinema kamerasının ondan payı. */
const YURT_TOP = 5.0;
const YURT_ROOF_R = 3.9;
const YURT_MARGIN = 1.5;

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
    const staged = cue.early !== undefined || cue.stay !== undefined;
    const early = cue.early ?? 0;
    const tail = cue.stay ?? 0;
    let perf = made.get(i);
    if (local >= -early && local < (perf?.lead ?? 0) + skill.length + tail + (perf?.back ?? CATCH_UP)) {
      if (!perf) {
        perf = newPerformance(skill.hero, skill.id, now - local);
        if (staged) perf.stay = { after: tail };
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

export function StudioDirector({ timeline, scene, onHiddenHeroes, onPeople }: DirectorProps) {
  const { size } = useThree();
  const setState = useThree((s) => s.set);
  /** Canvas'ın ortografik kamerası (sinema çekimi bitince ona dönülür) ve sinema kamerası. */
  const mapCamera = useRef<Camera | null>(null);
  const cinema = useMemo(() => {
    const camera = new PerspectiveCamera(40, 9 / 16, 1, CINEMA_FAR);
    // Boyutu yönetmen ayarlar; React Three Fiber yeniden boyutlandırırken dokunmasın.
    Object.assign(camera, { manual: true });
    return camera;
  }, []);
  useEffect(
    () => () => {
      if (mapCamera.current) setState({ camera: mapCamera.current as OrthographicCamera });
    },
    [setState],
  );
  const point: WorldPoint = { x: 0, y: 0, z: 0 };
  const hiddenKey = useRef("");
  const peopleKey = useRef<PeopleMode>("hepsi");
  // Sinema kamerasının içinden geçmemesi gereken oba çadırları
  const blockers = useMemo<Blocker[]>(
    () =>
      yurtPlacements(scene.terrain, scene.seed).map((y) => ({
        x: y.x,
        z: y.y,
        r: YURT_ROOF_R * YURT_SIZE * y.scale + YURT_MARGIN,
        top: groundY(scene.terrain, y) + YURT_TOP * YURT_SIZE * y.scale + YURT_MARGIN,
      })),
    [scene.terrain, scene.seed],
  );
  const appliedHour = useRef<number | null | typeof NO_HOUR>(NO_HOUR);
  const lastScript = useRef<Timeline["script"] | null>(null);

  /** Çekimin bir ucu: takip edilen karakterin o anki yeri ya da sabit nokta. */
  const anchor = (p: CamPose) => {
    const placement = p.follow ? scene.placements.get(p.follow) : undefined;
    if (!placement) return { x: p.x, z: p.z, lift: 0 };
    currentPosition(placement, scene.terrain, scene.motionUniforms.uTime.value, point);
    return { x: point.x, z: point.z, lift: 4 };
  };

  /** Sinema kamerasını merceğe göre yerleştirir: bakılan nokta yana kayabilir, kamera zeminin altına inmez. */
  const placeCinema = (lens: CinemaLens, x: number, z: number, yaw: number) => {
    const side = lens.side ?? 0;
    const tx = x + Math.cos(yaw) * side;
    const tz = z - Math.sin(yaw) * side;
    const lookY = groundY(scene.terrain, { x: tx, y: tz }) + lens.look;
    const horizontal = Math.sqrt(Math.max(1, lens.distance ** 2 - lens.rise ** 2));
    const px = tx + Math.sin(yaw) * horizontal;
    const pz = tz + Math.cos(yaw) * horizontal;
    const floor = Math.max(groundY(scene.terrain, { x: px, y: pz }), WATER_LEVEL) + CINEMA_CLEARANCE;
    // Kamera çadırın içine girmesin, önündeki çadır kadrajı kapatmasın.
    const py = clearedHeight({ x: px, y: Math.max(floor, lookY + lens.rise), z: pz }, { x: tx, y: lookY, z: tz }, blockers);
    cinema.position.set(px, py, pz);
    cinema.up.set(0, 1, 0);
    cinema.lookAt(tx, lookY, tz);
    const distance = Math.hypot(px - tx, py - lookY, pz - tz);
    cinema.fov = lens.fov;
    cinema.aspect = size.width / Math.max(1, size.height);
    cinema.near = Math.min(4, Math.max(0.3, distance * 0.04));
    cinema.far = CINEMA_FAR;
    cinema.updateProjectionMatrix();
    cinema.updateMatrixWorld();
    setCinemaFocus(cinema, { x: tx, y: lookY, z: tz, distance });
    return { x: tx, z: tz, distance };
  };

  useFrame((state) => {
    const { clock } = state;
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
    // Günlük bölüm: sahnede kimler görünür (geçiş ışığının ardında değişir).
    const people = tl.script.people?.length ? peopleAt(tl.script.people, tl.t) : "hepsi";
    if (people !== peopleKey.current) {
      peopleKey.current = people;
      onPeople?.(people);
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
    // Sinema çekimi: perspektif kameraya geç (aynı karede; efekt hattı kamerayı karenin durumundan okur).
    if (state.camera !== cinema) mapCamera.current = state.camera;
    if (pose.lens) {
      if (state.camera !== cinema) state.set({ camera: cinema });
      const at = placeCinema(pose.lens, x, z, pose.yaw);
      looks.set(tl, { x: at.x, z: at.z, zoom: cameraWorldZoom(cinema, size), cinema: at.distance });
      return;
    }
    if (state.camera === cinema && mapCamera.current) state.set({ camera: mapCamera.current as OrthographicCamera });
    // Bu karenin durumu geçişten önce alındı: harita kamerası doğrudan kullanılır.
    const camera = mapCamera.current ?? state.camera;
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
      hero: c.roleType === "hero" ? c.rarity : null,
      title: c.roleType === "hero" ? heroTagTitle(c) : null,
      d: projected.x ** 2 + (projected.y + 0.1) ** 2,
    };
  };

  if (window.mode === "secilen") {
    const lookup = characterLookup(characters);
    return window.handles.map((h) => lookup.get(h.toLowerCase())).flatMap((c) => (c ? (toScreen(c) ?? []) : []));
  }
  // "kahramanlar": kadraj kuralıyla ama yalnızca kahramanların adı yazar.
  if (window.mode === "kahramanlar") characters = characters.filter((c) => c.roleType === "hero");

  // Kadrajdakiler: bakılan noktaya yakın olanlardan ekranın ortasına en yakın MAX_TAGS kişi.
  const look = looks.get(tl);
  if (!look) return [];
  if (look.cinema !== undefined) {
    // Sinema: kişilerin o anki yeri bakılan noktaya yakınsa (uzaklar küçük ve kalabalık görünür, plaka almaz).
    const reach = Math.max(18, look.cinema * 1.4);
    const seen: (ScreenTag & { d: number })[] = [];
    for (const c of characters) {
      const placement = scene.placements.get(c.id);
      if (!placement) continue;
      currentPosition(placement, scene.terrain, time, point);
      if ((point.x - look.x) ** 2 + (point.z - look.z) ** 2 > reach * reach) continue;
      const tag = toScreen(c);
      if (tag) seen.push(tag);
    }
    return seen.sort((a, b) => a.d - b.d).slice(0, MAX_TAGS);
  }
  const radius = 700 / Math.max(1, look.zoom);
  // Evine değil o anki yerine bakılır (talim alanındaki ya da yeni doğmuş bir kahraman evinden uzakta olabilir).
  const near: { c: Character; d: number }[] = [];
  for (const c of characters) {
    const placement = scene.placements.get(c.id);
    if (!placement) continue;
    currentPosition(placement, scene.terrain, time, point);
    const d = (point.x - look.x) ** 2 + (point.z - look.z) ** 2;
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
    const portal = script.portals?.length ? portalAt(script.portals, tl.t) : null;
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
              bar:
                script.bar && tl.showCards && tl.t >= (script.bar.showAt ?? 0)
                  ? {
                      ...barAt(script.bar, tl.t),
                      goal: script.bar.goal,
                      reward: script.bar.reward,
                      gained: script.bar.value - script.bar.from,
                      milestones: script.bar.milestones,
                      mystery: script.bar.mystery,
                      t: tl.t,
                    }
                  : null,
            }
          : null,
      portal: portal === null ? null : { phase: portal, t: tl.t },
    });
  }, 2);
  return null;
}

/** Geliştirme sırasında konsoldan incelemek için: window.__kbStudio */
export function StudioDevHandle({ timeline, scene }: { timeline: RefObject<Timeline>; scene?: WorldScene }) {
  const state = useThree();
  useEffect(() => {
    if (import.meta.env.DEV) Object.assign(window, { __kbStudio: { state, timeline, scene } });
  }, [state, timeline, scene]);
  return null;
}
