/**
 * Sayfa iskeleti: üst menü + sayfa içeriği + alt bilgi.
 * Rota `handle: { fullBleed: true }` taşıyorsa (harita) içerik ekranı kaplar ve alt bilgi gizlenir.
 */
import { Outlet, ScrollRestoration, useMatches } from "react-router";
import { cn } from "../../lib/cn";
import { Footer } from "./Footer";
import { Header } from "./Header";

const SCROLL_STORE = "react-router-scroll-positions";

/**
 * Adres yazılarak ya da bir bağlantıdan yeni açılan sayfa en üstten başlar: o sayfanın bu sekmede kalmış eski
 * kaydırma yeri unutulur. Yenileme ve geri/ileri eski yere döner. Yönlendirici kayıtları okumadan önce çalışır.
 */
function forgetScrollOnFreshLoad() {
  try {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const raw = sessionStorage.getItem(SCROLL_STORE);
    if (nav?.type !== "navigate" || !raw) return;
    const saved = JSON.parse(raw) as Record<string, number>;
    delete saved[window.location.pathname];
    sessionStorage.setItem(SCROLL_STORE, JSON.stringify(saved));
  } catch {
    // Kayıt okunamazsa (gizli sekme) yönlendiricinin olağan davranışı kalır.
  }
}
forgetScrollOnFreshLoad();

function isFullBleed(handle: unknown): boolean {
  return typeof handle === "object" && handle !== null && "fullBleed" in handle && handle.fullBleed === true;
}

export function AppLayout() {
  const fullBleed = useMatches().some((match) => isFullBleed(match.handle));

  return (
    <div className={cn("flex flex-col", fullBleed ? "h-dvh overflow-hidden" : "min-h-dvh")}>
      <a
        href="#icerik"
        className="sr-only z-50 rounded-lg bg-gunozu-400 px-4 py-2 font-display text-gece-950 focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        İçeriğe geç
      </a>
      <Header />
      <main
        id="icerik"
        className={cn("flex-1", fullBleed ? "relative flex min-h-0 flex-col" : "mx-auto w-full max-w-6xl px-4 py-8 sm:py-10")}
      >
        <Outlet />
      </main>
      {!fullBleed && <Footer />}
      {/* Sayfa ilk açılışta her zaman "default" anahtarını taşır: anahtar yol olmazsa önceki sayfanın kaydırma yeri
          yeni açılan sayfaya taşınır (Obaya Katıl'ın ortasında kalan kişi kadroyu ortasından açar). */}
      <ScrollRestoration getKey={(location) => (location.key === "default" ? location.pathname : location.key)} />
    </div>
  );
}
