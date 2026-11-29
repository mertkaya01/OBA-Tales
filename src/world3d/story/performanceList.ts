/**
 * SAHNEDEKİ GÖSTERİLER — sürmekte olanlar ve kaydı silinmiş ama efekti ya da kukla tepkisi hâlâ süren gösteriler.
 *
 * Kahraman işine dönünce gösterinin kaydı silinir (AnimatedHero); yanan kukla, saplanan ok, sönmekte olan kor halkası
 * bir süre daha görünür. Efektler (SkillFx) ve talim meydanı (TrainingGround) aynı listeyi okur.
 */
import { SKILLS, type Performance } from "./combat";
import type { StoryRuntime } from "./storyRuntime";

const held = new WeakMap<StoryRuntime, Performance[]>();

/** Şimdi (now: dünya saati) görünen gösteriler; yeri belirlenmemiş olanlar hariç. */
export function activePerformances(story: StoryRuntime, now: number): Performance[] {
  const before = held.get(story) ?? [];
  const live = story.performances;
  const next = before.filter((p) => {
    const u = now - p.start;
    const end = SKILLS[p.skill].fxEnd + 0.3;
    // Kaydı duruyorsa (stüdyo geri sarmış olabilir) kalır; silindiyse son efekt sönene kadar.
    return live.get(p.hero) === p ? u < end + 60 : u >= -p.lead && u < end;
  });
  for (const p of live.values()) if (p.anchor && !next.includes(p)) next.push(p);
  held.set(story, next);
  return next;
}
