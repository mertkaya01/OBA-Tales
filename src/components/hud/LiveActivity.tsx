/**
 * "Şu an obada" şeridi (haritanın orta üstü, sınıf sayaçlarının altında): 3D dünyada o an olan en ilginç işler.
 * Dokununca kamera o karaktere uçar ve çekmecesi açılır. Telefonda ilk ikisi görünür.
 */
import { Crosshair, Flame, Hammer, Moon } from "lucide-react";
import { cn } from "../../lib/cn";
import { useAppStore } from "../../state/useAppStore";
import { useLiveActivity, type LiveItem } from "../../state/useLiveActivity";

const ICON: Readonly<Record<LiveItem["tone"], typeof Crosshair>> = { av: Crosshair, is: Hammer, ates: Flame, uyku: Moon };
const TONE: Readonly<Record<LiveItem["tone"], string>> = {
  av: "border-alev-400/50 text-alev-100",
  is: "border-white/15 text-buz-100",
  ates: "border-gunozu-400/50 text-gunozu-100",
  uyku: "border-buz-400/30 text-buz-200",
};

export function LiveActivity({ className }: { className?: string }) {
  const items = useLiveActivity((s) => s.items);
  if (items.length === 0) return null;
  return (
    <div className={cn("flex max-w-[92vw] flex-wrap items-center justify-center gap-1.5", className)} aria-label="Şu an obada">
      <span className="flex items-center gap-1.5 rounded-full bg-gece-900/90 px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-buz-300 shadow-lg backdrop-blur">
        <span className="relative flex size-2">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-zumrut-400 opacity-70" />
          <span className="relative inline-flex size-2 rounded-full bg-zumrut-400" />
        </span>
        Şu an
      </span>
      {items.map((item, i) => {
        const Icon = ICON[item.tone];
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => useAppStore.getState().focusCharacter(item.id)}
            className={cn(
              "items-center gap-1.5 rounded-full border bg-gece-900/90 px-2.5 py-1 text-xs shadow-lg backdrop-blur transition hover:bg-white/10",
              TONE[item.tone],
              i >= 2 ? "hidden sm:flex" : "flex",
            )}
            title="Oraya git"
          >
            <Icon aria-hidden className="size-3.5" />
            {item.text}
          </button>
        );
      })}
    </div>
  );
}
