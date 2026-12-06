import { describe, expect, it } from "vitest";
import { getTerrain } from "../../game/terrainCache";
import { createStarterCharacter } from "../../lib/rules";
import type { Character, Platform, Rarity } from "../../types";
import { kutadaSites } from "./kutadaSites";
import { at, DAY_SECONDS } from "./storyClock";
import { isWalkable } from "./walkGrid";
import { animalPose } from "./animals";
import { growthView } from "./growthState";
import { createYoldasPlan, HUNT_FROM, HUNT_UNTIL, isArcher, nextJob, NO_GROWTH, onWatch, yoldasJob, yoldasMembers, yoldasPoseAt, yoldasTimeline, type YoldasSegment } from "./yoldasLife";
import { LEISURE_CLIPS } from "./leisure";

const SEED = 20261124;
const terrain = getTerrain(SEED);
const sites = kutadaSites(terrain, SEED);
const camp = sites.yoldas!;
const now = new Date("2026-11-30T12:00:00Z");

function follower(handle: string, platform: Platform, rarity: Rarity, extra: Partial<Character> = {}): Character {
  return { ...createStarterCharacter({ handle, platform, region: "kutada", coordinates: { x: 1600, y: 1150 }, now }), rarity, ...extra };
}

const PLATFORMS: Platform[] = ["instagram", "tiktok", "youtube"];
const RARITIES: Rarity[] = ["siradan", "nadir", "destansi", "efsanevi"];
const ROSTER = PLATFORMS.flatMap((p) => RARITIES.flatMap((r, k) => [follower(`t_${p}_${r}_a`, p, r), follower(`t_${p}_${r}_b${k}`, p, r)]));

describe("yoldaş işleri", () => {
  it("iş sınıftan ve nadirlikten gelir; nadirlik yükseldikçe büyür", () => {
    expect(yoldasJob(follower("a", "instagram", "siradan"))).toBe("odun-tasi");
    expect(yoldasJob(follower("b", "instagram", "nadir"))).toBe("odun-kes");
    expect(yoldasJob(follower("c", "tiktok", "destansi"))).toBe("kus-avi");
    expect(yoldasJob(follower("d", "tiktok", "efsanevi"))).toBe("geyik-avi");
    expect(yoldasJob(follower("e", "youtube", "siradan"))).toBe("su");
    expect(yoldasJob(follower("f", "youtube", "efsanevi"))).toBe("sifa");
    expect(nextJob(follower("g", "youtube", "nadir"))).toBe("asci");
    expect(nextJob(follower("h", "tiktok", "efsanevi"))).toBeNull();
  });

  it("kişiye özel yoldaş kendi işini yapar: utkumataraci Instagram'lı ama yayıyla geyik avlar, av vaktine katılır", () => {
    const utku = follower("utkumataraci", "instagram", "efsanevi");
    expect(yoldasJob(utku)).toBe("geyik-avi");
    expect(nextJob(utku)).toBeNull();
    expect(isArcher(yoldasMembers(camp, [utku, ...ROSTER]).get("utkumataraci")!)).toBe(true);
    // Aynı adlı kadro üyesi sınıfının işini yapar.
    expect(yoldasJob(follower("utkumataraci", "instagram", "efsanevi", { roleType: "side" }))).toBe(yoldasJob(follower("baska", "instagram", "efsanevi")));
  });
});

describe("yoldaş kampı", () => {
  it("bulunur: ocak, yataklar, koru, su, tuzak, nöbet ve talim yerleri yürünebilir", () => {
    expect(camp).toBeTruthy();
    expect(camp.beds.length).toBeGreaterThanOrEqual(60);
    expect(camp.trees.length).toBeGreaterThanOrEqual(8);
    expect(camp.waters.length).toBeGreaterThan(0);
    expect(camp.traps.length).toBeGreaterThan(0);
    expect(camp.posts.length).toBeGreaterThan(3);
    for (const s of [...camp.beds.slice(0, 40), ...camp.waters, ...camp.traps, ...camp.posts, ...camp.drills, camp.stackSpot, camp.huntRackSpot, ...camp.stirSpots]) {
      expect(isWalkable(sites.grid, s.at)).toBe(true);
    }
  });
});

describe("konuklar (kişiye özel yoldaşlar) Konuk obasında kalır", () => {
  const utku = follower("utkumataraci", "instagram", "efsanevi");
  const members = yoldasMembers(camp, [utku, ...ROSTER], NO_GROWTH, sites.guests);
  const plan = createYoldasPlan(members, 7);
  const tl = yoldasTimeline(plan, sites, "utkumataraci")!;
  const me = members.get("utkumataraci")!;

  it("kahramanlara kalmayan bir çadır ve ateş başında kendi oturağı; öbürleri kampta", () => {
    expect(me.home).toBe("konuk");
    expect(sites.guests.yurts.length).toBeGreaterThan(0);
    expect(sites.guests.seats.length).toBeGreaterThan(0);
    expect(me.yurt).toEqual(sites.guests.yurts[0].door);
    expect(me.bed).toEqual(sites.guests.seats[0]);
    expect([...members.values()].filter((m) => m.home === "konuk").map((m) => m.id)).toEqual(["utkumataraci"]);
    // Kahramanların çadırına ve oturağına girmez; oturaklar birbirinden ayrı.
    const heroes = Object.values(sites.homes);
    for (const y of sites.guests.yurts) for (const h of heroes) expect(Math.hypot(y.front.x - h.front.x, y.front.y - h.front.y)).toBeGreaterThan(4);
    const seats = [...heroes.map((h) => h.seat), ...sites.guests.seats];
    for (const [i, a] of seats.entries()) for (const b of seats.slice(i + 1)) expect(Math.hypot(a.at.x - b.at.x, a.at.y - b.at.y)).toBeGreaterThan(5);
  });

  it("gece çadırında uyur, akşam Konuk ocağında oturur, gündüz işine gider; gün kesintisiz", () => {
    expect(tl[0].t0).toBe(0);
    expect(tl[tl.length - 1].t1).toBeCloseTo(DAY_SECONDS, 3);
    for (let i = 1; i < tl.length; i++) expect(Math.abs(tl[i].t0 - tl[i - 1].t1)).toBeLessThan(1e-6);
    const night = yoldasPoseAt(tl, at(3));
    expect(night.hidden).toBe(true);
    expect(Math.hypot(night.x - me.yurt!.at.x, night.z - me.yurt!.at.y)).toBeLessThan(0.5);
    const evening = yoldasPoseAt(tl, at(21, 30));
    expect(["otur", "sohbet", "yuru", ...LEISURE_CLIPS]).toContain(evening.clip);
    expect(Math.hypot(evening.x - sites.fire.x, evening.z - sites.fire.y)).toBeLessThan(16);
    const hunt = yoldasPoseAt(tl, at(16));
    expect(hunt.activity).toBe("av");
    // Kampın ateşine odun atmaz.
    expect(tl.some((seg) => seg.activity === "ates" && seg.clip === "topla")).toBe(false);
  });
});

describe("günlük hareketlerin hepsi takipçilerde de", () => {
  const utku = follower("utkumataraci", "instagram", "efsanevi");
  const members = yoldasMembers(camp, [utku, ...ROSTER], NO_GROWTH, sites.guests);
  const week = Array.from({ length: 7 }, (_, d) => createYoldasPlan(members, 20 + d));
  const clipsOf = (id: string) => new Set(week.flatMap((plan) => yoldasTimeline(plan, sites, id)!.map((s) => s.clip)));

  it("bir haftada herkes (konuk da) bütün boş vakit uğraşlarını oynar: bileme, gözlem, alev dansı, kopuz, uyuklama", () => {
    for (const id of members.keys()) {
      const seen = clipsOf(id);
      for (const clip of LEISURE_CLIPS) expect(seen.has(clip), `${id} ${clip}`).toBe(true);
    }
  });

  it("nöbet sırayla: nöbetçi haftada dört gece nöbette, üç gece ateş başında", () => {
    const guards = [...members.values()].filter((m) => m.job === "nobet");
    expect(guards.length).toBeGreaterThan(0);
    for (const m of guards) expect(Array.from({ length: 7 }, (_, d) => onWatch(m, 20 + d)).filter(Boolean).length).toBe(4);
  });

  it("Kalkaneriler sabah kılıcını biler; okçu baltasını biler; çadıra eğilerek girer", () => {
    const kalkaneri = [...members.values()].filter((m) => m.blade);
    expect(kalkaneri.length).toBeGreaterThan(0);
    expect(kalkaneri.some((m) => week.some((plan) => yoldasTimeline(plan, sites, m.id)!.some((s) => s.clip === "bileme" && s.activity === "sabah")))).toBe(true);
    for (const plan of week) {
      for (const m of members.values()) {
        for (const seg of yoldasTimeline(plan, sites, m.id)!) if (seg.clip === "bileme") expect(seg.mask, m.id).toBe(m.whet);
      }
    }
    expect(members.get("utkumataraci")!.whet).not.toBe(0);
    expect(clipsOf("utkumataraci").has("cadir")).toBe(true);
  });
});

describe("yoldaş gün düzeni", () => {
  const members = yoldasMembers(camp, ROSTER);
  const plan = createYoldasPlan(members, 7);
  const timelines = new Map(ROSTER.map((c) => [c.id, yoldasTimeline(plan, sites, c.id)!]));

  it("çizelge günü kesintisiz kaplar", () => {
    for (const [id, tl] of timelines) {
      expect(tl[0].t0, id).toBe(0);
      expect(tl[tl.length - 1].t1, id).toBeCloseTo(DAY_SECONDS, 3);
      for (let i = 1; i < tl.length; i++) expect(Math.abs(tl[i].t0 - tl[i - 1].t1), `${id} #${i}`).toBeLessThan(1e-6);
    }
  });

  it("kimse uzun süre boş durmaz (mola en çok yarım dakika)", () => {
    for (const [id, tl] of timelines) {
      const idle = tl.filter((s) => s.clip === "bosta" && s.t1 - s.t0 > 35);
      expect(idle.map((s) => `${s.activity} ${(s.t1 - s.t0).toFixed(0)}`), id).toEqual([]);
    }
  });

  it("gece yatağında uyur, gündüz işindedir", () => {
    for (const c of ROSTER) {
      const tl = timelines.get(c.id)!;
      const night = yoldasPoseAt(tl, at(3));
      expect(night.clip, c.id).toBe("uyu");
      const bed = members.get(c.id)!.bed.at;
      expect(Math.hypot(night.x - bed.x, night.z - bed.y), c.id).toBeLessThan(0.5);
      const morning = yoldasPoseAt(tl, at(10));
      expect(["uyku", "yemek", "ates"], `${c.id} ${morning.activity}`).not.toContain(morning.activity);
    }
  });

  // İş yerinin dibinde (çalı, kazan, ocak, istif) durulur: o hücre yürüme ağında kapalı olabilir, ama en çok bir hücre
  // ötesi açıktır (ıslak ya da Kutada dışı değil).
  const nearWalkable = (p: { x: number; y: number }) =>
    isWalkable(sites.grid, p) || Array.from({ length: 12 }, (_, k) => ({ x: p.x + Math.cos((k / 12) * Math.PI * 2) * 3, y: p.y + Math.sin((k / 12) * Math.PI * 2) * 3 })).some((q) => isWalkable(sites.grid, q));
  it("durulan her yer yürünebilir ya da iş yerinin dibinde", () => {
    for (const [id, tl] of timelines) {
      const stays = tl.filter((s): s is Extract<YoldasSegment, { kind: "stay" }> => s.kind === "stay");
      const bad = stays.filter((s) => !nearWalkable(s.at));
      expect(bad.map((s) => `${s.activity} ${s.at.x.toFixed(1)},${s.at.y.toFixed(1)}`), id).toEqual([]);
    }
  });

  it("kesilen ağaçlar planda; her ağaç günde bir kez; taşıyanlar istife bağ bırakır", () => {
    expect(plan.chops.length).toBeGreaterThan(0);
    const trees = plan.chops.map((c) => c.tree);
    expect(new Set(trees).size).toBe(trees.length);
    expect(plan.drops.length).toBeGreaterThan(10);
  });

  it("Güç ağacı daha az vuruşta devirir", () => {
    const weak = follower("guc_az", "instagram", "nadir", { attributes: { guc: 20, ceviklik: 40, dayaniklilik: 40, kut: 40 } } as Partial<Character>);
    const strong = follower("guc_cok", "instagram", "nadir", { attributes: { guc: 95, ceviklik: 40, dayaniklilik: 40, kut: 40 } } as Partial<Character>);
    const m = yoldasMembers(camp, [weak, strong]);
    expect(m.get("guc_cok")!.work).toBeLessThan(m.get("guc_az")!.work);
  });
});

describe("av vakti", () => {
  const members = yoldasMembers(camp, ROSTER);
  const avoid = { kind: "kus" as const, index: 2 };
  const plan = createYoldasPlan(members, 9, avoid);
  const started = performance.now();
  for (const c of ROSTER) yoldasTimeline(plan, sites, c.id);
  const elapsed = performance.now() - started;
  const archers = ROSTER.filter((c) => members.get(c.id) && isArcher(members.get(c.id)!));

  it("bütün okçular avda: her biri bir hayvanın bölük başı; kahramanın avına ve sürünün başına dokunulmaz", () => {
    const { parties } = plan.hunt;
    expect(archers.length).toBe(8);
    expect(parties.map((p) => p.leader).sort()).toEqual(archers.map((c) => c.id).sort());
    expect(new Set(parties.map((p) => `${p.kind}-${p.index}`)).size).toBe(parties.length);
    expect(parties.some((p) => p.kind === avoid.kind && p.index === avoid.index)).toBe(false);
    expect(parties.some((p) => p.kind === "geyik" && p.index === 0)).toBe(false);
    // Efsanevi geyik, destansı kuş, nadir ve sıradan tavşan avlar.
    const kindOf = (rarity: string) => parties.filter((p) => p.leader.includes(`tiktok_${rarity}`)).map((p) => p.kind);
    expect(kindOf("efsanevi")).toEqual(["geyik", "geyik"]);
    expect(kindOf("destansi")).toEqual(["kus", "kus"]);
    expect([...kindOf("nadir"), ...kindOf("siradan")]).toEqual(["tavsan", "tavsan", "tavsan", "tavsan"]);
  });

  it("av vaktinde hepsi çayırda; avlar vurulup kamptaki asacağa asılır; sonra işlerine dönerler", () => {
    expect(plan.kills.length).toBeGreaterThanOrEqual(plan.hunt.parties.length - 1);
    for (const kill of plan.kills) {
      expect(plan.hangs.some((h) => h.kind === kill.kind && Math.abs(h.time - kill.hang) < 1e-6)).toBe(true);
      expect(plan.huntEvents.get(`${kill.kind}-${kill.index}`)?.some((e) => e.type === "kill")).toBe(true);
      expect(kill.time).toBeGreaterThan(HUNT_FROM);
      expect(kill.hang).toBeLessThan(HUNT_UNTIL + 900);
    }
    expect(plan.shots.every((s) => s.height !== undefined)).toBe(true);
    for (const c of archers) {
      const tl = plan.timelines.get(c.id)!;
      expect(yoldasPoseAt(tl, HUNT_FROM + 900).activity, c.id).toBe("av");
      expect(yoldasPoseAt(tl, HUNT_UNTIL + 2400).activity, c.id).not.toBe("av");
    }
  });

  it("avlanan geyik ve tavşanın yerine akşamüstü yenisi gelir", () => {
    for (const kill of plan.kills) {
      const events = plan.huntEvents.get(`${kill.kind}-${kill.index}`)!;
      const back = events.find((e) => e.type === "kill")!;
      if (kill.kind === "kus") {
        expect("returns" in back && back.returns).toBeFalsy();
        continue;
      }
      expect("returns" in back && back.returns).toBeGreaterThan(kill.hang);
      const pose = animalPose(sites, plan.day, kill.kind, kill.index, (back as { returns: number }).returns + 60, events);
      expect(pose.hidden).toBe(false);
      expect(pose.dead).toBe(false);
    }
  });

  it("av vakti bir kez ve hızlı kurulur", () => {
    expect(elapsed).toBeLessThan(4000);
  });
});

describe("kalabalık av vakti: bölük yoldaşları ve çevirme hattı", () => {
  const many = Array.from({ length: 52 }, (_, i) => follower(`ok_${i}`, "tiktok", RARITIES[i % 4]));
  const members = yoldasMembers(camp, many);
  const plan = createYoldasPlan(members, 11);
  for (const c of many) yoldasTimeline(plan, sites, c.id);

  it("her hayvana en çok üç kişilik bir bölük; sığmayanlar hatta", () => {
    const { parties, ring } = plan.hunt;
    expect(parties.length).toBe(15);
    expect(parties.every((p) => p.companions.length <= 2)).toBe(true);
    expect(parties.reduce((n, p) => n + 1 + p.companions.length, 0) + ring.length).toBe(52);
    expect(ring.length).toBeGreaterThan(0);
  });

  it("bölük yoldaşları başla aynı anda nişan alır, okları da uçar", () => {
    const party = plan.hunt.parties.find((p) => p.companions.length === 2 && plan.kills.some((k) => k.kind === p.kind && k.index === p.index))!;
    const leader = plan.timelines.get(party.leader)!;
    const aim = leader.find((s) => s.clip === "diz-nisan" || s.clip === "gok-nisan" || s.clip === "cabuk-atis")!;
    for (const id of party.companions) {
      const pose = yoldasPoseAt(plan.timelines.get(id)!, aim.t0 + 0.3);
      expect(pose.clip, id).toBe(aim.clip);
      const lead = yoldasPoseAt(leader, aim.t0 + 0.3);
      const gap = Math.hypot(pose.x - lead.x, pose.z - lead.z);
      expect(gap, id).toBeGreaterThan(0.5);
      expect(gap, id).toBeLessThan(4.5);
    }
    const volley = plan.shots.filter((s) => Math.abs(s.at - (aim.t0 + 2)) < 2.5);
    expect(volley.length).toBeGreaterThanOrEqual(3);
  });

  it("hattakiler çayırın çevresinde bekler", () => {
    const center = sites.meadow.center;
    for (const id of plan.hunt.ring) {
      const pose = yoldasPoseAt(plan.timelines.get(id)!, HUNT_FROM + 1500);
      expect(pose.activity, id).toBe("av");
      expect(Math.hypot(pose.x - center.x, pose.z - center.y), id).toBeGreaterThan(18);
    }
  });
});

describe("oba büyümesi: yapılar ve getirdiği işler", () => {
  const roster = PLATFORMS.flatMap((p) => RARITIES.flatMap((r, k) => [follower(`b_${p}_${r}_a`, p, r), follower(`b_${p}_${r}_b`, p, r), follower(`b_${p}_${r}_c${k}`, p, r)]));
  const growth = growthView(roster, [], false, Date.parse("2026-12-01T12:00:00Z"), { count: 40, justOpened: false }).yoldas;
  const members = yoldasMembers(camp, roster, growth);
  const plan = createYoldasPlan(members, 13, null, [], growth);
  for (const c of roster) yoldasTimeline(plan, sites, c.id);
  const g = camp.growth;
  const near = (a: { x: number; y: number }, b: { x: number; y: number }, d: number) => Math.hypot(a.x - b.x, a.y - b.y) < d;

  it("yapıların yerleri yürünebilir, birbirine ve kampın ocağına girmiyor", () => {
    for (const p of [g.tower.base.at, g.smithy.smith.at, g.bridge.head.at, g.bridge.pileSpot.at, ...g.camp2.beds.map((b) => b.at), ...g.yurts.map((y) => y.door.at)]) {
      expect(isWalkable(sites.grid, p), `${p.x.toFixed(1)},${p.y.toFixed(1)}`).toBe(true);
    }
    expect(g.camp2.beds.length).toBeGreaterThan(10);
    expect(g.yurts.filter((y) => y.camp === 1).length).toBeGreaterThanOrEqual(8);
    expect(g.yurts.filter((y) => y.camp === 2).length).toBeGreaterThanOrEqual(4);
    const centers = [g.tower.center, g.smithy.forge, g.camp2.fire, ...g.yurts.map((y) => y.center)];
    for (let i = 0; i < centers.length; i++) for (let j = i + 1; j < centers.length; j++) expect(near(centers[i], centers[j], 6)).toBe(false);
    for (const c of centers) expect(near(c, camp.fire, 30)).toBe(false);
  });

  it("ikinci ocak açıkken yoldaşların bir kısmı orada yatar; çadırlar açıkken gece herkes çadırında", () => {
    const second = [...members.values()].filter((m) => m.fire === g.camp2.fire);
    expect(second.length).toBeGreaterThan(0);
    expect(second.length).toBeLessThan(members.size);
    for (const m of members.values()) {
      expect(m.yurt, m.id).not.toBeNull();
      const night = yoldasPoseAt(plan.timelines.get(m.id)!, at(3));
      expect(night.hidden, m.id).toBe(true);
      expect(near({ x: night.x, y: night.z }, m.yurt!.at, 0.5), m.id).toBe(true);
      expect(yoldasPoseAt(plan.timelines.get(m.id)!, at(10)).hidden, m.id).toBe(false);
    }
  });

  it("kulede nöbetçi tepede, örste demirci, köprü başında işçiler çalışır", () => {
    const jobOf = (kind: string) => [...plan.growthJobs].filter(([, j]) => j.kind === kind).map(([id]) => id);
    const [guard] = jobOf("kule");
    expect(guard).toBeTruthy();
    const top = plan.timelines.get(guard)!.filter((s) => s.kind === "stay" && (s.lift ?? 0) > 6);
    expect(top.length).toBeGreaterThan(0);
    expect(top.every((s) => s.clip === "nobet")).toBe(true);
    const smiths = jobOf("demirci");
    expect(smiths).toHaveLength(2);
    expect(plan.timelines.get(smiths.sort()[0])!.some((s) => s.kind === "stay" && s.clip === "cekic" && near(s.at, g.smithy.smith.at, 1))).toBe(true);
    const crew = jobOf("kopru");
    expect(crew.length).toBeGreaterThan(0);
    for (const id of crew) expect(plan.timelines.get(id)!.some((s) => s.kind === "stay" && s.clip === "cekic" && near(s.at, g.bridge.head.at, 6))).toBe(true);
  });

  it("çizelge kesintisiz, kimse uzun süre boş durmaz", () => {
    for (const [id, tl] of plan.timelines) {
      expect(tl[0].t0, id).toBe(0);
      expect(tl[tl.length - 1].t1, id).toBeCloseTo(DAY_SECONDS, 3);
      for (let i = 1; i < tl.length; i++) expect(Math.abs(tl[i].t0 - tl[i - 1].t1), `${id} #${i}`).toBeLessThan(1e-6);
      expect(tl.filter((s) => s.clip === "bosta" && s.t1 - s.t0 > 35).length, id).toBe(0);
    }
  });

  it("yapımdaki yapıya kurucular çalışır", () => {
    const building = { ...growth, building: new Set(["demirci"] as const) };
    const p = createYoldasPlan(members, 14, null, [], building);
    const builders = [...p.growthJobs].filter(([, j]) => j.kind === "kurucu").map(([id]) => id);
    expect(builders.length).toBeGreaterThanOrEqual(2);
    const tl = yoldasTimeline(p, sites, builders[0])!;
    expect(tl.some((s) => s.activity === "yapi" && s.kind === "stay" && s.clip === "cekic" && near(s.at, g.smithy.forge, 7))).toBe(true);
  });
});
