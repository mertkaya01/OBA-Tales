/**
 * Çekmece — masaüstünde sağdan açılan panel, mobilde alttan açılan sayfa.
 *
 * Harita açıkken kullanılabilsin diye engelleyici (modal) değildir: arkadaki haritaya tıklanabilir,
 * başka bir pine tıklayınca içerik değişir. Açılınca odak çekmeceye taşınır, Esc ile kapanır,
 * kapanınca odak açılmadan önceki öğeye geri döner.
 *
 *   · Telefonda üst kısmından aşağı çekilerek kapanır: hızlı bir fiske ya da yüksekliğin dörtte biri yeter;
 *     yetmezse yerine yaylanır (docs/arayuz-kurallari.md).
 *   · Kapanış açılıştan hızlıdır (160 ms, açılış 220–260 ms); azaltılmış harekette beklemeden kapanır.
 *   · Alt kenar çentiğe ve ev çubuğuna boşluk bırakır.
 */
import { X } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { cn } from "../../lib/cn";

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  /** Başlığın üstündeki küçük etiket. */
  eyebrow?: ReactNode;
}

/** Kapanış süresi (ms): açılıştan kısa. */
const CLOSE_MS = 160;
/** Bu hızdan (px/ms) hızlı aşağı fiske kapatır. */
const FLICK = 0.5;
/** Ya da yüksekliğin bu kadarı aşağı çekilince. */
const DISTANCE = 0.25;

const isDesktop = () => window.matchMedia("(min-width: 768px)").matches;
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function Drawer({ open, onClose, title, children, eyebrow }: DrawerProps) {
  const panelRef = useRef<HTMLElement>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  /** Aşağı çekme (px) ve parmak hâlâ ekranda mı; null: hiç çekilmedi. */
  const [drag, setDrag] = useState<{ y: number; live: boolean } | null>(null);
  const [closing, setClosing] = useState(false);
  const track = useRef<{ id: number; startY: number; lastY: number; lastT: number; v: number } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  /** Kapanış animasyonundan sonra kapatır (azaltılmış harekette hemen). */
  const requestClose = useCallback(() => {
    if (reducedMotion()) {
      onCloseRef.current();
      return;
    }
    setClosing(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      onCloseRef.current();
      // Üst bileşen açık tutarsa çekmece yeniden görünür.
      setClosing(false);
      setDrag(null);
    }, CLOSE_MS);
  }, []);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open, requestClose]);

  // Telefonda üst kısımdan aşağı çekme.
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (closing || isDesktop() || event.button !== 0) return;
    if ((event.target as HTMLElement).closest("button, a")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    track.current = { id: event.pointerId, startY: event.clientY, lastY: event.clientY, lastT: event.timeStamp, v: 0 };
    setDrag({ y: 0, live: true });
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const t = track.current;
    if (!t || t.id !== event.pointerId) return;
    const dt = Math.max(1, event.timeStamp - t.lastT);
    // Hız yumuşatılır: son hareketler ağır basar.
    t.v = t.v * 0.6 + ((event.clientY - t.lastY) / dt) * 0.4;
    t.lastY = event.clientY;
    t.lastT = event.timeStamp;
    const dy = event.clientY - t.startY;
    // Yukarı çekince yerinden pek kıpırdamaz (direnç).
    setDrag({ y: dy >= 0 ? dy : dy / 6, live: true });
  };
  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const t = track.current;
    if (!t || t.id !== event.pointerId) return;
    track.current = null;
    const height = panelRef.current?.offsetHeight ?? 1;
    const dy = event.clientY - t.startY;
    if (event.type !== "pointercancel" && dy > 8 && (t.v > FLICK || dy > height * DISTANCE)) requestClose();
    // Yetmediyse yerine yaylanır.
    else setDrag({ y: 0, live: false });
  };

  if (!open) return null;

  const dragging = drag?.live ?? false;
  // Kapanırken telefonda aşağı, masaüstünde sağa kayar; sürüklerken parmağı izler.
  const style = closing
    ? { transform: isDesktop() ? "translateX(100%)" : "translateY(100%)", transition: `transform ${CLOSE_MS}ms ease-out` }
    : drag !== null
      ? { transform: `translateY(${Math.round(drag.y)}px)`, transition: dragging ? "none" : "transform 200ms ease-out" }
      : undefined;

  return (
    <aside
      ref={panelRef}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      tabIndex={-1}
      style={style}
      className="fixed inset-x-0 bottom-0 z-30 flex max-h-[80dvh] flex-col rounded-t-2xl border-t border-white/10 bg-gece-900/95 shadow-[0_-12px_40px_rgb(0_0_0/0.45)] outline-none backdrop-blur-md motion-safe:animate-sheet-in md:inset-x-auto md:bottom-0 md:right-0 md:top-14 md:max-h-none md:w-[400px] md:rounded-none md:border-t-0 md:border-l md:motion-safe:animate-drawer-in"
    >
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        className={cn("relative border-b border-white/10 px-4 pb-2 pt-3 max-md:touch-none max-md:select-none md:pb-3", dragging && "cursor-grabbing")}
      >
        {/* Tutamak: telefonda aşağı çekilebildiğini gösterir. */}
        <div aria-hidden className="mx-auto mb-2 h-1 w-10 rounded-full bg-white/25 md:hidden" />
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 pt-0.5">
            {eyebrow && <div className="text-xs uppercase tracking-widest text-buz-300">{eyebrow}</div>}
            <h2 id={titleId} className="truncate text-xl text-gunozu-300">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={requestClose}
            className="-mr-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-xl text-buz-200 transition-colors hover:bg-white/10 hover:text-buz-50 focus-visible:outline-2 focus-visible:outline-gunozu-300"
            aria-label="Çekmeceyi kapat"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] md:pb-4">{children}</div>
    </aside>
  );
}
