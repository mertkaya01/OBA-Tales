import { describe, expect, it } from "vitest";
import { ACTIVITY_LINES, CLASS_GREETINGS, FOLLOWER_WAKE_LINES, pickFollowerLine } from "../../content/followerLines";
import { GREETINGS, pickLine, WAKE_LINES, WORK_LINES } from "../../content/heroLines";
import { ASLEEP, AWAKE, asleepLength, awakeLength, followerReaction, reactionFrame, type Reaction } from "./reactions";

const awake: Reaction = { start: 10, asleep: false, sitting: false, anchor: { x: 5, z: 7, yaw: 1 }, line: "Selam!" };
const door = { x: 0, y: 0 };
const front = { x: 0, y: 3 };
const asleep: Reaction = { start: 10, asleep: true, sitting: false, anchor: { x: 0, z: 0, yaw: 0 }, door, front, inYaw: Math.PI, line: "Uyuyordum… Hoş geldin!" };

describe("seslenince el sallama", () => {
  it("uyanıkken: kameraya döner, el sallar, söyler, sonra işine yetişir", () => {
    expect(reactionFrame(awake, 9.9)).toBeNull(); // henüz başlamadı
    const turn = reactionFrame(awake, 10.1)!;
    expect(turn.yaw).toBeNull(); // kameraya döner
    expect(turn.clip).toBe("bosta");
    const wave = reactionFrame(awake, 10 + AWAKE.turn + 1)!;
    expect(wave.clip).toBe("selam");
    expect(wave.speech).toBe("Selam!");
    expect([wave.x, wave.z]).toEqual([5, 7]); // yerinden kımıldamaz
    const catchUp = reactionFrame(awake, 10 + AWAKE.turn + AWAKE.wave + AWAKE.hold + 0.5)!;
    expect(catchUp.catchUp).toBeGreaterThan(0);
    expect(catchUp.speech).toBeNull();
    expect(reactionFrame(awake, 10 + awakeLength() + 0.01)).toBeNull();
  });

  it("oturuyorsa önce ayağa kalkar, sonra el sallar; selamdan sonra yerine döner", () => {
    const seated = { ...awake, sitting: true };
    const rise = reactionFrame(seated, 10 + AWAKE.rise * 0.5)!;
    expect(rise.clip).toBe("bosta"); // oturuştan duruşa
    expect(rise.yaw).toBeNull();
    const wave = reactionFrame(seated, 10 + AWAKE.rise + 1)!;
    expect(wave.clip).toBe("selam");
    expect(wave.speech).toBe("Selam!");
    expect([wave.x, wave.z]).toEqual([5, 7]);
    expect(reactionFrame(seated, 10 + awakeLength(seated) - 0.01)!.catchUp).toBeGreaterThan(0.9);
    expect(reactionFrame(seated, 10 + awakeLength(seated) + 0.01)).toBeNull();
  });

  it("açıkta uyuyorsa (çadırı yok): doğrulur, esner, el sallar, yine uzanır", () => {
    const lying = { ...awake, asleep: true, line: "Uyuyordum… Hoş geldin!" };
    expect(reactionFrame(lying, 10 + AWAKE.rise * 0.5)!.clip).toBe("bosta");
    const yawn = reactionFrame(lying, 10 + AWAKE.rise + 1)!;
    expect(yawn.clip).toBe("esne");
    const wave = reactionFrame(lying, 10 + AWAKE.rise + ASLEEP.yawn + 1)!;
    expect(wave.clip).toBe("selam");
    expect(wave.speech).toBe("Uyuyordum… Hoş geldin!");
    expect(reactionFrame(lying, 10 + awakeLength(lying) + 0.01)).toBeNull();
  });

  it("uyurken: çadırdan çıkar → esner → el sallar → geri girer", () => {
    const exit = reactionFrame(asleep, 10.05)!;
    expect(exit.clip).toBe("cadir");
    expect(exit.hidden).toBe(false);
    expect(Math.hypot(exit.x - door.x, exit.z - door.y)).toBeLessThan(0.2);
    const yawn = reactionFrame(asleep, 10 + ASLEEP.exit + 1)!;
    expect(yawn.clip).toBe("esne");
    expect([yawn.x, yawn.z]).toEqual([front.x, front.y]);
    expect(yawn.speech).toBeNull();
    const wave = reactionFrame(asleep, 10 + ASLEEP.exit + ASLEEP.yawn + ASLEEP.turn + 1)!;
    expect(wave.clip).toBe("selam");
    expect(wave.yaw).toBeNull();
    expect(wave.speech).toBe("Uyuyordum… Hoş geldin!");
    const enter = reactionFrame(asleep, 10 + asleepLength() - 0.01)!;
    expect(enter.clip).toBe("cadir");
    expect(enter.hidden).toBe(true);
    expect(reactionFrame(asleep, 10 + asleepLength() + 0.01)).toBeNull();
    // Toplam 8–13 saniye.
    expect(asleepLength()).toBeGreaterThan(8);
    expect(asleepLength()).toBeLessThan(13);
  });

  it("sözler: uyurken uyanma sözü, uyanıkken işe göre; sırayla döner", () => {
    expect(pickLine("egetunce", "odun", true, 0)).toBe(WAKE_LINES.egetunce[0]);
    expect(pickLine("egetunce", "odun", false, 0)).toBe(WORK_LINES.egetunce.odun![0]);
    expect(pickLine("egetunce", "odun", false, 1)).not.toBe(pickLine("egetunce", "odun", false, 0));
    expect(pickLine("bintas", "av", false, 0)).toBe(GREETINGS.bintas[0]); // Alev Hatun'un av sözü yok
    for (const lines of [...Object.values(WAKE_LINES), ...Object.values(GREETINGS)]) for (const line of lines) expect(line.length).toBeLessThanOrEqual(48);
  });

  it("takipçi: çadırında uyuyorsa kapısından çıkar, döner, el sallar, geri girer", () => {
    const yurt = { at: { x: 10, y: 4 }, target: { x: 10, y: 5 }, yaw: 0 };
    const r = followerReaction(20, { hidden: true, clip: "uyu", yaw: 0, activity: "uyku" }, { yurt, yurtFront: null }, { x: 0, z: 0 }, "kalkaneri", 0)!;
    expect(r.asleep).toBe(true);
    expect(r.door).toEqual(yurt.at);
    // Kapının önü, içeri bakış yönünün tersinde (yurt.yaw = 0 → +z içeri, önü −z).
    expect(r.front!.x).toBeCloseTo(10);
    expect(r.front!.y).toBeLessThan(4);
    expect(r.inYaw).toBeCloseTo(0);
    expect(r.line).toBe(FOLLOWER_WAKE_LINES[0]);
    const exit = reactionFrame(r, 20.05)!;
    expect(exit.clip).toBe("cadir");
    expect(exit.hidden).toBe(false);
    expect(reactionFrame(r, 20 + ASLEEP.exit + ASLEEP.yawn + ASLEEP.turn + 1)!.clip).toBe("selam");
    expect(reactionFrame(r, 20 + asleepLength() - 0.01)!.hidden).toBe(true);
    // Konuk çadırının önü kayıtlıysa oradan çıkar.
    const guest = followerReaction(20, { hidden: true, clip: "uyu", yaw: 0, activity: "uyku" }, { yurt, yurtFront: { x: 12, y: 4 } }, { x: 0, z: 0 }, "okyeli", 1)!;
    expect(guest.front).toEqual({ x: 12, y: 4 });
    expect(guest.inYaw).toBeCloseTo(Math.atan2(-2, 0));
  });

  it("takipçi: görünüyorsa durduğu yerde; oturuyorsa kalkar, yatağında uyuyorsa doğrulur; çadırsız görünmeyene tepki yok", () => {
    const at = { x: 3, z: 9 };
    const sitting = followerReaction(5, { hidden: false, clip: "otur", yaw: 1, activity: "yemek" }, undefined, at, "ocakcan", 0)!;
    expect(sitting).toMatchObject({ sitting: true, asleep: false, anchor: { x: 3, z: 9, yaw: 1 }, line: ACTIVITY_LINES.yemek![0] });
    const standing = followerReaction(5, { hidden: false, clip: "bosta", yaw: 0, activity: "yol" }, undefined, at, "kalkaneri", 0)!;
    expect(standing.sitting).toBe(false);
    const lying = followerReaction(5, { hidden: false, clip: "uyu", yaw: 0, activity: "uyku" }, undefined, at, "okyeli", 0)!;
    expect(lying).toMatchObject({ asleep: true, sitting: false });
    expect(lying.door).toBeUndefined();
    expect(followerReaction(5, { hidden: true, clip: "uyu", yaw: 0, activity: "uyku" }, { yurt: null, yurtFront: null }, at, "okyeli", 0)).toBeNull();
  });

  it("takipçi sözleri: işe göre, yoksa sınıfın selamı; uyurken uyanma sözü; kısa", () => {
    expect(pickFollowerLine("okyeli", "av", false, 0)).toBe(ACTIVITY_LINES.av![0]);
    expect(pickFollowerLine("kalkaneri", "uyku", false, 0)).toBe(CLASS_GREETINGS.kalkaneri[0]); // uyku işinin sözü yok
    expect(pickFollowerLine("ocakcan", "ates", true, 2)).toBe(FOLLOWER_WAKE_LINES[2]);
    expect(pickFollowerLine("kalkaneri", "yol", false, 1)).not.toBe(pickFollowerLine("kalkaneri", "yol", false, 0));
    const all = [...FOLLOWER_WAKE_LINES, ...Object.values(CLASS_GREETINGS).flat(), ...Object.values(ACTIVITY_LINES).flat()];
    for (const line of all) expect(line.length).toBeLessThanOrEqual(48);
  });
});
