/**
 * Sınıf rehberi: Kalkaneri, Okyeli, Ocakcan. Sınıf platformdan gelmez, kurayla: obaya katılan yoldaş payına göre en geride
 * kalan sınıfa düşer (lib/rules.ts → drawClass; paylar panelden). Bir platformdan on kişi gelse de on Okyeli olmaz.
 *
 *   · Üstte üç platformun takip bağlantısı (hangisinden takip edildiği sınıfı değiştirmez).
 *   · Her sütunda örnek bir başlangıç karakteri, obada o sınıftan kaç yoldaş olduğu, görünüşü ve yetenekleri. Kura bütün
 *     açık sınıflar arasında eşit değilse sıradakinin düşebileceği sınıflarda "Kura burayı bekliyor" yazar; paylar eşit
 *     değilse sınıfın oba payı, payı 0 olan sınıfta "Şimdilik kapalı" görünür.
 */
import { ExternalLink } from "lucide-react";
import { useMemo } from "react";
import { CLASS_LIST, DEFAULT_CLASS_DRAW, PLATFORM_LABELS } from "../../content/classes";
import { LANDMARKS } from "../../content/sites";
import { classCounts, createStarterCharacter, drawCandidates, openClasses } from "../../lib/rules";
import { formatNumber } from "../../lib/text";
import { PLATFORMS, type Character, type ClassDrawSettings, type ClassId, type Platform, type SocialLinks } from "../../types";
import { CharacterPortrait } from "../character/CharacterPortrait";
import { PlatformIcon } from "../character/PlatformIcon";

const SAMPLE_HANDLES: Readonly<Record<ClassId, string>> = { kalkaneri: "ornek_kalkan", okyeli: "ornek_yay", ocakcan: "ornek_ocak" };

/** Türkçe ek uyumu: Instagram'da / TikTok'ta / YouTube'da. */
const AT: Readonly<Record<Platform, string>> = { instagram: "'da", tiktok: "'ta", youtube: "'da" };

/** "Kalkan Duvarı: kalkanlar yan yana dizilir…" → ad ve açıklama. */
function splitAbility(text: string): [string, string] {
  const i = text.indexOf(":");
  return i < 0 ? [text, ""] : [text.slice(0, i), text.slice(i + 1).trim()];
}

function sampleOf(cls: ClassId): Character {
  return createStarterCharacter({
    handle: SAMPLE_HANDLES[cls],
    platform: "instagram",
    region: "kutada",
    coordinates: { x: LANDMARKS.kutKapisi.x, y: LANDMARKS.kutKapisi.y + 50 },
    classId: cls,
    now: new Date("2026-01-01T00:00:00Z"),
  });
}

const chip = "rounded-full border px-2 py-0.5 text-xs";

export function ClassGuide({ socialLinks, characters, classDraw = DEFAULT_CLASS_DRAW }: { socialLinks: SocialLinks; characters: readonly Character[]; classDraw?: ClassDrawSettings }) {
  const samples = useMemo(() => Object.fromEntries(CLASS_LIST.map((cls) => [cls.id, sampleOf(cls.id)])) as Record<ClassId, Character>, []);
  const counts = useMemo(() => classCounts(characters), [characters]);
  const open = openClasses(classDraw);
  const next = drawCandidates(counts, classDraw);
  // Bütün açık sınıflar eşit sıradaysa "bekliyor" demenin anlamı yok.
  const waitingShown = next.length < open.length;
  const shareTotal = open.reduce((sum, id) => sum + classDraw.weights[id], 0);
  const uneven = open.some((id) => classDraw.weights[id] !== classDraw.weights[open[0]]);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        {PLATFORMS.map((p) =>
          socialLinks[p] ? (
            <a
              key={p}
              href={socialLinks[p]!}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-gunozu-400/50 bg-gunozu-400/10 px-3 py-1.5 font-display text-gunozu-200 transition-colors hover:bg-gunozu-400/20"
            >
              <PlatformIcon platform={p} className="size-5" />
              {PLATFORM_LABELS[p]}
              {AT[p]} takip et
              <ExternalLink aria-hidden className="size-4" />
            </a>
          ) : (
            <span key={p} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-sm text-buz-300">
              <PlatformIcon platform={p} className="size-5" />
              {PLATFORM_LABELS[p]} bağlantısı yakında
            </span>
          ),
        )}
      </div>

      <ul className="grid gap-4 lg:grid-cols-3">
        {CLASS_LIST.map((cls) => {
          const closed = !open.includes(cls.id);
          const waiting = waitingShown && next.includes(cls.id);
          return (
            <li key={cls.id} className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-gece-900/70 p-5">
              <p className="flex flex-wrap items-center gap-2 text-sm text-buz-200">
                <span className="tabular-nums">Obada {formatNumber(counts[cls.id])} yoldaş</span>
                {closed && <span className={`${chip} border-white/15 text-buz-300`}>Şimdilik kapalı</span>}
                {!closed && uneven && <span className={`${chip} border-white/15 tabular-nums text-buz-200`}>Oba payı %{Math.round((classDraw.weights[cls.id] / shareTotal) * 100)}</span>}
                {waiting && <span className={`${chip} border-gunozu-400/50 bg-gunozu-400/10 text-gunozu-100`}>Kura burayı bekliyor</span>}
              </p>
              <div className="flex items-center gap-4">
                <CharacterPortrait character={samples[cls.id]} size="lg" alt={`Örnek ${cls.name}`} />
                <div>
                  <h3 className="font-display text-2xl text-buz-50">{cls.name}</h3>
                  <p className="text-sm text-gunozu-200">{cls.archetypeLabel}</p>
                  <p className="mt-1 text-sm text-buz-200">{cls.role}</p>
                </div>
              </div>
              <p className="text-sm text-buz-300">{cls.description}</p>
              <div>
                <h4 className="text-xs uppercase tracking-widest text-buz-300">Görünüş</h4>
                <p className="mt-1 text-sm text-buz-200">{cls.appearance.join(" · ")}</p>
              </div>
              <div>
                <h4 className="text-xs uppercase tracking-widest text-buz-300">Yetenekler</h4>
                <ul className="mt-1 grid gap-1.5">
                  {cls.abilities.map((ability) => {
                    const [name, text] = splitAbility(ability);
                    return (
                      <li key={name} className="text-sm text-buz-200">
                        <b className="font-semibold text-buz-50">{name}</b>
                        {text && `: ${text}`}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
