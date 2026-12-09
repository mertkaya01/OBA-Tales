/**
 * REEL STÜDYOSU ( /studyo )
 *
 * Dünyayı dikey (9:16) sinematik kamerayla çekip Instagram Reels, TikTok ve YouTube Shorts için video dosyası üretir.
 * İki kip:
 *   Günlük bölüm     "OBA-Tales · N. gün" dizisi: sahne sahne düzenlenir (yer, kamera, altyazı, kartlar, ad plakaları,
 *                    saat, efekt), bölümler bu tarayıcıda saklanır ve JSON dosyasına aktarılır (studio/EpisodeEditor)
 *   Hazır şablonlar  karşılama · kahraman yetenekleri · bölüm tanıtımı · Akın Günü · obaya katıl · Kut Kapısı ·
 *                    adsız ada · kahraman yakın çekimi
 *
 * Önizlemenin altındaki çubukla videonun herhangi bir saniyesine gidilir. Müzik ve istenirse bir seslendirme dosyası
 * videoya da girer. Kayıt tarayıcıda yapılır, hiçbir şey sunucuya gönderilmez. Kapak görseli PNG olarak da indirilir.
 */
import { Canvas } from "@react-three/fiber";
import { Clapperboard, Download, Image as ImageIcon, Mic, Play, Square, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { CLASSES } from "../content/classes";
import { ISLAND_LIST } from "../content/islands";
import { PLACE_NAMES } from "../content/places";
import { RARITY_INFO } from "../content/rarities";
import { REGIONS } from "../content/regions";
import { ARRIVAL_ORDER } from "../content/story";
import { SectionTitle } from "../components/ui/SectionTitle";
import { MUSIC_LEVEL, ObaSound, scheduleRaidReel, soundSupported } from "../audio/obaSound";
import { PORTRAIT, signatureSkill } from "../game/fx/fxCatalog";
import { TERRAIN_COLORS } from "../game/palette";
import { cn } from "../lib/cn";
import { lookupHero } from "../lib/roster";
import { useWorldTime } from "../state/useWorldTime";
import { REEL, ensureReelFonts } from "../studio/compositor";
import { WEATHER_LABELS, compileEpisode, sceneIndexAt, sceneStarts, type CompileEnv, type PlaceTarget } from "../studio/episode";
import { EpisodeEditor, type PlaceOption } from "../studio/EpisodeEditor";
import type { PeopleMode } from "../studio/overlays";
import { QUALITIES, loadLibrary, loadMode, loadQuality, saveLibrary, saveMode, saveQuality, type EpisodeLibrary, type QualityId, type StudioMode } from "../studio/episodeStore";
import { downloadBlob, pickMimeType, recordingSupported, reelFilename, startRecording, type Recording } from "../studio/recorder";
import { TEMPLATE_IDS, TEMPLATE_LABELS, buildTemplate, createTimeline, signatureFrom, totalDuration, type ReelScript, type StudioContext, type TemplateId, type Timeline } from "../studio/reel";
import { ReelPainter, StudioDevHandle, StudioDirector } from "../studio/StudioStage";
import { PLACE_IDS, WEATHERS, WORLD_SIZE, type PlaceId, type Weather } from "../types";
import { LANDMARKS, VILLAGES, placeAnchors } from "../world3d/layout";
import { PORTAL_HEART } from "../world3d/Portal";
import { kutadaSites } from "../world3d/story/kutadaSites";
import { useWorldScene } from "../world3d/useWorldScene";
import { WorldContent } from "../world3d/WorldContent";


const HOURS: readonly { id: string; label: string; hour: number | null | "sablon" }[] = [
  { id: "sablon", label: "Şablonun önerisi", hour: "sablon" },
  { id: "simdi", label: "Şimdiki adalar saati", hour: null },
  { id: "safak", label: "Şafak (06:30)", hour: 6.5 },
  { id: "ogle", label: "Öğle (12:00)", hour: 12 },
  { id: "ikindi", label: "İkindi (16:30)", hour: 16.5 },
  { id: "aksam", label: "Akşam ışıkları (19:30)", hour: 19.5 },
  { id: "gece", label: "Gece (22:00)", hour: 22 },
];

/** Kahramanların obası: şablonların "oba" çekimleri burada (1. günde açık olan tek oba). */
const KONUK_OBASI = VILLAGES.find((v) => v.id === "konuk_obasi") ?? VILLAGES[0];
const OVERVIEW = { x: WORLD_SIZE.width / 2, y: WORLD_SIZE.height / 2 };
const ISLAND_IDS: ReadonlySet<string> = new Set(ISLAND_LIST.map((i) => i.id));

type Status = { kind: "bos" } | { kind: "oynuyor" } | { kind: "kaydediyor" } | { kind: "bitti"; text: string } | { kind: "hata"; text: string };

const fieldClass = "rounded-xl border border-white/15 bg-gece-950/80 px-3 py-2 text-buz-50 focus:border-gunozu-400/70";
const formatTime = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;

/** Oynarken zaman çizelgesinin saniyesini arayüze taşır (saniyede ~12 kez). */
function useTimelineClock(timeline: RefObject<Timeline>, active: boolean): [number, (t: number) => void] {
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!active) return;
    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      if (now - last > 80) {
        last = now;
        setT(timeline.current.t);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, timeline]);
  return [t, setT];
}

export default function StudioPage() {
  const scene = useWorldScene();
  const { data, formation, boss, placements, terrain } = scene;
  const arrivedHeroes = useMemo(() => ARRIVAL_ORDER.map((id) => data.characterById.get(id)).filter((c) => c !== undefined), [data.characterById]);
  const [mode, setModeState] = useState<StudioMode>(loadMode);
  // Netlik: 3D dünyanın çizildiği gizli tuvalin boyu. Tuval büyüyünce kadraj aynı kalır, ayrıntı artar; WebGL tuvali
  // her zaman 1080 × 1920 piksel çizer (dpr), kompozitör onu bire bir kopyalar.
  const [qualityId, setQualityId] = useState<QualityId>(loadQuality);
  const quality = QUALITIES.find((q) => q.id === qualityId) ?? QUALITIES[2];
  const stage = { width: quality.stage, height: (quality.stage * REEL.height) / REEL.width };
  const setMode = (m: StudioMode) => {
    setModeState(m);
    saveMode(m);
  };
  const [template, setTemplate] = useState<TemplateId>(arrivedHeroes.length > 0 ? "karsilama" : formation ? "bolum" : "katil");
  const [heroQuery, setHeroQuery] = useState("mhellingtr");
  // Doğuş sahnesinde henüz doğmamış kahramanlar sahneden çıkarılır (yönetmen söyler).
  const [hiddenHeroes, setHiddenHeroes] = useState<readonly string[]>([]);
  // Günlük bölümde sahne sahne kimler görünür: obayı tanıtırken kimse, sınıf sahnelerinde yalnızca kahramanlar.
  const [people, setPeople] = useState<PeopleMode>("hepsi");
  const stageCharacters = useMemo(() => {
    if (people === "yok") return [];
    const shown = people === "kahramanlar" ? data.characters.filter((c) => c.roleType === "hero") : data.characters;
    return hiddenHeroes.length ? shown.filter((c) => !hiddenHeroes.includes(c.id)) : shown;
  }, [data.characters, hiddenHeroes, people]);
  const [hourId, setHourId] = useState("sablon");
  const [templateWeather, setTemplateWeather] = useState<Weather>(data.world.weather);
  const [showCards, setShowCards] = useState(true);
  const [signature, setSignature] = useState(() => signatureFrom(data.world.socialLinks.instagram));
  const [status, setStatus] = useState<Status>({ kind: "bos" });
  const compositorRef = useRef<HTMLCanvasElement>(null);
  const recordingRef = useRef<Recording | null>(null);
  const supported = useMemo(() => recordingSupported() && pickMimeType() !== null, []);
  // Müzik (kodla üretilir) ve seslendirme dosyası; videoya da girer.
  const [withSound, setWithSound] = useState(() => soundSupported());
  const [musicLevel, setMusicLevel] = useState(MUSIC_LEVEL);
  const [voice, setVoice] = useState<{ name: string; buffer: AudioBuffer } | null>(null);
  const [voiceOffset, setVoiceOffset] = useState(0);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const soundRef = useRef<ObaSound | null>(null);

  // ── Günlük bölüm kitaplığı (bu tarayıcıda saklanır) ──────────────
  const [library, setLibrary] = useState<EpisodeLibrary>(() => loadLibrary(Math.max(1, data.world.story.day)));
  const [saved, setSaved] = useState(true);
  useEffect(() => {
    const id = window.setTimeout(() => setSaved(saveLibrary(library)), 300);
    return () => window.clearTimeout(id);
  }, [library]);
  const doc = library.episodes.find((e) => e.id === library.currentId) ?? library.episodes[0];

  // ── Dünyadaki yerler ─────────────────────────────────────────────
  const anchors = useMemo(() => placeAnchors(terrain), [terrain]);
  // Takipçilerin kampı: ateşin yeri (gözcü kulesi, demirci ve öbür büyüme yapıları çevresinde).
  const camp = useMemo(() => kutadaSites(terrain, data.world.seed).yoldas?.fire ?? null, [terrain, data.world.seed]);
  const placeName = useCallback((id: PlaceId) => data.world.namedPlaces.find((p) => p.place === id)?.name ?? PLACE_NAMES[id], [data.world.namedPlaces]);
  const places = useMemo<PlaceOption[]>(() => {
    const out: PlaceOption[] = [
      { value: "takimada", label: "Takımada (bütün adalar)", group: "Genel" },
      { value: "kapi", label: "Kut Kapısı", group: "Genel" },
      { value: "oba", label: `${placeName("konuk_obasi")} (kahramanların obası)`, group: "Genel" },
      { value: "kamp", label: "Yoldaş kampı (takipçilerin ateşi, büyüme yapıları)", group: "Genel" },
      ...arrivedHeroes.map((h) => ({ value: `kahraman:${h.id}`, label: `${h.displayName} · ${h.title}`, group: "Kahramanlar (takip eder)" })),
    ];
    for (const id of PLACE_IDS) {
      if (id === "konuk_obasi" || id === "kut_kapisi") continue;
      const group = id.endsWith("_obasi") ? "Obalar" : ISLAND_IDS.has(id) ? "Adalar" : "Yapılar ve anıtlar";
      out.push({ value: `yer:${id}`, label: placeName(id), group });
    }
    return out;
  }, [arrivedHeroes, placeName]);
  const heroOptions = useMemo(() => arrivedHeroes.map((h) => ({ id: h.id, name: `${h.displayName} · ${h.title}` })), [arrivedHeroes]);

  const env = useMemo<CompileEnv>(() => {
    const byHandle = new Map(data.characters.map((c) => [c.handle.toLowerCase(), c]));
    const follow = (id: string): PlaceTarget | null => {
      const home = placements.get(id)?.home;
      return home ? { x: home.x, y: home.y, follow: id } : null;
    };
    return {
      overview: OVERVIEW,
      resolve: (place) => {
        if (place === "takimada") return OVERVIEW;
        if (place === "kapi") return { ...LANDMARKS.kutKapisi, heart: PORTAL_HEART };
        if (place === "oba") return KONUK_OBASI.center;
        if (place === "kamp") return camp ?? KONUK_OBASI.center;
        if (place.startsWith("kahraman:")) return follow(place.slice(9));
        if (place.startsWith("yoldas:")) {
          const key = place.slice(7).toLowerCase();
          const c = byHandle.get(key) ?? data.characterById.get(key);
          return c ? follow(c.id) : null;
        }
        if (place.startsWith("yer:")) return anchors[place.slice(4) as PlaceId]?.point ?? null;
        return null;
      },
      heroById: (id) => arrivedHeroes.find((h) => h.id === id),
      arrivedHeroes: arrivedHeroes.map((h) => h.id),
      followers: data.characters.filter((c) => c.roleType === "follower").map((c) => ({ name: c.displayName, cls: c.class.id })),
    };
  }, [data.characters, data.characterById, placements, anchors, arrivedHeroes, camp]);

  // ── Hazır şablonun dünyadaki yerleri ─────────────────────────────
  const hero = useMemo(() => lookupHero(data.characters, heroQuery).hero, [data.characters, heroQuery]);
  const context = useMemo<StudioContext>(() => {
    const episode = data.activeEpisode;
    const poll = episode.polls[0];
    const heroPlacement = hero ? placements.get(hero.id) : undefined;
    return {
      // Açılış çekimi takımadanın ortasını (Kutada ve iki yanındaki adalar) kadraja alır.
      island: OVERVIEW,
      portal: LANDMARKS.kutKapisi,
      unnamedIsland: (() => {
        const named = new Set<string>(data.world.namedPlaces.map((p) => p.place));
        const island = ISLAND_LIST.find((i) => !named.has(i.id));
        return island ? { position: island.label, nickname: island.nickname } : null;
      })(),
      newcomers: data.characters.filter((c) => c.region === "kutada").length,
      village: KONUK_OBASI.center,
      heroes: arrivedHeroes.map((character) => ({
        character,
        position: placements.get(character.id)?.home ?? KONUK_OBASI.center,
        skill: signatureSkill(character, { x: PORTRAIT.feetX, y: PORTRAIT.feetY }).name,
      })),
      episode: { number: episode.number, title: episode.title, question: poll?.question ?? null, options: poll?.options.map((o) => o.label) ?? [] },
      raid: formation
        ? {
            square: formation.ground.square,
            focus: formation.ground.focus,
            facing: formation.facing,
            count: formation.slots.size,
            raiders: [...formation.slots.keys()].map((id) => data.characterById.get(id)).filter((c) => c !== undefined),
          }
        : null,
      boss: boss ? { name: boss.name } : null,
      hero:
        hero && heroPlacement
          ? {
              id: hero.id,
              position: heroPlacement.home,
              displayName: hero.displayName,
              handle: hero.handle,
              title: hero.title,
              rarity: RARITY_INFO[hero.rarity].label,
              className: CLASSES[hero.class.id].name,
              region: REGIONS[hero.region].name,
            }
          : null,
    };
  }, [data.activeEpisode, data.world.namedPlaces, data.characters, data.characterById, formation, boss, hero, placements, arrivedHeroes]);

  const baseScript = useMemo(() => buildTemplate(template, context), [template, context]);
  // Altyazılar düzenlenebilir: şablon değişince şablonun önerisine döner.
  const [captionEdits, setCaptionEdits] = useState<{ template: TemplateId; text: string } | null>(null);
  const captionsText = captionEdits?.template === template ? captionEdits.text : baseScript.captions.join("\n");
  const templateScript = useMemo(() => ({ ...baseScript, captions: captionsText.split("\n") }), [baseScript, captionsText]);
  const episodeScript = useMemo(() => compileEpisode(doc, env), [doc, env]);
  const script: ReelScript = mode === "gunluk" ? episodeScript : templateScript;
  const total = totalDuration(script.shots);
  const weather = mode === "gunluk" ? doc.weather : templateWeather;
  const busy = status.kind === "oynuyor" || status.kind === "kaydediyor";

  // ── Paylaşılan zaman çizelgesi (sahnedeki yönetmen ve kompozitör okur) ─
  const timelineRef = useRef<Timeline>(createTimeline(script));
  useEffect(() => {
    const timeline = timelineRef.current;
    timeline.script = script;
    timeline.signature = signature.trim();
    timeline.showCards = showCards;
    if (timeline.t > total) timeline.t = 0;
  }, [script, signature, showCards, total]);
  useEffect(() => {
    timelineRef.current.compositor = compositorRef.current;
    void ensureReelFonts();
  }, []);
  const [clock, setClock] = useTimelineClock(timelineRef, busy);
  const seek = (t: number) => {
    const timeline = timelineRef.current;
    timeline.playing = false;
    timeline.t = Math.min(total, Math.max(0, t));
    setClock(timeline.t);
  };

  // ── Gün saati: stüdyodayken seçilen saat, çıkınca eski ayar ─────────
  const hourChoice = HOURS.find((h) => h.id === hourId)!.hour;
  const hour = mode === "gunluk" ? doc.hour : hourChoice === "sablon" ? script.hour : hourChoice;
  useEffect(() => {
    const previous = useWorldTime.getState().settings;
    return () => useWorldTime.getState().setSettings(previous);
  }, []);
  useEffect(() => {
    // Günlük bölümde sahne saatlerini yönetmen uygular; şablonda seçilen saat.
    if (mode === "gunluk") return;
    const { settings, setSettings } = useWorldTime.getState();
    setSettings({ ...settings, override: hour, lapse: null });
  }, [hour, mode]);

  // Kayıt sürerken sayfadan çıkılırsa kaydı ve sesi bırak.
  useEffect(
    () => () => {
      void recordingRef.current?.stop();
      void soundRef.current?.close();
    },
    [],
  );

  /** Her oynatmada temiz bir ses oturumu: eski zamanlanmış sesler iptal olur. Müzik, seslendirme ve (akında) efektler. */
  const startSound = async (from = 0): Promise<ObaSound | null> => {
    void soundRef.current?.close();
    soundRef.current = null;
    if ((!withSound && !voice) || !soundSupported()) return null;
    const sound = new ObaSound();
    // Tarayıcı sesi hemen açmazsa (otomatik oynatma kuralı) video beklemesin: en çok 0,4 sn beklenir.
    await Promise.race([sound.resume().catch(() => undefined), new Promise((resolve) => window.setTimeout(resolve, 400))]);
    soundRef.current = sound;
    const t0 = sound.now + 0.05;
    if (withSound) sound.startMusic(0.8, musicLevel);
    if (withSound && script.raidDay) scheduleRaidReel(sound, t0, script.raidDay.start, total);
    if (voice) sound.playBuffer(voice.buffer, t0 + Math.max(0, voiceOffset - from), Math.max(0, from - voiceOffset));
    return sound;
  };
  const stopSound = () => soundRef.current?.stopMusic(0.6);

  const play = async (from = 0) => {
    await startSound(from);
    const timeline = timelineRef.current;
    timeline.onEnd = () => {
      stopSound();
      setStatus({ kind: "bos" });
      setClock(timeline.t);
    };
    timeline.restartAt = from;
    timeline.restart = true;
    setStatus({ kind: "oynuyor" });
  };

  const stop = () => {
    const timeline = timelineRef.current;
    timeline.playing = false;
    timeline.onEnd = null;
    void soundRef.current?.close();
    soundRef.current = null;
    if (recordingRef.current) {
      void recordingRef.current.stop();
      recordingRef.current = null;
    }
    setClock(timeline.t);
    setStatus({ kind: "bos" });
  };

  const slug = mode === "gunluk" ? `gun-${doc.day}` : template;

  const record = async () => {
    const canvas = compositorRef.current;
    if (!canvas) return;
    try {
      await ensureReelFonts();
      const timeline = timelineRef.current;
      const sound = await startSound(0);
      const recording = startRecording(canvas, 30, sound?.stream);
      recordingRef.current = recording;
      timeline.onEnd = () => {
        stopSound();
        recordingRef.current = null;
        setClock(timeline.t);
        void recording.stop().then(({ blob, extension }) => {
          downloadBlob(blob, reelFilename(slug, extension));
          setStatus({ kind: "bitti", text: `Video indirildi (${extension.toUpperCase()}, ${(blob.size / 1_048_576).toFixed(1)} MB).` });
        });
      };
      timeline.restartAt = 0;
      timeline.restart = true;
      setStatus({ kind: "kaydediyor" });
    } catch (error) {
      setStatus({ kind: "hata", text: error instanceof Error ? error.message : "Kayıt başlatılamadı." });
    }
  };

  /** Kapak görseli: günlük bölümde kapak kartının tam açık olduğu kare; şablonda o anki kare. */
  const downloadCover = () => {
    const cover = script.overlays?.find((o) => o.content.kind === "kapak");
    if (cover && !busy) seek(cover.at + Math.min(1, cover.duration / 2));
    // Yönetmen ve ressam yeni kareyi çizsin diye iki kare beklenir.
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        compositorRef.current?.toBlob((blob) => {
          if (blob) downloadBlob(blob, reelFilename(`${slug}-kapak`, "png"));
        }, "image/png"),
      ),
    );
  };

  const chooseVoice = async (file: File | undefined) => {
    setVoiceError(null);
    if (!file) return;
    try {
      const context = new AudioContext();
      const buffer = await context.decodeAudioData(await file.arrayBuffer());
      void context.close();
      setVoice({ name: file.name, buffer });
      setMusicLevel((level) => Math.min(level, 0.18));
    } catch {
      setVoiceError("Bu ses dosyası açılamadı. MP3, M4A, WAV ya da OGG dene.");
    }
  };

  const starts = mode === "gunluk" ? sceneStarts(doc) : [];
  const activeScene = mode === "gunluk" ? sceneIndexAt(doc, clock) : -1;

  return (
    <>
      <title>Reel Stüdyosu · OBA-Tales</title>
      <meta name="description" content="OBA-Tales dünyasından dikey reel videoları: günlük bölüm düzenleyicisi, sinematik kamera, piksel altyazı ve kartlar." />

      <SectionTitle
        as="h1"
        eyebrow="Reel Stüdyosu"
        title="Dünyadan dikey video"
        description="Günlük bölümü sahne sahne kur ya da hazır bir şablon seç. Önizle, istediğin saniyeye git ve Reels, TikTok ve Shorts için 9:16 videoyu indir."
      />

      <div className="mt-6 inline-flex rounded-xl border border-white/15 p-1" role="tablist" aria-label="Stüdyo kipi">
        {(
          [
            ["gunluk", "Günlük bölüm"],
            ["sablon", "Hazır şablonlar"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={mode === id}
            disabled={busy}
            onClick={() => (setMode(id), seek(0))}
            className={cn("rounded-lg px-4 py-1.5 font-display text-sm transition-colors disabled:opacity-50", mode === id ? "bg-gunozu-400 text-gece-900" : "text-buz-200 hover:bg-white/10")}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[auto_1fr]">
        {/* Önizleme: görünen kompozitör tuvali; arkasında 3D dünya çizilir */}
        <div className="mx-auto w-full max-w-[360px] lg:sticky lg:top-20 lg:self-start">
          <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-gece-950 shadow-2xl" style={{ aspectRatio: "9 / 16" }}>
            <div className="pointer-events-none absolute left-0 top-0 opacity-0" style={{ width: stage.width, height: stage.height }} aria-hidden>
              <Canvas
                orthographic
                flat
                dpr={REEL.width / stage.width}
                shadows="percentage"
                gl={{ antialias: false, powerPreference: "high-performance" }}
                camera={{ position: [WORLD_SIZE.width / 2, 1500, WORLD_SIZE.height / 2 + 0.01], zoom: 1, near: 10, far: 4000 }}
                onCreated={({ gl }) => gl.setClearColor(TERRAIN_COLORS.deepSea)}
              >
                <WorldContent scene={scene} characters={stageCharacters} animate pixelSize={2} weather={weather} />
                <StudioDirector timeline={timelineRef} scene={scene} onHiddenHeroes={setHiddenHeroes} onPeople={setPeople} />
                <ReelPainter timeline={timelineRef} scene={scene} characters={stageCharacters} />
                <StudioDevHandle timeline={timelineRef} scene={scene} />
              </Canvas>
            </div>
            <canvas
              ref={compositorRef}
              width={REEL.width}
              height={REEL.height}
              className="pixelated absolute inset-0 h-full w-full"
              role="img"
              aria-label={mode === "gunluk" ? `${doc.day}. gün önizlemesi` : `${TEMPLATE_LABELS[template]} önizlemesi`}
            />
            {status.kind === "kaydediyor" && (
              <span className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-kilim-500/90 px-2.5 py-1 text-xs font-semibold text-white">
                <span className="size-2 animate-pulse rounded-full bg-white" /> Kayıt
              </span>
            )}
          </div>

          {/* Zaman çubuğu: sahne sınırları işaretli */}
          <div className="mt-3">
            <div className="relative">
              <input
                type="range"
                min={0}
                max={Math.max(0.1, total)}
                step={0.05}
                value={Math.min(clock, total)}
                disabled={status.kind === "kaydediyor"}
                onChange={(e) => {
                  if (status.kind === "oynuyor") stop();
                  seek(Number(e.target.value));
                }}
                className="w-full accent-gunozu-400"
                aria-label="Videonun saniyesi"
              />
              {starts.slice(1).map((s) => (
                <span key={s} aria-hidden className="pointer-events-none absolute top-0 h-2 w-px bg-buz-300/60" style={{ left: `${(s / Math.max(0.1, total)) * 100}%` }} />
              ))}
            </div>
            <p className="flex justify-between text-xs text-buz-300">
              <span>
                {formatTime(Math.min(clock, total))} / {formatTime(total)}
              </span>
              <span>{mode === "gunluk" && doc.scenes[activeScene] ? `${activeScene + 1}. ${doc.scenes[activeScene].label}` : "1080 × 1920 · 30 kare/sn"}</span>
            </p>
          </div>

          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {busy ? (
              <button type="button" onClick={stop} className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-4 py-2 font-display text-buz-50 hover:bg-white/10">
                <Square aria-hidden className="size-4" />
                Durdur
              </button>
            ) : (
              <>
                <button type="button" onClick={() => void play(0)} className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-4 py-2 font-display text-buz-50 hover:bg-white/10">
                  <Play aria-hidden className="size-4" />
                  Baştan oynat
                </button>
                <button
                  type="button"
                  onClick={() => void record()}
                  disabled={!supported}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-gunozu-400/60 bg-gunozu-400/15 px-4 py-2 font-display text-gunozu-100 hover:bg-gunozu-400/25 disabled:opacity-50"
                >
                  <Clapperboard aria-hidden className="size-4" />
                  Kaydet ve indir
                </button>
              </>
            )}
            <button type="button" onClick={downloadCover} className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-4 py-2 text-buz-100 hover:bg-white/10">
              <ImageIcon aria-hidden className="size-4" />
              Kapak (PNG)
            </button>
          </div>

          <div aria-live="polite" className="mt-2 text-center text-sm">
            {status.kind === "kaydediyor" && <p className="text-buz-100">Kaydediliyor… Video bitince kendiliğinden iner. Bu sekmeyi açık tut.</p>}
            {status.kind === "bitti" && (
              <p className="inline-flex items-center gap-1.5 text-zumrut-300">
                <Download aria-hidden className="size-4" />
                {status.text}
              </p>
            )}
            {status.kind === "hata" && <p className="text-kilim-400">{status.text}</p>}
            {!supported && <p className="text-buz-300">Bu tarayıcı video kaydını desteklemiyor. Chrome, Edge ya da Safari'nin güncel sürümünü dene; kapak görselini her tarayıcıda indirebilirsin.</p>}
          </div>
        </div>

        {/* Denetimler */}
        <div className="grid content-start gap-5">
          {mode === "gunluk" ? (
            <EpisodeEditor
              library={library}
              onLibrary={setLibrary}
              places={places}
              heroes={heroOptions}
              followerCount={env.followers?.length ?? 0}
              activeScene={activeScene}
              onSeek={seek}
              onPlayFrom={(t) => void play(t)}
              busy={status.kind === "kaydediyor"}
              saved={saved}
            />
          ) : (
            <>
              <fieldset className="grid gap-2">
                <legend className="mb-1 font-display text-lg text-buz-50">Şablon</legend>
                <div className="grid gap-2 sm:grid-cols-3">
                  {TEMPLATE_IDS.map((id) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={template === id}
                      disabled={busy}
                      onClick={() => (setTemplate(id), seek(0))}
                      className={cn(
                        "rounded-xl border px-3 py-2 text-left text-sm transition-colors disabled:opacity-50",
                        template === id ? "border-gunozu-400 bg-gunozu-400/15 text-gunozu-100" : "border-white/15 text-buz-200 hover:bg-white/5",
                      )}
                    >
                      <span className="font-display">{TEMPLATE_LABELS[id]}</span>
                      {id === "karsilama" && (
                        <span className="block text-xs text-buz-300">
                          {arrivedHeroes.length ? `${arrivedHeroes.length} kahraman Kut Kapısı'ndan ışık olarak doğar` : "Henüz kahraman gelmedi; Kut Kapısı çekilir"}
                        </span>
                      )}
                      {id === "yetenekler" && <span className="block text-xs text-buz-300">Her kahraman imza yeteneğini oynar (kalkan, yıldırım, ateş)</span>}
                      {id === "bolum" && <span className="block text-xs text-buz-300">{formation ? `Bölüm ${data.activeEpisode.number} akın meydanı` : "Oba çekimleri"}</span>}
                      {id === "akin" && <span className="block text-xs text-buz-300">{formation ? "36 sn savaş: Öfke çubuğu ve takipçi adları" : "Aktif akın yok; bölüm tanıtımı çekilir"}</span>}
                      {id === "katil" && <span className="block text-xs text-buz-300">Sınıf ve çift iz kartları</span>}
                      {id === "kapi" && <span className="block text-xs text-buz-300">Gece portal, yeni gelenler, "nasıl gelirim?" kartı</span>}
                      {id === "ada" && <span className="block text-xs text-buz-300">Adsız bir adaya yorumla ad koyma çağrısı</span>}
                      {id === "kahraman" && <span className="block text-xs text-buz-300">Bir yoldaşı takip eden kamera</span>}
                    </button>
                  ))}
                </div>
              </fieldset>

              {template === "kahraman" && (
                <label className="grid gap-1 text-sm text-buz-200">
                  Kahramanın kullanıcı adı
                  <input value={heroQuery} onChange={(event) => setHeroQuery(event.target.value)} className={fieldClass} placeholder="@kullanici_adi" />
                  <span className={cn("text-xs", hero ? "text-zumrut-300" : "text-kilim-400")}>{hero ? `${hero.displayName} · ${hero.title}` : "Bu adla bir yoldaş bulunamadı; katıl şablonu kullanılır."}</span>
                </label>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm text-buz-200">
                  Gün saati
                  <select value={hourId} onChange={(event) => setHourId(event.target.value)} className={fieldClass}>
                    {HOURS.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-sm text-buz-200">
                  Hava
                  <select value={templateWeather} onChange={(event) => setTemplateWeather(event.target.value as Weather)} className={fieldClass}>
                    {WEATHERS.map((w) => (
                      <option key={w} value={w}>
                        {WEATHER_LABELS[w]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="grid gap-1 text-sm text-buz-200">
                Altyazılar (her satır videonun bir bölümünde kelime kelime belirir)
                <textarea value={captionsText} onChange={(event) => setCaptionEdits({ template, text: event.target.value })} rows={5} className={cn(fieldClass, "font-display")} />
              </label>
              <label className="flex items-center gap-2 text-sm text-buz-200">
                <input type="checkbox" checked={showCards} onChange={(event) => setShowCards(event.target.checked)} className="size-4 accent-gunozu-400" />
                Kural kartlarını göster ({script.cards.length})
              </label>
            </>
          )}

          {/* Netlik (iki kipte de) */}
          <label className="grid max-w-md gap-1 text-sm text-buz-200">
            Videonun netliği
            <select
              value={qualityId}
              disabled={busy}
              onChange={(event) => {
                const id = event.target.value as QualityId;
                setQualityId(id);
                saveQuality(id);
              }}
              className={fieldClass}
            >
              {QUALITIES.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.label} · {q.note}
                </option>
              ))}
            </select>
            <span className="text-xs text-buz-300">Piksel görünüşü korunur, yalnızca daha ince olur. Kayıtta görüntü takılırsa bir alt seçeneğe in.</span>
          </label>

          {/* Ses ve imza (iki kipte de) */}
          <div className="grid gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <p className="font-display text-buz-50">Ses ve imza</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex items-center gap-2 text-sm text-buz-200">
                <input type="checkbox" checked={withSound} disabled={busy || !soundSupported()} onChange={(event) => setWithSound(event.target.checked)} className="size-4 accent-gunozu-400" />
                Müzik (davul, kopuz; akında efektler)
              </label>
              <label className="grid gap-1 text-sm text-buz-200">
                Müzik seviyesi: %{Math.round(musicLevel * 100)}
                <input type="range" min={0.02} max={0.8} step={0.02} value={musicLevel} disabled={busy || !withSound} onChange={(e) => setMusicLevel(Number(e.target.value))} className="accent-gunozu-400" />
              </label>
            </div>
            <div className="grid gap-2">
              <p className="text-sm text-buz-200">Seslendirme (isteğe bağlı): telefonda okuduğun anlatımı seç, videoyla birlikte çalar ve kayda girer.</p>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 px-3 py-1.5 text-sm text-buz-100 hover:bg-white/10">
                  <Mic aria-hidden className="size-4" />
                  {voice ? "Başka dosya seç" : "Ses dosyası seç"}
                  <input type="file" accept="audio/*" className="sr-only" disabled={busy} onChange={(e) => void chooseVoice(e.target.files?.[0])} />
                </label>
                {voice && (
                  <>
                    <span className="text-xs text-buz-300">
                      {voice.name} · {voice.buffer.duration.toFixed(1)} sn {voice.buffer.duration > total + 0.5 ? `(video ${total.toFixed(0)} sn: ses sonda kesilir)` : ""}
                    </span>
                    <button type="button" onClick={() => setVoice(null)} disabled={busy} className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2 py-1 text-xs text-buz-100 hover:bg-white/10">
                      <X aria-hidden className="size-3.5" /> Kaldır
                    </button>
                  </>
                )}
              </div>
              {voice && (
                <label className="grid max-w-56 gap-1 text-sm text-buz-200">
                  Ses videonun kaçıncı saniyesinde başlasın
                  <input type="number" min={0} max={60} step={0.1} value={voiceOffset} disabled={busy} onChange={(e) => setVoiceOffset(Math.max(0, Number(e.target.value) || 0))} className={fieldClass} />
                </label>
              )}
              {voiceError && <p className="text-xs text-kilim-400">{voiceError}</p>}
            </div>
            <label className="grid max-w-72 gap-1 text-sm text-buz-200">
              İmza (videonun altında)
              <input value={signature} onChange={(event) => setSignature(event.target.value)} maxLength={32} className={fieldClass} />
            </label>
          </div>

          <p className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-buz-300">
            İpucu: Yazılar Reels ve TikTok arayüzüyle çakışmasın diye ekranın ortasında durur. Kayıt tarayıcında yapılır; hiçbir şey bir sunucuya gönderilmez. Kayıt sırasında sekmeyi
            değiştirme: arka plandaki sekmelerde tarayıcı kareleri yavaşlatır. Bölümler bu tarayıcıda saklanır; önemli bölümleri "Dosyaya aktar" ile yedekle.
          </p>
        </div>
      </div>
    </>
  );
}
