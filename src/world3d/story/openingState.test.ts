import { describe, expect, it } from "vitest";
import { OPENING_DAYS, OPENING_LENGTH, OPENING_TO_ISLAND, openingFrame, pendingOpening } from "./openingState";

describe("bölge açılışı sineması", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  const at = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();

  it("izlenmemiş, son günlerdeki açılış oynar; izlenmiş ya da eski olan oynamaz", () => {
    expect(pendingOpening([{ region: "pusluada", at: at(1) }], new Set(), now)).toBe("pusluada");
    expect(pendingOpening([{ region: "pusluada", at: at(1) }], new Set(["pusluada"]), now)).toBeNull();
    expect(pendingOpening([{ region: "pusluada", at: at(OPENING_DAYS + 1) }], new Set(), now)).toBeNull();
    expect(pendingOpening(undefined, new Set(), now)).toBeNull();
  });

  it("karartı köprüden adaya geçince kalkar, kart en sonda gelir", () => {
    expect(openingFrame(0).veil).toBe(1);
    expect(openingFrame(OPENING_TO_ISLAND - 0.1).veil).toBe(1);
    expect(openingFrame(OPENING_TO_ISLAND + 1.5).veil).toBeGreaterThan(0);
    expect(openingFrame(OPENING_TO_ISLAND + 1.5).veil).toBeLessThan(1);
    expect(openingFrame(OPENING_LENGTH - 1).veil).toBe(0);
    expect(openingFrame(1).caption).toContain("Kadim Kemer");
    expect(openingFrame(OPENING_TO_ISLAND + 1).caption).toContain("Pusluada");
    expect(openingFrame(1).card).toBe(false);
    expect(openingFrame(OPENING_LENGTH - 1).card).toBe(true);
  });
});
