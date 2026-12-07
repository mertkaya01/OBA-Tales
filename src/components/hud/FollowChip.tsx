/**
 * Takip çipi (3D dünyanın alt ortası): kamera bir karakteri takip ederken adı, o an ne yaptığı ve "Bırak" düğmesi.
 * Haritayı sürüklemek de takibi bitirir (CameraRig.tsx → takip modu).
 */
import { LocateFixed } from "lucide-react";
import { cn } from "../../lib/cn";
import { useAppStore } from "../../state/useAppStore";
import { useLiveStatus } from "../../state/useLiveStatus";

export function FollowChip({ name, className }: { name: string; className?: string }) {
  const followId = useAppStore((s) => s.followId);
  const follow = useAppStore((s) => s.follow);
  const now = useLiveStatus((s) => (s.id === followId ? s.now : null));
  return (
    <div
      role="status"
      className={cn(
        "flex w-max max-w-[calc(100vw-1.5rem)] items-center gap-2.5 rounded-full border border-zumrut-400/40 bg-gece-900/90 py-1 pl-3.5 pr-1 shadow-lg backdrop-blur",
        className,
      )}
    >
      <LocateFixed aria-hidden className="size-4 shrink-0 text-zumrut-300" />
      <p className="min-w-0 truncate text-sm text-buz-50">
        <span className="font-display">{name}</span>
        {now && <span className="text-buz-200"> · {now}</span>}
      </p>
      <button
        type="button"
        onClick={() => follow(null)}
        className="h-11 shrink-0 rounded-full border border-white/15 px-3.5 text-xs text-buz-100 transition-colors hover:bg-white/10 md:h-9"
      >
        Takibi bırak
      </button>
    </div>
  );
}
