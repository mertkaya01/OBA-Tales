/**
 * YÖNETİM · GÜNÜN İZİ (yalnızca `npm run dev` → /yonetim).
 *
 * O günün videosunda olan şey, olduğu yerde haritaya yazılır ("3. gün · Kapı ilk kez açıldı"). Sahibi verilirse
 * plakette "@…" yazar ve olay onun kartındaki "Hikâyesi" bölümüne girer.
 * Uç noktalar: scripts/yonetimPlugin.ts (/tarihce) · kurallar: scripts/lib/chronicle.ts
 */
import { Flag, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "./adminApi";
import { input, label, Notice, primary } from "./ui";

interface Person {
  id: string;
  handle: string;
  displayName: string;
}
interface MarkRow {
  index: number;
  day: number;
  place: string;
  placeLabel: string;
  text: string;
  by: Person | null;
}
interface ChronicleState {
  day: number;
  places: { id: string; label: string }[];
  marks: MarkRow[];
}

export function ChronicleCard() {
  const [state, setState] = useState<ChronicleState | null>(null);
  const [day, setDay] = useState("");
  const [place, setPlace] = useState("");
  const [text, setText] = useState("");
  const [owner, setOwner] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(() => {
    api<ChronicleState>("/tarihce")
      .then(setState)
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const act = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await api<ChronicleState & { message: string }>("/tarihce", body);
      setState(result);
      setMessage(`✔ ${result.message}`);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (!state) return <Notice error={error} message={error ? null : "Yükleniyor…"} />;
  const today = state.day;

  return (
    <div className="space-y-6">
      <section aria-labelledby="iz-baslik" className="space-y-3">
        <h3 id="iz-baslik" className="flex items-center gap-2 font-display text-base text-buz-50">
          <Flag aria-hidden className="size-4 text-gunozu-300" />
          Günün izi
        </h3>
        <p className="text-sm text-buz-300">
          Bugünün videosunda ne olduysa, olduğu yere yaz. Haritada yerin adının üstünde bir plaket olarak kalır; böylece harita dizinin günlüğüne döner. Sahibi varsa (ör. en iyi yorumu yazan)
          onun kartına da girer. Her yerde en yeni iz görünür.
        </p>
        <form
          className="grid gap-3 sm:grid-cols-[6rem_1fr]"
          onSubmit={(e) => {
            e.preventDefault();
            void act({ islem: "iz-ekle", day: day || today, place, text, handle: owner }).then((ok) => {
              if (ok) {
                setText("");
                setOwner("");
              }
            });
          }}
        >
          <label className="block">
            <span className={label}>Gün</span>
            <input type="number" min={1} inputMode="numeric" value={day} placeholder={String(today)} onChange={(e) => setDay(e.target.value)} className={input} />
          </label>
          <label className="block">
            <span className={label}>Yer</span>
            <select value={place} onChange={(e) => setPlace(e.target.value)} className={input} required>
              <option value="">Bir yer seç…</option>
              {state.places.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block sm:col-span-2">
            <span className={label}>Ne oldu (3–60 harf)</span>
            <input value={text} maxLength={60} onChange={(e) => setText(e.target.value)} placeholder="Kapı ilk kez açıldı" className={input} required />
          </label>
          <label className="block sm:col-span-2">
            <span className={label}>Sahibi (isteğe bağlı)</span>
            <input value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="@kullanici_adi" autoComplete="off" spellCheck={false} className={input} />
          </label>
          <div className="sm:col-span-2">
            <button type="submit" disabled={busy || !place || text.trim().length < 3} className={primary}>
              <Flag aria-hidden className="size-4" />
              Haritaya düş
            </button>
          </div>
        </form>

        {state.marks.length > 0 ? (
          <ul className="divide-y divide-white/10 rounded-xl border border-white/10">
            {state.marks.map((m) => (
              <li key={`${m.day}:${m.place}`} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="w-14 shrink-0 font-display tabular-nums text-gunozu-300">{m.day}. gün</span>
                <span className="min-w-0 flex-1">
                  <span className="text-buz-50">{m.text}</span>
                  <span className="block truncate text-xs text-buz-400">
                    {m.placeLabel}
                    {m.by && ` · @${m.by.handle}`}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void act({ islem: "iz-sil", index: m.index })}
                  className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-buz-300 transition hover:bg-white/10 hover:text-alev-300 active:scale-[0.97]"
                  aria-label={`${m.day}. gün izini sil: ${m.text}`}
                >
                  <Trash2 aria-hidden className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-buz-400">Henüz iz yok.</p>
        )}
      </section>

      <Notice error={error} message={message} />
    </div>
  );
}
