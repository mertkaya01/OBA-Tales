/**
 * Yönetim panelinin ortak düğme, alan ve etiket biçimleri (AdminPage, FollowerEditor, ClassDrawCard aynı görünür).
 */
import type { ReactNode } from "react";

export const button =
  "inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100";
export const primary = `${button} bg-gunozu-400 text-gece-900 hover:bg-gunozu-300`;
export const secondary = `${button} border border-white/15 text-buz-100 hover:bg-white/10`;
export const danger = `${button} bg-alev-500 text-white hover:bg-alev-400`;
export const field = "rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-sm text-buz-50 placeholder:text-buz-400 focus:border-gunozu-400 focus:outline-none";
export const input = `w-full ${field}`;
export const label = "mb-1 block text-xs font-semibold uppercase tracking-wide text-buz-300";

export function Field({ title, children, hint }: { title: string; children: ReactNode; hint?: string }) {
  return (
    <div>
      <span className={label}>{title}</span>
      {children}
      {hint && <p className="mt-1 text-xs text-buz-400">{hint}</p>}
    </div>
  );
}

/** Kaydetme sonucu: hata kırmızı, başarı yeşil. */
export function Notice({ error, message }: { error?: string | null; message?: string | null }) {
  return (
    <>
      {error && <p className="whitespace-pre-line rounded-lg bg-alev-500/15 px-3 py-2 text-sm text-alev-200">{error}</p>}
      {message && <p className="rounded-lg bg-zumrut-400/10 px-3 py-2 text-sm text-zumrut-200">{message}</p>}
    </>
  );
}
