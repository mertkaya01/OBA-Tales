/**
 * SINIF KURASI KARTI — yönetim panelinde sınıfların payı ve obanın dengesi.
 *
 *   · Paylar (0–5): yeni gelen, payına göre en geride kalan sınıfa düşer (lib/rules.ts → drawClass). Payı 0 olan sınıfa
 *     kimse düşmez. Paylar değişirken hedefler ve sıradaki gelenin düşebileceği sınıflar anında hesaplanır.
 *   · Dengele: oba paylardan saptıysa en az kişiyi yer değiştirerek paylara oturtur (scripts/lib/followerEdit.ts →
 *     planRebalance). Önce kimin hangi sınıfa geçeceği gösterilir, ikinci tıklamayla uygulanır.
 * Uç noktalar: GET/POST /__yonetim/kura (scripts/yonetimPlugin.ts).
 */
import { Check, Minus, Plus, Scale, Shuffle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { CLASS_LIST, CLASS_SHARE_MAX, CLASSES, DEFAULT_CLASS_DRAW } from "../content/classes";
import { cn } from "../lib/cn";
import { classTargets, drawCandidates, openClasses } from "../lib/rules";
import { formatNumber } from "../lib/text";
import { CLASS_IDS, type ClassDrawSettings, type ClassId } from "../types";
import { api } from "./adminApi";
import { Notice, primary, secondary } from "./ui";

interface Move {
  id: string;
  handle: string;
  displayName: string;
  from: ClassId;
  to: ClassId;
}
interface DrawState {
  settings: ClassDrawSettings;
  total: number;
  counts: Record<ClassId, number>;
  targets: Record<ClassId, number>;
  next: ClassId[];
  moves: Move[];
}

const sameWeights = (a: ClassDrawSettings["weights"], b: ClassDrawSettings["weights"]) => CLASS_IDS.every((id) => a[id] === b[id]);
const names = (ids: readonly ClassId[]) => ids.map((id) => CLASSES[id].name).join(" ya da ");

export function ClassDrawCard({ onChanged }: { onChanged?: () => void }) {
  const [state, setState] = useState<DrawState | null>(null);
  const [weights, setWeights] = useState<ClassDrawSettings["weights"] | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = (s: DrawState) => {
    setState(s);
    setWeights({ ...s.settings.weights });
    setConfirming(false);
  };
  useEffect(() => {
    api<DrawState>("/kura")
      .then(load)
      .catch((e: Error) => setError(e.message));
  }, []);

  // Formdaki paylarla hedefler ve sıradaki gelen (kaydetmeden önce görülsün).
  const preview = useMemo(() => {
    if (!state || !weights) return null;
    const settings = { weights };
    return { targets: classTargets(state.total, settings, state.counts), next: drawCandidates(state.counts, settings), open: openClasses(settings) };
  }, [state, weights]);

  if (!state || !weights || !preview) return <p className="text-sm text-buz-300">{error ?? "Yükleniyor…"}</p>;

  const dirty = !sameWeights(weights, state.settings.weights);
  const allClosed = CLASS_IDS.every((id) => weights[id] === 0);
  const shareTotal = preview.open.reduce((sum, id) => sum + weights[id], 0);

  const run = async (fn: () => Promise<string>) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      setMessage(await fn());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    run(async () => {
      const r = await api<{ message: string; state: DrawState }>("/kura", { islem: "kaydet", weights });
      load(r.state);
      return `${r.message} Yayına almak için en alttaki komutlar.`;
    });
  const rebalance = () =>
    run(async () => {
      const r = await api<{ message: string; state: DrawState }>("/kura", { islem: "dengele" });
      load(r.state);
      onChanged?.();
      return `${r.message} Yayına almak için en alttaki komutlar.`;
    });
  const step = (id: ClassId, by: number) => setWeights({ ...weights, [id]: Math.min(CLASS_SHARE_MAX, Math.max(0, weights[id] + by)) });

  return (
    <div className="space-y-4">
      <p className="text-sm text-buz-300">
        Yeni gelen yoldaş, payına göre en geride kalan sınıfa düşer; birden çok sınıf eşitse adı karar verir. Eşit paylarda bu, takipçisi en az olan
        sınıftır. Payı 0 olan sınıfa kimse düşmez. Paylar yalnızca bundan sonra gelenleri etkiler; obadakiler için aşağıdaki "Dengele".
      </p>

      <ul className="grid gap-3 sm:grid-cols-3">
        {CLASS_LIST.map((cls) => {
          const count = state.counts[cls.id];
          const target = preview.targets[cls.id];
          const closed = weights[cls.id] === 0;
          const max = Math.max(1, ...CLASS_IDS.map((id) => Math.max(state.counts[id], preview.targets[id])));
          return (
            <li key={cls.id} className={cn("rounded-xl border p-3", closed ? "border-white/10 bg-black/20" : "border-white/15 bg-black/30")}>
              <p className="flex items-baseline justify-between gap-2">
                <span className="font-display text-lg text-buz-50">{cls.name}</span>
                <span className="text-xs text-buz-300">{cls.archetypeLabel}</span>
              </p>
              <div className="mt-2 flex items-center gap-2">
                <button type="button" className={cn(secondary, "size-10 justify-center px-0")} aria-label={`${cls.name} payını azalt`} disabled={busy || weights[cls.id] === 0} onClick={() => step(cls.id, -1)}>
                  <Minus aria-hidden className="size-4" />
                </button>
                <span className="w-16 text-center font-display text-2xl tabular-nums text-buz-50" aria-live="polite" aria-label={`${cls.name} payı ${weights[cls.id]}`}>
                  {weights[cls.id]}
                </span>
                <button
                  type="button"
                  className={cn(secondary, "size-10 justify-center px-0")}
                  aria-label={`${cls.name} payını artır`}
                  disabled={busy || weights[cls.id] === CLASS_SHARE_MAX}
                  onClick={() => step(cls.id, 1)}
                >
                  <Plus aria-hidden className="size-4" />
                </button>
                <span className="ml-auto text-right text-xs text-buz-300">
                  {closed ? "kapalı" : `oba payı %${Math.round((weights[cls.id] / Math.max(1, shareTotal)) * 100)}`}
                </span>
              </div>
              {/* Çubuk: obadaki sayı; ince çizgi: paylara göre hedef. */}
              <div className="relative mt-3 h-2 rounded-full bg-white/10" aria-hidden>
                <div className={cn("h-full rounded-full", count > target ? "bg-alev-400" : "bg-gunozu-400")} style={{ width: `${(count / max) * 100}%` }} />
                <div className="absolute -top-1 h-4 w-0.5 rounded bg-buz-50" style={{ left: `calc(${(target / max) * 100}% - 1px)` }} />
              </div>
              <p className="mt-1.5 text-xs tabular-nums text-buz-200">
                Obada {formatNumber(count)} · paylara göre {formatNumber(target)}
              </p>
            </li>
          );
        })}
      </ul>

      <p className="text-sm text-buz-200">
        {allClosed ? (
          <span className="text-alev-200">En az bir sınıfın payı 0'dan büyük olmalı.</span>
        ) : (
          <>
            Sıradaki gelen: <b className="text-buz-50">{names(preview.next)}</b>
            {preview.next.length > 1 && " (adına göre)"}
          </>
        )}
      </p>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={primary} disabled={busy || !dirty || allClosed} onClick={() => void save()}>
          <Check aria-hidden className="size-4" />
          Payları kaydet
        </button>
        <button type="button" className={secondary} disabled={busy || sameWeights(weights, DEFAULT_CLASS_DRAW.weights)} onClick={() => setWeights({ ...DEFAULT_CLASS_DRAW.weights })}>
          <Scale aria-hidden className="size-4" />
          Eşit paylar
        </button>
        {dirty && (
          <button type="button" className={secondary} disabled={busy} onClick={() => setWeights({ ...state.settings.weights })}>
            Vazgeç
          </button>
        )}
      </div>

      <div className="rounded-xl border border-white/10 bg-black/20 p-3">
        <h3 className="flex items-center gap-2 font-display text-lg text-buz-50">
          <Shuffle aria-hidden className="size-4 text-gunozu-300" />
          Dengele
        </h3>
        {dirty ? (
          <p className="mt-1 text-sm text-buz-300">Önce payları kaydet; dengeleme kayıtlı paylara göre yapılır.</p>
        ) : state.moves.length === 0 ? (
          <p className="mt-1 text-sm text-buz-300">Oba paylara uygun, kimsenin yer değiştirmesi gerekmiyor.</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-buz-300">
              Oba paylardan sapmış. En az değişiklikle dengelemek için {state.moves.length} yoldaş sınıf değiştirir. Fazlası olan sınıflardan en son
              katılanlar geçer, eskiler sınıfını korur; kişiye özel yoldaşlar yerinde kalır. Otomatik unvanlar yeni sınıfa göre güncellenir.
            </p>
            <ul className="mt-2 grid gap-1 text-sm text-buz-100">
              {state.moves.map((m) => (
                <li key={m.id}>
                  <b className="text-buz-50">{m.displayName}</b> <span className="text-buz-300">@{m.handle}</span>: {CLASSES[m.from].name} → {CLASSES[m.to].name}
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">
              {confirming ? (
                <>
                  <button type="button" className={primary} disabled={busy} onClick={() => void rebalance()}>
                    <Check aria-hidden className="size-4" />
                    Evet, {state.moves.length} yoldaşı dağıt
                  </button>
                  <button type="button" className={secondary} disabled={busy} onClick={() => setConfirming(false)}>
                    Vazgeç
                  </button>
                </>
              ) : (
                <button type="button" className={secondary} disabled={busy} onClick={() => setConfirming(true)}>
                  <Shuffle aria-hidden className="size-4" />
                  Dengele…
                </button>
              )}
            </div>
          </>
        )}
      </div>

      <Notice error={error} message={message} />
    </div>
  );
}
