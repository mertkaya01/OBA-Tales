import { describe, expect, it } from "vitest";
import { getTerrain } from "../../game/terrainCache";
import { createStarterCharacter } from "../../lib/rules";
import type { Character, Platform, Rarity } from "../../types";
import { dayPlan, type Segment } from "./daySchedule";
import { kutadaSites } from "./kutadaSites";
import { ACTIVITY_WORDS, liveStatus, statusText } from "./liveStatus";
import { at, DAY_SECONDS } from "./storyClock";
import { createYoldasPlan, NO_GROWTH, yoldasMembers, yoldasTimeline, type YoldasSegment } from "./yoldasLife";

const SEED = 20261124;
const terrain = getTerrain(SEED);
const sites = kutadaSites(terrain, SEED);
const now = new Date("2026-11-30T12:00:00Z");
const follower = (handle: string, platform: Platform, rarity: Rarity): Character => ({
  ...createStarterCharacter({ handle, platform, region: "kutada", coordinates: { x: 1600, y: 1150 }, now }),
  rarity,
});
const PLATFORMS: Platform[] = ["instagram", "tiktok", "youtube"];
const RARITIES: Rarity[] = ["siradan", "nadir", "destansi", "efsanevi"];
const ROSTER = PLATFORMS.flatMap((p) => RARITIES.flatMap((r, k) => [follower(`t_${p}_${r}_a`, p, r), follower(`t_${p}_${r}_b${k}`, p, r)]));

/** Çizelgenin her işinin sözü var; gün boyu her an şimdiki iş ve ondan sonra gelen bir sıradaki iş söylenir. */
function expectSpoken(timeline: readonly (Segment | YoldasSegment)[], who: string) {
  for (const s of timeline) if (s.activity !== "yol") expect(ACTIVITY_WORDS[s.activity], `${who}: ${s.activity}`).toBeTruthy();
  for (let t = 0; t < DAY_SECONDS; t += 300) {
    const status = liveStatus(timeline, t);
    expect(status, who).not.toBeNull();
    expect(status!.now, who).not.toBe("Kutada'da");
    expect(status!.next, `${who} ${t}`).not.toBeNull();
    expect(status!.next!.at, who).toBeGreaterThan(t);
  }
}

const seg = (t0: number, t1: number, activity: string, clip = "bosta") => ({ t0, t1, activity, clip });

/** Bir yoldaşın akşamı: ateş başı, yatağa yürüyüş, uyku. */
const evening = [
  seg(0, at(1), "ates", "otur"),
  seg(at(1), at(1, 2), "yol", "yuru"),
  seg(at(1, 2), at(5), "uyku", "uyu"),
  seg(at(5), at(5, 30), "sabah", "esne"),
  seg(at(5, 30), at(5, 40), "yol", "yuru"),
  seg(at(5, 40), at(9), "odun-kes", "balta"),
  seg(at(9), at(9, 3), "yol", "yuru"),
  seg(at(9, 3), at(9, 30), "odun-kes", "balta"),
  seg(at(9, 30), at(20), "ates", "otur"),
  seg(at(20), at(20, 2), "ates", "sohbet"),
  seg(at(20, 2), at(24), "ates", "otur"),
];

describe("şu an ne yapıyor", () => {
  it("şimdiki iş ve sıradaki işin saati", () => {
    const s = liveStatus(evening, at(0, 30))!;
    expect(s.now).toBe("ateş başında oturuyor");
    expect(statusText(s).next).toBe("01:00'de yatağına geçer");
  });

  it("yolda, gittiği işle söylenir; işin arasındaki yürüyüş o işten sayılır", () => {
    expect(liveStatus(evening, at(1, 1))!.now).toBe("yatağına gidiyor");
    expect(liveStatus(evening, at(5, 35))!.now).toBe("ağaç kesmeye gidiyor");
    // İki kesim arasındaki yürüyüş: hâlâ ağaç kesme işi, sıradaki ateş başı.
    const between = liveStatus(evening, at(9, 1))!;
    expect(between.now).toBe("ağaç kesmeye gidiyor");
    expect(statusText(between).next).toBe("09:30'da ateş başına geçer");
  });

  it("ateş başında konuşan sohbet ediyor diye söylenir", () => {
    expect(liveStatus(evening, at(20, 1))!.now).toBe("ateş başında sohbet ediyor");
  });

  it("gün biterken sıradaki iş yarına düşer", () => {
    const late = liveStatus(evening, at(23, 30))!;
    expect(late.next?.then).toBe("yatağına geçer");
    expect(statusText(late).next).toBe("01:00'de yatağına geçer");
  });

  it("kahramanların bütün işlerinin sözü var, her an bir durum söylenir", () => {
    const plan = dayPlan(sites, ["mhellingtr", "egetunce", "bintas"], 20784);
    for (const [id, timeline] of plan.timelines) expectSpoken(timeline, id);
  });

  it("yoldaşların bütün işlerinin sözü var, her an bir durum söylenir", () => {
    const members = yoldasMembers(sites.yoldas!, ROSTER, NO_GROWTH, sites.guests);
    const plan = createYoldasPlan(members, 20784);
    for (const id of members.keys()) expectSpoken(yoldasTimeline(plan, sites, id)!, id);
  });
});
