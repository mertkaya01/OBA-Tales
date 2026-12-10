/**
 * Karakter detay çekmecesi — seçili karakterin (?k=) bütün bilgileri.
 *
 * Harita ve kadro sayfası bu bileşeni bir kez yerleştirir; hangi karakterin gösterileceğini
 * depodaki selectedId belirler. Kimlik bulunamazsa nazik bir uyarı gösterir.
 */
import { Check, Flag, Link2, LocateFixed, LocateOff, MapPin, Play, Signpost, Sparkles, Swords } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { ROLE_LABELS, isCastMember } from "../../content/cast";
import { CLASSES, PLATFORM_LABELS } from "../../content/classes";
import { RARITY_INFO } from "../../content/rarities";
import { REGIONS } from "../../content/regions";
import { useGameData } from "../../data/useGameData";
import { chronicleOf, type ChronicleKind } from "../../lib/chronicle";
import { cn } from "../../lib/cn";
import { raiseRarity } from "../../lib/rules";
import { formatDate, formatNumber } from "../../lib/text";
import { JOB_LABEL, nextJob, yoldasJob } from "../../lib/yoldasJobs";
import { useAppStore } from "../../state/useAppStore";
import { useLiveStatus } from "../../state/useLiveStatus";
import type { Character } from "../../types";
import { isActor, isHeroActor, skillByName, skillsFor, skillsOf, type Skill } from "../../world3d/story/combat";
import { Badge } from "../ui/Badge";
import { Drawer } from "../ui/Drawer";
import { EmptyState } from "../ui/EmptyState";
import { AttributeBars } from "./AttributeBars";
import { BadgeList } from "./BadgeList";
import { ClassIcon } from "./ClassIcon";
import { LivePortraitSlot } from "./LivePortraitSlot";
import { PlatformIcon } from "./PlatformIcon";
import { ShareButtons } from "./ShareButtons";
import { RARITY_BADGE, RARITY_TEXT } from "./styles";



export function CharacterDrawer() {
  const selectedId = useAppStore((s) => s.selectedId);
  const select = useAppStore((s) => s.select);
  const { characterById } = useGameData();
  const close = useCallback(() => select(null), [select]);

  if (!selectedId) return null;
  const character = characterById.get(selectedId);

  if (!character) {
    return (
      <Drawer open onClose={close} title="Kahraman bulunamadı">
        <EmptyState
          title="Bu iz rüzgârla silinmiş"
          message="Aradığın kahraman obanın listesinde yok. Bağlantı eski olabilir ya da kullanıcı adı değişmiş olabilir."
        />
      </Drawer>
    );
  }

  return (
    <Drawer open onClose={close} eyebrow={ROLE_LABELS[character.roleType]} title={character.displayName}>
      <CharacterDetails character={character} />
    </Drawer>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-5">
      <h3 className="mb-2 font-display text-sm uppercase tracking-widest text-buz-300">{title}</h3>
      {children}
    </section>
  );
}

/** "Göster": karakter yeteneğini haritada oynar. Telefonda çekmece kapanır ki gösteri görünsün. */
function ShowSkillButton({ performer, skill, label, wide = false }: { performer: string; skill: Skill; label: string; wide?: boolean }) {
  const showSkill = useAppStore((s) => s.showSkill);
  const select = useAppStore((s) => s.select);
  return (
    <button
      type="button"
      onClick={() => {
        showSkill(performer, skill.id);
        if (window.matchMedia("(max-width: 767px)").matches) select(null);
      }}
      title={`${skill.name}: ${skill.line}`}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-lg border border-gunozu-400/30 bg-gunozu-400/10 px-2 py-1 text-xs font-semibold text-gunozu-200 transition hover:bg-gunozu-400/20 hover:text-gunozu-100",
        wide && "w-full justify-center py-1.5 text-sm",
      )}
    >
      {wide ? <Swords aria-hidden className="size-4" /> : <Play aria-hidden className="size-3.5" />}
      {label}
    </button>
  );
}

/**
 * "Şu an …": Kutada'da gün düzeniyle yaşayan karakterin o anki işi ve sıradaki işi (3D dünya yazar, StoryLayer.tsx),
 * yanında "Takip et" (kamera karakterle gezer, harita tutulunca bırakır). Dünya görünümünde değilse hiç görünmez.
 */
function LiveNow({ id }: { id: string }) {
  const now = useLiveStatus((s) => (s.id === id ? s.now : null));
  const next = useLiveStatus((s) => (s.id === id ? s.next : null));
  const following = useAppStore((s) => s.followId === id);
  const follow = useAppStore((s) => s.follow);
  const select = useAppStore((s) => s.select);
  if (!now) return null;
  return (
    <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-zumrut-400/25 bg-zumrut-400/5 p-3">
      <div className="min-w-0" aria-live="polite">
        <p className="flex items-center gap-2 text-sm text-buz-50">
          <span aria-hidden className="size-2 shrink-0 rounded-full bg-zumrut-300 motion-safe:animate-pulse" />
          <span>
            <span className="font-semibold text-zumrut-300">Şu an</span> {now}
          </span>
        </p>
        {next && <p className="mt-0.5 pl-4 text-xs text-buz-300">{next}</p>}
      </div>
      <button
        type="button"
        aria-pressed={following}
        onClick={() => {
          if (following) return follow(null);
          follow(id);
          // Telefonda kart kapanır ki karakter görünsün (alttaki çipten bırakılır).
          if (window.matchMedia("(max-width: 767px)").matches) select(null);
        }}
        className={cn(
          "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold transition-colors md:h-9",
          following ? "border-zumrut-400/50 bg-zumrut-400/20 text-buz-50 hover:bg-zumrut-400/30" : "border-white/15 text-buz-100 hover:bg-white/10",
        )}
      >
        {following ? <LocateOff aria-hidden className="size-4" /> : <LocateFixed aria-hidden className="size-4" />}
        {following ? "Takibi bırak" : "Takip et"}
      </button>
    </div>
  );
}

const CHRONICLE_ICON: Record<ChronicleKind, typeof Flag> = { dogus: Sparkles, ad: Signpost, iz: Flag };

/** Kartın "Hikâyesi" bölümü: doğuşu, ad koyduğu yerler, günün izleri (lib/chronicle.ts). */
function Chronicle({ character }: { character: Character }) {
  const { world } = useGameData();
  const lines = chronicleOf(character, world);
  if (lines.length === 0) return null;
  return (
    <Section title="Hikâyesi">
      <ol className="space-y-1.5">
        {lines.map((line) => {
          const Icon = CHRONICLE_ICON[line.kind];
          return (
            <li key={line.key} className="flex items-start gap-2.5 text-sm text-buz-100">
              <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-buz-300" />
              <span>
                {line.day !== null && <span className="font-semibold tabular-nums text-gunozu-200">{line.day}. gün · </span>}
                {line.text}
              </span>
            </li>
          );
        })}
      </ol>
    </Section>
  );
}

function CharacterDetails({ character: c }: { character: Character }) {
  const setRegions = useAppStore((s) => s.setRegions);
  const view = useAppStore((s) => s.view);
  const { pathname } = useLocation();
  // Yetenek gösterisi yalnızca 3D haritada: kahramanlar, kişiye özel yoldaşlar (utkumataraci) ve Kutada'da yaşayan
  // takipçiler (sınıflarının seti, rengi nadirliklerinden; combat.ts → skillsFor).
  const actor = isActor(c.id) ? c.id : null;
  const classPerformer = !actor && c.roleType === "follower" && c.region === "kutada";
  const canShow = pathname === "/" && view === "dunya" && (actor !== null || classPerformer);
  const fight = canShow ? skillsFor(c).find((s) => s.kind === "dovus") : undefined;
  // Konuk yoldaşın yetenekleri kadroda yazılı değil: doğrudan gösterilerinden (combat.ts).
  const guestSkills = actor && !isHeroActor(actor) ? skillsOf(actor).filter((s) => s.kind !== "dovus") : [];
  const navigate = useNavigate();
  const cls = CLASSES[c.class.id];
  const rarity = RARITY_INFO[c.rarity];
  const region = REGIONS[c.region];

  return (
    <article>
      <div className="flex flex-col items-center text-center">
        <div className="mt-1">
          <LivePortraitSlot character={c} />
        </div>
        <p className="mt-3 text-sm text-buz-300">@{c.handle}</p>
        <p className={cn("font-display text-lg", RARITY_TEXT[c.rarity])}>{c.title}</p>
        <div className="mt-2 flex flex-wrap justify-center gap-1.5">
          <Badge colorClassName={RARITY_BADGE[c.rarity]}>
            {rarity.label} · {rarity.title}
          </Badge>
          <Badge tone="ice" icon={<ClassIcon classId={c.class.id} className="size-3.5" />}>
            {cls.name} · {cls.archetypeLabel}
          </Badge>
        </div>
        <ShareButtons character={c} />
      </div>

      {pathname === "/" && view === "dunya" && <LiveNow id={c.id} />}

      <dl className="mt-5 grid grid-cols-3 gap-2 text-center">
        {[
          ["Puan", c.points],
          ["Rozet", c.badges.length],
          ["Platform", c.linkedPlatforms.length],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl bg-white/5 p-2">
            <dt className="text-xs text-buz-300">{label}</dt>
            <dd className="font-display text-xl text-buz-50 tabular-nums">{formatNumber(Number(value))}</dd>
          </div>
        ))}
      </dl>

      <Chronicle character={c} />

      {isCastMember(c) && (
        <Section title={c.epithet}>
          <p className="text-sm text-buz-100">{c.bio}</p>
          <p className="mt-2 text-sm text-buz-300">
            <span className="font-semibold text-buz-200">Görünüş: </span>
            {c.appearance}
          </p>
          <p className="mt-2 rounded-xl border border-gunozu-400/20 bg-gunozu-400/5 p-2.5 text-sm italic text-gunozu-100">
            {c.signature}
          </p>
        </Section>
      )}

      {c.roleType === "follower" && (
        <Section title="Obadaki işi">
          <p className="text-sm text-buz-100">{JOB_LABEL[yoldasJob(c)].charAt(0).toLocaleUpperCase("tr")}{JOB_LABEL[yoldasJob(c)].slice(1)}.</p>
          {nextJob(c) && (
            <p className="mt-1 text-xs text-buz-400">
              {RARITY_INFO[raiseRarity(c.rarity)].label} olunca: {JOB_LABEL[nextJob(c)!]}. Nadirlik etkinliklere katıldıkça ve başka platformlardan da
              takip ettikçe yükselir.
            </p>
          )}
        </Section>
      )}

      <Section title="Nitelikler">
        <AttributeBars character={c} />
      </Section>

      {isCastMember(c) && c.specialAbilities && (
        <Section title="Özel yetenekler">
          <ul className="space-y-1.5">
            {c.specialAbilities.map((ability) => {
              const [name, ...rest] = ability.split(": ");
              const skill = canShow ? skillByName(c.id, name) : null;
              return (
                <li key={ability} className="rounded-xl border border-white/10 bg-white/5 p-2.5 text-sm text-buz-200">
                  <div className="flex items-start justify-between gap-2">
                    <p>
                      <span className={cn("font-semibold", RARITY_TEXT[c.rarity])}>{name}</span>
                      {rest.length > 0 && <>: {rest.join(": ")}</>}
                    </p>
                    {skill && <ShowSkillButton performer={c.id} skill={skill} label="Göster" />}
                  </div>
                </li>
              );
            })}
          </ul>
          {fight && (
            <div className="mt-2">
              <ShowSkillButton performer={c.id} skill={fight} label={`Dövüş gösterisi · ${fight.name}`} wide />
            </div>
          )}
        </Section>
      )}

      {guestSkills.length > 0 && (
        <Section title="Özel yetenekler">
          <ul className="space-y-1.5">
            {guestSkills.map((skill) => (
              <li key={skill.id} className="rounded-xl border border-white/10 bg-white/5 p-2.5 text-sm text-buz-200">
                <div className="flex items-start justify-between gap-2">
                  <p>
                    <span className={cn("font-semibold", RARITY_TEXT[c.rarity])}>{skill.name}</span>: {skill.line}
                  </p>
                  {canShow && <ShowSkillButton performer={c.id} skill={skill} label="Göster" />}
                </div>
              </li>
            ))}
          </ul>
          {fight && (
            <div className="mt-2">
              <ShowSkillButton performer={c.id} skill={fight} label={`Dövüş gösterisi · ${fight.name}`} wide />
            </div>
          )}
        </Section>
      )}

      <Section title="Sınıf">
        <p className="text-sm text-buz-100">
          <span className="font-semibold">{cls.name}</span> · {cls.role}
        </p>
        {classPerformer ? (
          // Takipçinin seti sınıfından: her yetenek haritada gösterilebilir, en sonda talim.
          <>
            <ul className="mt-2 space-y-1.5">
              {cls.abilities.map((ability) => {
                const [name, ...rest] = ability.split(": ");
                const skill = canShow ? skillByName(c.class.id, name) : null;
                return (
                  <li key={ability} className="rounded-xl border border-white/10 bg-white/5 p-2.5 text-sm text-buz-200">
                    <div className="flex items-start justify-between gap-2">
                      <p>
                        <span className={cn("font-semibold", RARITY_TEXT[c.rarity])}>{name}</span>
                        {rest.length > 0 && <>: {rest.join(": ")}</>}
                      </p>
                      {skill && <ShowSkillButton performer={c.id} skill={skill} label="Göster" />}
                    </div>
                  </li>
                );
              })}
            </ul>
            {fight && (
              <div className="mt-2">
                <ShowSkillButton performer={c.id} skill={fight} label={`Talim gösterisi · ${fight.name}`} wide />
              </div>
            )}
          </>
        ) : (
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-buz-300">
            {cls.abilities.map((ability) => (
              <li key={ability}>{ability}</li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Platformlar">
        <ul className="flex flex-wrap gap-2">
          {c.linkedPlatforms.map((p) => (
            <li key={p} className="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1 text-sm text-buz-100">
              <PlatformIcon platform={p} />
              {PLATFORM_LABELS[p]}
              {p === c.platform && <span className="text-xs text-gunozu-300">ana</span>}
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Bölge">
        <div className="flex items-start justify-between gap-3 rounded-xl bg-white/5 p-3">
          <div>
            <p className="font-semibold text-buz-50">{region.name}</p>
            <p className="text-sm text-buz-300">{region.tagline}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              // Haritadaysak bölgeye odaklan; başka sayfadaysak haritayı bu kahraman seçili açılsın.
              if (pathname === "/") setRegions([c.region]);
              else navigate(`/?k=${encodeURIComponent(c.id)}`);
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1.5 text-sm text-buz-100 hover:bg-white/10"
          >
            <MapPin aria-hidden className="size-4" />
            Haritada göster
          </button>
        </div>
      </Section>

      <Section title="Rozetler">
        <BadgeList badges={c.badges} detailed />
      </Section>

      <Section title="Nadirlik">
        <p className="text-sm text-buz-300">
          <span className={cn("font-semibold", RARITY_TEXT[c.rarity])}>{rarity.frameLabel}</span> · {rarity.description}
        </p>
      </Section>

      <footer className="mt-6 flex items-center justify-between gap-3 border-t border-white/10 pt-4 text-xs text-buz-300">
        <span>Son güncelleme: {formatDate(c.updatedAt)}</span>
        <CopyLinkButton />
      </footer>
    </article>
  );
}

function CopyLinkButton() {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  if (!navigator.clipboard) return null;

  return (
    <button
      type="button"
      onClick={() => navigator.clipboard.writeText(window.location.href).then(() => setCopied(true), () => undefined)}
      className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1.5 text-buz-100 hover:bg-white/10"
    >
      {copied ? <Check aria-hidden className="size-4 text-zumrut-300" /> : <Link2 aria-hidden className="size-4" />}
      <span aria-live="polite">{copied ? "Kopyalandı" : "Bağlantıyı kopyala"}</span>
    </button>
  );
}
