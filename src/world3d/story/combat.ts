/**
 * KAHRAMANLARIN DÖVÜŞ VE YETENEK GÖSTERİLERİ — çekmecedeki "Göster" düğmesi ya da stüdyonun yetenek sahnesi bir
 * kahramana gösteri başlatır: kahraman işini bırakır, talim meydanındaki şeridine koşar (training.ts), yeteneğini
 * kuklalar üzerinde dener, sonra işine döner.
 *
 *   · Her yetenek bir klip dizisidir (Blender: scripts/blender/kahraman_iskelet.py → hazir, saldiri1, saldiri2,
 *     yetenek, koruma, kacis, zafer) ve klibin içindeki anlara bağlı efektlerdir (SkillFx.tsx): kılıç inince darbe
 *     halkası ve güneş yolu, ok bırakılınca yıldız oku, avuçlar yere değince kor taşları.
 *   · Zamanlama dövüş animasyonunun bilinen ilkesiyle: hazırlık → vuruş → toparlanma. Hazırlık ve toparlanma kısa
 *     (hantal durmasın); vuruşta klipte iki karelik duraksama, oyunda ekran sarsıntısı ve parlama.
 *   · İsabetler (impacts) kuklaları sallar, yakar, oku saplar (training.ts → dummyState).
 *   · Efekt yerleri kahramanın gösteriye başladığı yere ve yöne göredir (dünya birimi): ahead öne, left sola, up yukarı.
 *   · Kişiye özel yoldaşların da (content/specialFollowers.ts) yetenekleri olabilir: utkumataraci mhellingtr'nin okçu
 *     setinin fener sarısı bir kardeşini oynar (YoldasCrowd gösteriyi olduğu yerde, önü açık bir yerde yapar).
 *   · Takipçilerin seti sınıflarından gelir (CLASS_SKILLS): sınıfın üç yeteneği ve bir talim, tek ve kısa efektlerle.
 *     Renk takipçinin nadirliğinden (RARITY_RAMP → gösterinin tint'i). Özel setler (kahramanlar, kişiye özel yoldaşlar)
 *     her zaman daha zengindir: imza yeteneği yalnızca onlarda. Kimin hangi seti oynadığını skillsFor söyler.
 *
 * Saf veri ve fonksiyonlardır; testleri combat.test.ts içinde.
 */
import type { SpecialModelId } from "../../content/specialFollowers";
import type { ArrivalHeroId } from "../../content/story";
import type { Character, ClassId, Rarity } from "../../types";
import type { CombatClip, HeroClip } from "./heroModel";
import { BINTAS_LANE, EGETUNCE_LANE, lanePoint, MHELLINGTR_LANE, type Field, type ImpactKind, type LanePoint } from "./training";

// ── Donanım ve klip uzunlukları ────────────────────────────────────

/** Dövüş donanımı: egetunce kılıç ve lavanta, mhellingtr yay, Alev Hatun ateş; takipçilerde Kalkaneri kılıç, Okyeli yay,
 * Ocakcan ve büyücü-şifacı asa. */
export type Kit = "kilic" | "yay" | "ates" | "asa";
export const HERO_KIT: Readonly<Record<ArrivalHeroId, Kit>> = { mhellingtr: "yay", egetunce: "kilic", bintas: "ates" };
/** Gösteri yapabilenler: kahramanlar ve yetenekli kişiye özel yoldaşlar. */
export type ActorId = ArrivalHeroId | SpecialModelId;
export const ACTOR_KIT: Readonly<Record<ActorId, Kit>> = { ...HERO_KIT, utkumataraci: "yay" };
export const isActor = (id: string): id is ActorId => Object.hasOwn(ACTOR_KIT, id);
/** Gösteriyi yapan bir kahraman mı (talim meydanında şeridi var)? */
export const isHeroActor = (id: string): id is ArrivalHeroId => Object.hasOwn(HERO_KIT, id);
/** Takipçi sınıflarının donanımı (Blender: kahraman_iskelet.py → YOLDASLAR; büyücü-şifacı da Ocakcan gibi asa). */
export const CLASS_KIT: Readonly<Record<ClassId, Kit>> = { kalkaneri: "kilic", okyeli: "yay", ocakcan: "asa" };
/** Yeteneğin sahibi: kahraman, kişiye özel yoldaş ya da sınıf (takipçilerin ortak seti). */
export type SkillOwner = ActorId | ClassId;
export const isClassOwner = (id: string): id is ClassId => Object.hasOwn(CLASS_KIT, id);
const kitOf = (owner: SkillOwner): Kit => (isClassOwner(owner) ? CLASS_KIT[owner] : ACTOR_KIT[owner]);

/** Dövüş kliplerinin uzunluğu donanıma göre (saniye; Blender'daki clip_* ile aynı, heroModel.test.ts denetler). */
export const COMBAT_LENGTH: Readonly<Record<Kit, Readonly<Record<CombatClip, number>>>> = {
  kilic: { hazir: 1.6, kacis: 0.92, zafer: 2.0, saldiri1: 0.95, saldiri2: 1.25, yetenek: 2.6, koruma: 2.3 },
  yay: { hazir: 1.6, kacis: 0.92, zafer: 2.0, saldiri1: 1.0, saldiri2: 1.9, yetenek: 2.9, koruma: 2.4 },
  ates: { hazir: 1.6, kacis: 0.92, zafer: 2.0, saldiri1: 1.0, saldiri2: 1.7, yetenek: 2.9, koruma: 2.3 },
  // Asa, Blender'da ateşle aynı kollarla oynar (sağ elde asa, sol el boş).
  asa: { hazir: 1.6, kacis: 0.92, zafer: 2.0, saldiri1: 1.0, saldiri2: 1.7, yetenek: 2.9, koruma: 2.3 },
};

/**
 * Kliplerin içindeki anlar (saniye, klibin başından). Blender'daki anahtar karelerle aynı: vuruşun değdiği,
 * okun bırakıldığı, kürenin fırlatıldığı an.
 */
export const BEATS = {
  kilic: { yatay: 0.32, tepeden: 0.5, gokeKaldir: 0.45, yukle: 1.55, inis: 1.72, demet: 0.35 },
  yay: { hizli: 0.41, guclu: 1.29, goge: 1.75, kubbe: 0.4, kaldir: 0.6 },
  ates: { kor: 0.4, topla: 0.65, firlat: 0.85, avuc: 0.5, kalkis: 1.5, kanat: 0.6 },
  /** Geri sıçrama: konuş, yerine dönüş (kök kemiği geri gelir; gösteri kahramanı o kadar geri alır). */
  kacis: { kon: 0.5, toparlan: 0.92, geri: 0.62 },
} as const;

// ── Yetenekler ─────────────────────────────────────────────────────

export type SkillId =
  | "kilic-dizisi"
  | "gun-kilici"
  | "lavanta-kalkani"
  | "uyumayan-gozler"
  | "alp-atilimi"
  | "seri-atis"
  | "yildiz-oku"
  | "gok-kubbe"
  | "takimyildiz-atisi"
  | "kutup-yildizi"
  | "kor-atisi"
  | "bin-tas-ocagi"
  | "alev-kanatlari"
  | "ates-kuresi"
  | "ocak-sifasi"
  | "av-dizisi"
  | "fener-oku"
  | "davul-kubbesi"
  | "altin-yagmur"
  // Sınıf setleri (takipçiler)
  | "kalkan-duvari"
  | "oba-narasi"
  | "buz-kirici"
  | "kilic-talimi"
  | "halat-oku"
  | "buz-oku"
  | "kartal-gozu"
  | "ok-talimi"
  | "ocak-cayi"
  | "oba-davulu"
  | "fener-isigi"
  | "asa-talimi";

/** imza: kahramanın en büyük yeteneği · saldiri · savunma · destek · dovus: temel saldırı dizisi. */
export type SkillKind = "imza" | "saldiri" | "savunma" | "destek" | "dovus";

/** Efekt rengi (fxCatalog.ts → RAMPS): kahramanların kendi renkleri ve nadirlik renkleri (sınıf setleri). */
export type Ramp = "gunes" | "lavanta" | "yildiz" | "alev" | "fener" | "sifa" | Rarity;
/** Sınıf setinin rengi takipçinin nadirliğinden: sıradan gri, nadir mavi, destansı mor, efsanevi altın. */
export const RARITY_RAMP: Readonly<Record<Rarity, Ramp>> = { siradan: "siradan", nadir: "nadir", destansi: "destansi", efsanevi: "efsanevi", ulu: "ulu", goksel: "goksel" };
export type Hand = "L" | "R";

/** Efekt yerinin çerçevesi: turn kahramanın başladığı yöne göre dönüş (radyan). */
interface Placed {
  ahead: number;
  left?: number;
  turn?: number;
}

export interface Point3 {
  ahead: number;
  left: number;
  up: number;
}

export type FxEvent =
  /** Darbe: parlama, yerde yayılan halka, kıvılcım ve toz; pillar: göğe uzanan ışık sütunu ve yerde güneş ışınları. */
  | ({ kind: "darbe"; at: number; power: number; ramp: Ramp; pillar?: boolean; /** Yalnızca görüntü: kuklaya değmez. */ soft?: boolean } & Placed)
  /**
   * Gün Kılıcı'nın yolu: kılıcın indiği yerden öne doğru ilerleyen altın ışık şeridi; yolu gösterir, üstünden geçtiği
   * kuklaları (burn: uzaklıkları) yakar, sonra bir süre parlayıp söner.
   */
  | { kind: "gun-yolu"; at: number; dur: number; from: number; to: number; linger: number; burn: readonly number[] }
  /** Elde güç toplanması: parlayan küre ve içe akan zerreler; column: gökten inen ışık; sky: gökten inen yıldız; tip: elden yukarı (kılıcın ucu). */
  | { kind: "toplama"; at: number; end: number; hand: Hand; ramp: Ramp; size: number; column?: boolean; sky?: boolean; tip?: number }
  /** Elden hedefe uçan atış: ok (ince yıldızlı ok), yildiz (Yıldız Oku), kor, ates (ateş küresi). ramp: ok ve yıldızın rengi (yıldız mavisi). */
  | ({ kind: "ok"; at: number; dur: number; hand: Hand; up: number; style: "ok" | "yildiz" | "kor" | "ates"; ramp?: Ramp } & Placed)
  /**
   * Göğe çıkan ok (origin: okun vardığı yer) yedi yıldıza bölünür, hedeflerin üstünde takımyıldız gibi dizilir, sonra
   * her biri kendi hedefine düşer (zamanlar CONSTELLATION). Düşmeden önce yerde hedef halkaları belirir.
   */
  | { kind: "takimyildiz"; at: number; origin: { ahead: number; up: number }; up: number; targets: readonly Point3[]; ramp?: Ramp }
  /** Koruma kubbesi; ayaz tanecikleri kubbeye çarpıp söner. */
  | { kind: "kubbe"; at: number; end: number; radius: number; ramp: Ramp }
  /**
   * Lavanta Kalkanı: saldırının geldiği yönde kalkan biçiminde ışık duvarı (ahead önde). Değen mermi geri seker; her
   * çarpışmada (hits) duvarda halka ve kıvılcım.
   */
  | { kind: "kalkan"; at: number; end: number; ahead: number; hits: readonly { at: number; left: number; up: number }[] }
  /** Buz taşından fırlayan buz mermisi: from'dan duvardaki to'ya uçar, çarpınca geri seker (back saniye) ve kırılır. */
  | { kind: "buz-mermisi"; at: number; dur: number; from: Point3; to: Point3; back: number }
  /**
   * Yıldız mührü: yayın önünde açılan çember (iki halka, sekiz köşeli yıldız, rünler); ok bırakılınca (flare) parlayıp
   * dağılır. sky: göğe bakar (takımyıldız). Kameraya yarı dönük durur ki yandan da okunsun.
   */
  | { kind: "muhur"; at: number; end: number; flare: number; hand: Hand; size: number; sky?: boolean; ramp?: Ramp }
  /** Güneş çarkı: kılıç göğe kalkınca kahramanın arkasında doğan, dönen ışınlı güneş; kılıç inerken kılıca akar. */
  | { kind: "gunes-carki"; at: number; end: number; size: number }
  /** Sırtta açılan alev kanatları ve dışa savrulan sıcak rüzgâr. */
  | { kind: "kanat"; at: number; end: number; size: number }
  /** Avuçlardan saçılıp çevrede halka olan kor taşları. */
  | { kind: "kor-halkasi"; at: number; end: number; radius: number; hand: Hand }
  /** Şapkadaki iki göz parlar, arkada tarama halkaları. */
  | { kind: "goz"; at: number; end: number }
  /** Yaydan göğe çıkan kutup yıldızı ve yerde obaya giden ışık yolu. */
  | { kind: "kutup"; at: number; end: number; hand: Hand }
  /** Şifa: yerde dışa yayılan yeşil halkalar ve parıltı, çevreden göğe süzülen ışık zerreleri ve "+" kıvılcımları. */
  | { kind: "sifa"; at: number; end: number; radius: number }
  /** Ayak altında toz (sıçrayış, iniş, atılış). */
  | ({ kind: "toz"; at: number; size: number } & Placed)
  /** Atılışta hız çizgileri. */
  | { kind: "iz"; at: number; end: number; from: number; to: number };

export type FxKind = FxEvent["kind"];

/** İsabet: kuklayı sallar (vurus), yakar (yanma, dur saniye), ok saplar, kırağı tutturur (buz). */
export interface Impact extends Point3 {
  at: number;
  power: number;
  kind: ImpactKind;
  dur: number;
}

export interface SkillStep {
  clip: HeroClip;
  /** Başlangıç (gösterinin başından saniye). */
  t0: number;
  t1: number;
  /** Kahramanın yönü, başladığı yöne göre (radyan). */
  turn: number;
}

export interface Skill {
  id: SkillId;
  /** Yeteneğin sahibi: kahraman, kişiye özel yoldaş ya da sınıf (o sınıftan her takipçi oynar). */
  hero: SkillOwner;
  /** Kadrodaki adıyla (content/cast.ts → specialAbilities). */
  name: string;
  kind: SkillKind;
  /** Kısa açıklama (çekmecede ve stüdyoda). */
  line: string;
  /** Talim meydanında şeridin neresinde durur (şeridin durulan yerine göre) ve nereye döner. */
  stand: LanePoint & { turn: number };
  steps: readonly SkillStep[];
  fx: readonly FxEvent[];
  impacts: readonly Impact[];
  /** İleri (eksi: geri) kayma: [başla, bitir] arasında yumuşak, dünya birimi. */
  dashes: readonly { from: number; to: number; distance: number }[];
  /** Ekranı sarsan anlar (vuruş, düşen yıldız, kalkana çarpan buz). */
  hits: readonly { at: number; power: number }[];
  /** Talim meydanı yoksa: kahramanın duruşu (yan: saldırı yandan görünsün, önden: kubbe, kanat). */
  facing: "yan" | "on";
  /** Efektlerin en uzak yeri (dünya birimi). */
  reach: number;
  /** Efektlerin yere değdiği noktalar (yerel): meydan yoksa yön ve yer seçilirken bunlar açık olmalı. */
  clearance: readonly { ahead: number; left: number; turn: number }[];
  /** Klipler bitince (saniye); efektler biraz daha sürebilir (fxEnd). */
  length: number;
  /** Son efektin ve kukla tepkisinin bittiği an. */
  fxEnd: number;
}

/** Takımyıldız: patlama, dizilip bekleme, yıldızlar arası gecikme ve düşüş (saniye). */
export const CONSTELLATION = { burst: 0.35, hold: 0.7, stagger: 0.07, fall: 0.28, count: 7 } as const;
/** Yıldızların i. sinin hedefe değdiği an (takımyıldız olayının başından). */
export const starImpact = (i: number) => CONSTELLATION.burst + CONSTELLATION.hold + i * CONSTELLATION.stagger + CONSTELLATION.fall;

/** Gösteri bitince kahraman gün düzenindeki yerine en az bu sürede yetişir (saniye; uzaksa koşarak daha uzun). */
export const CATCH_UP = 1.1;
/** Bundan uzaktaysa (dünya birimi) koşmak yerine Kut ışığıyla gelip gider. */
export const BLINK_FROM = 85;
/** Işıkla geliş: kaybolma, yolda (görünmez), belirme (saniye). */
export const BLINK = { vanish: 0.45, gap: 0.35, appear: 0.5 } as const;
export const blinkLead = () => BLINK.vanish + BLINK.gap + BLINK.appear;

interface StepSpec {
  clip: HeroClip;
  /** Süre; verilmezse klibin uzunluğu (dövüş klipleri). */
  dur?: number;
  turn?: number;
}

type At = (step: number, t: number) => number;

interface SkillSpec {
  id: SkillId;
  hero: SkillOwner;
  name: string;
  kind: SkillKind;
  line: string;
  facing?: "yan" | "on";
  stand?: LanePoint & { turn?: number };
  steps: readonly StepSpec[];
  /** at(i, t): i. adımın başından t saniye sonrası (gösterinin başından). */
  fx: (at: At) => FxEvent[];
  /** Efektlerden çıkmayan isabetler (kılıç kesikleri). */
  impacts?: (at: At) => Impact[];
  dashes?: (at: At) => { from: number; to: number; distance: number }[];
}

const isCombat = (clip: HeroClip): clip is CombatClip => clip in COMBAT_LENGTH.kilic;

/** Bir efektin bittiği an (gösterinin başından). */
export function fxEndOf(e: FxEvent): number {
  switch (e.kind) {
    case "darbe":
      return e.at + (e.pillar ? 1.1 : 0.8);
    case "gun-yolu":
      return e.at + e.dur + e.linger + 0.5;
    case "toplama":
      return e.end + 0.1;
    case "ok":
      return e.at + e.dur + (e.style === "yildiz" ? 1.0 : 0.5);
    case "takimyildiz":
      return e.at + starImpact(CONSTELLATION.count - 1) + 0.8;
    case "kubbe":
    case "kanat":
    case "goz":
    case "kalkan":
      return e.end + 0.4;
    case "buz-mermisi":
      return e.at + e.dur + e.back + 0.4;
    case "kor-halkasi":
    case "kutup":
      return e.end + 0.7;
    case "sifa":
      return e.end + 0.9;
    case "muhur":
      return Math.max(e.end, e.flare) + 0.4;
    case "gunes-carki":
      return e.end + 0.3;
    case "toz":
      return e.at + 0.7;
    case "iz":
      return e.end + 0.3;
  }
}

const impact = (at: number, p: Point3, kind: ImpactKind, power: number, dur = 0): Impact => ({ at, ...p, kind, power, dur });

/** Efektlerden çıkan isabetler: darbe vuruştur, ok saplanır, ateş yakar, yıldız düşer, güneş yolu yakar. */
function impactsOf(fx: readonly FxEvent[]): Impact[] {
  const out: Impact[] = [];
  for (const e of fx) {
    if (e.kind === "darbe" && !e.soft) out.push(impact(e.at, { ahead: e.ahead, left: e.left ?? 0, up: 0 }, "vurus", e.power));
    else if (e.kind === "ok" && e.up < 10) {
      // Göğe atılan ok (takımyıldız) bir şeye değmez.
      const p = { ahead: e.ahead, left: e.left ?? 0, up: e.up };
      const t = e.at + e.dur;
      if (e.style === "ates") out.push(impact(t, p, "yanma", 0.9, 2.6));
      else if (e.style === "kor") out.push(impact(t, p, "yanma", 0.45, 0.9));
      else out.push(impact(t, p, "ok", e.style === "yildiz" ? 0.9 : 0.5));
    } else if (e.kind === "takimyildiz") e.targets.forEach((p, i) => out.push(impact(e.at + starImpact(i), p, "vurus", 0.6)));
    else if (e.kind === "gun-yolu")
      for (const d of e.burn) out.push(impact(e.at + (e.dur * (d - e.from)) / Math.max(1e-6, e.to - e.from), { ahead: d, left: 0, up: 0 }, "yanma", 0.5, 2.8));
  }
  return out;
}

/** Ekranı sarsan anlar: güçlü isabetler, kalkana çarpan mermiler. */
function hitsOf(fx: readonly FxEvent[], impacts: readonly Impact[]): { at: number; power: number }[] {
  const hits = impacts.filter((h) => h.power >= 0.45 && h.kind !== "yanma").map((h) => ({ at: h.at, power: h.power }));
  for (const e of fx) {
    if (e.kind === "darbe" && e.pillar) hits.push({ at: e.at, power: 0.6 });
    if (e.kind === "kalkan") for (const h of e.hits) hits.push({ at: h.at, power: 0.4 });
    if (e.kind === "ok" && e.style === "ates") hits.push({ at: e.at + e.dur, power: 0.6 });
  }
  return hits.sort((a, b) => a.at - b.at);
}

function reachOf(fx: readonly FxEvent[], dashes: readonly { distance: number }[]): number {
  let reach = 4;
  for (const e of fx) {
    if ("ahead" in e) reach = Math.max(reach, Math.abs(e.ahead));
    if (e.kind === "gun-yolu" || e.kind === "iz") reach = Math.max(reach, e.to);
    if (e.kind === "kubbe" || e.kind === "kor-halkasi" || e.kind === "sifa") reach = Math.max(reach, e.radius);
    if (e.kind === "takimyildiz") for (const p of e.targets) reach = Math.max(reach, Math.hypot(p.ahead, p.left));
    if (e.kind === "buz-mermisi") reach = Math.max(reach, e.from.ahead);
  }
  for (const d of dashes) reach = Math.max(reach, Math.abs(d.distance) + 4);
  return reach;
}

/** Efektlerin yere değdiği noktalar: okların yolu, kubbe ve kor halkasının çevresi, hedefler. */
function clearanceOf(fx: readonly FxEvent[], dashes: readonly { distance: number }[]): { ahead: number; left: number; turn: number }[] {
  const out: { ahead: number; left: number; turn: number }[] = [{ ahead: 3, left: 0, turn: 0 }];
  const ring = (r: number) => {
    for (let i = 0; i < 8; i++) out.push({ ahead: Math.cos((i / 8) * Math.PI * 2) * r, left: Math.sin((i / 8) * Math.PI * 2) * r, turn: 0 });
  };
  for (const e of fx) {
    const turn = "turn" in e ? (e.turn ?? 0) : 0;
    if (e.kind === "ok" && e.up < 10) {
      for (const k of [0.33, 0.66, 1]) out.push({ ahead: e.ahead * k, left: (e.left ?? 0) * k, turn });
    } else if (e.kind === "takimyildiz") for (const p of e.targets) out.push({ ahead: p.ahead, left: p.left, turn: 0 });
    else if (e.kind === "kubbe" || e.kind === "kor-halkasi" || e.kind === "sifa") ring(e.radius);
    else if (e.kind === "kanat") ring(5 * e.size);
    else if (e.kind === "darbe") out.push({ ahead: e.ahead, left: e.left ?? 0, turn });
    else if (e.kind === "gun-yolu") for (const k of [0.5, 1]) out.push({ ahead: e.from + (e.to - e.from) * k, left: 0, turn: 0 });
    else if (e.kind === "buz-mermisi") out.push({ ahead: e.from.ahead, left: e.from.left, turn: 0 });
  }
  for (const d of dashes) if (d.distance > 0) out.push({ ahead: d.distance, left: 0, turn: 0 });
  return out;
}

function buildSkill(spec: SkillSpec): Skill {
  const kit = kitOf(spec.hero);
  const steps: SkillStep[] = [];
  let t = 0;
  for (const s of spec.steps) {
    const dur = s.dur ?? (isCombat(s.clip) ? COMBAT_LENGTH[kit][s.clip] : 1);
    steps.push({ clip: s.clip, t0: t, t1: t + dur, turn: s.turn ?? 0 });
    t += dur;
  }
  const at: At = (i, local) => steps[i].t0 + local;
  const fx = spec.fx(at);
  const dashes = spec.dashes?.(at) ?? [];
  const impacts = [...impactsOf(fx), ...(spec.impacts?.(at) ?? [])].sort((a, b) => a.at - b.at);
  const lastImpact = impacts.reduce((m, h) => Math.max(m, h.at + h.dur + (h.kind === "vurus" ? 2.6 : 0)), 0);
  return {
    id: spec.id,
    hero: spec.hero,
    name: spec.name,
    kind: spec.kind,
    line: spec.line,
    stand: { ahead: spec.stand?.ahead ?? 0, left: spec.stand?.left ?? 0, turn: spec.stand?.turn ?? 0 },
    steps,
    fx,
    impacts,
    dashes,
    hits: hitsOf(fx, impacts),
    facing: spec.facing ?? "yan",
    reach: reachOf(fx, dashes),
    clearance: clearanceOf(fx, dashes),
    length: t,
    fxEnd: Math.max(t, lastImpact, ...fx.map(fxEndOf)),
  };
}

const K = BEATS.kilic;
const Y = BEATS.yay;
const A = BEATS.ates;
const KC = BEATS.kacis;
/** Geri sıçramanın kök kemiği kaymasını gösteri yerinden geri alır (model birimi × kahraman ölçeği 1,8). */
const HOP_BACK = -KC.geri * 1.8;
const hop = (at: At, step: number, rootScale = 1) => ({ from: at(step, KC.kon), to: at(step, KC.toparlan), distance: HOP_BACK * rootScale });
/** utkumataraci'nin kök kaymaları kısa bacağına göre küçük (kahraman_iskelet.py → loc_scale). */
const UTKU_ROOT = 0.64;

/** Okun elden çıkıp hedefe varma süresi (dünya birimi / sn): kısa ve keskin, gözle izlenebilir. */
const flight = (distance: number, speed: number) => Math.round((distance / speed) * 100) / 100;

/** Kuklanın gövdesi ve hedefin ortası (yerden yükseklik, dünya birimi). */
const BODY = 3.6;
const TARGET = 3.7;

// Şeritteki hedefler (training.ts): kahramanın şeridinde durulan yere göre.
const E = EGETUNCE_LANE;
const M = MHELLINGTR_LANE;
const B = BINTAS_LANE;

/** Alp Atılımı: şeridin gerisinden başlar, atılıp yakın kuklaya iner. */
const DASH_FROM = -7;
const DASH = 6.2;

/** Lavanta Kalkanı: kalkanın yeri, buz taşının tepesi ve mermilerin duvara değdiği yerler (an, sola, yukarı). */
const SHIELD = 2.6;
const TOTEM_TOP = { ...E.totem, up: 5.4 };
const SHIELD_HITS = [
  { at: 0.78, left: 0.7, up: 4.6 },
  { at: 1.18, left: -1.1, up: 3.3 },
  { at: 1.55, left: 0.3, up: 5.5 },
] as const;
const SHARD_FLIGHT = 0.42;

/** Takımyıldız: iki yıldız sağdaki kuklaya, üçü hedefe, ikisi soldaki kuklaya (soldan sağa sırayla düşer). */
const STAR_TARGETS: readonly Point3[] = [
  { ahead: M.rightDummy.ahead + 0.3, left: M.rightDummy.left - 0.5, up: BODY + 0.6 },
  { ahead: M.rightDummy.ahead - 0.3, left: M.rightDummy.left + 0.5, up: BODY - 0.4 },
  { ahead: M.target.ahead, left: -0.8, up: TARGET + 0.5 },
  { ahead: M.target.ahead, left: 0.6, up: TARGET - 0.4 },
  { ahead: M.target.ahead, left: 0.1, up: TARGET + 0.2 },
  { ahead: M.leftDummy.ahead - 0.3, left: M.leftDummy.left - 0.5, up: BODY - 0.4 },
  { ahead: M.leftDummy.ahead + 0.3, left: M.leftDummy.left + 0.5, up: BODY + 0.6 },
];

// Takipçilerin sınıf setleri: kukla yok, hedefler gösterinin başladığı yerden öne doğru (dünya birimi).
/** Sınıf setlerinin varsayılan rengi; gösteride takipçinin nadirliği boyar (tintFx). */
const CLASS_RAMP: Ramp = "siradan";
/** Kılıcın ve asanın değdiği yer, okun hedefi, halat okunun vardığı yer. */
const MELEE = 4.6;
const STAFF_REACH = 3.4;
const SHOT = 14;
const LONG_SHOT = 20;
/** Bedenin çevresinde yayılan halkalar biraz önde başlar (parlama bedeni örtmesin). */
const RING_AHEAD = 1.1;
/** Oba Narası: kılıç göğe kalkınca (zafer klibinde sıçrayışın tepesi). */
const NARA = 0.5;
/** Oba Davulu: kollar açıldıktan sonra üç vuruş (koruma klibinde). */
const DRUM_BEATS = [0.6, 1.05, 1.5] as const;
/** Asanın ucu elden yukarı (dünya birimi). */
const STAFF_TIP = 2.2;

const SPECS: readonly SkillSpec[] = [
  // ── egetunce: Gün Kılıcı (sağ elde), lavanta demeti (sol elde) ──
  {
    id: "kilic-dizisi",
    hero: "egetunce",
    name: "Kılıç Dizisi",
    kind: "dovus",
    line: "Yandan kesik, tepeden iniş, geri sıçrayıp toparlanma.",
    steps: [{ clip: "hazir", dur: 0.35 }, { clip: "saldiri1" }, { clip: "saldiri2" }, { clip: "kacis" }, { clip: "hazir", dur: 0.45 }],
    fx: (at) => [
      { kind: "darbe", at: at(1, K.yatay), ahead: E.near.ahead - 0.4, power: 0.65, ramp: "gunes" },
      { kind: "darbe", at: at(2, K.tepeden), ahead: E.near.ahead - 0.3, power: 1, ramp: "gunes" },
      { kind: "toz", at: at(3, KC.kon), ahead: -1.1, size: 1 },
    ],
    dashes: (at) => [hop(at, 3)],
  },
  {
    id: "gun-kilici",
    hero: "egetunce",
    name: "Gün Kılıcı",
    kind: "imza",
    line: "Kılıcını göğe kaldırır, gün ışığını toplar, yere indirir: önünde altın bir yol açılır, yolun üstündeki düşman yanar.",
    steps: [{ clip: "hazir", dur: 0.3 }, { clip: "yetenek" }, { clip: "hazir", dur: 0.5 }],
    fx: (at) => [
      { kind: "gunes-carki", at: at(1, K.gokeKaldir - 0.1), end: at(1, K.inis - 0.02), size: 1 },
      { kind: "toplama", at: at(1, K.gokeKaldir - 0.05), end: at(1, K.inis - 0.04), hand: "R", ramp: "gunes", size: 1.6, column: true, tip: 5.2 },
      { kind: "darbe", at: at(1, K.inis), ahead: 4.4, power: 2.0, ramp: "gunes", pillar: true },
      { kind: "gun-yolu", at: at(1, K.inis), dur: 0.55, from: 4.4, to: E.far.ahead + 3, linger: 1.6, burn: [E.near.ahead, E.far.ahead] },
    ],
  },
  {
    id: "lavanta-kalkani",
    hero: "egetunce",
    name: "Lavanta Kalkanı",
    kind: "savunma",
    line: "Saldırının geldiği yöne lavanta ışığından bir kalkan duvarı gerer; duvara çarpan geri seker.",
    steps: [{ clip: "koruma" }, { clip: "hazir", dur: 0.35 }],
    fx: () => [
      { kind: "kalkan", at: K.demet - 0.05, end: 2.05, ahead: SHIELD, hits: SHIELD_HITS },
      ...SHIELD_HITS.map((h): FxEvent => ({
        kind: "buz-mermisi",
        at: h.at - SHARD_FLIGHT,
        dur: SHARD_FLIGHT,
        from: TOTEM_TOP,
        to: { ahead: SHIELD, left: h.left, up: h.up },
        back: 0.5,
      })),
    ],
  },
  {
    id: "uyumayan-gozler",
    hero: "egetunce",
    name: "Uyumayan Gözler",
    kind: "destek",
    line: "Şapkasındaki gözler arkayı bekler: arkasındaki düşmanı görür, dönüp keser.",
    steps: [
      { clip: "hazir", dur: 1.35 },
      { clip: "hazir", dur: 0.2, turn: Math.atan2(E.back.left, E.back.ahead) },
      { clip: "saldiri1", turn: Math.atan2(E.back.left, E.back.ahead) },
      { clip: "hazir", dur: 0.4, turn: Math.atan2(E.back.left, E.back.ahead) },
    ],
    fx: (at) => [
      { kind: "goz", at: 0.15, end: at(1, 0.2) },
      { kind: "darbe", at: at(2, K.yatay), ahead: E.back.ahead * 0.92, left: E.back.left * 0.92, power: 0.7, ramp: "gunes" },
    ],
  },
  {
    id: "alp-atilimi",
    hero: "egetunce",
    name: "Alp Atılımı",
    kind: "saldiri",
    line: "Tek hamlede ileri atılır, yolunu kesen düşmanı tepeden iner.",
    stand: { ahead: DASH_FROM, left: 0 },
    steps: [{ clip: "hazir", dur: 0.3 }, { clip: "saldiri1" }, { clip: "saldiri2" }, { clip: "hazir", dur: 0.45 }],
    fx: (at) => [
      { kind: "toz", at: at(2, 0.24), ahead: 0, size: 1.2 },
      { kind: "iz", at: at(2, 0.24), end: at(2, K.tepeden), from: 0, to: DASH },
      { kind: "darbe", at: at(2, K.tepeden), ahead: E.near.ahead - DASH_FROM - 0.2, power: 1.5, ramp: "gunes" },
    ],
    dashes: (at) => [{ from: at(2, 0.24), to: at(2, K.tepeden), distance: DASH }],
  },

  // ── mhellingtr: Yıldız Yayı (sol elde), çeken el sağ ──
  {
    id: "seri-atis",
    hero: "mhellingtr",
    name: "Seri Atış",
    kind: "dovus",
    line: "Hedefe üç hızlı atış, ardından geri sıçrayış.",
    steps: [{ clip: "hazir", dur: 0.3 }, { clip: "saldiri1" }, { clip: "saldiri1" }, { clip: "saldiri1" }, { clip: "kacis" }, { clip: "hazir", dur: 0.4 }],
    fx: (at) => [
      ...[1, 2, 3].map((i): FxEvent => ({ kind: "muhur", at: at(i, 0.12), end: at(i, Y.hizli), flare: at(i, Y.hizli), hand: "L", size: 0.85 })),
      ...[1, 2, 3].map(
        (i): FxEvent => ({ kind: "ok", at: at(i, Y.hizli), dur: flight(M.target.ahead, 62), hand: "L", ahead: M.target.ahead, up: TARGET + (i - 2) * 0.45, left: (2 - i) * 0.5, style: "ok" }),
      ),
      { kind: "toz", at: at(4, KC.kon), ahead: -1.1, size: 1 },
    ],
    dashes: (at) => [hop(at, 4)],
  },
  {
    id: "yildiz-oku",
    hero: "mhellingtr",
    name: "Yıldız Oku",
    kind: "saldiri",
    line: "Gökten bir yıldız koparıp yayına takar; ok geçtiği yeri aydınlatarak hedefi deler.",
    steps: [{ clip: "hazir", dur: 0.3 }, { clip: "saldiri2" }, { clip: "hazir", dur: 0.4 }],
    fx: (at) => [
      { kind: "toplama", at: at(1, 0.1), end: at(1, Y.guclu), hand: "R", ramp: "yildiz", size: 0.9, sky: true },
      { kind: "muhur", at: at(1, 0.5), end: at(1, Y.guclu), flare: at(1, Y.guclu), hand: "L", size: 1.5 },
      { kind: "ok", at: at(1, Y.guclu), dur: flight(M.target.ahead, 58), hand: "L", ahead: M.target.ahead, up: TARGET, style: "yildiz" },
      { kind: "darbe", at: at(1, Y.guclu) + flight(M.target.ahead, 58), ahead: M.target.ahead - 0.8, power: 1.2, ramp: "yildiz" },
    ],
  },
  {
    id: "gok-kubbe",
    hero: "mhellingtr",
    name: "Gök Kubbe",
    kind: "savunma",
    line: "Yayını göğe çevirir; yıldızlı bir kubbe gerer, ayaz içindekilere işlemez.",
    facing: "on",
    steps: [{ clip: "koruma" }, { clip: "hazir", dur: 0.3 }],
    fx: () => [{ kind: "kubbe", at: Y.kubbe, end: 2.05, radius: 7.6, ramp: "yildiz" }],
  },
  {
    id: "takimyildiz-atisi",
    hero: "mhellingtr",
    name: "Takımyıldız Atışı",
    kind: "imza",
    line: "Göğe tek ok atar; ok yedi yıldıza bölünür, takımyıldız gibi dizilir ve her biri bir düşmanın üstüne düşer.",
    steps: [{ clip: "hazir", dur: 0.3 }, { clip: "yetenek" }, { clip: "hazir", dur: 0.55 }, { clip: "zafer" }],
    fx: (at) => {
      const release = at(1, Y.goge);
      const up = flight(30, 66);
      return [
        { kind: "muhur", at: at(1, 0.7), end: release, flare: release, hand: "L", size: 2.1, sky: true },
        { kind: "ok", at: release, dur: up, hand: "L", ahead: 12, up: 28, style: "yildiz" },
        { kind: "takimyildiz", at: release + up, origin: { ahead: 12, up: 28 }, up: 22, targets: STAR_TARGETS },
      ];
    },
  },
  {
    id: "kutup-yildizi",
    hero: "mhellingtr",
    name: "Kutup Yıldızı",
    kind: "destek",
    line: "Yayını göğe kaldırır; kutup yıldızı yanar, yerde obaya giden ışıklı bir yol belirir.",
    facing: "on",
    steps: [{ clip: "hazir", dur: 0.3 }, { clip: "zafer", dur: 3.2 }, { clip: "hazir", dur: 0.5 }],
    fx: (at) => [{ kind: "kutup", at: at(1, Y.kaldir), end: at(2, 0.5) + 0.8, hand: "L" }],
  },

  // ── utkumataraci (kişiye özel yoldaş): mhellingtr'nin okçu setinin fener sarısı kardeşi, daha sade ──
  {
    id: "av-dizisi",
    hero: "utkumataraci",
    name: "Av Dizisi",
    kind: "dovus",
    line: "Hedefe üç hızlı atış, ardından geri sıçrayış.",
    steps: [{ clip: "hazir", dur: 0.3 }, { clip: "saldiri1" }, { clip: "saldiri1" }, { clip: "saldiri1" }, { clip: "kacis" }, { clip: "hazir", dur: 0.4 }],
    fx: (at) => [
      ...[1, 2, 3].map((i): FxEvent => ({ kind: "muhur", at: at(i, 0.12), end: at(i, Y.hizli), flare: at(i, Y.hizli), hand: "L", size: 0.7, ramp: "fener" })),
      ...[1, 2, 3].map(
        (i): FxEvent => ({ kind: "ok", at: at(i, Y.hizli), dur: flight(M.target.ahead, 62), hand: "L", ahead: M.target.ahead, up: TARGET + (i - 2) * 0.45, left: (2 - i) * 0.5, style: "ok", ramp: "fener" }),
      ),
      { kind: "toz", at: at(4, KC.kon), ahead: -1.1 * UTKU_ROOT, size: 0.9 },
    ],
    dashes: (at) => [hop(at, 4, UTKU_ROOT)],
  },
  {
    id: "fener-oku",
    hero: "utkumataraci",
    name: "Fener Oku",
    kind: "saldiri",
    line: "Avucunda sarı bir ışık toplayıp okuna aktarır; ok fener gibi yanarak hedefi deler.",
    steps: [{ clip: "hazir", dur: 0.3 }, { clip: "saldiri2" }, { clip: "hazir", dur: 0.4 }],
    fx: (at) => [
      { kind: "toplama", at: at(1, 0.1), end: at(1, Y.guclu), hand: "R", ramp: "fener", size: 0.75 },
      { kind: "muhur", at: at(1, 0.5), end: at(1, Y.guclu), flare: at(1, Y.guclu), hand: "L", size: 1.2, ramp: "fener" },
      { kind: "ok", at: at(1, Y.guclu), dur: flight(M.target.ahead, 58), hand: "L", ahead: M.target.ahead, up: TARGET, style: "yildiz", ramp: "fener" },
      { kind: "darbe", at: at(1, Y.guclu) + flight(M.target.ahead, 58), ahead: M.target.ahead - 0.8, power: 1, ramp: "fener" },
    ],
  },
  {
    id: "davul-kubbesi",
    hero: "utkumataraci",
    name: "Davul Kubbesi",
    kind: "savunma",
    line: "Yayını göğe kaldırır, davulu gibi gümbürdeyen sarı bir kubbe gerer; ayaz içindekilere işlemez.",
    facing: "on",
    steps: [{ clip: "koruma" }, { clip: "hazir", dur: 0.3 }],
    fx: () => [{ kind: "kubbe", at: Y.kubbe, end: 2.05, radius: 6.4, ramp: "fener" }],
  },
  {
    id: "altin-yagmur",
    hero: "utkumataraci",
    name: "Altın Yağmur",
    kind: "imza",
    line: "Göğe tek ok atar; ok yedi sarı kıvılcıma bölünür, her biri bir hedefin üstüne düşer.",
    steps: [{ clip: "hazir", dur: 0.3 }, { clip: "yetenek" }, { clip: "hazir", dur: 0.55 }, { clip: "zafer" }],
    fx: (at) => {
      const release = at(1, Y.goge);
      const up = flight(30, 66);
      return [
        { kind: "muhur", at: at(1, 0.7), end: release, flare: release, hand: "L", size: 1.6, sky: true, ramp: "fener" },
        { kind: "ok", at: release, dur: up, hand: "L", ahead: 12, up: 28, style: "yildiz", ramp: "fener" },
        { kind: "takimyildiz", at: release + up, origin: { ahead: 12, up: 28 }, up: 22, targets: STAR_TARGETS, ramp: "fener" },
      ];
    },
  },

  // ── Alev Hatun: sol avucunda ateş küresi, sağ eli boş; sırtında alev kanatları ──
  {
    id: "kor-atisi",
    hero: "bintas",
    name: "Kor Atışı",
    kind: "dovus",
    line: "Avucundan iki kor fırlatır, ardından ateş küresiyle kuklayı tutuşturur.",
    steps: [{ clip: "hazir", dur: 0.3 }, { clip: "saldiri1" }, { clip: "saldiri1" }, { clip: "saldiri2" }, { clip: "hazir", dur: 0.4 }],
    fx: (at) => [
      { kind: "ok", at: at(1, A.kor), dur: flight(B.dummy.ahead, 48), hand: "R", ahead: B.dummy.ahead, up: BODY + 0.4, left: -0.4, style: "kor" },
      { kind: "ok", at: at(2, A.kor), dur: flight(B.dummy.ahead, 48), hand: "R", ahead: B.dummy.ahead, up: BODY - 0.4, left: 0.4, style: "kor" },
      { kind: "toplama", at: at(3, 0.1), end: at(3, A.firlat), hand: "R", ramp: "alev", size: 1.1 },
      { kind: "ok", at: at(3, A.firlat), dur: flight(B.dummy.ahead, 30), hand: "R", ahead: B.dummy.ahead, up: BODY, style: "ates" },
      { kind: "darbe", at: at(3, A.firlat) + flight(B.dummy.ahead, 30), ahead: B.dummy.ahead - 0.8, power: 1.4, ramp: "alev" },
    ],
  },
  {
    id: "bin-tas-ocagi",
    hero: "bintas",
    name: "Bin Taş Ocağı",
    kind: "imza",
    line: "Avuçlarını yere koyar; bin küçük kor taşı saçılır, çevresinde sönmeyen sıcak bir halka yanar.",
    facing: "on",
    steps: [{ clip: "hazir", dur: 0.3 }, { clip: "yetenek" }, { clip: "hazir", dur: 0.4 }],
    fx: (at) => [
      { kind: "darbe", at: at(1, A.avuc), ahead: 1.2, power: 0.7, ramp: "alev", soft: true },
      { kind: "kor-halkasi", at: at(1, A.avuc), end: at(2, 0.4) + 2.2, radius: 6.8, hand: "R" },
      { kind: "kanat", at: at(1, A.kalkis - 0.05), end: at(1, 2.45), size: 0.85 },
    ],
  },
  {
    id: "alev-kanatlari",
    hero: "bintas",
    name: "Alev Kanatları",
    kind: "savunma",
    line: "Kanatlarını açar; sıcak bir rüzgâr çevresindekileri sarar.",
    facing: "on",
    steps: [{ clip: "koruma" }, { clip: "hazir", dur: 0.35 }],
    fx: () => [{ kind: "kanat", at: A.kanat - 0.08, end: 2.0, size: 1.3 }],
  },
  {
    id: "ates-kuresi",
    hero: "bintas",
    name: "Ateş Küresi",
    kind: "saldiri",
    line: "Avucundaki küreyi büyütüp fırlatır; değdiği düşman alev alev yanar.",
    steps: [{ clip: "hazir", dur: 0.3 }, { clip: "saldiri2" }, { clip: "hazir", dur: 0.4 }],
    fx: (at) => [
      { kind: "toplama", at: at(1, 0.05), end: at(1, A.firlat), hand: "R", ramp: "alev", size: 1.5 },
      { kind: "ok", at: at(1, A.firlat), dur: flight(B.dummy.ahead, 30), hand: "R", ahead: B.dummy.ahead, up: BODY, style: "ates" },
      { kind: "darbe", at: at(1, A.firlat) + flight(B.dummy.ahead, 30), ahead: B.dummy.ahead - 0.8, power: 1.8, ramp: "alev" },
    ],
  },
  {
    id: "ocak-sifasi",
    hero: "bintas",
    name: "Ocak Şifası",
    kind: "destek",
    line: "Avuçlarını toprağa koyar; ocağın sıcağı yeşil bir ışık olup çevresine yayılır, yaralar kapanır, üşüyenler ısınır.",
    facing: "on",
    steps: [{ clip: "hazir", dur: 0.3 }, { clip: "yetenek" }, { clip: "hazir", dur: 0.4 }],
    fx: (at) => [
      { kind: "toplama", at: at(1, 0.05), end: at(1, A.avuc), hand: "R", ramp: "sifa", size: 1.1 },
      { kind: "sifa", at: at(1, A.avuc), end: at(2, 0.4) + 0.6, radius: 6.5 },
      // Kalkarken gökten inen ışık sütunu ve yerde ışınlar (kuklaya değmez).
      { kind: "darbe", at: at(1, A.kalkis), ahead: 0, power: 0.9, ramp: "sifa", pillar: true, soft: true },
    ],
  },

  // ── Takipçilerin sınıf setleri: sınıfın üç yeteneği ve bir talim. Tek ve kısa efekt; renk takipçinin nadirliğinden
  // (gösterinin tint'i, RARITY_RAMP). Kuklalar yok: hedefler gösterinin başladığı yerden öne doğru. ──

  // Kalkaneri: sağ elde kılıç, sol kolda kalkan.
  {
    id: "kalkan-duvari",
    hero: "kalkaneri",
    name: "Kalkan Duvarı",
    kind: "savunma",
    line: "Kalkanını kaldırır; çevresinde rüzgârı ve buzu geçirmeyen bir kubbe belirir.",
    facing: "on",
    steps: [{ clip: "koruma" }, { clip: "hazir", dur: 0.35 }],
    fx: () => [{ kind: "kubbe", at: K.demet, end: 1.95, radius: 5.2, ramp: CLASS_RAMP }],
  },
  {
    id: "oba-narasi",
    hero: "kalkaneri",
    name: "Oba Narası",
    kind: "destek",
    line: "Kılıcını göğe kaldırıp seslenir; sesi yerde halka halka yayılır, korkanlara cesaret verir.",
    facing: "on",
    steps: [{ clip: "hazir", dur: 0.3 }, { clip: "zafer" }, { clip: "hazir", dur: 0.4 }],
    fx: (at) => [
      { kind: "darbe", at: at(1, NARA), ahead: RING_AHEAD, power: 0.75, ramp: CLASS_RAMP, soft: true },
      { kind: "darbe", at: at(1, NARA + 0.45), ahead: RING_AHEAD, power: 1.1, ramp: CLASS_RAMP, soft: true },
    ],
  },
  {
    id: "buz-kirici",
    hero: "kalkaneri",
    name: "Buz Kırıcı",
    kind: "saldiri",
    line: "Kılıcını tepeden indirir; yolu kapatan buz kütlesi paramparça olur.",
    steps: [{ clip: "hazir", dur: 0.3 }, { clip: "saldiri2" }, { clip: "hazir", dur: 0.45 }],
    fx: (at) => [
      { kind: "darbe", at: at(1, K.tepeden), ahead: MELEE, power: 1.2, ramp: CLASS_RAMP },
      { kind: "toz", at: at(1, K.tepeden), ahead: MELEE, size: 1.1 },
    ],
  },
  {
    id: "kilic-talimi",
    hero: "kalkaneri",
    name: "Kılıç Talimi",
    kind: "dovus",
    line: "Yandan bir kesik, ardından tepeden iniş.",
    steps: [{ clip: "hazir", dur: 0.35 }, { clip: "saldiri1" }, { clip: "saldiri2" }, { clip: "hazir", dur: 0.45 }],
    fx: (at) => [
      { kind: "darbe", at: at(1, K.yatay), ahead: MELEE - 0.3, power: 0.55, ramp: CLASS_RAMP },
      { kind: "darbe", at: at(2, K.tepeden), ahead: MELEE, power: 0.9, ramp: CLASS_RAMP },
    ],
  },

  // Okyeli: yay sol elde, çeken el sağ.
  {
    id: "halat-oku",
    hero: "okyeli",
    name: "Halat Oku",
    kind: "saldiri",
    line: "Yayını sonuna kadar gerer; ok uzaktaki kıyıya saplanır, halat köprüsünün ucunu tutturur.",
    steps: [{ clip: "hazir", dur: 0.3 }, { clip: "saldiri2" }, { clip: "hazir", dur: 0.4 }],
    fx: (at) => {
      const dur = flight(LONG_SHOT, 56);
      return [
        { kind: "ok", at: at(1, Y.guclu), dur, hand: "L", ahead: LONG_SHOT, up: 1.6, style: "ok", ramp: CLASS_RAMP },
        { kind: "darbe", at: at(1, Y.guclu) + dur, ahead: LONG_SHOT - 0.4, power: 0.6, ramp: CLASS_RAMP, soft: true },
      ];
    },
  },
  {
    id: "buz-oku",
    hero: "okyeli",
    name: "Buz Oku",
    kind: "saldiri",
    line: "Çabucak gerip bırakır; ok yolu kapatan sarkıtı kırar.",
    steps: [{ clip: "hazir", dur: 0.3 }, { clip: "saldiri1" }, { clip: "hazir", dur: 0.4 }],
    fx: (at) => {
      const dur = flight(SHOT, 60);
      return [
        { kind: "ok", at: at(1, Y.hizli), dur, hand: "L", ahead: SHOT, up: TARGET, style: "ok", ramp: CLASS_RAMP },
        { kind: "darbe", at: at(1, Y.hizli) + dur, ahead: SHOT - 0.6, power: 0.8, ramp: CLASS_RAMP, soft: true },
      ];
    },
  },
  {
    id: "kartal-gozu",
    hero: "okyeli",
    name: "Kartal Gözü",
    kind: "destek",
    line: "Ufku tarar; görüşü halka halka genişler, sisin ve karın ardındaki patikayı görür.",
    facing: "on",
    steps: [{ clip: "hazir", dur: 0.3 }, { clip: "gozlem", dur: 2.6 }, { clip: "hazir", dur: 0.4 }],
    fx: (at) => [
      { kind: "darbe", at: at(1, 0.7), ahead: RING_AHEAD, power: 0.7, ramp: CLASS_RAMP, soft: true },
      { kind: "darbe", at: at(1, 1.5), ahead: RING_AHEAD, power: 1.1, ramp: CLASS_RAMP, soft: true },
    ],
  },
  {
    id: "ok-talimi",
    hero: "okyeli",
    name: "Ok Talimi",
    kind: "dovus",
    line: "Hedefe hızlı bir atış, ardından geri sıçrayış.",
    steps: [{ clip: "hazir", dur: 0.3 }, { clip: "saldiri1" }, { clip: "kacis" }, { clip: "hazir", dur: 0.4 }],
    fx: (at) => [
      { kind: "ok", at: at(1, Y.hizli), dur: flight(SHOT, 62), hand: "L", ahead: SHOT, up: TARGET, style: "ok", ramp: CLASS_RAMP },
      { kind: "toz", at: at(2, KC.kon), ahead: -1.1, size: 0.9 },
    ],
    dashes: (at) => [hop(at, 2)],
  },

  // Ocakcan (ve büyücü-şifacı): asa sağ elde, sol el boş.
  {
    id: "ocak-cayi",
    hero: "ocakcan",
    name: "Ocak Çayı",
    kind: "destek",
    line: "Yere çömelip ocağı canlandırır; avucunda sıcak bir ışık toplanır, buharı çevresini ısıtır.",
    facing: "on",
    steps: [{ clip: "hazir", dur: 0.3 }, { clip: "yetenek" }, { clip: "hazir", dur: 0.4 }],
    fx: (at) => [
      { kind: "darbe", at: at(1, A.avuc), ahead: RING_AHEAD, power: 0.5, ramp: CLASS_RAMP, soft: true },
      { kind: "toplama", at: at(1, 1.2), end: at(1, 2.3), hand: "R", ramp: CLASS_RAMP, size: 0.9 },
    ],
  },
  {
    id: "oba-davulu",
    hero: "ocakcan",
    name: "Oba Davulu",
    kind: "destek",
    line: "Kollarını açar; davulunun ritmi yerde halka halka yayılır, herkes aynı adımda buluşur.",
    facing: "on",
    steps: [{ clip: "koruma" }, { clip: "hazir", dur: 0.35 }],
    fx: () => DRUM_BEATS.map((t, i): FxEvent => ({ kind: "darbe", at: t, ahead: RING_AHEAD, power: 0.6 + i * 0.2, ramp: CLASS_RAMP, soft: true })),
  },
  {
    id: "fener-isigi",
    hero: "ocakcan",
    name: "Fener Işığı",
    kind: "destek",
    line: "Asasını göğe kaldırır; ucunda karanlığı dağıtan bir ışık küresi yanar.",
    facing: "on",
    steps: [{ clip: "hazir", dur: 0.3 }, { clip: "zafer" }, { clip: "hazir", dur: 0.4 }],
    fx: (at) => [
      { kind: "toplama", at: at(1, 0.45), end: at(1, 1.9), hand: "R", ramp: CLASS_RAMP, size: 1.3, tip: STAFF_TIP },
      { kind: "darbe", at: at(1, 1.9), ahead: RING_AHEAD, power: 0.7, ramp: CLASS_RAMP, soft: true },
    ],
  },
  {
    id: "asa-talimi",
    hero: "ocakcan",
    name: "Asa Talimi",
    kind: "dovus",
    line: "Asayla dürter, ardından iki elle ağır bir vuruş indirir.",
    steps: [{ clip: "hazir", dur: 0.3 }, { clip: "saldiri1" }, { clip: "saldiri2" }, { clip: "hazir", dur: 0.4 }],
    fx: (at) => [
      { kind: "darbe", at: at(1, A.kor), ahead: STAFF_REACH, power: 0.5, ramp: CLASS_RAMP },
      { kind: "toplama", at: at(2, 0.1), end: at(2, A.firlat), hand: "R", ramp: CLASS_RAMP, size: 0.7 },
      { kind: "darbe", at: at(2, A.firlat), ahead: STAFF_REACH + 0.6, power: 0.9, ramp: CLASS_RAMP },
    ],
  },
];

export const SKILLS: Readonly<Record<SkillId, Skill>> = Object.fromEntries(SPECS.map((s) => [s.id, buildSkill(s)])) as Record<SkillId, Skill>;

/** Bir sahibin (kahraman, kişiye özel yoldaş ya da sınıf) yetenekleri: önce sırayla yetenekleri, en sonda dövüş dizisi. */
export function skillsOf(owner: SkillOwner): Skill[] {
  const all = SPECS.filter((s) => s.hero === owner).map((s) => SKILLS[s.id]);
  return [...all.filter((s) => s.kind !== "dovus"), ...all.filter((s) => s.kind === "dovus")];
}

/** Sınıfların ortak setleri (takipçiler): üç sınıf yeteneği ve en sonda talim. */
export const CLASS_SKILLS: Readonly<Record<ClassId, readonly Skill[]>> = {
  kalkaneri: skillsOf("kalkaneri"),
  okyeli: skillsOf("okyeli"),
  ocakcan: skillsOf("ocakcan"),
};

type SkillHolder = Pick<Character, "id" | "class">;

/** Karakterin seti: kahramanlara ve kişiye özel yoldaşlara kendi özel setleri, diğer herkese sınıfının seti. */
export function skillsFor(c: SkillHolder): readonly Skill[] {
  return isActor(c.id) ? skillsOf(c.id) : CLASS_SKILLS[c.class.id];
}

/** Karakter bu yeteneği oynayabilir mi (kendi seti ya da sınıfının seti)? */
export function canPerform(c: SkillHolder, skill: SkillId): boolean {
  const owner = SKILLS[skill].hero;
  return isActor(c.id) ? owner === c.id : owner === c.class.id;
}

/** Gösterinin rengi: sınıf setleri takipçinin nadirliğiyle boyanır; özel setlerin renkleri kendinden (null). */
export function performanceTint(c: Pick<Character, "id" | "rarity">, skill: SkillId): Ramp | null {
  return isClassOwner(SKILLS[skill].hero) && !isActor(c.id) ? RARITY_RAMP[c.rarity] : null;
}

/** Efektleri verilen renge boyar (ateş ve kor okları kendi alev rengini korur). */
export function tintFx(fx: readonly FxEvent[], tint: Ramp | null | undefined): readonly FxEvent[] {
  if (!tint) return fx;
  return fx.map((e) => ("ramp" in e && !(e.kind === "ok" && (e.style === "ates" || e.style === "kor")) ? { ...e, ramp: tint } : e));
}

/** Kadrodaki yetenek adından ("Gün Kılıcı") yetenek. */
export function skillByName(hero: string, name: string): Skill | null {
  const wanted = name.trim().toLocaleLowerCase("tr");
  return Object.values(SKILLS).find((s) => s.hero === hero && s.name.toLocaleLowerCase("tr") === wanted) ?? null;
}

export const isSkillId = (id: string): id is SkillId => id in SKILLS;

// ── Gösteri ────────────────────────────────────────────────────────

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

/** Sahnedeki bir gösteri (storyRuntime → performances). */
export interface Performance {
  /** Her gösterinin kendi numarası (efektler buna göre kurulur). */
  id: number;
  /** Gösteriyi yapan karakterin kimliği (kahraman, kişiye özel yoldaş ya da takipçi). */
  hero: string;
  skill: SkillId;
  /** Efektlerin rengi (sınıf setinde takipçinin nadirliği); null: yeteneğin kendi rengi. */
  tint: Ramp | null;
  /** Başladığı an (dünya saati, saniye). Stüdyo her karede videonun saatine göre yeniden yazar. */
  start: number;
  /** Kahramanın gösteriye başladığı yer (y: zemin) ve yön; ilk karede AnimatedHero yazar. */
  anchor: { x: number; y: number; z: number; yaw: number } | null;
  /** Ellerin dünyadaki yeri (AnimatedHero her karede yazar). */
  hands: { L: Vec3Like; R: Vec3Like };
  /**
   * Başın tepesi, yerden (dünya birimi; crown.ts): kubbe ve kalkan bunun üstüne çıkar. Yeri belirlenirken modeli çizen
   * yazar; 0 ise henüz bilinmiyor (efekt en uzun boyu alır).
   */
  crown: number;
  /**
   * Önce şeridine (ya da açık bir yere) koşar: yol ve koşu hızı. Koşu bitince gösteri başlar (start koşu süresi kadar
   * ileri alınır; lead bunu tutar, stüdyo videonun saatini yazarken ekler).
   */
  run: { path: { x: number; y: number }[]; cum: number[]; speed: number } | null;
  /** Çok uzaktaysa koşmaz, Kut ışığıyla gelir: ışık sütununda kaybolduğu yer (gidişte) ve dönüşte de ışıkla gider. */
  blink: { x: number; z: number } | null;
  blinkBack: boolean;
  /** Gün düzenindeki talimden geliyorsa o parçanın başladığı an (günün saniyesi); çekmece ya da stüdyodan geldiyse null. */
  drill: number | null;
  lead: number;
  /** Gösteriden sonra işine dönüş süresi (saniye). */
  back: number;
  /**
   * Stüdyo: kahraman gösteri yerinde belirir (koşu ve ışıkla geliş yok; sahne geçişinin ışığı örter), başlamadan önce
   * orada hazır bekler, bitince de after saniye bekler; işine dönüşü ondan sonra. Yoksa oyundaki gibi.
   */
  stay?: { after: number };
}

export interface PerformanceFrame {
  clip: HeroClip;
  clipTime: number;
  /** Bakış yönü, başladığı yöne göre (radyan). */
  turn: number;
  /** Başladığı yerden öne kayma (dünya birimi). */
  ahead: number;
  /** 0: gösteri sürüyor. 0–1: bitti, kahraman gün düzenindeki yerine yetişiyor. */
  catchUp: number;
}

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** Gösterinin u. saniyesindeki karesi (başlamadıysa ya da kahraman işine döndüyse null). back: dönüş süresi. */
export function performanceFrame(skill: Skill, u: number, out?: PerformanceFrame, back = CATCH_UP): PerformanceFrame | null {
  if (u < 0 || u >= skill.length + back) return null;
  const f = out ?? { clip: "hazir", clipTime: 0, turn: 0, ahead: 0, catchUp: 0 };
  const steps = skill.steps;
  let step = steps[steps.length - 1];
  for (const s of steps) {
    if (u < s.t1) {
      step = s;
      break;
    }
  }
  f.clip = step.clip;
  f.clipTime = Math.min(u, step.t1) - step.t0;
  f.turn = step.turn;
  let ahead = 0;
  // Atılışlar kliplerin kök kemiğiyle aynı yumuşak geçişle (Blender: blend_poses → smoothstep).
  for (const d of skill.dashes) ahead += d.distance * smooth((u - d.from) / Math.max(1e-6, d.to - d.from));
  f.ahead = ahead;
  // Dönüş: kısa dönüşte yumuşak, uzun koşuda adımlar eşit hızda.
  const k = (u - skill.length) / back;
  f.catchUp = u < skill.length ? 0 : (back > CATCH_UP * 1.5 ? Math.min(1, k) : smooth(k)) * 0.999 + 0.001;
  return f;
}

/** Ekran sarsıntısının gücü (0: yok): vuruştan sonra hızla söner. */
export function shakeAt(skill: Skill, u: number): number {
  let amount = 0;
  for (const h of skill.hits) {
    const d = u - h.at;
    if (d >= 0 && d < 0.45) amount += h.power * Math.exp(-d * 11);
  }
  return Math.min(2.5, amount);
}

/** Talim meydanında kahramanın bu yetenek için durduğu yer ve yönü. */
export function trainingStand(field: Field, hero: ArrivalHeroId, skill: Skill): { x: number; z: number; yaw: number } {
  const p = lanePoint(field, hero, skill.stand);
  return { x: p.x, z: p.z, yaw: field.yaw + skill.stand.turn };
}

type Open = (px: number, pz: number) => boolean;

/** Meydan yoksa gösterinin yönü: saldırı yandan (kameraya 3/4 dönük), kubbe ve kanat önden görünsün. */
export function chooseYaw(x: number, z: number, toCamera: number, skill: Skill, open: Open): number {
  return bestYaw(x, z, toCamera, skill, open).yaw;
}

/** Yönün açıklığı (0–1): efektlerin yere değdiği noktalardan kaçı açık. */
function clearness(x: number, z: number, yaw: number, skill: Skill, open: Open): number {
  const anchor = { x, y: 0, z, yaw };
  let ok = 0;
  for (const m of skill.clearance) {
    const p = placeAt(anchor, m.ahead, m.left, 0, m.turn);
    if (open(p.x, p.z)) ok++;
  }
  return skill.clearance.length ? ok / skill.clearance.length : 1;
}

/** Adaylar arasından tamamen açık ilk yön; yoksa en açık olanı. */
function bestYaw(x: number, z: number, toCamera: number, skill: Skill, open: Open): { yaw: number; score: number } {
  // Son çare: kameradan biraz uzağa dönük (sırtı yarı görünür ama efekt kapanmaz).
  const side = skill.facing === "yan" ? [1.15, -1.15, 0.7, -0.7, 1.6, -1.6, 2.1, -2.1] : [0.45, -0.45, 0.9, -0.9, 1.4, -1.4];
  let best = { yaw: toCamera + side[0], score: -1 };
  for (const offset of side) {
    const yaw = toCamera + offset;
    const score = clearness(x, z, yaw, skill, open);
    if (score >= 1) return { yaw, score };
    if (score > best.score) best = { yaw, score };
  }
  return best;
}

export interface Stage {
  x: number;
  z: number;
  yaw: number;
  /** Kahraman yerinden kalkıp oraya koşmalı mı? */
  moved: boolean;
}

/**
 * Meydan yoksa gösterinin sahnesi: kahramanın durduğu yer uygunsa orası, değilse (çadırların arası, kapının ardı)
 * yakında önü açık bir yer; kahraman önce oraya koşar. En yakın tamamen açık yer seçilir.
 */
export function chooseStage(x: number, z: number, toCamera: (px: number, pz: number) => number, skill: Skill, open: Open): Stage {
  const here = bestYaw(x, z, toCamera(x, z), skill, open);
  if (here.score >= 1) return { x, z, yaw: here.yaw, moved: false };
  let best = { x, z, yaw: here.yaw, score: here.score, moved: false };
  for (const r of [10, 16, 23, 31, 40]) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const sx = x + Math.sin(a) * r;
      const sz = z + Math.cos(a) * r;
      if (!open(sx, sz)) continue;
      const c = bestYaw(sx, sz, toCamera(sx, sz), skill, open);
      if (c.score > best.score + 0.05) best = { x: sx, z: sz, yaw: c.yaw, score: c.score, moved: true };
    }
    if (best.score >= 1) break;
  }
  return { x: best.x, z: best.z, yaw: best.yaw, moved: best.moved };
}

/** Gösterinin dünyadaki bir yeri: başladığı yer ve yönden öne, sola, yukarı (dünya birimi). */
export function placeAt(anchor: { x: number; y: number; z: number; yaw: number }, ahead: number, left: number, up: number, turn = 0, out?: Vec3Like): Vec3Like {
  const yaw = anchor.yaw + turn;
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  // Modelin solu yerelde +x: yaw kadar dönünce (cos, −sin).
  const lx = Math.cos(yaw);
  const lz = -Math.sin(yaw);
  const p = out ?? { x: 0, y: 0, z: 0 };
  p.x = anchor.x + fx * ahead + lx * left;
  p.y = anchor.y + up;
  p.z = anchor.z + fz * ahead + lz * left;
  return p;
}
