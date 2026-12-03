/**
 * HİKÂYENİN SAHNEDEKİ ORTAK DURUMU — gün düzeninin saati ve kahramanlara seslenme istekleri.
 *
 *   · StoryTicker (StoryLayer.tsx) her karede günü ve saniyeyi yazar; kahramanlar ve dünyadaki izler (devrilen
 *     ağaç, büyüyen istif) aynı andan okur.
 *   · Arama, tıklama ya da geliş sineması bir kahramana seslenince calls'a "ne zaman" yazılır; kahraman o anda
 *     tepki verir (reactions.ts).
 *   · Çekmecedeki "Göster" ya da stüdyonun yetenek sahnesi performances'a bir gösteri yazar (combat.ts): kahraman
 *     (ya da yetenekli bir konuk yoldaş, YoldasCrowd) yeteneğini oynar, efektleri SkillFx.tsx çizer.
 */
import { useWorldTime } from "../../state/useWorldTime";
import type { Coordinates } from "../../types";
import type { WorldScene } from "../useWorldScene";
import { ARRIVAL_ORDER, type ArrivalHeroId } from "../../content/story";
import { CATCH_UP, SKILLS, type ActorId, type Performance, type SkillId } from "./combat";
import { dayPlan, poseAt } from "./daySchedule";
import { kutadaSites } from "./kutadaSites";
import { storyTime } from "./storyClock";

export interface StoryRuntime {
  day: number;
  seconds: number;
  /** İlk kare yazıldı mı? */
  ready: boolean;
  /** Seslenilen kahraman → tepkinin başlayacağı an (dünya saati, saniye). */
  calls: Map<string, number>;
  /**
   * Sahnedeki kahramanlar (karşılama): gün düzeni yerine burada durur, kameraya bakar; wave ise el sallar. Kayıt
   * silinince gün düzenindeki yerine döner.
   */
  stage: Map<string, { x: number; z: number; wave: boolean }>;
  /** Kahraman → sürmekte olan yetenek gösterisi (bitince AnimatedHero siler). */
  performances: Map<string, Performance>;
}

/** İlk çizimden önce de doğru günü bilsin diye şimdiki zamanla başlar. */
export function createStoryRuntime(): StoryRuntime {
  const now = storyTime(useWorldTime.getState().settings, Date.now(), 0);
  return { day: now.day, seconds: now.seconds, ready: true, calls: new Map(), stage: new Map(), performances: new Map() };
}

let performanceCount = 0;

/** Yeni bir gösteri kaydı (yeri ve yönü kahramanın ilk karesinde belirlenir). */
export function newPerformance(hero: ActorId, skill: SkillId, start: number): Performance {
  return { id: ++performanceCount, hero, skill, start, anchor: null, hands: { L: { x: 0, y: 0, z: 0 }, R: { x: 0, y: 0, z: 0 } }, run: null, blink: null, blinkBack: false, drill: null, lead: 0, back: CATCH_UP };
}

/**
 * Kahramana yeteneğini göster: kısa bir gecikmeyle (kamera yaklaşırken) işini bırakır, yeteneğini oynar, sonra işine
 * döner. Sürmekte olan bir gösteri varsa yenisi onun yerine geçer.
 */
export function performSkill(scene: Pick<WorldScene, "story" | "motionUniforms">, hero: ActorId, skill: SkillId, delay = 0.6): void {
  if (SKILLS[skill].hero !== hero) return;
  scene.story.calls.delete(hero);
  scene.story.performances.set(hero, newPerformance(hero, skill, scene.motionUniforms.uTime.value + delay));
}

/** Bir kahramana seslen: kısa bir gecikmeyle (kamera uçarken) dönüp el sallar. */
export function callHero(scene: WorldScene, id: string, delay = 0.7): void {
  scene.story.calls.set(id, scene.motionUniforms.uTime.value + delay);
}

type StoryScene = Pick<WorldScene, "data" | "terrain" | "seed" | "story" | "motionUniforms">;

/** Gelmiş kahramanlar (geliş sırasıyla). */
export function arrivedHeroes(scene: StoryScene): ArrivalHeroId[] {
  return ARRIVAL_ORDER.filter((id) => scene.data.characterById.has(id));
}

/**
 * Kahramanın gün düzenine göre şu anki yeri (sahne henüz çizilmeden de): geliş sinemasının ışığı oraya iner.
 * Kahraman gün düzeninde değilse null.
 */
export function scheduledSpot(scene: StoryScene, id: string): Coordinates | null {
  const heroes = arrivedHeroes(scene);
  if (!(heroes as string[]).includes(id)) return null;
  const time = scene.story.ready
    ? { day: scene.story.day, seconds: scene.story.seconds }
    : storyTime(useWorldTime.getState().settings, Date.now(), scene.motionUniforms.uTime.value);
  const plan = dayPlan(kutadaSites(scene.terrain, scene.seed), heroes, time.day);
  const timeline = plan.timelines.get(id as ArrivalHeroId);
  if (!timeline) return null;
  const pose = poseAt(timeline, time.seconds);
  return { x: pose.x, y: pose.z };
}
