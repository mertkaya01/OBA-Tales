/**
 * ŞU AN OBADA (dünya tarafı) — saniyede bir, o an olan en ilginç işleri seçip arayüze yazar (state/useLiveActivity).
 *
 *   Öncelik: av (kahramanın ya da avcı yoldaşın; avın türüyle) → talim ve kut ateşi töreni → kahramanların işleri →
 *   kalabalık işler ("5 yoldaş odun taşıyor") → akşam ateş başı, gece uyku.
 *   Kahramanların ve yoldaşların o anki işi çizelgelerinden okunur (yoldaşlarda yalnızca kurulmuş çizelgeler).
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import type { ArrivalHeroId } from "../../content/story";
import { useLiveActivity, type LiveItem } from "../../state/useLiveActivity";
import type { Character } from "../../types";
import type { HeroWorld } from "./AnimatedHero";
import type { AnimalKind } from "./animals";
import { poseAt, type Activity } from "./daySchedule";
import { ACTIVITY_LABEL, HUNT_FROM, HUNT_UNTIL, yoldasPoseAt, type YoldasActivity } from "./yoldasLife";
import type { YoldasWorld } from "./YoldasCrowd";

const KIND_LABEL: Readonly<Record<AnimalKind, string>> = { geyik: "geyik", tavsan: "tavşan", kus: "kuş" };
/** Kahramanın işi (gün düzeni etkinliğinden). */
const HERO_LABEL: Partial<Record<Activity, string>> = {
  odun: "ağaç kesiyor",
  tasima: "odun taşıyor",
  su: "dereden su taşıyor",
  toplama: "topluyor",
  iz: "iz sürüyor",
  kurutma: "ot kurutuyor",
  talim: "talim meydanında",
};
/** Kalabalık sayılırken ilginç olan yoldaş işleri. */
const CROWD: readonly YoldasActivity[] = ["odun-tasi", "odun-kes", "su", "meyve", "ot", "kazan", "nobet", "talim", "tuzak", "iz"];
const MAX_ITEMS = 3;

export function LiveActivityReporter({ world, yoldas, heroes, names }: { world: HeroWorld; yoldas: YoldasWorld; heroes: readonly ArrivalHeroId[]; names: ReadonlyMap<string, Character> }) {
  const acc = useRef(1);
  useEffect(() => () => useLiveActivity.getState().set([]), []);

  useFrame((_, delta) => {
    acc.current += delta;
    if (acc.current < 1) return;
    acc.current = 0;
    const seconds = world.story.seconds;
    const plan = world.plan();
    const items: LiveItem[] = [];
    const name = (id: string) => names.get(id)?.displayName ?? id;

    // Kahramanın avı: ilk pusudan av asılana kadar.
    const hunter = plan.timelines.get("mhellingtr");
    if (hunter) {
      const pose = poseAt(hunter, seconds);
      const done = plan.kill && seconds > plan.kill.hang;
      if (pose.activity === "av" && !done) items.push({ key: "kahraman-av", text: `${name("mhellingtr")} ${KIND_LABEL[plan.hunt.kind]} avında`, id: "mhellingtr", tone: "av" });
    }
    // Av vakti: kaç okçu çayırda, en son yola çıkan bölük hangi avda.
    const yplan = yoldas.plan();
    if (yplan && seconds >= HUNT_FROM - 300 && seconds < HUNT_UNTIL + 300) {
      let archers = 0;
      for (const id of yplan.hunt.segments.keys()) {
        const tl = yplan.timelines.get(id);
        if (tl && yoldasPoseAt(tl, seconds).activity === "av") archers++;
      }
      const lead = yplan.hunt.parties[0]?.leader;
      if (archers > 0 && lead) items.push({ key: "av-vakti", text: `Av vakti · ${archers} okçu çayırda`, id: lead, tone: "av" });
      const active = yplan.hunt.parties
        .filter((p) => {
          const kill = yplan.kills.find((k) => k.kind === p.kind && k.index === p.index);
          return seconds >= p.start && seconds <= (kill?.hang ?? HUNT_UNTIL) && yplan.timelines.has(p.leader);
        })
        .sort((a, b) => b.start - a.start)[0];
      if (active) {
        const more = active.companions.length;
        items.push({ key: `av-${active.leader}`, text: `${name(active.leader)}${more ? ` ve ${more} yoldaş` : ""} ${KIND_LABEL[active.kind]} avında`, id: active.leader, tone: "av" });
      }
    }
    // Kahramanların işleri (talim, odun…).
    for (const id of heroes) {
      if (id === "mhellingtr" && items.some((i) => i.key === "kahraman-av")) continue;
      const tl = plan.timelines.get(id);
      if (!tl) continue;
      const label = HERO_LABEL[poseAt(tl, seconds).activity];
      if (label) items.push({ key: `kahraman-${id}`, text: `${name(id)} ${label}`, id, tone: "is" });
    }
    // Yoldaşlar: tören, sonra kalabalık işler.
    if (yplan) {
      const groups = new Map<YoldasActivity, string[]>();
      for (const [id, tl] of yplan.timelines) {
        const activity = yoldasPoseAt(tl, seconds).activity;
        groups.set(activity, [...(groups.get(activity) ?? []), id]);
      }
      const ritual = groups.get("sifa");
      if (ritual?.length) items.push({ key: "sifa", text: `${name(ritual[0])} kut ateşi töreninde`, id: ritual[0], tone: "ates" });
      const busy = CROWD.map((a) => [a, groups.get(a) ?? []] as const)
        .filter(([, ids]) => ids.length > 0)
        .sort((a, b) => b[1].length - a[1].length);
      for (const [activity, ids] of busy) {
        items.push({
          key: `kalabalik-${activity}`,
          text: ids.length > 1 ? `${ids.length} yoldaş ${ACTIVITY_LABEL[activity].replace("yatağında ", "")}` : `${name(ids[0])} ${ACTIVITY_LABEL[activity]}`,
          id: ids[0],
          tone: "is",
        });
      }
      const fire = [...(groups.get("ates") ?? []), ...(groups.get("kopuz") ?? []), ...(groups.get("yemek") ?? [])];
      if (fire.length && items.length < MAX_ITEMS) items.push({ key: "ates", text: groups.get("kopuz")?.length ? "Ateş başında kopuz çalınıyor" : `${fire.length} yoldaş ateş başında`, id: (groups.get("kopuz") ?? fire)[0], tone: "ates" });
      const asleep = groups.get("uyku") ?? [];
      if (asleep.length && items.length < MAX_ITEMS) items.push({ key: "uyku", text: `Oba uyuyor · ${asleep.length} yoldaş yatağında`, id: asleep[0], tone: "uyku" });
    }
    useLiveActivity.getState().set(items.slice(0, MAX_ITEMS));
  });
  return null;
}
