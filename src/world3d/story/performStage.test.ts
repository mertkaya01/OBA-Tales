import { describe, expect, it } from "vitest";
import { getTerrain } from "../../game/terrainCache";
import { groundY } from "../worldScale";
import { CLASS_IDS } from "../../types";
import { CLASS_SKILLS, SKILLS } from "./combat";
import { kutadaSites } from "./kutadaSites";
import { FIRE_CLEAR, guestPerformance, stageOpen, type GuestPhase, type GuestStage, type StagePose } from "./performStage";
import { newPerformance } from "./storyRuntime";
import { isWalkable } from "./walkGrid";

const SEED = 20261124;
const terrain = getTerrain(SEED);
const sites = kutadaSites(terrain, SEED);
const guest = sites.guests.yurts[0];
const fires = sites.yoldas ? [sites.center, sites.yoldas.fire] : [sites.center];

function stage(front: { x: number; y: number } | null): GuestStage {
  return {
    grid: sites.grid,
    fires,
    front,
    groundY: (x, z) => groundY(terrain, { x, y: z }),
    // Kamera güneyden bakar.
    toCamera: () => 0,
    scale: 1,
  };
}

/** Kliplerin sırası (art arda aynı klip bir kez). */
const order = (clips: string[]) => clips.filter((c, i) => c !== clips[i - 1]);

/** Gösteriyi baştan sona oynatır; her karenin evresi ve duruşu. */
function play(skill: keyof typeof SKILLS, pose: StagePose, front: { x: number; y: number } | null, performer = "utkumataraci") {
  const perf = newPerformance(performer, skill, 0.9, performer === "utkumataraci" ? null : "nadir");
  const frames: { t: number; phase: GuestPhase; pose: StagePose }[] = [];
  for (let t = 0; t < 30; t += 1 / 30) {
    const out = { ...pose };
    const phase = guestPerformance(perf, t, pose, stage(front), out);
    frames.push({ t, phase, pose: out });
    if (phase === "bitti") break;
  }
  return { perf, frames };
}

describe("konuk yoldaşın gösterisi (utkumataraci)", () => {
  it("yurdunda uyurken: kapısının önünden çıkar, açık bir yere koşar, oynar, yurduna geri girer", () => {
    const asleep: StagePose = { x: guest.door.at.x, z: guest.door.at.y, yaw: 0, clip: "uyu", clipTime: 0, lift: 0, hidden: true };
    const { perf, frames } = play("davul-kubbesi", asleep, guest.front);
    const phases = [...new Set(frames.map((f) => f.phase))];
    // Kamera yaklaşırken işinde (yurdunda), sonra sırayla koşu ya da doğrudan gösteri, dönüş, bitiş.
    expect(phases[0]).toBe("bekliyor");
    expect(phases).toContain("gosteri");
    expect(phases).toContain("donus");
    expect(phases[phases.length - 1]).toBe("bitti");
    expect(frames.filter((f) => f.phase === "bekliyor").every((f) => f.pose.hidden)).toBe(true);

    // Gösteri yeri: yürünebilir, Kut Kapısı'nın ardında değil, iki ocağın da dışında; kapının önüne birkaç adım.
    const a = perf.anchor!;
    expect(stageOpen(sites.grid, fires)(a.x, a.z)).toBe(true);
    for (const f of fires) expect(Math.hypot(a.x - f.x, a.z - f.y)).toBeGreaterThan(FIRE_CLEAR);
    expect(Math.hypot(a.x - guest.front.x, a.z - guest.front.y)).toBeLessThan(45);

    // Koşu kapının önünden başlar, görünür.
    const run = frames.filter((f) => f.phase === "kosu");
    if (run.length > 0) {
      expect(Math.hypot(run[0].pose.x - guest.front.x, run[0].pose.z - guest.front.y)).toBeLessThan(1.5);
      expect(run.every((f) => !f.pose.hidden && f.pose.clip === "kos")).toBe(true);
      for (const f of run) expect(isWalkable(sites.grid, { x: f.pose.x, y: f.pose.z }) || Math.hypot(f.pose.x - guest.front.x, f.pose.z - guest.front.y) < 3).toBe(true);
    }

    // Gösteride görünür, yeteneğin klipleri sırayla: kalkan duruşu sonra hazır.
    const show = frames.filter((f) => f.phase === "gosteri");
    expect(show.every((f) => !f.pose.hidden && f.pose.lift === 0)).toBe(true);
    expect(order(show.map((f) => f.pose.clip))).toEqual(["koruma", "hazir"]);
    expect(show[show.length - 1].t - show[0].t).toBeCloseTo(SKILLS["davul-kubbesi"].length, 1);

    // Dönüşün sonunda yine yurdunda: görünmez, kapının yerinde.
    const back = frames.filter((f) => f.phase === "donus");
    const last = back[back.length - 1].pose;
    expect(last.hidden).toBe(true);
    expect(Math.hypot(last.x - asleep.x, last.z - asleep.z)).toBeLessThan(0.5);
  });

  it("işinin başında (açık çayırda): olduğu yerde oynar, koşmaz; geri sıçrayış kısa", () => {
    const meadow = sites.meadow.center;
    const working: StagePose = { x: meadow.x, z: meadow.y, yaw: 1, clip: "bosta", clipTime: 0, lift: 0, hidden: false };
    const { perf, frames } = play("av-dizisi", working, null);
    expect(perf.run).toBeNull();
    expect(frames.some((f) => f.phase === "kosu")).toBe(false);
    const show = frames.filter((f) => f.phase === "gosteri");
    expect(order(show.map((f) => f.pose.clip))).toEqual(["hazir", "saldiri1", "kacis", "hazir"]);
    // Geri sıçrayış: başladığı yerin arkasına, Blender kök kaymasıyla aynı kısalıkta.
    const end = show[show.length - 1].pose;
    const a = perf.anchor!;
    const moved = (end.x - a.x) * Math.sin(a.yaw) + (end.z - a.z) * Math.cos(a.yaw);
    expect(moved).toBeCloseTo(SKILLS["av-dizisi"].dashes[0].distance, 3);
    expect(moved).toBeLessThan(0);
  });
});

describe("takipçinin gösterisi (sınıf seti)", () => {
  it("her sınıftan bir takipçi bütün setini işinin başında baştan sona oynar, sonra işine döner", () => {
    const meadow = sites.meadow.center;
    const working: StagePose = { x: meadow.x, z: meadow.y, yaw: 0.4, clip: "topla", clipTime: 0, lift: 0, hidden: false };
    for (const classId of CLASS_IDS) {
      for (const skill of CLASS_SKILLS[classId]) {
        const { perf, frames } = play(skill.id, working, null, `t_${classId}`);
        expect(perf.tint).toBe("nadir");
        const phases = [...new Set(frames.map((f) => f.phase))];
        expect(phases[0], skill.id).toBe("bekliyor");
        expect(phases, skill.id).toContain("gosteri");
        expect(phases[phases.length - 1], skill.id).toBe("bitti");
        // Gösteride yeteneğin klipleri sırayla, gösterinin uzunluğu kadar; yer açık.
        const show = frames.filter((f) => f.phase === "gosteri");
        expect(order(show.map((f) => f.pose.clip)), skill.id).toEqual(order(skill.steps.map((s) => s.clip)));
        // Kareler 1/30 sn arayla: süre bir iki kare oynayabilir.
        expect(Math.abs(show[show.length - 1].t - show[0].t - skill.length), skill.id).toBeLessThan(0.07);
        const a = perf.anchor!;
        expect(stageOpen(sites.grid, fires)(a.x, a.z), skill.id).toBe(true);
        // Dönüşün sonunda işinin yerinde.
        const back = frames.filter((f) => f.phase === "donus");
        const last = back[back.length - 1].pose;
        expect(Math.hypot(last.x - working.x, last.z - working.z), skill.id).toBeLessThan(0.5);
      }
    }
  });
});
