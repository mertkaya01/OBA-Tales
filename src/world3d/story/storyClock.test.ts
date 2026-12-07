import { describe, expect, it } from "vitest";
import { currentWorldHour, isLiveTime, TIME_LAPSE_DAY_MS } from "../living/sky";
import { DAY_SECONDS, istanbulOffset, storyTime } from "./storyClock";

// 2026-11-26 09:30:00 İstanbul = 06:30:00 UTC
const NOW = Date.UTC(2026, 10, 26, 6, 30, 0);

describe("hikâye saati", () => {
  it("İstanbul UTC+3", () => {
    expect(istanbulOffset(NOW)).toBe(3 * 3600);
  });

  it("gerçek zamanda İstanbul saati, milisaniye hassas", () => {
    const t = storyTime({ override: null, lapse: null }, NOW, 0);
    expect(t.seconds).toBeCloseTo(9.5 * 3600, 6);
    const later = storyTime({ override: null, lapse: null }, NOW + 250, 0);
    expect(later.seconds - t.seconds).toBeCloseTo(0.25, 6);
    expect(later.day).toBe(t.day);
  });

  it("?saat= ile sabitlenince oradan gerçek hızda ilerler", () => {
    const t = storyTime({ override: 3, lapse: null }, NOW, 0);
    expect(t.seconds).toBeCloseTo(3 * 3600, 6);
    expect(storyTime({ override: 3, lapse: null }, NOW, 42).seconds).toBeCloseTo(3 * 3600 + 42, 6);
    // Gece yarısını geçince ertesi güne döner.
    const wrap = storyTime({ override: 23.99, lapse: null }, NOW, 120);
    expect(wrap.day).toBe(t.day + 1);
    expect(wrap.seconds).toBeLessThan(120);
  });

  it("hızlı zamanda gün düzeni de hızlanır", () => {
    const lapse = { startedAt: NOW, startHour: 6 };
    const start = storyTime({ override: null, lapse }, NOW, 0);
    expect(start.seconds).toBeCloseTo(6 * 3600, 3);
    const quarter = storyTime({ override: null, lapse }, NOW + TIME_LAPSE_DAY_MS / 4, 0);
    expect(quarter.seconds).toBeCloseTo(12 * 3600, 3);
    expect(quarter.seconds).toBeLessThan(DAY_SECONDS);
  });

  it("günün anına atlayınca o günün o saatinden gerçek hızda ilerler, gökyüzü de", () => {
    const jump = { startedAt: NOW, startHour: 21 };
    const settings = { override: null, lapse: null, jump };
    const start = storyTime(settings, NOW, 0);
    expect(start.day).toBe(storyTime({ override: null, lapse: null }, NOW, 0).day);
    expect(start.seconds).toBeCloseTo(21 * 3600, 3);
    expect(storyTime(settings, NOW + 90_000, 999).seconds).toBeCloseTo(21 * 3600 + 90, 3);
    expect(currentWorldHour(NOW + 30 * 60_000, settings)).toBeCloseTo(21.5, 6);
    // Gece yarısını geçince ertesi gün.
    const late = storyTime({ override: null, lapse: null, jump: { startedAt: NOW, startHour: 23.9 } }, NOW + 20 * 60_000, 0);
    expect(late.day).toBe(start.day + 1);
    expect(isLiveTime(settings)).toBe(false);
    expect(isLiveTime({ override: null, lapse: null, jump: null })).toBe(true);
    expect(isLiveTime({ override: 9, lapse: null })).toBe(false);
  });
});
