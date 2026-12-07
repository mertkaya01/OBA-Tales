import { describe, expect, it } from "vitest";
import { getTerrain } from "../../game/terrainCache";
import { createStarterCharacter } from "../../lib/rules";
import type { Character, Platform, Rarity } from "../../types";
import { dayPlan, poseAt } from "./daySchedule";
import { kutadaSites } from "./kutadaSites";
import { CHARACTER_SIZE } from "../characters/instanceData";
import { BODY_RADIUS, CARRY_RADIUS, clipRadius, LYING_RADIUS, MAX_SHIFT, PersonalSpace, solveSpace, SPACE_SCALE, WIDE_RADIUS, type SpaceBody } from "./personalSpace";
import { DAY_SECONDS } from "./storyClock";
import { isWalkable } from "./walkGrid";
import { createYoldasPlan, NO_GROWTH, yoldasMembers, yoldasPoseAt, yoldasTimeline } from "./yoldasLife";

const body = (x: number, z: number, extra: Partial<SpaceBody> = {}): SpaceBody => ({ x, z, yaw: 0, radius: BODY_RADIUS, mode: "dur", key: 0, ...extra });
const gap = (a: SpaceBody, b: SpaceBody, s: { dx: number; dz: number }[]) => Math.hypot(a.x + s[0].dx - (b.x + s[1].dx), a.z + s[0].dz - (b.z + s[1].dz));

describe("kişisel alan", () => {
  it("aynı yere düşen iki kişi baktıkları yöne dik, yarı yarıya açılır: omuz omuza aynı işe bakarlar", () => {
    const a = body(10, 10, { key: 1 });
    const b = body(10, 10, { key: 2 });
    const out: { dx: number; dz: number }[] = [];
    solveSpace([a, b], out);
    expect(gap(a, b, out)).toBeGreaterThan(BODY_RADIUS * 2 * 0.98);
    // Yaw 0: ileri +z, yan x ekseni. Kimse öne ya da arkaya kaymaz, ikisi eşit kayar.
    expect(Math.abs(out[0].dz)).toBeLessThan(0.08);
    expect(Math.abs(out[1].dz)).toBeLessThan(0.08);
    expect(Math.abs(out[0].dx + out[1].dx)).toBeLessThan(1e-6);
  });

  it("yürüyen durana yol verir; gösteri yapan hiç kıpırdamaz", () => {
    const worker = body(0, 0, { key: 1 });
    const walker = body(0.3, 0, { key: 2, mode: "yuru" });
    const out: { dx: number; dz: number }[] = [];
    solveSpace([worker, walker], out);
    expect(gap(worker, walker, out)).toBeGreaterThan(BODY_RADIUS * 2 * 0.98);
    expect(Math.hypot(out[0].dx, out[0].dz)).toBeLessThan(Math.hypot(out[1].dx, out[1].dz) / 4);

    const performer = body(0, 0, { key: 1, mode: "sabit", radius: WIDE_RADIUS });
    const bystander = body(0.5, 0.2, { key: 2 });
    solveSpace([performer, bystander], out);
    expect(out[0].dx).toBe(0);
    expect(out[0].dz).toBe(0);
    expect(gap(performer, bystander, out)).toBeGreaterThan((WIDE_RADIUS + BODY_RADIUS) * 0.98);
  });

  it("yarıçaplar karakterin dünyadaki boyuna göre (modeller CHARACTER_SIZE katı büyük çizilir)", () => {
    expect(SPACE_SCALE).toBe(CHARACTER_SIZE);
    // Omuzlar ≈ 2,6 birim: iki kişi en az 2,7 birim arayla durur.
    expect(BODY_RADIUS * 2).toBeGreaterThan(2.6);
    // Yan yana yataklar (3,3 birim arayla) birbirini itmez.
    expect(LYING_RADIUS * 2).toBeLessThan(3.3);
  });

  it("uzak duranlara dokunmaz; kılıç savuranlar, yük taşıyanlar ve yatanlar daha geniş yer tutar", () => {
    const out: { dx: number; dz: number }[] = [];
    solveSpace([body(0, 0), body(BODY_RADIUS * 2.1, 0), body(BODY_RADIUS * 8, BODY_RADIUS * 8)], out);
    for (const s of out) expect(Math.hypot(s.dx, s.dz)).toBe(0);
    expect(clipRadius("saldiri2")).toBe(WIDE_RADIUS);
    expect(clipRadius("alev-dansi")).toBe(WIDE_RADIUS);
    expect(clipRadius("tasi")).toBe(CARRY_RADIUS);
    expect(clipRadius("uyu")).toBeGreaterThan(BODY_RADIUS);
    expect(clipRadius("kazan")).toBe(BODY_RADIUS);
  });

  it("kayan gövdenin yanı da eşyaya girmez (istif, kazan): yalnızca merkeze bakılmaz", () => {
    // x > 12 kapalı (bir eşya). Gövdesi asıl yerinde sığan iki kişi; sağa açılacak olan merkezi açık kalsa bile
    // yanı eşyaya taşacaksa başka yöne döner.
    const free = (x: number) => x <= 12;
    const a = body(10, 10, { key: 2 });
    const b = body(10, 10, { key: 1 });
    const out: { dx: number; dz: number }[] = [];
    solveSpace([a, b], out, free);
    for (const [i, s] of [a, b].entries()) expect(s.x + out[i].dx + BODY_RADIUS * 0.6).toBeLessThanOrEqual(12 + 1e-9);
    expect(gap(a, b, out)).toBeGreaterThan(BODY_RADIUS * 2 * 0.9);
  });

  it("açılma yönü kapalıysa (çalı, ateş) açık bir yöne döner; kalabalıkta bile en fazla MAX_SHIFT kayar", () => {
    // x > 10.2 kapalı: sağa açılacak olan başka yöne döner, kapalı yere basmaz.
    const free = (x: number) => x <= 10.2;
    const a = body(10, 10, { key: 2 });
    const b = body(10, 10, { key: 1 });
    const out: { dx: number; dz: number }[] = [];
    solveSpace([a, b], out, free);
    expect(a.x + out[0].dx).toBeLessThanOrEqual(10.2);
    expect(b.x + out[1].dx).toBeLessThanOrEqual(10.2);
    expect(gap(a, b, out)).toBeGreaterThan(BODY_RADIUS * 2 * 0.9);

    const crowd = Array.from({ length: 12 }, (_, i) => body(0, 0, { key: i }));
    const shifts: { dx: number; dz: number }[] = [];
    solveSpace(crowd, shifts);
    for (const s of shifts) expect(Math.hypot(s.dx, s.dz)).toBeLessThanOrEqual(MAX_SHIFT + 1e-9);
  });

  it("sahnede yumuşakça açılır (birden sıçramaz), sahneden çıkan unutulur", () => {
    const space = new PersonalSpace();
    const a = { x: 0, z: 0 };
    const b = { x: 0, z: 0 };
    const at = { x: 3, z: 3, yaw: 0, radius: BODY_RADIUS, mode: "dur" as const };
    const steps: number[] = [];
    for (let f = 0; f < 60; f++) {
      const t = f / 60;
      space.place("a", t, at, a);
      space.place("b", t, at, b);
      steps.push(Math.hypot(a.x - b.x, a.z - b.z));
    }
    // Her karede biraz açılır (gövde yarıçapının beşte birinden az), sonunda omuz omuza.
    for (let i = 1; i < steps.length; i++) expect(steps[i] - steps[i - 1]).toBeLessThan(BODY_RADIUS * 0.2);
    expect(steps[steps.length - 1]).toBeGreaterThan(BODY_RADIUS * 2 * 0.95);
    // b çadırına girdi: a bir süre sonra yerine döner.
    space.leave("b");
    for (let f = 60; f < 180; f++) space.place("a", f / 60, at, a);
    expect(Math.hypot(a.x - 3, a.z - 3)).toBeLessThan(0.02);
  });
});

describe("bir gün boyunca kimse kimsenin içinde durmaz (kahramanlar, konuk ve 40 takipçi)", () => {
  const SEED = 20261124;
  const sites = kutadaSites(getTerrain(SEED), SEED);
  const now = new Date("2026-11-30T12:00:00Z");
  const PLATFORMS: Platform[] = ["instagram", "tiktok", "youtube"];
  const RARITIES: Rarity[] = ["siradan", "nadir", "destansi", "efsanevi"];
  const roster: Character[] = [{ ...createStarterCharacter({ handle: "utkumataraci", platform: "instagram", region: "kutada", coordinates: { x: 1600, y: 1150 }, now }), rarity: "efsanevi" }];
  // Geliştirmedeki ?yoldas=40 ile aynı kalabalık.
  for (let i = 1; i <= 40; i++) {
    roster.push({ ...createStarterCharacter({ handle: `deneme_yoldas_${i}`, platform: PLATFORMS[(i - 1) % 3], region: "kutada", coordinates: { x: 1600, y: 1150 }, now }), rarity: RARITIES[Math.floor((i - 1) / 3) % 4] });
  }

  it("aynı iş yerine düşenler omuz omuza açılır: kalan tek tük değme bir omuz payını geçmez", () => {
    const members = yoldasMembers(sites.yoldas!, roster, NO_GROWTH, sites.guests);
    const heroes = dayPlan(sites, ["mhellingtr", "egetunce", "bintas"], 21);
    const plan = createYoldasPlan(members, 21, heroes.hunt, heroes.herdEvents, NO_GROWTH);
    type Pose = { x: number; z: number; yaw: number; clip: string; moving: boolean } | null;
    const actors: ((t: number) => Pose)[] = [];
    for (const tl of heroes.timelines.values()) actors.push((t) => { const p = poseAt(tl, t); return p.hidden ? null : p; });
    for (const id of members.keys()) {
      const tl = yoldasTimeline(plan, sites, id)!;
      actors.push((t) => { const p = yoldasPoseAt(tl, t); return p.hidden || p.lift > 0.5 ? null : p; });
    }
    const free = (x: number, z: number) => isWalkable(sites.grid, { x, y: z });
    let before = 0;
    let after = 0;
    let closest = Infinity;
    const shifts: { dx: number; dz: number }[] = [];
    for (let t = 0; t < DAY_SECONDS; t += 4) {
      const bodies: SpaceBody[] = [];
      actors.forEach((at, key) => {
        const p = at(t);
        if (p) bodies.push({ x: p.x, z: p.z, yaw: p.yaw, radius: clipRadius(p.clip), mode: p.moving ? "yuru" : "dur", key });
      });
      solveSpace(bodies, shifts, free);
      for (let i = 0; i < bodies.length; i++) {
        for (let j = i + 1; j < bodies.length; j++) {
          const a = bodies[i];
          const b = bodies[j];
          if (a.mode === "yuru" && b.mode === "yuru") continue;
          const touch = (a.radius + b.radius) * 0.9;
          if (Math.hypot(a.x - b.x, a.z - b.z) < touch) before += 4;
          const d = Math.hypot(a.x + shifts[i].dx - b.x - shifts[j].dx, a.z + shifts[i].dz - b.z - shifts[j].dz);
          if (d < touch) after += 4;
          if (a.mode === "dur" && b.mode === "dur") closest = Math.min(closest, d);
        }
      }
    }
    // Çizelgeler işleri omuz omuza dizer ama yollar, kıyılar, kazan başı yine de üst üste düşürür; açılınca neredeyse
    // hiç kalmaz: kırk dört kişinin bütün bir gününde toplam değme yarım saati geçmez (çoğu gelip geçen birkaç saniye).
    expect(before).toBeGreaterThan(10_000);
    expect(after).toBeLessThan(before / 100);
    expect(after).toBeLessThan(30 * 60);
    // Hiçbir an iki duran birbirinin içinde değil: en yakın ikisi bile omuz omuza (gövde genişliğinin üçte ikisi).
    expect(closest).toBeGreaterThan(BODY_RADIUS * 2 * 0.65);
  }, 60_000);
});
