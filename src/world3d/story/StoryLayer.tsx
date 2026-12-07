/**
 * HİKÂYE KATMANI — Kutada'da yaşayan kahramanlar ve bıraktıkları izler.
 *
 *   · Her karede hikâye saatini yazar (İstanbul saati; ?saat= ve hızlı zamana uyar).
 *   · İskeletli kahramanları gün düzeniyle yürütür (AnimatedHero.tsx).
 *   · Kutada'da yaşayan takipçileri (yoldaşları) işleriyle yürütür ve kamplarını çizer (YoldasCrowd.tsx,
 *     YoldasCamp.tsx; gün düzeni yoldasLife.ts).
 *   · Dünyadaki izleri çizer: kesilen ağaçlar, büyüyen istif, toplanan çalılar, oturaklar, uyku "Zzz"leri
 *     (KutadaWork.tsx); istife toz, ocağa kıvılcım, ateş başında gülüşmeler (AmbientFx.tsx).
 *   · Bir kahraman seçilince (aramadan ya da tıklayarak) ona seslenir: kameraya dönüp el sallar.
 *   · Seçili (ya da takip edilen) karakter Kutada'da yaşıyorsa ne yaptığını yarım saniyede bir yazar; kart ve takip
 *     çipi okur (liveStatus.ts → useLiveStatus).
 *   · Obanın yanındaki talim meydanını (kuklalar, hedef, buz taşı) ve yetenek gösterilerinin efektlerini çizer
 *     (TrainingGround.tsx, SkillFx.tsx; gösteriyi çekmece ya da stüdyo başlatır).
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAppStore } from "../../state/useAppStore";
import { useLiveStatus } from "../../state/useLiveStatus";
import { useWorldTime } from "../../state/useWorldTime";
import type { Character } from "../../types";
import type { WorldScene } from "../useWorldScene";
import { AmbientFx } from "./AmbientFx";
import { AnimatedHeroes, type HeroWorld } from "./AnimatedHero";
import { dayPlan, parseHuntPreview, setHuntPreview, type DayPlan } from "./daySchedule";
import type { HeroModel } from "./heroModel";
import { KutadaWork } from "./KutadaWork";
import { MeadowLife } from "./MeadowLife";
import { SkillFx } from "./SkillFx";
import { TrainingGround } from "./TrainingGround";
import { KutadaSoundDirector } from "./KutadaSoundDirector";
import { useAnimalModels } from "./animalModel";
import { kutadaSites } from "./kutadaSites";
import { liveStatus, statusText } from "./liveStatus";
import { PersonalSpace } from "./personalSpace";
import { isWalkable } from "./walkGrid";
import { storyTime } from "./storyClock";
import { ARRIVAL_ORDER, type ArrivalHeroId } from "../../content/story";
import { callHero } from "./storyRuntime";
import { YoldasCamp } from "./YoldasCamp";
import { GrowthStructures } from "./GrowthStructures";
import { growthView, parseGrowthDev, type GrowthDev } from "./growthState";
import { YoldasCrowd, type YoldasWorld } from "./YoldasCrowd";
import { createYoldasPlan, yoldasMembers, yoldasTimeline, type YoldasMember, type YoldasPlan } from "./yoldasLife";
import type { YoldasBody, YoldasModel } from "./yoldasModel";

// Geliştirmede ?av=geyik ile günün avını seçip denemek için (yayında yok sayılır).
if (import.meta.env.DEV && typeof window !== "undefined") setHuntPreview(parseHuntPreview(window.location.search));
/** Geliştirmede ?buyume=30 ya da ?buyume=simdi (growthState.ts). */
const GROWTH_DEV: GrowthDev | undefined = import.meta.env.DEV && typeof window !== "undefined" ? parseGrowthDev(window.location.search) : undefined;

interface StoryLayerProps {
  scene: WorldScene;
  /** Modeli yüklenmiş, haritada görünen kahramanlar. */
  characters: readonly Character[];
  models: ReadonlyMap<string, HeroModel>;
  /** Kutada'da gün düzeniyle yaşayan takipçiler (modelleri yüklenmiş). */
  yoldaslar: readonly Character[];
  yoldasModels: ReadonlyMap<YoldasBody, YoldasModel>;
  animate: boolean;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}

export function StoryLayer({ scene, characters, models, yoldaslar, yoldasModels, animate, onSelect, onHover }: StoryLayerProps) {
  const { story, motionUniforms, terrain, seed } = scene;
  const characterById = scene.data.characterById;
  const heroes = useMemo(() => ARRIVAL_ORDER.filter((id) => characterById.has(id)), [characterById]);
  const sites = useMemo(() => kutadaSites(terrain, seed), [terrain, seed]);
  const heroKey = heroes.join(",");

  const tick = () => {
    const now = storyTime(useWorldTime.getState().settings, Date.now(), motionUniforms.uTime.value);
    story.day = now.day;
    story.seconds = now.seconds;
    story.ready = true;
  };
  useFrame(() => {
    // Hareket azaltma açıkken kahramanlar o anki hâllerinde kalır.
    if (!animate && story.ready) return;
    tick();
  }, -1);

  const cache = useRef<{ key: string; plan: DayPlan } | null>(null);
  const before = useRef<{ key: string; plan: DayPlan } | null>(null);
  const animalModels = useAnimalModels();
  const animalRef = useRef(animalModels);
  useEffect(() => {
    animalRef.current = animalModels;
  }, [animalModels]);
  const world = useMemo<HeroWorld>(
    () => ({
      terrain,
      sites,
      story,
      uniforms: motionUniforms,
      plan: () => {
        const key = `${story.day}:${heroKey}`;
        if (cache.current?.key !== key) cache.current = { key, plan: dayPlan(sites, heroKey ? (heroKey.split(",") as ArrivalHeroId[]) : [], story.day) };
        return cache.current.plan;
      },
      yesterday: () => {
        const key = `${story.day - 1}:${heroKey}`;
        if (before.current?.key !== key) before.current = { key, plan: dayPlan(sites, heroKey ? (heroKey.split(",") as ArrivalHeroId[]) : [], story.day - 1) };
        return before.current.plan;
      },
      animalModels: () => animalRef.current,
      space: new PersonalSpace((x, z) => isWalkable(sites.grid, { x, y: z })),
    }),
    // Kahraman listesi metin olarak karşılaştırılır: aynı kalınca dünya da aynı kalır, kahramanlar yeniden kurulmaz.
    [terrain, sites, story, motionUniforms, heroKey],
  );

  // Oba büyümesi: takipçi sayısından ve açılış anlarından her yapının hâli (sayfa açılırken bir kez).
  const [openedAt] = useState(() => Date.now());
  const growth = useMemo(
    () => growthView(scene.data.characters, scene.data.world.growth ?? [], scene.data.revealedRegions.has("pusluada"), openedAt, GROWTH_DEV),
    [scene.data, openedAt],
  );

  // Yoldaşların günü: üyeler (iş, yatak, tempo) ve gün başına plan; dün yalnızca kesicilerin çizelgesiyle (koru
  // fidanları ve istif için).
  const members = useMemo(
    () => (sites.yoldas ? yoldasMembers(sites.yoldas, yoldaslar, growth.yoldas, sites.guests) : new Map<string, YoldasMember>()),
    [sites, yoldaslar, growth],
  );
  // Konuk obasında konaklayanlar (ateş başında kütükleri çizilir).
  const guests = useMemo(() => [...members.values()].filter((m) => m.home === "konuk").length, [members]);
  const yoldasPlans = useRef<{ today: { day: number; plan: YoldasPlan } | null; yesterday: { day: number; plan: YoldasPlan } | null }>({ today: null, yesterday: null });
  useEffect(() => {
    yoldasPlans.current = { today: null, yesterday: null };
  }, [members]);
  const yoldasWorld = useMemo<YoldasWorld>(
    () => ({
      plan: () => {
        if (members.size === 0) return null;
        const cached = yoldasPlans.current.today;
        if (cached?.day === story.day) return cached.plan;
        // Kahramanın günün avına dokunulmaz (avcı yoldaşlar başka hayvanları avlar); onun avından ürküp kaçan sürü
        // yoldaşların av vaktinde hesaba katılır.
        const day = world.plan();
        const plan = createYoldasPlan(members, story.day, day.hunt, day.herdEvents, growth.yoldas);
        yoldasPlans.current.today = { day: story.day, plan };
        return plan;
      },
    }),
    [members, story, world, growth],
  );
  const yoldasYesterday = useMemo(
    () => () => {
      if (members.size === 0) return null;
      const cached = yoldasPlans.current.yesterday;
      if (cached?.day === story.day - 1) return cached.plan;
      const plan = createYoldasPlan(members, story.day - 1, null, [], growth.yoldas);
      for (const m of members.values()) if (m.job === "odun-kes" || m.job === "odun-tasi") yoldasTimeline(plan, sites, m.id);
      yoldasPlans.current.yesterday = { day: story.day - 1, plan };
      return plan;
    },
    [members, story, sites, growth],
  );

  // Geliştirmede konsoldan: window.__kbStory.plan() günün planı, .seek(saniye) saati o ana atlatır (av anını izlemek için),
  // .performances sürmekte olan yetenek gösterileri.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as { __kbStory?: unknown }).__kbStory = {
      plan: world.plan,
      yoldas: yoldasWorld.plan,
      performances: story.performances,
      seek: (seconds: number) => useWorldTime.getState().setSettings({ override: (seconds - motionUniforms.uTime.value) / 3600, lapse: null }),
    };
  }, [world, yoldasWorld, motionUniforms, story]);

  // Seçili karakter şu an ne yapıyor: yarım saniyede bir (gerçek zaman) kahramanın ya da yoldaşın çizelgesinden.
  const statusClock = useRef(1);
  useFrame((_, delta) => {
    statusClock.current += delta;
    if (statusClock.current < 0.5) return;
    statusClock.current = 0;
    const report = useLiveStatus.getState().set;
    // Kart açıksa seçili karakter, değilse kameranın takip ettiği (takip çipinde).
    const { selectedId, followId } = useAppStore.getState();
    const id = selectedId ?? followId;
    if (!id || !story.ready) return report(null, null, null);
    const camp = yoldasWorld.plan();
    const timeline = (heroes as readonly string[]).includes(id) ? world.plan().timelines.get(id as ArrivalHeroId) : camp?.members.has(id) ? yoldasTimeline(camp, sites, id) : null;
    const status = timeline ? liveStatus(timeline, story.seconds) : null;
    if (!status) return report(null, null, null);
    const text = statusText(status);
    report(id, story.performances.has(id) ? "yeteneğini gösteriyor" : text.now, text.next);
  });
  useEffect(() => () => useLiveStatus.getState().set(null, null, null), []);

  // Seçilen (aranan ya da tıklanan) kahraman kameraya dönüp el sallar.
  const sceneRef = useRef(scene);
  useEffect(() => {
    sceneRef.current = scene;
  });
  useEffect(
    () =>
      useAppStore.subscribe((s, prev) => {
        // Her tıklamada (aynı kahramana yeniden de) seslenir.
        if (s.greet && s.greet !== prev.greet && models.has(s.greet.id)) callHero(sceneRef.current, s.greet.id, 0.6);
      }),
    [models],
  );

  return (
    <>
      {heroes.length > 0 && <AnimatedHeroes characters={characters} models={models} placements={scene.placements} world={world} onSelect={onSelect} onHover={onHover} />}
      {yoldaslar.length > 0 && (
        <YoldasCrowd characters={yoldaslar} models={yoldasModels} placements={scene.placements} world={world} yoldas={yoldasWorld} onSelect={onSelect} onHover={onHover} />
      )}
      <YoldasCamp world={world} yoldas={yoldasWorld} yesterday={yoldasYesterday} />
      <GrowthStructures world={world} growth={growth} yoldas={yoldasWorld} />
      <KutadaWork world={world} heroes={heroes} guests={guests} placements={scene.placements} />
      <MeadowLife world={world} models={animalModels} yoldas={yoldasWorld} />
      <AmbientFx world={world} yoldas={yoldasWorld} placements={scene.placements} />
      <KutadaSoundDirector world={world} sky={scene.sky} yoldas={yoldasWorld} />
      <TrainingGround world={world} />
      <SkillFx world={world} animate={animate} />
    </>
  );
}
