/**
 * Adalar saati (sağ alt): gün evresi, saat, sezonun kaçıncı günü ve hava.
 * Tıklanınca günün anları açılır: dünya o saate atlar ve oradan gerçek hızda yaşar (Sabah işi, Av vakti, Ateş başı);
 * "Hızlı zaman" bir günü iki dakikada geçirir; "Canlıya dön" gerçek İstanbul saatine döner. Canlı değilken saatte
 * "canlı değil" yazar (telefonda yer kalmadığı için yazı yerine köşede altın bir nokta ve altın kenar).
 * Telefonda kısa: yalnızca simge ve saat (gün evresi, sezon günü ve hava geniş ekranda).
 */
import { Axe, CloudSnow, FastForward, Flame, Moon, Radio, Snowflake, Sun, Sunrise, Sunset, Target } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "../../lib/cn";
import { useAppStore } from "../../state/useAppStore";
import { readWorldHour, useWorldTime } from "../../state/useWorldTime";
import type { Weather } from "../../types";
import { DAY_PHASES, dayPhase, formatHour, isLiveTime, seasonDay, type DayPhaseId } from "../../world3d/living/sky";

const PHASE_ICON: Record<DayPhaseId, typeof Sun> = {
  safak: Sunrise,
  sabah: Sun,
  ogle: Sun,
  ikindi: Sun,
  aksam: Sunset,
  gece: Moon,
};

const WEATHER_LABEL: Record<Weather, string | null> = { acik: null, kar: "Kar", tipi: "Tipi" };

export type DayMomentId = "sabah" | "av" | "ates";

/**
 * Günün anları: atlanan saat ve o saatte görülenler. Av vakti borudan yarım dakika önce açılır (avcılar toplanırken;
 * yoldasLife.ts → HUNT_FROM).
 */
const DAY_MOMENTS: readonly { id: DayMomentId; label: string; hour: number; shown: string; line: string; icon: typeof Sun }[] = [
  { id: "sabah", label: "Sabah işi", hour: 9.5, shown: "09:30", line: "odun, su, kazan başı", icon: Axe },
  { id: "av", label: "Av vakti", hour: 15 + 29.5 / 60, shown: "15:30", line: "av borusu, avcılar çayırda", icon: Target },
  { id: "ates", label: "Ateş başı", hour: 21, shown: "21:00", line: "sohbet, kopuz, gülüşmeler", icon: Flame },
];

interface WorldClockProps {
  /** Sezonun ilk bölümünün yayın tarihi (gün sayacı için). */
  seasonStart: string | null;
  weather: Weather;
  /** Günün anı seçilince (kamera o anın yerine uçar). */
  onMoment?: (id: DayMomentId) => void;
}

export function WorldClock({ seasonStart, weather, onMoment }: WorldClockProps) {
  const lapse = useWorldTime((s) => s.settings.lapse !== null);
  const live = useWorldTime((s) => isLiveTime(s.settings));
  const toggleLapse = useWorldTime((s) => s.toggleTimeLapse);
  const jumpTo = useWorldTime((s) => s.jumpTo);
  const goLive = useWorldTime((s) => s.goLive);
  const drawerOpen = useAppStore((s) => s.selectedId !== null);
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), lapse ? 250 : 15_000);
    return () => window.clearInterval(timer);
  }, [lapse]);
  // Ayar değişince saat hemen yenilensin (atlayınca 15 saniye beklemesin).
  useEffect(() => useWorldTime.subscribe(() => setNow(Date.now())), []);

  // Menü: Esc ya da dışarı tıklamak kapatır.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onDown = (event: PointerEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  const hour = readWorldHour(now);
  const phase = dayPhase(hour);
  const Icon = PHASE_ICON[phase];
  const day = seasonDay(seasonStart, now);
  const weatherLabel = WEATHER_LABEL[weather];
  const WeatherIcon = weather === "tipi" ? CloudSnow : Snowflake;
  const item =
    "flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm text-buz-100 transition-colors hover:bg-white/10 disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent";

  return (
    <div ref={boxRef} className={cn("absolute bottom-4 right-3 md:right-16", open ? "z-20" : "z-10", drawerOpen && "md:right-[464px]")}>
      {open && (
        <div
          id={menuId}
          role="group"
          aria-label="Günün anları"
          className="absolute bottom-full right-0 mb-2 w-64 rounded-xl border border-white/15 bg-gece-900/95 p-1.5 shadow-xl backdrop-blur motion-safe:animate-pop"
        >
          <p className="px-2.5 pb-1 pt-1.5 text-xs text-buz-300">Günün anları: dünya o saate atlar, oradan yaşar.</p>
          {DAY_MOMENTS.map((m) => (
            <button
              key={m.id}
              type="button"
              className={item}
              onClick={() => {
                jumpTo(m.hour);
                onMoment?.(m.id);
                setOpen(false);
              }}
            >
              <m.icon aria-hidden className="size-4 shrink-0 text-gunozu-400" />
              <span className="grid min-w-0 leading-tight">
                <span>
                  {m.label} <span className="tabular-nums text-buz-300">· {m.shown}</span>
                </span>
                <span className="truncate text-xs text-buz-300">{m.line}</span>
              </span>
            </button>
          ))}
          <div aria-hidden className="mx-2 my-1 border-t border-white/10" />
          <button type="button" className={item} aria-pressed={lapse} onClick={toggleLapse}>
            <FastForward aria-hidden className={cn("size-4 shrink-0", lapse ? "text-gunozu-400" : "text-buz-300")} />
            <span className="grid leading-tight">
              <span>{lapse ? "Hızlı zamanı kapat" : "Hızlı zaman"}</span>
              <span className="text-xs text-buz-300">bir gün iki dakikada geçer</span>
            </span>
          </button>
          <button
            type="button"
            className={item}
            disabled={live}
            onClick={() => {
              goLive();
              setOpen(false);
            }}
          >
            <Radio aria-hidden className={cn("size-4 shrink-0", live ? "text-buz-300" : "text-zumrut-300")} />
            <span className="grid leading-tight">
              <span>{live ? "Canlı izliyorsun" : "Canlıya dön"}</span>
              <span className="text-xs text-buz-300">gerçek İstanbul saati</span>
            </span>
          </button>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        title="Günün anları ve hızlı zaman"
        aria-label={`Adalar saati: ${DAY_PHASES[phase]} ${formatHour(hour)}${live ? "" : ", canlı değil"}. Günün anlarını aç`}
        className={cn(
          "relative flex items-center gap-2 rounded-xl border border-white/15 bg-gece-900/90 px-3 py-1.5 text-left shadow-lg backdrop-blur transition-colors hover:bg-gece-800/95 max-md:h-11 max-md:gap-1.5 max-md:px-2.5",
          !live && "border-gunozu-400/70",
        )}
      >
        {/* Telefonda yazı yerine köşede nokta: saat genişlemez, alt ortadaki hızlı görünümlerin üstüne binmez. */}
        {!live && <span aria-hidden className="absolute -right-1 -top-1 size-2.5 rounded-full bg-gunozu-400 ring-2 ring-gece-900 md:hidden" />}
        <Icon aria-hidden className={cn("size-5 shrink-0", phase === "gece" ? "text-buz-200" : "text-gunozu-400")} />
        <span className="grid leading-tight">
          <span className="font-display text-sm text-buz-50">
            <span className="max-md:hidden">{DAY_PHASES[phase]} </span>
            <span className="tabular-nums text-buz-200 max-md:text-buz-50">{formatHour(hour)}</span>
          </span>
          <span className="flex items-center gap-1 text-[11px] text-buz-200 max-md:hidden">
            {day !== null && <span>Gün {day}</span>}
            {weatherLabel && (
              <>
                {day !== null && <span aria-hidden>·</span>}
                <WeatherIcon aria-hidden className="size-3" />
                {weatherLabel}
              </>
            )}
          </span>
        </span>
        {!live && (
          <span className="inline-flex items-center gap-1 rounded-md border border-gunozu-400/40 bg-gunozu-400/10 px-1.5 py-0.5 text-[11px] font-semibold text-gunozu-200 max-md:hidden">
            {lapse && <FastForward aria-hidden className="size-3" />}
            {lapse ? "hızlı" : "canlı değil"}
          </span>
        )}
      </button>
    </div>
  );
}
