/**
 * Nadirlik çerçevesi — portrenin etrafındaki kenar, aura ve yıldız-ayaz izi.
 *
 *   Sıradan  gri yün kenar
 *   Nadir    gök mavisi kenar
 *   Destansı mor-altın gradyan kenar + nabız gibi atan aura
 *   Efsanevi altın sarısı gradyan kenar + aura + kenarında dolaşan ışık + parıldayan yıldızlar
 *   Ulu      kızıl-altın, Göksel turkuaz yıldız ışığı: efsanevi gibi, kendi renklerinde
 * Alev ya da ışık aurası olan karakterlerde auranın rengi elemente göre değişir. Hareket azaltılınca animasyonlar durur.
 */
import type { ReactNode } from "react";
import { RARITY_INFO } from "../../content/rarities";
import { cn } from "../../lib/cn";
import type { ElementAura, Rarity } from "../../types";

const FRAME_CLASS: Record<Rarity, string> = {
  siradan: "frame-siradan",
  nadir: "frame-nadir",
  destansi: "frame-destansi",
  efsanevi: "frame-efsanevi",
  ulu: "frame-ulu",
  goksel: "frame-goksel",
};

const AURA_CLASS = {
  alev: "bg-alev-400/50",
  isik: "bg-buz-100/45",
  destansi: "bg-destansi/40",
  efsanevi: "bg-efsanevi/45",
  ulu: "bg-ulu/50",
  goksel: "bg-goksel/55",
} as const;

/** Kenarında ışık dolaşan çerçeveler (index.css → animate-parilti). */
const SHIMMER: Partial<Record<Rarity, true>> = { efsanevi: true, ulu: true, goksel: true };

/** Parıldayan piksel yıldızların rengi: nadirliğin açık tonu ve ışıması. */
const SPARKLE_CLASS: Partial<Record<Rarity, string>> = {
  efsanevi: "bg-[#fff3b8] shadow-[0_0_6px_var(--color-efsanevi)]",
  ulu: "bg-[#ffd0a8] shadow-[0_0_6px_var(--color-ulu)]",
  goksel: "bg-[#dcfffb] shadow-[0_0_6px_var(--color-goksel)]",
};

const SPARKLES = [
  { position: "-right-1 -top-1", delay: "0s" },
  { position: "-left-1 bottom-2", delay: "0.6s" },
  { position: "right-2 -bottom-1", delay: "1.2s" },
];

interface RarityFrameProps {
  rarity: Rarity;
  elementAura?: ElementAura;
  children: ReactNode;
  className?: string;
}

export function RarityFrame({ rarity, elementAura = null, children, className }: RarityFrameProps) {
  const info = RARITY_INFO[rarity];
  const aura = elementAura ?? (info.hasAura ? (rarity as "destansi" | "efsanevi" | "ulu" | "goksel") : null);

  return (
    <span className={cn("relative isolate inline-flex shrink-0 items-center justify-center rounded-xl border-2", FRAME_CLASS[rarity], SHIMMER[rarity] && "motion-safe:animate-parilti", className)}>
      {aura && <span aria-hidden className={cn("absolute -inset-1.5 -z-10 rounded-2xl blur-md motion-safe:animate-aura", AURA_CLASS[aura])} />}
      {info.hasTrail &&
        SPARKLES.map((s) => (
          <span
            key={s.position}
            aria-hidden
            className={cn("absolute size-1.5 motion-safe:animate-ayaz", SPARKLE_CLASS[rarity] ?? "bg-gunozu-200 shadow-[0_0_6px_var(--color-gunozu-300)]", s.position)}
            style={{ animationDelay: s.delay }}
          />
        ))}
      {children}
    </span>
  );
}
