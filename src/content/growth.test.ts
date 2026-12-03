import { describe, expect, it } from "vitest";
import { bridgeProgress, BUILD_HOURS, followerCount, GROWTH_STAGES, isStageOpen, nextStage, openStages, recordGrowth, stagePhase } from "./growth";
import { worldStateSchema } from "../schemas/data";

describe("oba büyümesi", () => {
  it("eşikler küçük adımlarla: 5, 10, 15, 25, 35, 50", () => {
    expect(GROWTH_STAGES.map((s) => s.threshold)).toEqual([5, 10, 15, 25, 35, 50]);
    expect(nextStage(0)?.id).toBe("kule");
    expect(nextStage(12)?.id).toBe("ikinci-ocak");
    expect(nextStage(50)).toBeNull();
    expect(openStages(26).map((s) => s.id)).toEqual(["kule", "demirci", "ikinci-ocak", "cadirlar"]);
    expect(isStageOpen("demirci", 9)).toBe(false);
    expect(isStageOpen("demirci", 10)).toBe(true);
  });

  it("yalnızca takipçiler sayılır (kadro ve kahramanlar değil)", () => {
    expect(followerCount([{ roleType: "follower" }, { roleType: "hero" }, { roleType: "core" }, { roleType: "follower" }])).toBe(2);
  });

  it("yapının hâli: sıradaki arsa, açılınca ilk saatler yapımda, sonra tamam", () => {
    const now = Date.parse("2026-12-01T12:00:00Z");
    expect(stagePhase("kule", 3, null, now)).toBe("arsa");
    expect(stagePhase("demirci", 3, null, now)).toBe("yok");
    expect(stagePhase("kule", 6, null, now)).toBe("tamam");
    expect(stagePhase("kule", 6, now - 3600_000, now)).toBe("yapim");
    expect(stagePhase("kule", 6, now - (BUILD_HOURS + 1) * 3600_000, now)).toBe("tamam");
  });

  it("Kadim Kemer onarımda kalas kalas uzar, Pusluada eşiğinde karşı kıyıya varır", () => {
    expect(bridgeProgress(34)).toBe(0);
    expect(bridgeProgress(35)).toBeGreaterThan(0);
    expect(bridgeProgress(42)).toBeGreaterThan(bridgeProgress(36));
    expect(bridgeProgress(50)).toBe(1);
    expect(bridgeProgress(80)).toBe(1);
  });

  it("açılış anı eşik geçilince bir kez yazılır; sayı düşünce silinir, yeniden geçince yeniden yazılır", () => {
    const t1 = new Date("2026-12-01T10:00:00Z");
    const t2 = new Date("2026-12-02T10:00:00Z");
    const a = recordGrowth([], 11, t1);
    expect(a.map((r) => r.stage)).toEqual(["kule", "demirci"]);
    expect(recordGrowth(a, 12, t2)).toBe(a);
    const b = recordGrowth(a, 16, t2);
    expect(b.find((r) => r.stage === "kule")?.at).toBe(t1.toISOString());
    expect(b.find((r) => r.stage === "ikinci-ocak")?.at).toBe(t2.toISOString());
    const c = recordGrowth(b, 7, t2);
    expect(c.map((r) => r.stage)).toEqual(["kule"]);
  });

  it("world.json büyüme kayıtlarını ve açılışları denetler", () => {
    const base = {
      version: 1,
      seed: 1,
      fogSoftness: 24,
      revealedRegions: ["kutada", "pusluada"],
      glimpses: [],
      socialLinks: { instagram: null, tiktok: null, youtube: null },
      updatedAt: "2026-12-01T10:00:00.000Z",
    };
    const ok = worldStateSchema.safeParse({
      ...base,
      growth: [{ stage: "kule", at: "2026-12-01T10:00:00.000Z" }],
      story: { day: 1, arrivals: [], openings: [{ region: "pusluada", at: "2026-12-01T10:00:00.000Z" }] },
    });
    expect(ok.success).toBe(true);
    const old = worldStateSchema.parse(base);
    expect(old.growth).toEqual([]);
    expect(old.story.openings).toEqual([]);
    const twice = worldStateSchema.safeParse({ ...base, growth: [{ stage: "kule", at: "2026-12-01T10:00:00.000Z" }, { stage: "kule", at: "2026-12-02T10:00:00.000Z" }] });
    expect(twice.success).toBe(false);
  });
});
