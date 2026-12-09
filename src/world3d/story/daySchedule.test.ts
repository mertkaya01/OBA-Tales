import { describe, expect, it } from "vitest";
import { REGIONS } from "../../content/regions";
import type { ArrivalHeroId } from "../../content/story";
import { getTerrain } from "../../game/terrainCache";
import { isWet, sampleTerrain } from "../../game/terrain";
import { createVisibility, isHiddenAt } from "../../game/visibility";
import { pointInPolygon } from "../../lib/geometry";
import { SKILLS } from "./combat";
import { dayPlan, DRILLS, poseAt, segmentAt, SLEEP_AT, WAKE_AT, WATCH_AT, type Activity } from "./daySchedule";
import { LEISURE_CLIPS } from "./leisure";
import { kutadaSites } from "./kutadaSites";
import { at, DAY_SECONDS } from "./storyClock";

const SEED = 20261124;
const terrain = getTerrain(SEED);
const sites = kutadaSites(terrain, SEED);
const DAY = 20784;
const ALL: ArrivalHeroId[] = ["mhellingtr", "egetunce", "bintas"];
const full = dayPlan(sites, ALL, DAY);
const solo = dayPlan(sites, ["mhellingtr"], DAY);
const day1 = createVisibility(["kutada"], []);

describe("gün düzeni", () => {
  it("akşamüstü egetunce ve Alev Hatun talim meydanında ısınır, yeteneklerini sırayla kuklalara dener", () => {
    const field = sites.training;
    expect(field).not.toBeNull();
    for (const id of ["egetunce", "bintas"] as const) {
      const tl = full.timelines.get(id)!;
      const drills = tl.filter((seg) => seg.kind === "stay" && seg.drill);
      expect(drills.length, id).toBeGreaterThan(4);
      for (const seg of drills) {
        if (seg.kind !== "stay" || !seg.drill) continue;
        expect(DRILLS[id]).toContain(seg.drill);
        expect(Math.hypot(seg.at.x - field!.stands[id].at.x, seg.at.y - field!.stands[id].at.y)).toBeLessThan(0.01);
        expect(seg.t1 - seg.t0).toBeCloseTo(SKILLS[seg.drill].length);
        // Bir sonraki deneme, öncekinin efektleri sönmeden başlamaz.
        const next = tl.find((x) => x.t0 > seg.t0 && x.kind === "stay" && x.drill);
        if (next) expect(next.t0 - seg.t0).toBeGreaterThanOrEqual(SKILLS[seg.drill].fxEnd);
      }
      expect(tl.some((seg) => seg.clip === "isinma"), id).toBe(true);
      // Ateş başına zamanında döner.
      expect(poseAt(tl, at(19, 15)).activity).toBe("ates");
    }
  });

  it("ateş başında kendi uğraşları: egetunce kılıç bakımı, mhellingtr gece yıldız gözlemi, Alev Hatun alev dansı", () => {
    const clips = (id: ArrivalHeroId) => new Set(full.timelines.get(id)!.map((s) => s.clip));
    expect(clips("egetunce").has("bileme")).toBe(true);
    expect(clips("mhellingtr").has("gozlem")).toBe(true);
    expect(clips("bintas").has("alev-dansi")).toBe(true);
    for (const seg of full.timelines.get("mhellingtr")!) if (seg.clip === "gozlem") expect(seg.t0 >= at(21) || seg.t0 < at(4)).toBe(true);
  });

  it("bir haftada her kahraman bütün boş vakit uğraşlarını oynar; kamp klipleri de günde yerini bulur", () => {
    const seen = new Map<ArrivalHeroId, Set<string>>(ALL.map((id) => [id, new Set<string>()]));
    for (let d = DAY; d < DAY + 7; d++) for (const [id, tl] of dayPlan(sites, ALL, d).timelines) for (const seg of tl) seen.get(id)!.add(seg.clip);
    for (const id of ALL) for (const clip of LEISURE_CLIPS) expect(seen.get(id)!.has(clip), `${id} ${clip}`).toBe(true);
    // Alev Hatun kazanı karıştırır; egetunce tuzak kurar, kuklanın kazığını çakar, gece nöbet tutar.
    expect(seen.get("bintas")!.has("kazan")).toBe(true);
    for (const clip of ["tuzak", "cekic", "nobet"]) expect(seen.get("egetunce")!.has(clip), clip).toBe(true);
    // Elde tutulan eşya klibine uyar: kopuzda kopuz, kazanda kepçe, çekiçte çekiç.
    const carry = { kopuz: "kopuz", kazan: "kepce", cekic: "cekic" } as const;
    for (const tl of full.timelines.values()) for (const seg of tl) if (seg.clip in carry) expect(seg.props.carry, seg.clip).toBe(carry[seg.clip as keyof typeof carry]);
  });

  it("egetunce gece Kut Kapısı'nda nöbet tutar, uykudan önce çadırına döner; uyuklama ve gözlem saatine uyar", () => {
    const tl = full.timelines.get("egetunce")!;
    expect(poseAt(tl, WATCH_AT + 600).activity).toBe("nobet");
    expect(poseAt(tl, at(0, 20)).clip).toBe("nobet");
    const watch = poseAt(tl, at(0, 20));
    expect(Math.hypot(watch.x - sites.center.x, watch.z - sites.center.y)).toBeGreaterThan(60);
    for (const plan of [full, dayPlan(sites, ALL, DAY + 1), dayPlan(sites, ALL, DAY + 2)]) {
      for (const seg of [...plan.timelines.values()].flat()) {
        if (seg.clip === "uyu" && seg.activity === "ates") expect(seg.t0 >= at(22) || seg.t0 < at(4)).toBe(true);
        if (seg.clip === "gozlem") expect(seg.t0 >= at(21) || seg.t0 < at(4)).toBe(true);
      }
    }
  });

  it("gelen her kahramanın bir günü var; gelmeyenin yok", () => {
    expect([...full.timelines.keys()].sort()).toEqual([...ALL].sort());
    expect([...solo.timelines.keys()]).toEqual(["mhellingtr"]);
    for (const tl of full.timelines.values()) {
      expect(tl[0].t0).toBe(0);
      expect(tl[tl.length - 1].t1).toBeCloseTo(DAY_SECONDS, 3);
      // Parçalar boşluksuz ve sıralı.
      for (let i = 1; i < tl.length; i++) expect(tl[i].t0).toBeCloseTo(tl[i - 1].t1, 6);
    }
  });

  it("01:00–04:45 arası herkes çadırında uyur, sabah sırayla uyanır", () => {
    for (const [id, tl] of full.timelines) {
      for (let s = at(1, 5); s < at(4, 45); s += 600) expect(poseAt(tl, s).hidden, `${id} ${s}`).toBe(true);
      expect(poseAt(tl, SLEEP_AT[id] - 120).hidden).toBe(false);
      expect(poseAt(tl, WAKE_AT[id] + 60).hidden).toBe(false);
      expect(segmentAt(tl, WAKE_AT[id] + 1).clip).toBe("cadir"); // eğilerek çıkar
    }
    expect(WAKE_AT.bintas).toBeLessThan(WAKE_AT.mhellingtr); // ocağı Alev Hatun yakar
  });

  it("her saatin bir işi var", () => {
    const expectAt = (id: ArrivalHeroId, hour: number, allowed: Activity[]) => {
      const activity = poseAt(full.timelines.get(id)!, at(hour)).activity;
      expect(allowed, `${id} ${hour}:00 → ${activity}`).toContain(activity);
    };
    expectAt("egetunce", 8, ["odun", "yol"]);
    expectAt("mhellingtr", 8, ["tasima", "yol"]);
    expectAt("bintas", 8, ["su", "yol"]);
    for (const id of ALL) expectAt(id, 13, ["toplama", "yol"]);
    expectAt("mhellingtr", 16, ["av"]);
    expectAt("egetunce", 16, ["iz"]);
    expectAt("bintas", 16, ["kurutma", "yol"]);
    for (const id of ALL) {
      expectAt(id, 21, ["ates", "yol"]);
      expectAt(id, 6, ["sabah", "yol"]);
    }
  });

  it("kimse ışınlanmaz: yer, yürüyüş hızından hızlı değişmez (gece yarısı dahil)", () => {
    const next = dayPlan(sites, ALL, DAY + 1);
    for (const [id, tl] of full.timelines) {
      let prev = poseAt(tl, 0);
      let px = prev.x;
      let pz = prev.z;
      for (let s = 0.5; s < DAY_SECONDS; s += 0.5) {
        const p = poseAt(tl, s);
        const jump = Math.hypot(p.x - px, p.z - pz);
        if (jump > 4) throw new Error(`${id} ${(s / 3600).toFixed(3)} sa: ${jump.toFixed(2)} birim sıçradı`);
        px = p.x;
        pz = p.z;
      }
      const end = poseAt(tl, DAY_SECONDS - 0.01);
      const start = poseAt(next.timelines.get(id)!, 0);
      expect(Math.hypot(end.x - start.x, end.z - start.z), id).toBeLessThan(0.5);
    }
  });

  it("gittiği her yer kuru, Kutada'nın içinde ve karanlıkta değil", () => {
    for (const [id, tl] of full.timelines) {
      for (let s = 0; s < DAY_SECONDS; s += 45) {
        const p = poseAt(tl, s);
        const point = { x: p.x, y: p.z };
        expect(pointInPolygon(point, REGIONS.kutada.polygon), `${id} ${s}`).toBe(true);
        expect(isWet(terrain, point), `${id} ${s} ıslak`).toBe(false);
        expect(sampleTerrain(terrain, point).height, `${id} ${s}`).toBeGreaterThan(0.02);
        expect(isHiddenAt(terrain, day1, point), `${id} ${s}`).toBe(false);
      }
    }
  });

  it("odun: egetunce keser ve yarar, mhellingtr taşır; yalnızken mhellingtr ikisini de yapar", () => {
    expect(full.chops.length).toBeGreaterThanOrEqual(8);
    expect(full.chops.every((c) => c.hero === "egetunce" && c.start < c.fall && c.fall < c.splitStart && c.splitStart < c.splitEnd)).toBe(true);
    expect(full.chops.every((c) => c.splitEnd <= at(12))).toBe(true);
    expect(new Set(full.chops.map((c) => c.tree)).size).toBe(full.chops.length); // aynı ağaç iki kez kesilmez
    expect(full.drops.length).toBeGreaterThan(15);
    // Bağ, ağaç yarıldıktan sonra alınır.
    for (const c of full.chops) for (const p of c.pickups) expect(p).toBeGreaterThan(c.splitEnd);

    expect(solo.chops.every((c) => c.hero === "mhellingtr")).toBe(true);
    const axe = solo.timelines.get("mhellingtr")!.some((s) => s.props.axe && s.clip === "balta");
    expect(axe).toBe(true);
    // egetunce varken mhellingtr ağaç kesmez (baltası yalnızca ateş başında bileme için elinde).
    expect(full.timelines.get("mhellingtr")!.some((s) => s.props.axe && s.clip !== "bileme")).toBe(false);
  });

  it("toplama, av ve ateş izleri plana yazılır", () => {
    expect(full.bushPicks.length).toBe(sites.bushes.length);
    expect(full.herbPicks.length).toBe(sites.herbs.length);
    // Av: 1–3 ok, sonuncusu isabet eder; av asacağa ikindi bitmeden asılır.
    expect(full.shots.length).toBeGreaterThanOrEqual(1);
    expect(full.shots.length).toBeLessThanOrEqual(3);
    expect(full.shots.every((s) => s.at >= at(15) && s.at <= at(18, 41))).toBe(true);
    expect(full.shots[full.shots.length - 1].hit).toBe(true);
    expect(full.shots.slice(0, -1).every((s) => !s.hit)).toBe(true);
    expect(full.kill).not.toBeNull();
    expect(full.kill!.hang).toBeLessThan(at(18, 40));
    expect(full.feeds.length).toBeGreaterThan(5);
    expect(solo.feeds.length).toBe(0); // ateşe odun atan Alev Hatun
  });

  it("aynı gün herkes için aynı, ertesi gün farklı", () => {
    expect(dayPlan(sites, [...ALL].reverse(), DAY)).toBe(full);
    const other = dayPlan(sites, ALL, DAY + 3);
    expect(other.chops.map((c) => c.tree)).not.toEqual(full.chops.map((c) => c.tree));
  });
});
