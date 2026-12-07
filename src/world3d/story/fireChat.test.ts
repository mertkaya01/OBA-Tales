import { describe, expect, it } from "vitest";
import { getTerrain } from "../../game/terrainCache";
import { createStarterCharacter } from "../../lib/rules";
import type { Platform, Rarity } from "../../types";
import { chatPartners, chatWindows, chatYaw, laughAge, laughBetween, LAUGH_SECONDS, pairKey } from "./fireChat";
import { kutadaSites } from "./kutadaSites";
import { at, DAY_SECONDS } from "./storyClock";
import { createYoldasPlan, NO_GROWTH, yoldasMembers, yoldasTimeline } from "./yoldasLife";

const seat = (id: string, job: string, angle: number, fire = { x: 0, y: 0 }) => ({
  id,
  job,
  fire,
  bed: { at: { x: fire.x + Math.cos(angle) * 11, y: fire.y + Math.sin(angle) * 11 }, target: fire, yaw: 0 },
});

describe("ateş başı sohbeti", () => {
  it("aynı ateşin başındakiler yan yana ikişer eşlenir; tek kalan bir öncekiyle konuşur, aşçı ve nöbetçi eşlenmez", () => {
    const partners = chatPartners([seat("a", "su", 0.1), seat("b", "su", 0.4), seat("c", "odun-tasi", 0.7), seat("d", "asci", 0.8), seat("e", "nobet", 0.9), seat("f", "sifa", 1.0), seat("g", "su", 2, { x: 100, y: 0 })]);
    expect(partners.get("a")).toBe("b");
    expect(partners.get("b")).toBe("a");
    expect(partners.get("c")).toBe("f");
    expect(partners.get("f")).toBe("c");
    expect(partners.has("d")).toBe(false);
    expect(partners.has("e")).toBe(false);
    // Başka ateşte tek başına: konuşacak kimsesi yok.
    expect(partners.has("g")).toBe(false);
    const three = chatPartners([seat("a", "su", 0.1), seat("b", "su", 0.4), seat("c", "su", 0.7)]);
    expect(three.get("c")).toBe("b");
    expect(three.get("b")).toBe("a");
    // Arka halkadaki ya da uzaktaki yatakla eşlenmez.
    const behind = { ...seat("r", "su", 0.15), bed: { at: { x: Math.cos(0.15) * 20, y: Math.sin(0.15) * 20 }, target: { x: 0, y: 0 }, yaw: 0 } };
    const rings = chatPartners([seat("a", "su", 0.1), behind, seat("far", "su", 2.5)]);
    expect(rings.size).toBe(0);
  });

  it("sohbet anları eşe göre: iki taraf için aynı, gün boyu, aralıklı; kimi gülüşmeyle", () => {
    const w = chatWindows(21, pairKey("x", "y"));
    expect(chatWindows(21, pairKey("y", "x"))).toEqual(w);
    expect(chatWindows(22, pairKey("x", "y"))).not.toEqual(w);
    expect(w[w.length - 1].t1).toBeGreaterThan(DAY_SECONDS - 300);
    for (let i = 0; i < w.length; i++) {
      expect(w[i].t1 - w[i].t0).toBeGreaterThan(30);
      if (i > 0) expect(w[i].t0 - w[i - 1].t1).toBeGreaterThan(60);
      if (w[i].laugh !== null) expect(w[i].laugh!).toBeGreaterThan(w[i].t0);
    }
    const laughs = w.filter((x) => x.laugh !== null);
    expect(laughs.length).toBeGreaterThan(w.length * 0.25);
    expect(laughAge(w, laughs[0].laugh! + 1)).toBeCloseTo(1, 6);
    expect(laughAge(w, laughs[0].laugh! + LAUGH_SECONDS + 0.1)).toBeNull();
    expect(laughAge(w, laughs[0].laugh! - 0.1)).toBeNull();
    // Sesi: gülüşmenin başladığı kare bir kez.
    const last = laughs[laughs.length - 1].laugh!;
    expect(laughBetween(w, last - 0.1, last + 0.05)).toBe(true);
    expect(laughBetween(w, last + 0.05, last + 0.2)).toBe(false);
    expect(laughAge(w, last + 2)).toBeCloseTo(2, 6);
    // Gün içindeki bütün gülüşmeler, gün boyu kare kare yürününce tam bir kez duyulur.
    let heard = 0;
    for (let t = 0; t < DAY_SECONDS; t += 0.25) if (laughBetween(w, t, t + 0.25)) heard++;
    expect(heard).toBe(laughs.filter((x) => x.laugh! <= DAY_SECONDS).length);
    // Eşine büyük ölçüde döner, ama ateşe sırtını dönmez.
    expect(chatYaw(0, Math.PI / 2)).toBeCloseTo((Math.PI / 2) * 0.75, 6);
    expect(chatYaw(3, -3)).toBeCloseTo(3 + (2 * Math.PI - 6) * 0.75, 6);
  });

  it("kampta eşler akşam aynı anda birbirine döner ve konuşur", () => {
    const SEED = 20261124;
    const sites = kutadaSites(getTerrain(SEED), SEED);
    const now = new Date("2026-11-30T12:00:00Z");
    const platforms: Platform[] = ["instagram", "tiktok", "youtube"];
    const rarities: Rarity[] = ["siradan", "nadir", "destansi", "efsanevi"];
    const roster = Array.from({ length: 24 }, (_, i) => ({ ...createStarterCharacter({ handle: `sohbet_${i}`, platform: platforms[i % 3], region: "kutada", coordinates: { x: 1600, y: 1150 }, now }), rarity: rarities[Math.floor(i / 3) % 4] }));
    const members = yoldasMembers(sites.yoldas!, roster, NO_GROWTH, sites.guests);
    const plan = createYoldasPlan(members, 21, null, [], NO_GROWTH);
    let checked = 0;
    for (const [id, partner] of plan.chat.partners) {
      if (plan.chat.partners.get(partner) !== id || id > partner) continue;
      const a = yoldasTimeline(plan, sites, id)!;
      const b = yoldasTimeline(plan, sites, partner)!;
      const talks = (tl: typeof a) => tl.filter((s) => s.kind === "stay" && s.clip === "sohbet" && s.t0 >= at(20) && s.t1 <= at(23));
      const ta = talks(a);
      const tb = talks(b);
      if (ta.length === 0 || tb.length === 0) continue;
      // A konuşurken B'nin de konuştuğu süre: konuşmanın çoğu karşılıklı.
      let both = 0;
      let total = 0;
      for (const s of ta) {
        total += s.t1 - s.t0;
        for (const q of tb) both += Math.max(0, Math.min(s.t1, q.t1) - Math.max(s.t0, q.t0));
      }
      expect(both / total).toBeGreaterThan(0.6);
      // Konuşurken eşine dönük (ateşe baktığı yönden ayrılır).
      const ma = members.get(id)!;
      const s0 = ta[0];
      if (s0.kind === "stay") expect(Math.abs(s0.yaw - ma.bed.yaw)).toBeGreaterThan(0.2);
      checked++;
    }
    expect(checked).toBeGreaterThan(2);
  }, 60_000);
});
