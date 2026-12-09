/**
 * GÜNLÜK BÖLÜM DÜZENLEYİCİSİ — Reel Stüdyosu'nun "Günlük bölüm" kipi.
 *
 *   kitaplık   bölüm seç, yeni bölüm, hazır 1. gün taslağı, ertesi güne kopyala, sil, JSON olarak dışa/içe aktar
 *   bölüm      gün, ad, saat, hava, üstteki oba büyümesi çubuğu
 *   sahneler   ekle, kopyala, sil, yukarı/aşağı taşı; her sahnede yer, kamera (harita ya da sinema), hareket,
 *              yakınlık, açı, saat, altyazı, ad plakaları, efekt ve kartlar (kapak, dünün kararı, sayaç, şerit, kural,
 *              soru, "dur, adını bul" listesi, sınıf kartı, kapanış çağrısı), sahnede kimler görünür, sahneye geçiş
 *              (düz kesme ya da portaldan ışıklı geçiş)
 *   uyarılar   sığmayan altyazı, taşan kart, boş alanlar
 *
 * Değişiklikler anında önizlemeye yansır ve bu tarayıcıya kaydedilir (episodeStore.ts). Veri modeli: episode.ts
 */
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Clapperboard, Copy, FilePlus2, FileUp, Play, Plus, Save, Trash2, TriangleAlert } from "lucide-react";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "../lib/cn";
import { CLASS_IDS, WEATHERS, type ClassId, type Weather } from "../types";
import { CLASSES } from "../content/classes";
import { firstDayEpisode } from "./pilot";
import { downloadBlob } from "./recorder";
import {
  CAMERA_LABELS,
  CAMERA_STYLES,
  DOC_OVERLAY_KINDS,
  EFFECT_LABELS,
  HOUR_CHOICES,
  LIMITS,
  MOTIONS,
  MOTION_LABELS,
  CLASS_TITLES,
  OVERLAY_LABELS,
  PEOPLE_LABELS,
  TAG_MODE_LABELS,
  TRANSITIONS,
  TRANSITION_LABELS,
  TONE_LABELS,
  WEATHER_LABELS,
  defaultEpisode,
  episodeDuration,
  episodeWarnings,
  newId,
  newOverlay,
  newScene,
  nextDayEpisode,
  sceneStarts,
  shotSizeLabel,
  type DocOverlay,
  type DocOverlayKind,
  type EpisodeDoc,
  type Scene,
  type SceneEffect,
} from "./episode";
import { episodeBlob, episodeFilename, readEpisodeFile, type EpisodeLibrary } from "./episodeStore";
import { PEOPLE_MODES, TAG_MODES, TONES, type PeopleMode, type TagMode, type Tone } from "./overlays";
import { HERO_KIT, skillsOf, type Skill, type SkillKind } from "../world3d/story/combat";

const SKILL_KIND_LABELS: Readonly<Record<SkillKind, string>> = { imza: "imza", saldiri: "saldırı", savunma: "savunma", destek: "destek", dovus: "dövüş" };
/** Kahramanın dünyada oynayabildiği yetenekler (kahraman değilse boş). */
const heroSkills = (hero: string): Skill[] => (hero in HERO_KIT ? skillsOf(hero as keyof typeof HERO_KIT) : []);
/** Seçilince ilk gelen: kahramanın imza yeteneği. */
const defaultSkill = (hero: string) => (heroSkills(hero).find((k) => k.kind === "imza") ?? heroSkills(hero)[0])?.id ?? "";

export interface PlaceOption {
  value: string;
  label: string;
  group: string;
}

const YOLDAS = "yoldas:";

const input = "w-full rounded-lg border border-white/15 bg-gece-950/80 px-2.5 py-1.5 text-sm text-buz-50 focus:border-gunozu-400/70 focus:outline-none";
const smallButton = "inline-flex items-center gap-1 rounded-lg border border-white/15 px-2 py-1 text-xs text-buz-100 hover:bg-white/10 disabled:opacity-40";

const formatTime = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;

function Field({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("grid content-start gap-1 text-xs text-buz-300", className)}>
      <span className="font-semibold uppercase tracking-wide">{label}</span>
      {children}
      {hint && <span className="text-[11px] normal-case text-buz-400">{hint}</span>}
    </label>
  );
}

/** Ondalık sayı girişi: yazarken serbest, çıkınca sınırlara çekilir. */
function NumberField({ label, value, min, max, step = 0.1, onChange, hint }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; hint?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (text: string) => {
    const n = Number(text.replace(",", "."));
    if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
    setDraft(null);
  };
  return (
    <Field label={label} hint={hint}>
      <input
        type="number"
        inputMode="decimal"
        step={step}
        min={min}
        max={max}
        value={draft ?? String(value)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && commit((e.target as HTMLInputElement).value)}
        className={input}
      />
    </Field>
  );
}

const lines = (text: string) => text.split("\n");

// ── Kart düzenleyici ───────────────────────────────────────────────

function OverlayFields({ overlay, onChange }: { overlay: DocOverlay; onChange: (o: DocOverlay) => void }) {
  switch (overlay.kind) {
    case "kapak":
      return <p className="text-xs text-buz-300 sm:col-span-2">Gün ve bölümün adı yazılır (yukarıdaki bölüm bilgilerinden). Kapak görseli bu kartın göründüğü kareden alınır.</p>;
    case "karar":
      return (
        <>
          <NumberField label="Beğeni" value={overlay.likes} min={0} max={1e9} step={1} onChange={(likes) => onChange({ ...overlay, likes: Math.round(likes) })} />
          <Field label="Yorumu yazan">
            <input value={overlay.handle} maxLength={40} onChange={(e) => onChange({ ...overlay, handle: e.target.value })} placeholder="@kullanici" className={input} />
          </Field>
          <Field label="Yorum" className="sm:col-span-2">
            <textarea value={overlay.text} maxLength={200} rows={2} onChange={(e) => onChange({ ...overlay, text: e.target.value })} className={input} />
          </Field>
        </>
      );
    case "sayac":
      return (
        <>
          <NumberField label="Sayı" value={overlay.value} min={0} max={1e9} step={1} onChange={(value) => onChange({ ...overlay, value: Math.round(value) })} />
          <Field label="Ne">
            <input value={overlay.label} maxLength={30} onChange={(e) => onChange({ ...overlay, label: e.target.value })} placeholder="ODUN" className={input} />
          </Field>
          <Field label="Alt satır" className="sm:col-span-2">
            <input value={overlay.sub} maxLength={60} onChange={(e) => onChange({ ...overlay, sub: e.target.value })} placeholder="her beğeni obaya bir odun" className={input} />
          </Field>
        </>
      );
    case "serit":
      return (
        <>
          <Field label="Metin" className="sm:col-span-2">
            <input value={overlay.text} maxLength={60} onChange={(e) => onChange({ ...overlay, text: e.target.value })} placeholder="@kullanici BİZİ UYARDI" className={input} />
          </Field>
          <Field label="Renk">
            <select value={overlay.tone} onChange={(e) => onChange({ ...overlay, tone: e.target.value as Tone })} className={input}>
              {TONES.map((t) => (
                <option key={t} value={t}>
                  {TONE_LABELS[t]}
                </option>
              ))}
            </select>
          </Field>
        </>
      );
    case "kural":
      return (
        <>
          <Field label="Başlık" className="sm:col-span-2">
            <input value={overlay.title} maxLength={40} onChange={(e) => onChange({ ...overlay, title: e.target.value })} placeholder="NASIL KATILIRIM?" className={input} />
          </Field>
          <Field label="Satırlar (her satır bir kural, en çok 5)" className="sm:col-span-2">
            <textarea value={overlay.lines.join("\n")} rows={3} onChange={(e) => onChange({ ...overlay, lines: lines(e.target.value).slice(0, 5) })} className={input} />
          </Field>
        </>
      );
    case "soru":
      return (
        <>
          <Field label="Başlık" className="sm:col-span-2">
            <input value={overlay.title} maxLength={40} onChange={(e) => onChange({ ...overlay, title: e.target.value })} className={input} />
          </Field>
          <Field label="Soru" className="sm:col-span-2">
            <input value={overlay.question} maxLength={80} onChange={(e) => onChange({ ...overlay, question: e.target.value })} placeholder="Oba ne yapsın?" className={input} />
          </Field>
          <Field label="Seçenekler (her satıra bir tane, en çok 4; boş bırakılırsa açık uçlu)" className="sm:col-span-2">
            <textarea value={overlay.options.join("\n")} rows={3} onChange={(e) => onChange({ ...overlay, options: lines(e.target.value).slice(0, 4) })} className={input} />
          </Field>
        </>
      );
    case "liste":
      return (
        <>
          <Field label="Başlık" className="sm:col-span-2">
            <input value={overlay.title} maxLength={40} onChange={(e) => onChange({ ...overlay, title: e.target.value })} placeholder="DUR! ADINI BUL" className={input} />
          </Field>
          <Field label="Alt satır" hint="{sayi} obadaki takipçi sayısıyla değişir. Adlar haritadan, katılış sırasıyla gelir." className="sm:col-span-2">
            <input value={overlay.sub} maxLength={60} onChange={(e) => onChange({ ...overlay, sub: e.target.value })} placeholder="{sayi} yoldaş obada" className={input} />
          </Field>
        </>
      );
    case "sinif":
      return (
        <Field label="Sınıf" hint="Kartta sınıfın adı ve işi yazar (sınıfı kura seçer, platform değil)." className="sm:col-span-2">
          <select value={overlay.cls} onChange={(e) => onChange({ ...overlay, cls: e.target.value as ClassId })} className={input}>
            {CLASS_IDS.map((c) => (
              <option key={c} value={c}>
                {CLASS_TITLES[c]} ({CLASSES[c].name})
              </option>
            ))}
          </select>
        </Field>
      );
    case "cagri":
      return (
        <>
          <Field label="Başlık" className="sm:col-span-2">
            <input value={overlay.title} maxLength={40} onChange={(e) => onChange({ ...overlay, title: e.target.value })} placeholder="YARIN SIRA SENDE" className={input} />
          </Field>
          <Field label="Satırlar (her satır: EYLEM → sonucu, en çok 4)" className="sm:col-span-2">
            <textarea value={overlay.lines.join("\n")} rows={3} onChange={(e) => onChange({ ...overlay, lines: lines(e.target.value).slice(0, 4) })} className={input} />
          </Field>
        </>
      );
  }
}

function OverlayCard({ overlay, sceneDuration, onChange, onRemove, onMove, first, last }: { overlay: DocOverlay; sceneDuration: number; onChange: (o: DocOverlay) => void; onRemove: () => void; onMove: (dir: -1 | 1) => void; first: boolean; last: boolean }) {
  return (
    <div className="rounded-lg border border-white/10 bg-black/20 p-3">
      <div className="mb-2 flex items-center gap-2">
        <span className="flex-1 text-sm font-semibold text-gunozu-100">{OVERLAY_LABELS[overlay.kind]}</span>
        <button type="button" className={smallButton} disabled={first} onClick={() => onMove(-1)} aria-label="Kartı yukarı taşı">
          <ArrowUp aria-hidden className="size-3.5" />
        </button>
        <button type="button" className={smallButton} disabled={last} onClick={() => onMove(1)} aria-label="Kartı aşağı taşı">
          <ArrowDown aria-hidden className="size-3.5" />
        </button>
        <button type="button" className={smallButton} onClick={onRemove} aria-label="Kartı sil">
          <Trash2 aria-hidden className="size-3.5" />
        </button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <NumberField label="Başlar (sahnenin sn'si)" value={overlay.at} min={0} max={Math.max(0, sceneDuration - 0.3)} onChange={(at) => onChange({ ...overlay, at })} />
        <NumberField label="Süre (sn)" value={overlay.duration} min={0.4} max={30} onChange={(duration) => onChange({ ...overlay, duration })} />
        <OverlayFields overlay={overlay} onChange={onChange} />
      </div>
    </div>
  );
}

// ── Sahne ──────────────────────────────────────────────────────────

interface SceneCardProps {
  scene: Scene;
  index: number;
  count: number;
  start: number;
  open: boolean;
  active: boolean;
  places: readonly PlaceOption[];
  heroes: readonly { id: string; name: string }[];
  busy: boolean;
  onToggle: () => void;
  onChange: (s: Scene) => void;
  onMove: (dir: -1 | 1) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onSeek: () => void;
  onPlay: () => void;
}

function SceneCard({ scene, index, count, start, open, active, places, heroes, busy, onToggle, onChange, onMove, onDuplicate, onRemove, onSeek, onPlay }: SceneCardProps) {
  const groups = useMemo(() => {
    const map = new Map<string, PlaceOption[]>();
    for (const p of places) map.set(p.group, [...(map.get(p.group) ?? []), p]);
    return [...map];
  }, [places]);
  const isFollower = scene.place.startsWith(YOLDAS);
  const knownPlace = isFollower || places.some((p) => p.value === scene.place);
  const set = <K extends keyof Scene>(key: K, value: Scene[K]) => onChange({ ...scene, [key]: value });
  const setOverlay = (i: number, o: DocOverlay) => set("overlays", scene.overlays.map((x, j) => (j === i ? o : x)));
  const moveOverlay = (i: number, dir: -1 | 1) => {
    const list = [...scene.overlays];
    [list[i], list[i + dir]] = [list[i + dir], list[i]];
    set("overlays", list);
  };
  const setEffect = (effect: SceneEffect) => set("effect", effect);

  return (
    <li className={cn("rounded-xl border bg-gece-900/60", active ? "border-gunozu-400/60" : "border-white/10")}>
      <div className="flex items-center gap-2 px-3 py-2">
        <button type="button" onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-expanded={open}>
          {open ? <ChevronDown aria-hidden className="size-4 shrink-0 text-buz-300" /> : <ChevronRight aria-hidden className="size-4 shrink-0 text-buz-300" />}
          <span className="font-display text-gunozu-300">{index + 1}</span>
          <span className="min-w-0 flex-1 truncate font-display text-buz-50">{scene.label || "Sahne"}</span>
          <span className="shrink-0 text-xs text-buz-300">
            {formatTime(start)} · {scene.duration} sn
          </span>
        </button>
        <button type="button" className={smallButton} onClick={onSeek} disabled={busy} aria-label={`${index + 1}. sahneye git`} title="Önizlemeyi bu sahneye getir">
          {formatTime(start)}
        </button>
        <button type="button" className={smallButton} onClick={onPlay} disabled={busy} aria-label={`${index + 1}. sahneden oynat`} title="Bu sahneden oynat">
          <Play aria-hidden className="size-3.5" />
        </button>
      </div>

      {open && (
        <div className="grid gap-3 border-t border-white/10 p-3">
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={smallButton} disabled={index === 0} onClick={() => onMove(-1)}>
              <ArrowUp aria-hidden className="size-3.5" /> Yukarı
            </button>
            <button type="button" className={smallButton} disabled={index === count - 1} onClick={() => onMove(1)}>
              <ArrowDown aria-hidden className="size-3.5" /> Aşağı
            </button>
            <button type="button" className={smallButton} disabled={count >= LIMITS.scenes} onClick={onDuplicate}>
              <Copy aria-hidden className="size-3.5" /> Kopyala
            </button>
            <button type="button" className={smallButton} disabled={count <= 1} onClick={onRemove}>
              <Trash2 aria-hidden className="size-3.5" /> Sil
            </button>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Sahnenin adı">
              <input value={scene.label} maxLength={40} onChange={(e) => set("label", e.target.value)} className={input} />
            </Field>
            <NumberField label="Süre (sn)" value={scene.duration} min={LIMITS.sceneDuration.min} max={LIMITS.sceneDuration.max} step={0.5} onChange={(v) => set("duration", v)} />

            <Field label="Yer" hint={scene.place.startsWith("kahraman:") || isFollower ? "Kamera bu karakteri takip eder." : undefined}>
              <select value={isFollower ? YOLDAS : knownPlace ? scene.place : "oba"} onChange={(e) => set("place", e.target.value === YOLDAS ? `${YOLDAS}` : e.target.value)} className={input}>
                {groups.map(([group, options]) => (
                  <optgroup key={group} label={group}>
                    {options.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
                <optgroup label="Yoldaş">
                  <option value={YOLDAS}>Bir yoldaşı takip et (kullanıcı adıyla)</option>
                </optgroup>
              </select>
            </Field>
            {isFollower ? (
              <Field label="Yoldaşın kullanıcı adı" hint="Haritada bulunamazsa kamera takımadaya bakar.">
                <input value={scene.place.slice(YOLDAS.length)} maxLength={40} onChange={(e) => set("place", `${YOLDAS}${e.target.value.replace(/^@+/, "").trim()}`)} placeholder="@kullanici" className={input} />
              </Field>
            ) : (
              <Field label="Kamera hareketi">
                <select value={scene.motion} onChange={(e) => set("motion", e.target.value as Scene["motion"])} className={input}>
                  {MOTIONS.map((m) => (
                    <option key={m} value={m}>
                      {MOTION_LABELS[m]}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {isFollower && (
              <Field label="Kamera hareketi">
                <select value={scene.motion} onChange={(e) => set("motion", e.target.value as Scene["motion"])} className={input}>
                  {MOTIONS.map((m) => (
                    <option key={m} value={m}>
                      {MOTION_LABELS[m]}
                    </option>
                  ))}
                </select>
              </Field>
            )}

            <Field label="Kamera" hint={scene.camera === "harita" ? undefined : "Perspektif: ufuk, gök ve uzak pus görünür; yakınlık plan boyunu seçer."}>
              <select value={scene.camera} onChange={(e) => set("camera", e.target.value as Scene["camera"])} className={input}>
                {CAMERA_STYLES.map((c) => (
                  <option key={c} value={c}>
                    {CAMERA_LABELS[c]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={`Yakınlık: ${scene.zoom.toFixed(1)} (${shotSizeLabel(scene.zoom, scene.camera)})`}>
              <input type="range" min={LIMITS.zoom.min} max={LIMITS.zoom.max} step={0.5} value={scene.zoom} onChange={(e) => set("zoom", Number(e.target.value))} className="accent-gunozu-400" />
            </Field>
            <Field label={`Açı: ${Math.round(scene.angle)}°`}>
              <input type="range" min={-180} max={180} step={5} value={scene.angle} onChange={(e) => set("angle", Number(e.target.value))} className="accent-gunozu-400" />
            </Field>

            <Field label="Saat">
              <select value={scene.hour === null ? "" : String(scene.hour)} onChange={(e) => set("hour", e.target.value === "" ? null : Number(e.target.value))} className={input}>
                <option value="">Bölümün saati</option>
                {HOUR_CHOICES.map((h) => (
                  <option key={h.hour} value={h.hour}>
                    {h.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Ad plakaları">
              <select value={scene.tags.mode} onChange={(e) => set("tags", { ...scene.tags, mode: e.target.value as TagMode })} className={input}>
                {TAG_MODES.map((m) => (
                  <option key={m} value={m}>
                    {TAG_MODE_LABELS[m]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Sahnede kimler var">
              <select value={scene.people} onChange={(e) => set("people", e.target.value as PeopleMode)} className={input}>
                {PEOPLE_MODES.map((m) => (
                  <option key={m} value={m}>
                    {PEOPLE_LABELS[m]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Bu sahneye geçiş" hint={scene.transition === "portal" ? "Önceki sahnenin sonunda portal açılır, ekran ışığa boğulur, bu sahne ışığın içinden çıkar." : undefined}>
              <select value={scene.transition} onChange={(e) => set("transition", e.target.value as Scene["transition"])} className={input}>
                {TRANSITIONS.map((m) => (
                  <option key={m} value={m}>
                    {TRANSITION_LABELS[m]}
                  </option>
                ))}
              </select>
            </Field>
            {scene.tags.mode === "secilen" && (
              <Field label="Plakası görünecek yoldaşlar (virgülle)" className="sm:col-span-2" hint="Kullanıcı adları; kadrajda olmayanın plakası görünmez.">
                <input
                  value={scene.tags.handles.join(", ")}
                  onChange={(e) =>
                    set("tags", {
                      ...scene.tags,
                      handles: e.target.value
                        .split(",")
                        .map((h) => h.trim().replace(/^@+/, ""))
                        .slice(0, 20),
                    })
                  }
                  placeholder="kara.sahin, ayaz_kiz"
                  className={input}
                />
              </Field>
            )}
          </div>

          <Field label="Altyazı / anlatım" hint="Her satır sahnenin kendi diliminde kelime kelime belirir. {gun} ve {baslik} bölümün günü ve adıyla değişir.">
            <textarea value={scene.captions.join("\n")} rows={3} onChange={(e) => set("captions", lines(e.target.value).slice(0, LIMITS.captions))} className={cn(input, "font-display")} />
          </Field>

          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Efekt">
              <select
                value={scene.effect.kind}
                onChange={(e) => {
                  const kind = e.target.value as SceneEffect["kind"];
                  const first = heroes[0]?.id ?? "";
                  setEffect(
                    kind === "dogus"
                      ? { kind, heroes: [] }
                      : kind === "yetenek"
                        ? { kind, hero: first }
                        : kind === "gosteri"
                          ? { kind, hero: first, skill: defaultSkill(first) }
                          : { kind: "yok" },
                  );
                }}
                className={input}
              >
                {(Object.keys(EFFECT_LABELS) as SceneEffect["kind"][]).map((k) => (
                  <option key={k} value={k} disabled={k !== "yok" && heroes.length === 0}>
                    {EFFECT_LABELS[k]}
                  </option>
                ))}
              </select>
            </Field>
            {scene.effect.kind === "yetenek" && (
              <Field label="Kahraman">
                <select value={scene.effect.hero} onChange={(e) => setEffect({ kind: "yetenek", hero: e.target.value })} className={input}>
                  {heroes.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {scene.effect.kind === "gosteri" && (
              <>
                <Field label="Kahraman">
                  <select value={scene.effect.hero} onChange={(e) => setEffect({ kind: "gosteri", hero: e.target.value, skill: defaultSkill(e.target.value) })} className={input}>
                    {heroes.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Yetenek" hint="Kamera kahramanı izlesin diye sahnenin yerini kahraman takibi yap. Gösteri sahnenin 0,5. saniyesinde başlar.">
                  <select value={scene.effect.skill} onChange={(e) => setEffect({ ...(scene.effect as Extract<SceneEffect, { kind: "gosteri" }>), skill: e.target.value })} className={input}>
                    {heroSkills(scene.effect.hero).map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name} · {SKILL_KIND_LABELS[k.kind]} ({k.fxEnd.toFixed(1)} sn)
                      </option>
                    ))}
                  </select>
                </Field>
              </>
            )}
            {scene.effect.kind === "dogus" && (
              <fieldset className="grid gap-1 text-xs text-buz-300">
                <legend className="font-semibold uppercase tracking-wide">Doğacaklar (hiçbiri seçilmezse hepsi)</legend>
                {heroes.map((h) => {
                  const effect = scene.effect as Extract<SceneEffect, { kind: "dogus" }>;
                  const checked = effect.heroes.includes(h.id);
                  return (
                    <label key={h.id} className="flex items-center gap-2 text-sm text-buz-100">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => setEffect({ kind: "dogus", heroes: checked ? effect.heroes.filter((x) => x !== h.id) : [...effect.heroes, h.id] })}
                        className="size-4 accent-gunozu-400"
                      />
                      {h.name}
                    </label>
                  );
                })}
              </fieldset>
            )}
          </div>

          <div className="grid gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-buz-300">Kartlar ({scene.overlays.length})</p>
            {scene.overlays.map((o, i) => (
              <OverlayCard
                key={o.id}
                overlay={o}
                sceneDuration={scene.duration}
                first={i === 0}
                last={i === scene.overlays.length - 1}
                onChange={(next) => setOverlay(i, next)}
                onRemove={() => set("overlays", scene.overlays.filter((_, j) => j !== i))}
                onMove={(dir) => moveOverlay(i, dir)}
              />
            ))}
            <select
              value=""
              disabled={scene.overlays.length >= LIMITS.overlays}
              onChange={(e) => {
                if (!e.target.value) return;
                set("overlays", [...scene.overlays, newOverlay(e.target.value as DocOverlayKind, 0)]);
              }}
              className={input}
              aria-label="Kart ekle"
            >
              <option value="">+ Kart ekle…</option>
              {DOC_OVERLAY_KINDS.map((k) => (
                <option key={k} value={k}>
                  {OVERLAY_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
    </li>
  );
}

// ── Düzenleyici ────────────────────────────────────────────────────

interface EditorProps {
  library: EpisodeLibrary;
  onLibrary: (library: EpisodeLibrary) => void;
  places: readonly PlaceOption[];
  heroes: readonly { id: string; name: string }[];
  /** Haritadaki takipçi sayısı (üst çubuk ve "dur, adını bul" listesi). */
  followerCount: number;
  /** Önizlemedeki sahne (vurgulanır). */
  activeScene: number;
  onSeek: (t: number) => void;
  onPlayFrom: (t: number) => void;
  busy: boolean;
  saved: boolean;
}

export function EpisodeEditor({ library, onLibrary, places, heroes, followerCount, activeScene, onSeek, onPlayFrom, busy, saved }: EditorProps) {
  const doc = library.episodes.find((e) => e.id === library.currentId) ?? library.episodes[0];
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set([doc.scenes[0]?.id]));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const starts = sceneStarts(doc);
  const warnings = useMemo(() => episodeWarnings(doc), [doc]);
  const sorted = useMemo(() => [...library.episodes].sort((a, b) => b.day - a.day), [library.episodes]);

  const replaceDoc = (next: EpisodeDoc) => onLibrary({ ...library, episodes: library.episodes.map((e) => (e.id === doc.id ? { ...next, updatedAt: new Date().toISOString() } : e)) });
  const addDoc = (next: EpisodeDoc, note: string) => {
    onLibrary({ episodes: [...library.episodes, next], currentId: next.id });
    setOpen(new Set([next.scenes[0]?.id]));
    setConfirmDelete(false);
    setMessage(note);
  };
  const setScene = (i: number, s: Scene) => replaceDoc({ ...doc, scenes: doc.scenes.map((x, j) => (j === i ? s : x)) });
  const moveScene = (i: number, dir: -1 | 1) => {
    const scenes = [...doc.scenes];
    [scenes[i], scenes[i + dir]] = [scenes[i + dir], scenes[i]];
    replaceDoc({ ...doc, scenes });
  };
  const duplicateScene = (i: number) => {
    const copy = structuredClone(doc.scenes[i]);
    const scene = { ...copy, id: newId(), label: `${copy.label} (kopya)`, overlays: copy.overlays.map((o) => ({ ...o, id: newId() })) };
    replaceDoc({ ...doc, scenes: [...doc.scenes.slice(0, i + 1), scene, ...doc.scenes.slice(i + 1)] });
    setOpen(new Set([...open, scene.id]));
  };
  const toggle = (id: string) => {
    const next = new Set(open);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setOpen(next);
  };

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    const imported = await readEpisodeFile(file);
    if (imported) addDoc(imported, `${file.name} içe aktarıldı (${imported.day}. gün).`);
    else setMessage(`${file.name} bir bölüm dosyası değil.`);
    if (fileRef.current) fileRef.current.value = "";
  };

  const maxDay = Math.max(...library.episodes.map((e) => e.day));

  return (
    <div className="grid gap-4">
      {/* Kitaplık */}
      <div className="grid gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Bölüm" className="min-w-48 flex-1">
            <select value={doc.id} onChange={(e) => (onLibrary({ ...library, currentId: e.target.value }), setConfirmDelete(false))} className={input} disabled={busy}>
              {sorted.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.day}. gün{e.title ? ` · ${e.title}` : ""}
                </option>
              ))}
            </select>
          </Field>
          <button type="button" className={smallButton} disabled={busy} onClick={() => addDoc(nextDayEpisode(doc), `${doc.day + 1}. gün hazır: sahneler ${doc.day}. günden kopyalandı.`)}>
            <Copy aria-hidden className="size-3.5" /> Ertesi güne kopyala
          </button>
          <button type="button" className={smallButton} disabled={busy} onClick={() => addDoc(defaultEpisode(maxDay + 1), `${maxDay + 1}. gün için şablondan yeni bölüm.`)}>
            <FilePlus2 aria-hidden className="size-3.5" /> Şablondan yeni
          </button>
          <button type="button" className={smallButton} disabled={busy} onClick={() => addDoc(firstDayEpisode(), "Hazır taslak: 1. gün · Kapı açıldı (kapıya dalış, sınıflar ve yetenekleri, gizemli oba çubuğu, kapanış çağrısı).")}>
            <Clapperboard aria-hidden className="size-3.5" /> 1. gün taslağı
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={smallButton} onClick={() => downloadBlob(episodeBlob(doc), episodeFilename(doc))}>
            <Save aria-hidden className="size-3.5" /> Dosyaya aktar (JSON)
          </button>
          <label className={cn(smallButton, "cursor-pointer")}>
            <FileUp aria-hidden className="size-3.5" /> Dosyadan aç
            <input ref={fileRef} type="file" accept=".json,application/json" className="sr-only" onChange={(e) => void importFile(e.target.files?.[0])} />
          </label>
          {confirmDelete ? (
            <>
              <span className="text-xs text-kilim-400">{doc.day}. gün silinsin mi?</span>
              <button
                type="button"
                className={cn(smallButton, "border-kilim-500/60 text-kilim-300")}
                onClick={() => {
                  const rest = library.episodes.filter((e) => e.id !== doc.id);
                  const episodes = rest.length ? rest : [defaultEpisode(doc.day)];
                  onLibrary({ episodes, currentId: [...episodes].sort((a, b) => b.day - a.day)[0].id });
                  setConfirmDelete(false);
                  setMessage(`${doc.day}. gün silindi.`);
                }}
              >
                Evet, sil
              </button>
              <button type="button" className={smallButton} onClick={() => setConfirmDelete(false)}>
                Vazgeç
              </button>
            </>
          ) : (
            <button type="button" className={smallButton} disabled={busy} onClick={() => setConfirmDelete(true)}>
              <Trash2 aria-hidden className="size-3.5" /> Bölümü sil
            </button>
          )}
          <span className="ml-auto text-[11px] text-buz-400">{saved ? "Bu tarayıcıya kaydedildi" : "Tarayıcıya kaydedilemedi: dosyaya aktar"}</span>
        </div>
        {message && <p className="text-xs text-zumrut-300">{message}</p>}
      </div>

      {/* Bölüm bilgileri */}
      <div className="grid gap-2 sm:grid-cols-[6rem_1fr]">
        <NumberField label="Gün" value={doc.day} min={0} max={9999} step={1} onChange={(day) => replaceDoc({ ...doc, day: Math.round(day) })} />
        <Field label="Bölümün adı" hint="Kapak yazısında görünür, ör. İLK YOLDAŞLAR">
          <input value={doc.title} maxLength={60} onChange={(e) => replaceDoc({ ...doc, title: e.target.value })} placeholder="Bölümün adı" className={input} />
        </Field>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Bölümün saati">
          <select value={doc.hour === null ? "" : String(doc.hour)} onChange={(e) => replaceDoc({ ...doc, hour: e.target.value === "" ? null : Number(e.target.value) })} className={input}>
            <option value="">Şimdiki adalar saati</option>
            {HOUR_CHOICES.map((h) => (
              <option key={h.hour} value={h.hour}>
                {h.label}
              </option>
            ))}
            {doc.hour !== null && !HOUR_CHOICES.some((h) => h.hour === doc.hour) && <option value={doc.hour}>{`${doc.hour}:00`}</option>}
          </select>
        </Field>
        <Field label="Hava">
          <select value={doc.weather} onChange={(e) => replaceDoc({ ...doc, weather: e.target.value as Weather })} className={input}>
            {WEATHERS.map((w) => (
              <option key={w} value={w}>
                {WEATHER_LABELS[w]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {/* Üst çubuk: obanın büyümesi bölüm boyunca görünür */}
      <div className="grid gap-2 rounded-xl border border-white/10 p-3 sm:grid-cols-3">
        <label className="flex min-h-11 items-center gap-2 text-sm text-buz-100 sm:col-span-3">
          <input type="checkbox" checked={doc.bar.show} onChange={(e) => replaceDoc({ ...doc, bar: { ...doc.bar, show: e.target.checked } })} className="size-4 accent-gunozu-400" />
          Üstte oba büyümesi çubuğu (yoldaş sayısı ve bir sonraki eşik)
        </label>
        {doc.bar.show && (
          <>
            <label className="flex min-h-11 items-center gap-2 text-sm text-buz-100 sm:col-span-3">
              <input type="checkbox" checked={doc.bar.mystery} onChange={(e) => replaceDoc({ ...doc, bar: { ...doc.bar, mystery: e.target.checked } })} className="size-4 accent-gunozu-400" />
              Sayıyı gizle: çubukta "???" yazar, dolgu pusla örtülü (kaç kişi olduğumuzu izleyen sitede görsün)
            </label>
            {/* Gizemli çubukta sayı, dün gelen ve dolma anı kullanılmaz. */}
            {!doc.bar.mystery && (
              <>
                <Field label="Yoldaş sayısı" hint={`Boş: haritadaki ${followerCount} takipçi`}>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={doc.bar.value ?? ""}
                    placeholder={String(followerCount)}
                    onChange={(e) => replaceDoc({ ...doc, bar: { ...doc.bar, value: e.target.value === "" ? null : Math.max(0, Math.round(Number(e.target.value)) || 0) } })}
                    className={input}
                  />
                </Field>
                <NumberField label="Dün gelen" hint="Çubuk bu kadar dolar" value={doc.bar.gained} min={0} max={1e6} step={1} onChange={(gained) => replaceDoc({ ...doc, bar: { ...doc.bar, gained: Math.round(gained) } })} />
                <NumberField label="Dolma anı (sn)" value={doc.bar.growAt} min={0} max={600} step={0.5} onChange={(growAt) => replaceDoc({ ...doc, bar: { ...doc.bar, growAt } })} />
              </>
            )}
            <Field label="Büyük hedef" hint="Boş: bir sonraki büyüme eşiği. Doluysa çubuk o sayıya giden bir yol olur, aşamalar üstünde işaretli.">
              <input
                type="number"
                inputMode="numeric"
                min={1}
                value={doc.bar.goal ?? ""}
                placeholder="ör. 100"
                onChange={(e) => replaceDoc({ ...doc, bar: { ...doc.bar, goal: e.target.value === "" ? null : Math.max(1, Math.round(Number(e.target.value)) || 1) } })}
                className={input}
              />
            </Field>
            <NumberField label="Görünme anı (sn)" hint="Açılış kancasında ekran sade kalsın" value={doc.bar.showAt} min={0} max={600} step={0.5} onChange={(showAt) => replaceDoc({ ...doc, bar: { ...doc.bar, showAt } })} />
          </>
        )}
      </div>

      {/* Sahneler */}
      <div className="grid gap-2">
        <div className="flex items-center justify-between">
          <p className="font-display text-lg text-buz-50">
            Sahneler <span className="text-sm text-buz-300">({doc.scenes.length} · {formatTime(episodeDuration(doc))})</span>
          </p>
          <div className="flex gap-1.5">
            <button type="button" className={smallButton} onClick={() => setOpen(new Set(doc.scenes.map((s) => s.id)))}>
              Hepsini aç
            </button>
            <button type="button" className={smallButton} onClick={() => setOpen(new Set())}>
              Hepsini kapat
            </button>
          </div>
        </div>
        <ol className="grid gap-2">
          {doc.scenes.map((s, i) => (
            <SceneCard
              key={s.id}
              scene={s}
              index={i}
              count={doc.scenes.length}
              start={starts[i]}
              open={open.has(s.id)}
              active={i === activeScene}
              places={places}
              heroes={heroes}
              busy={busy}
              onToggle={() => toggle(s.id)}
              onChange={(next) => setScene(i, next)}
              onMove={(dir) => moveScene(i, dir)}
              onDuplicate={() => duplicateScene(i)}
              onRemove={() => replaceDoc({ ...doc, scenes: doc.scenes.filter((_, j) => j !== i) })}
              onSeek={() => onSeek(starts[i] + Math.min(0.6, s.duration / 2))}
              onPlay={() => onPlayFrom(starts[i])}
            />
          ))}
        </ol>
        <button
          type="button"
          className={cn(smallButton, "justify-center py-2 text-sm")}
          disabled={doc.scenes.length >= LIMITS.scenes}
          onClick={() => {
            const scene = newScene(`${doc.scenes.length + 1}. sahne`);
            replaceDoc({ ...doc, scenes: [...doc.scenes, scene] });
            setOpen(new Set([...open, scene.id]));
          }}
        >
          <Plus aria-hidden className="size-4" /> Sahne ekle
        </button>
      </div>

      {warnings.length > 0 && (
        <div className="rounded-xl border border-gunozu-400/30 bg-gunozu-400/5 p-3">
          <p className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-gunozu-100">
            <TriangleAlert aria-hidden className="size-4" /> Göz at ({warnings.length})
          </p>
          <ul className="list-disc space-y-0.5 pl-5 text-xs text-buz-200">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
