import { describe, expect, it } from "vitest";
import { CAST } from "../../content/cast";
import { ARRIVAL_ORDER } from "../../content/story";
import { CLASSES } from "../../content/classes";
import { SPECIAL_MODEL_IDS } from "../../content/specialFollowers";
import { CLASS_IDS, type Character, type ClassId, type Rarity } from "../../types";
import { ALL_CLIPS } from "./clips";
import {
  canPerform,
  CATCH_UP,
  CLASS_KIT,
  CLASS_SKILLS,
  chooseYaw,
  CONSTELLATION,
  fxEndOf,
  HERO_KIT,
  isHeroActor,
  performanceFrame,
  performanceTint,
  placeAt,
  shakeAt,
  skillByName,
  SKILLS,
  skillsFor,
  skillsOf,
  starImpact,
  tintFx,
  trainingStand,
} from "./combat";
import { EGETUNCE_LANE, HIT_RADIUS, LANE_PROPS, lanePoint, MHELLINGTR_LANE, type Field } from "./training";

const all = Object.values(SKILLS);
const field: Field = { origin: { x: 1000, z: 500 }, yaw: Math.PI / 2 };

/** İsabetin talim meydanındaki yeri (kahramanın gösteriye başladığı yer ve yönden). */
function impactOnField(skillId: keyof typeof SKILLS, i: number) {
  const skill = SKILLS[skillId];
  if (!isHeroActor(skill.hero)) throw new Error(`${skillId} kahramanın değil`);
  const stand = trainingStand(field, skill.hero, skill);
  const h = skill.impacts[i];
  const p = placeAt({ x: stand.x, y: 0, z: stand.z, yaw: stand.yaw }, h.ahead, h.left, h.up);
  return { x: p.x, z: p.z, kind: h.kind };
}

/** Kahramanın şeridindeki en yakın hedefe uzaklık. */
function nearestProp(hero: (typeof ARRIVAL_ORDER)[number], p: { x: number; z: number }) {
  return Math.min(...LANE_PROPS[hero].filter((q) => q.kind !== "buz-tasi").map((q) => {
    const w = lanePoint(field, hero, q);
    return Math.hypot(w.x - p.x, w.z - p.z);
  }));
}

describe("kahraman yetenekleri", () => {
  it("kadrodaki her yeteneğin dünyada bir gösterisi var, adları aynı", () => {
    for (const id of ARRIVAL_ORDER) {
      const hero = CAST.find((c) => c.id === id);
      const names = (hero?.specialAbilities ?? []).map((a) => a.split(": ")[0]);
      expect(names.length).toBeGreaterThan(0);
      for (const name of names) expect(skillByName(id, name)?.hero).toBe(id);
      // Her kahramanın bir imza yeteneği ve bir dövüş dizisi var; dövüş en sonda.
      const list = skillsOf(id);
      expect(list.filter((s) => s.kind === "imza")).toHaveLength(1);
      expect(list[list.length - 1].kind).toBe("dovus");
    }
  });

  it("adımlar boşluksuz art arda, efektler gösteri içinde başlar", () => {
    for (const s of all) {
      expect(s.steps[0].t0).toBe(0);
      for (let i = 1; i < s.steps.length; i++) expect(s.steps[i].t0).toBeCloseTo(s.steps[i - 1].t1);
      expect(s.length).toBeCloseTo(s.steps[s.steps.length - 1].t1);
      for (const e of s.fx) {
        expect(e.at).toBeGreaterThanOrEqual(0);
        expect(e.at).toBeLessThan(s.length);
        expect(fxEndOf(e)).toBeLessThanOrEqual(s.fxEnd);
      }
      expect(s.length).toBeLessThan(7);
    }
  });

  it("saldırıların her isabeti talim meydanında kahramanın kendi şeridindeki bir hedefe düşer", () => {
    for (const s of all) {
      const hero = s.hero;
      if (!isHeroActor(hero)) continue;
      s.impacts.forEach((_, i) => {
        const p = impactOnField(s.id, i);
        expect(nearestProp(hero, p), `${s.id} isabet ${i}`).toBeLessThan(HIT_RADIUS);
      });
    }
    // Saldırı yetenekleri bir şeye değer.
    for (const id of ["kilic-dizisi", "gun-kilici", "alp-atilimi", "uyumayan-gozler", "seri-atis", "yildiz-oku", "takimyildiz-atisi", "kor-atisi", "ates-kuresi"] as const) {
      expect(SKILLS[id].impacts.length, id).toBeGreaterThan(0);
    }
  });

  it("Gün Kılıcı'nın yolu önündeki iki kuklayı sırayla yakar", () => {
    const sun = SKILLS["gun-kilici"];
    const burns = sun.impacts.filter((h) => h.kind === "yanma");
    expect(burns.map((h) => h.ahead)).toEqual([EGETUNCE_LANE.near.ahead, EGETUNCE_LANE.far.ahead]);
    expect(burns[1].at).toBeGreaterThan(burns[0].at);
    // Kılıç 1,72'de yere iner, yol oradan başlar.
    expect(sun.fx.find((e) => e.kind === "darbe")?.at).toBeCloseTo(sun.steps[1].t0 + 1.72);
  });

  it("Lavanta Kalkanı: buz taşından gelen her mermi kalkana değdiği anda çarpar, sonra geri seker", () => {
    const shield = SKILLS["lavanta-kalkani"];
    const wall = shield.fx.find((e) => e.kind === "kalkan");
    const shards = shield.fx.filter((e) => e.kind === "buz-mermisi");
    if (!wall || wall.kind !== "kalkan") throw new Error("kalkan yok");
    expect(shards).toHaveLength(wall.hits.length);
    shards.forEach((e, i) => {
      if (e.kind !== "buz-mermisi") return;
      expect(e.at + e.dur).toBeCloseTo(wall.hits[i].at);
      expect(e.from.ahead).toBe(EGETUNCE_LANE.totem.ahead);
      expect(e.to.ahead).toBe(wall.ahead);
      // Kalkan çarpışmadan önce kurulmuş, sonra da duruyor.
      expect(wall.hits[i].at).toBeGreaterThan(wall.at + 0.3);
      expect(wall.hits[i].at).toBeLessThan(wall.end);
    });
    expect(shield.hits.filter((h) => h.power === 0.4)).toHaveLength(wall.hits.length);
  });

  it("ok atışı klipte okun bırakıldığı anda (Blender anahtar kareleriyle aynı), oklar hedefe saplanır", () => {
    const star = SKILLS["yildiz-oku"];
    expect(star.fx.find((e) => e.kind === "ok")?.at).toBeCloseTo(star.steps[1].t0 + 1.29);
    expect(star.impacts.some((h) => h.kind === "ok" && h.ahead === MHELLINGTR_LANE.target.ahead)).toBe(true);
    const sky = SKILLS["takimyildiz-atisi"];
    expect(sky.fx.find((e) => e.kind === "ok")?.at).toBeCloseTo(sky.steps[1].t0 + 1.75);
    expect(SKILLS["seri-atis"].impacts.filter((h) => h.kind === "ok")).toHaveLength(3);
  });

  it("takımyıldızın yedi yıldızı sırayla düşer, her biri bir hedefe", () => {
    const sky = SKILLS["takimyildiz-atisi"];
    const c = sky.fx.find((e) => e.kind === "takimyildiz");
    if (!c || c.kind !== "takimyildiz") throw new Error("takımyıldız yok");
    expect(c.targets).toHaveLength(CONSTELLATION.count);
    const stars = sky.impacts.filter((h) => h.kind === "vurus");
    expect(stars).toHaveLength(CONSTELLATION.count);
    stars.forEach((h, i) => expect(h.at).toBeCloseTo(c.at + starImpact(i)));
  });
});

describe("gösteri karesi", () => {
  it("adımın klibini ve klip zamanını verir; bitince kahraman yerine yetişir, sonra null", () => {
    const s = SKILLS["kilic-dizisi"];
    expect(performanceFrame(s, -0.1)).toBeNull();
    const f = performanceFrame(s, s.steps[1].t0 + 0.32)!;
    expect(f.clip).toBe("saldiri1");
    expect(f.clipTime).toBeCloseTo(0.32);
    expect(f.catchUp).toBe(0);
    const late = performanceFrame(s, s.length + CATCH_UP / 2)!;
    expect(late.catchUp).toBeGreaterThan(0.3);
    expect(late.catchUp).toBeLessThan(0.7);
    expect(performanceFrame(s, s.length + CATCH_UP)).toBeNull();
    // Uzun dönüş: eşit hızla koşar, süre boyunca sürer.
    expect(performanceFrame(s, s.length + 4, undefined, 6)!.catchUp).toBeCloseTo(4 / 6, 2);
  });

  it("geri sıçrama kök kemiğinin kaymasını gösteri yerinden geri alır; atılış ileri taşır", () => {
    const hop = SKILLS["kilic-dizisi"];
    expect(performanceFrame(hop, hop.steps[3].t0 + 0.4)!.ahead).toBeCloseTo(0);
    expect(performanceFrame(hop, hop.length - 0.01)!.ahead).toBeCloseTo(-0.62 * 1.8);
    const dash = SKILLS["alp-atilimi"];
    expect(performanceFrame(dash, dash.length - 0.01)!.ahead).toBeCloseTo(6.2);
  });

  it("Uyumayan Gözler'de kahraman arkasındaki kuklaya döner", () => {
    const s = SKILLS["uyumayan-gozler"];
    expect(performanceFrame(s, 0.5)!.turn).toBe(0);
    const turn = performanceFrame(s, s.steps[2].t0 + 0.1)!.turn;
    expect(turn).toBeCloseTo(Math.atan2(EGETUNCE_LANE.back.left, EGETUNCE_LANE.back.ahead));
    expect(Math.abs(turn)).toBeGreaterThan(Math.PI / 2);
  });

  it("sarsıntı vuruşta başlar ve kısa sürede söner", () => {
    const s = SKILLS["gun-kilici"];
    const hit = s.hits[0].at;
    expect(shakeAt(s, hit - 0.05)).toBe(0);
    expect(shakeAt(s, hit + 0.01)).toBeGreaterThan(1.5);
    expect(shakeAt(s, hit + 0.3)).toBeLessThan(shakeAt(s, hit + 0.05));
    expect(shakeAt(s, s.fxEnd)).toBe(0);
  });
});

describe("gösterinin yeri", () => {
  const anchor = { x: 100, y: 5, z: 200, yaw: 0 };

  it("öne +z, sola +x (modelin solu)", () => {
    expect(placeAt(anchor, 10, 0, 2)).toEqual({ x: 100, y: 7, z: 210 });
    const left = placeAt(anchor, 0, 3, 0);
    expect(left.x).toBeCloseTo(103);
    expect(left.z).toBeCloseTo(200);
    expect(placeAt(anchor, 4, 0, 0, Math.PI).z).toBeCloseTo(196);
  });

  it("talim meydanında her kahraman kendi şeridinde; Alp Atılımı şeridin gerisinden başlar", () => {
    for (const hero of ARRIVAL_ORDER) {
      const s = skillsOf(hero)[0];
      const st = trainingStand(field, hero, s);
      const lane = lanePoint(field, hero, { ahead: 0, left: 0 });
      expect(Math.hypot(st.x - lane.x, st.z - lane.z)).toBeLessThan(0.01);
      expect(st.yaw).toBeCloseTo(field.yaw);
    }
    const dash = trainingStand(field, "egetunce", SKILLS["alp-atilimi"]);
    expect(dash.x).toBeCloseTo(field.origin.x - 7);
  });

  it("meydan yoksa önü açık yönü seçer: saldırı kameraya yandan, kubbe önden", () => {
    const attack = SKILLS["ates-kuresi"];
    const yaw = chooseYaw(0, 0, 0, attack, (px) => px >= -0.01);
    expect(Math.sin(yaw)).toBeGreaterThan(0.6);
    expect(Math.abs(chooseYaw(0, 0, 0, SKILLS["gok-kubbe"], () => true))).toBeLessThan(0.5);
    expect(Number.isFinite(chooseYaw(0, 0, 0, attack, () => false))).toBe(true);
  });

  it("donanım kahramanların kendi silahı", () => {
    expect(HERO_KIT).toEqual({ mhellingtr: "yay", egetunce: "kilic", bintas: "ates" });
  });
});

describe("konuk yoldaşın yetenekleri: utkumataraci", () => {
  const list = skillsOf("utkumataraci");

  it("mhellingtr'nin okçu setinin sade kardeşi: dört yetenek, bir imza, dövüş en sonda, adları kendine", () => {
    expect(list.map((s) => s.name)).toEqual(["Fener Oku", "Davul Kubbesi", "Altın Yağmur", "Av Dizisi"]);
    expect(list.filter((s) => s.kind === "imza")).toHaveLength(1);
    expect(list[list.length - 1].kind).toBe("dovus");
    const mine = new Set(skillsOf("mhellingtr").map((s) => s.name));
    for (const s of list) expect(mine.has(s.name), s.name).toBe(false);
    // Aynı klipler, aynı vuruş anları (aynı okçu iskeleti).
    expect(SKILLS["fener-oku"].steps.map((s) => s.clip)).toEqual(SKILLS["yildiz-oku"].steps.map((s) => s.clip));
    expect(SKILLS["altin-yagmur"].steps.map((s) => s.clip)).toEqual(SKILLS["takimyildiz-atisi"].steps.map((s) => s.clip));
  });

  it("bütün renkler fener sarısı; abartısız (kubbe ve mühürler mhellingtr'ninkinden küçük)", () => {
    for (const s of list) {
      for (const e of s.fx) {
        if (e.kind === "toz") continue;
        expect("ramp" in e ? e.ramp : null, `${s.id} ${e.kind}`).toBe("fener");
      }
    }
    const radius = (id: keyof typeof SKILLS) => SKILLS[id].fx.flatMap((e) => (e.kind === "kubbe" ? [e.radius] : []))[0];
    expect(radius("davul-kubbesi")).toBeLessThan(radius("gok-kubbe"));
    const seals = (id: keyof typeof SKILLS) => Math.max(...SKILLS[id].fx.flatMap((e) => (e.kind === "muhur" ? [e.size] : [])));
    expect(seals("altin-yagmur")).toBeLessThan(seals("takimyildiz-atisi"));
  });

  it("geri sıçrama kısa bacağın kök kaymasıyla aynı (Blender loc_scale 0,64)", () => {
    const mine = SKILLS["seri-atis"].dashes[0].distance;
    expect(SKILLS["av-dizisi"].dashes[0].distance).toBeCloseTo(mine * 0.64, 5);
  });
});

describe("takipçilerin sınıf setleri", () => {
  /** Yalnızca setin seçiminde kullanılan alanlarla bir takipçi. */
  const follower = (classId: ClassId, rarity: Rarity = "siradan") =>
    ({ id: `t_${classId}_${rarity}`, class: { id: classId, name: CLASSES[classId].name, archetype: CLASSES[classId].archetype }, rarity }) as Pick<Character, "id" | "class" | "rarity">;

  it("her sınıfın seti: sınıfın üç yeteneği (adları sınıf kartındakiyle aynı) ve en sonda talim", () => {
    for (const id of CLASS_IDS) {
      const list = CLASS_SKILLS[id];
      const names = CLASSES[id].abilities.map((a) => a.split(": ")[0]);
      expect(list.map((s) => s.name)).toEqual([...names, list[3].name]);
      expect(list).toHaveLength(4);
      expect(list[3].kind).toBe("dovus");
      for (const name of names) expect(skillByName(id, name)?.hero, name).toBe(id);
    }
  });

  it("bütün klipler modelde var; dövüş klipleri sınıfın donanımının uzunluğunda", () => {
    expect(CLASS_KIT).toEqual({ kalkaneri: "kilic", okyeli: "yay", ocakcan: "asa" });
    for (const id of CLASS_IDS) {
      for (const s of CLASS_SKILLS[id]) for (const step of s.steps) expect(ALL_CLIPS, `${s.id} ${step.clip}`).toContain(step.clip);
    }
  });

  it("sade ve kısa: yetenek başına en çok üç efekt, renk varsayılanda sıradan gri", () => {
    for (const id of CLASS_IDS) {
      for (const s of CLASS_SKILLS[id]) {
        expect(s.fx.length, s.id).toBeLessThanOrEqual(3);
        expect(s.length, s.id).toBeLessThan(5);
        for (const e of s.fx) if ("ramp" in e) expect(e.ramp, `${s.id} ${e.kind}`).toBe("siradan");
      }
    }
  });

  it("özel setler normal setlerden zengin: imza yalnızca onlarda, efekt sayısı her sınıf setinden fazla", () => {
    const fxCount = (list: readonly { fx: readonly unknown[] }[]) => list.reduce((n, s) => n + s.fx.length, 0);
    const richestClass = Math.max(...CLASS_IDS.map((id) => fxCount(CLASS_SKILLS[id])));
    for (const id of [...ARRIVAL_ORDER, ...SPECIAL_MODEL_IDS]) {
      const list = skillsOf(id);
      expect(list.filter((s) => s.kind === "imza"), id).toHaveLength(1);
      expect(fxCount(list), id).toBeGreaterThan(richestClass);
    }
    for (const id of CLASS_IDS) expect(CLASS_SKILLS[id].some((s) => s.kind === "imza"), id).toBe(false);
  });

  it("kim hangi seti oynar: kahraman ve kişiye özel yoldaş kendi setini, takipçi sınıfının setini", () => {
    const hero = { id: "egetunce", class: follower("kalkaneri").class };
    expect(skillsFor(hero)).toEqual(skillsOf("egetunce"));
    expect(skillsFor({ id: "utkumataraci", class: follower("okyeli").class })).toEqual(skillsOf("utkumataraci"));
    for (const id of CLASS_IDS) expect(skillsFor(follower(id))).toBe(CLASS_SKILLS[id]);
    // Başkasının yeteneğini oynayamaz.
    expect(canPerform(follower("kalkaneri"), "kalkan-duvari")).toBe(true);
    expect(canPerform(follower("okyeli"), "kalkan-duvari")).toBe(false);
    expect(canPerform(follower("kalkaneri"), "gun-kilici")).toBe(false);
    expect(canPerform(hero, "gun-kilici")).toBe(true);
    expect(canPerform(hero, "kalkan-duvari")).toBe(false);
  });

  it("renk nadirlikten: sıradan gri, efsanevi altın; özel setler kendi rengini korur", () => {
    expect(performanceTint(follower("okyeli", "siradan"), "buz-oku")).toBe("siradan");
    expect(performanceTint(follower("okyeli", "nadir"), "buz-oku")).toBe("nadir");
    expect(performanceTint(follower("ocakcan", "efsanevi"), "fener-isigi")).toBe("efsanevi");
    expect(performanceTint({ id: "mhellingtr", rarity: "goksel" }, "yildiz-oku")).toBeNull();
    const tinted = tintFx(SKILLS["kalkan-duvari"].fx, "destansi");
    expect(tinted.every((e) => !("ramp" in e) || e.ramp === "destansi")).toBe(true);
    // Ateş ve kor okları alev rengini korur; boyasız gösteri olduğu gibi kalır.
    expect(tintFx(SKILLS["kor-atisi"].fx, "nadir").filter((e) => e.kind === "ok").every((e) => e.kind === "ok" && e.ramp === undefined)).toBe(true);
    expect(tintFx(SKILLS["kalkan-duvari"].fx, null)).toBe(SKILLS["kalkan-duvari"].fx);
  });
});
