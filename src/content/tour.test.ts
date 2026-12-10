import { describe, expect, it } from "vitest";
import { TOUR_STEPS } from "./tour";

describe("ilk oba turu", () => {
  it("üç kısa adım: Kutada, Konuk obası, kendini bul; akın adımı yok, karanlıktaki adalar anlatılır", () => {
    expect(TOUR_STEPS.map((s) => s.target)).toEqual(["adalar", "oba", "arama"]);
    expect(TOUR_STEPS.some((s) => /karanlıktaki adalar/i.test(s.text))).toBe(true);
    expect(TOUR_STEPS.every((s) => s.text.length <= 200)).toBe(true);
    expect(TOUR_STEPS.some((s) => /akın/i.test(s.text))).toBe(false);
    expect(new Set(TOUR_STEPS.map((s) => s.id)).size).toBe(TOUR_STEPS.length);
  });
});
