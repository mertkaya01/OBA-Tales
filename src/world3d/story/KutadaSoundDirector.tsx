/**
 * ADA SESLERİNİN YÖNETMENİ — sahnede olanı duyurur (ses açıksa).
 *
 *   · Balta gövdeye her indiğinde "tok" (kahramanın ve yoldaşların korusunda), yay gerilince gıcırtı, bırakılınca
 *     tıngırtı, ok saplanınca vuruş (kahramanın ve avcı yoldaşların okları).
 *   · Av: geyik ürkünce soluk, kaçarken toynaklar; tavşan dikilince ayak vuruşu; kuşlar havalanınca kanat pırpırı.
 *   · Yoldaş kampı: kazan gün boyu fokurdar, akşam aşçı kopuz çalar, gece uyuyanlardan biri hafifçe horlar.
 *   · Ateş başı: sohbet edenlerin uzaktan mırıltısı (kaç kişi konuşuyorsa o kadar), gülüşen eşin "ha ha"sı (fireChat.ts).
 *   · İstife bırakılan her bağ odun tok tok düşer; ocağa atılan her odunla alev harlar, çıtırdar (obanın ve kampın).
 *   · Kuş sürüsü gündüz cıvıldar; ocak uğuldar, çıtırdar (gece daha çok); gece cırcır böcekleri; hep biraz rüzgâr.
 *   · Seviye kameranın baktığı yere uzaklıktan, sağ-sol dengesi ekrandaki yerden (audio/soundMix.ts).
 */
import { useFrame, useThree } from "@react-three/fiber";
import { useMemo } from "react";
import { Vector3 } from "three";
import { closeness, hearing, panFor } from "../../audio/soundMix";
import { hashString } from "../../lib/random";
import { useKutadaSound } from "../../state/useKutadaSound";
import type { SkyRuntime } from "../living/sky";
import { cameraWorldZoom } from "../cameraView";
import { groundY } from "../worldScale";
import type { HeroWorld } from "./AnimatedHero";
import { animalPose, BIRDS_LEAVE, BIRDS_RETURN, type AnimalEvent, type AnimalKind, type EpisodeCache } from "./animals";
import type { YoldasWorld } from "./YoldasCrowd";
import { HUNT_FROM, YOLDAS_CLIP_LENGTH, yoldasPoseAt, type YoldasPose } from "./yoldasLife";
/** Çekiç klibinde çekicin işe değdiği an (kahraman_iskelet.py → clip_cekic). */
const HAMMER_HIT = 0.34;
import { arrowFlight, poseAt, type SchedulePose } from "./daySchedule";
import { laughBetween, pairKey } from "./fireChat";
import { eventsBetween, impactBetween } from "./worldMarks";

/** Kuş sürüsünün saniyedeki cıvıltı sayısı (duyulacak kadar yakınken). */
const CHIRPS_PER_SECOND = 1.3;

/** Kopuz ezgisi (beşli dizi, Hz): akşam aşçının çaldığı. */
const KOPUZ_TUNE = [196, 220, 262, 294, 330, 294, 262, 220, 196, 175, 196, 262, 220, 196];
/** Yayın gerilmeye başladığı an, bırakıştan bu kadar önce (saniye). */
const DRAW_LEAD = 0.9;
/** Eşin ikincisi bir an sonra güler (AmbientFx.tsx'teki balonla aynı). */
const LAUGH_LAG = 0.35;
/** Mırıltının en yüksek olduğu konuşan sayısı (kampta ve obada). */
const CROWD_TALK = 6;
const HERO_TALK = 3;

/** Herkesin gülüşü kendi perdesinde (kimlikten, 0–1). */
const voiceOf = (id: string) => ((hashString(id) >>> 0) % 1000) / 1000;

export function KutadaSoundDirector({ world, sky, yoldas }: { world: HeroWorld; sky: SkyRuntime; yoldas: YoldasWorld }) {
  const { camera, size } = useThree();
  const controls = useThree((s) => s.controls) as unknown as { target: Vector3 } | null;
  const scratch = useMemo(
    () => ({ v: new Vector3(), last: Number.NaN, beds: 0, cache: new Map() as EpisodeCache, note: 0, nextNote: 0, pose: undefined as YoldasPose | undefined, heroPose: undefined as SchedulePose | undefined }),
    [],
  );

  useFrame((_, delta) => {
    const engine = useKutadaSound.getState().engine;
    const seconds = world.story.seconds;
    const dsec = Number.isNaN(scratch.last) ? 0 : Math.max(0, Math.min(0.25, seconds - scratch.last));
    scratch.last = seconds;
    if (!engine) return;
    const { terrain, sites } = world;
    const target = controls?.target;
    const lx = target?.x ?? sites.center.x;
    const lz = target?.z ?? sites.center.y;
    const zoom = cameraWorldZoom(camera, size);
    const level = (x: number, z: number) => hearing(Math.hypot(x - lx, z - lz), zoom);
    const pan = (x: number, z: number) => panFor(scratch.v.set(x, groundY(terrain, { x, y: z }), z).project(camera).x);
    const plan = world.plan();

    // Balta.
    for (const chop of plan.chops) {
      const tree = sites.trees[chop.tree];
      if (seconds >= chop.start && seconds < chop.fall && impactBetween(seconds - chop.start, dsec)) engine.axe(level(tree.trunk.x, tree.trunk.y), pan(tree.trunk.x, tree.trunk.y));
      else if (seconds >= chop.splitStart && seconds < chop.splitEnd && impactBetween(seconds - chop.splitStart, dsec)) engine.axe(level(tree.logs.x, tree.logs.y) * 0.8, pan(tree.logs.x, tree.logs.y));
    }

    const yplan = yoldas.plan();
    const crossed = (time: number) => seconds >= time && seconds - dsec < time;
    // Yoldaşların baltası.
    const camp = sites.yoldas;
    if (yplan && camp) {
      for (const chop of yplan.chops) {
        const tree = camp.trees[chop.tree];
        if (!tree) continue;
        if (seconds >= chop.start && seconds < chop.fall && impactBetween(seconds - chop.start, dsec)) engine.axe(level(tree.trunk.x, tree.trunk.y), pan(tree.trunk.x, tree.trunk.y));
        else if (seconds >= chop.splitStart && seconds < chop.splitEnd && impactBetween(seconds - chop.splitStart, dsec)) engine.axe(level(tree.logs.x, tree.logs.y) * 0.8, pan(tree.logs.x, tree.logs.y));
      }
    }

    // Oba büyümesi: demircinin örsü, köprüde ve yapıda çekiç (çekiç klibinin vuruş anında, yoldaşın yerinden).
    if (yplan) {
      for (const [id, job] of yplan.growthJobs) {
        if (job.kind === "kule") continue;
        const tl = yplan.timelines.get(id);
        if (!tl) continue;
        const pose = (scratch.pose = yoldasPoseAt(tl, seconds, scratch.pose));
        if (pose.clip !== "cekic" || pose.hidden) continue;
        const length = YOLDAS_CLIP_LENGTH.cekic;
        const now = pose.clipTime % length;
        const before = now - dsec;
        if (before < HAMMER_HIT && now >= HAMMER_HIT) {
          const l = level(pose.x, pose.z);
          if (job.kind === "demirci") engine.anvil(l, pan(pose.x, pose.z));
          else engine.hammer(l * 0.8, pan(pose.x, pose.z));
        }
      }
    }

    // İstif ve ocak: bırakılan bağ odunlar tok tok düşer, atılan odunla alev harlar (obada ve kampta).
    const from = seconds - dsec;
    if (eventsBetween(plan.drops, from, seconds)) engine.logs(level(sites.stack.x, sites.stack.y), pan(sites.stack.x, sites.stack.y));
    if (eventsBetween(plan.feeds, from, seconds)) engine.feed(level(sites.fire.x, sites.fire.y), pan(sites.fire.x, sites.fire.y));
    if (yplan && camp) {
      if (eventsBetween(yplan.drops, from, seconds)) engine.logs(level(camp.stack.x, camp.stack.y), pan(camp.stack.x, camp.stack.y));
      if (eventsBetween(yplan.feeds, from, seconds)) engine.feed(level(camp.fire.x, camp.fire.y), pan(camp.fire.x, camp.fire.y));
      // Gülüşme: sohbet eden eş güler (ikincisi bir an sonra), sohbet ettiği yerden duyulur.
      for (const [id, partner] of yplan.chat.partners) {
        const windows = yplan.chat.windows.get(pairKey(id, partner));
        const lag = id < partner ? 0 : LAUGH_LAG;
        if (!windows || !laughBetween(windows, from - lag, seconds - lag)) continue;
        const tl = yplan.timelines.get(id);
        if (!tl) continue;
        const pose = (scratch.pose = yoldasPoseAt(tl, seconds, scratch.pose));
        if (pose.clip === "sohbet" && !pose.hidden) engine.laugh(level(pose.x, pose.z), pan(pose.x, pose.z), voiceOf(id));
      }
    }

    // Av borusu: av vakti başlarken toplanma yerinden (çayırın kampa bakan kıyısı).
    if (yplan && yplan.hunt.parties.length > 0 && crossed(HUNT_FROM + 2)) {
      const rim = sites.meadow.rim.length ? sites.meadow.rim : sites.meadow.spots;
      const fire = camp?.fire ?? sites.meadow.center;
      const muster = rim.reduce((best, s) => (Math.hypot(s.at.x - fire.x, s.at.y - fire.y) < Math.hypot(best.at.x - fire.x, best.at.y - fire.y) ? s : best), rim[0]);
      if (muster) engine.horn(Math.max(0.25, level(muster.at.x, muster.at.y)), pan(muster.at.x, muster.at.y));
    }

    // Ok: gerilme, bırakılış ve saplanış (kahramanın ve avcı yoldaşların).
    const shots = yplan?.shots.length ? [...plan.shots, ...yplan.shots] : plan.shots;
    for (const shot of shots) {
      if (crossed(shot.at - DRAW_LEAD)) engine.draw(level(shot.from.x, shot.from.y), pan(shot.from.x, shot.from.y));
      if (seconds >= shot.at && seconds - dsec < shot.at) engine.bow(level(shot.from.x, shot.from.y), pan(shot.from.x, shot.from.y));
      const land = shot.at + arrowFlight(shot.from, shot.to);
      if (seconds >= land && seconds - dsec < land) engine.thud(level(shot.to.x, shot.to.y) * (shot.hit ? 0.6 : 0.9), pan(shot.to.x, shot.to.y));
    }

    // Av olayları: ürkme, kaçış, havalanma (hayvanın o anki yerinden duyulur).
    const animalSounds = (kind: AnimalKind, index: number, events: readonly AnimalEvent[]) => {
      for (const e of events) {
        if (e.type === "kill" || !crossed(e.at)) continue;
        const a = animalPose(sites, world.story.day, kind, index, e.at, events, scratch.cache);
        const l = level(a.x, a.z);
        const pn = pan(a.x, a.z);
        if (e.type === "alert") {
          if (kind === "geyik") engine.snort(l, pn);
          else if (kind === "tavsan") engine.thump(l, pn);
        } else if (kind === "geyik") engine.hooves(l, pn, 10);
        else if (kind === "kus") engine.flap(l, pn);
        else engine.hooves(l * 0.4, pn, 5);
      }
    };
    animalSounds(plan.hunt.kind, plan.hunt.index, plan.huntEvents);
    for (const [key, events] of yplan?.huntEvents ?? []) {
      const [kind, index] = key.split("-") as [AnimalKind, string];
      animalSounds(kind, Number(index), events);
    }

    // Yoldaş kampı: gündüz kazan fokurdar, akşam kopuz, gece horlama.
    if (yplan && camp && yplan.members.size > 0) {
      const hour = seconds / 3600;
      if (hour > 7 && hour < 19 && Math.random() < dsec * 2.2) engine.bubble(level(camp.cauldron.x, camp.cauldron.y), pan(camp.cauldron.x, camp.cauldron.y));
      const cook = [...yplan.members.values()].some((m) => m.job === "asci");
      if (cook && hour > 19 && seconds >= scratch.nextNote) {
        engine.pluck(level(camp.fire.x, camp.fire.y), pan(camp.fire.x, camp.fire.y), KOPUZ_TUNE[scratch.note++ % KOPUZ_TUNE.length]);
        scratch.nextNote = seconds + (scratch.note % 7 === 0 ? 1.4 : 0.42);
      }
      if ((hour > 1 || hour < 0.1) && hour < 5 && Math.random() < dsec * 0.25) engine.snore(level(camp.fire.x, camp.fire.y), pan(camp.fire.x, camp.fire.y));
    }

    // Kuşlar: sürü konaktayken arada bir cıvıldar.
    if (seconds > BIRDS_RETURN && seconds < BIRDS_LEAVE && Math.random() < dsec * CHIRPS_PER_SECOND) {
      const bird = animalPose(sites, world.story.day, "kus", Math.floor(Math.random() * 7), seconds, [], scratch.cache);
      if (!bird.hidden) engine.chirp(level(bird.x, bird.z), pan(bird.x, bird.z));
    }

    // Sürekli sesler (saniyede on kez yeter).
    scratch.beds += delta;
    if (scratch.beds < 0.1) return;
    scratch.beds = 0;
    const night = sky.lamp;
    const near = closeness(zoom);
    // Ocak: kahramanların ve yoldaşların ocağından hangisi yakınsa.
    const heroFire = level(sites.fire.x, sites.fire.y);
    const campFire = camp ? level(camp.fire.x, camp.fire.y) : 0;
    const fire = campFire > heroFire && camp ? camp.fire : sites.fire;
    // Mırıltı: ateş başında o an konuşanlar (sohbet klibi), kampta ve obada; hangisi daha yakınsa oradan gelir.
    let campTalk = 0;
    if (yplan) {
      for (const id of yplan.chat.partners.keys()) {
        const tl = yplan.timelines.get(id);
        if (tl && (scratch.pose = yoldasPoseAt(tl, seconds, scratch.pose)).clip === "sohbet") campTalk++;
      }
    }
    let heroTalk = 0;
    for (const tl of plan.timelines.values()) if ((scratch.heroPose = poseAt(tl, seconds, scratch.heroPose)).clip === "sohbet") heroTalk++;
    const campChatter = campTalk ? campFire * Math.min(1, campTalk / CROWD_TALK) : 0;
    const heroChatter = heroTalk ? heroFire * Math.min(1, heroTalk / HERO_TALK) * 0.7 : 0;
    const talk = campChatter > heroChatter && camp ? camp.fire : sites.fire;
    engine.setBeds({
      fire: Math.max(heroFire, campFire) * (0.45 + 0.55 * night),
      firePan: pan(fire.x, fire.y),
      wind: 0.35 + 0.65 * (1 - near),
      crickets: night > 0.55 ? Math.min(1, level(sites.center.x, sites.center.y) * 2 + 0.25 * near) * night : 0,
      chatter: Math.min(1, campChatter + heroChatter),
      chatterPan: pan(talk.x, talk.y),
    });
  });

  return null;
}
