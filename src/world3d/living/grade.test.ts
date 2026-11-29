import { describe, expect, it } from "vitest";
import { colorGradeAt, goldenHour } from "./grade";

describe("renk tonu", () => {
  it("altın saat gün doğumu ve batımında, öğlen ve gece yarısı yok", () => {
    expect(goldenHour(18.2)).toBeCloseTo(1);
    expect(goldenHour(6.4)).toBeCloseTo(1);
    expect(goldenHour(12)).toBe(0);
    expect(goldenHour(0)).toBe(0);
    expect(goldenHour(17)).toBeGreaterThan(0.2);
  });

  it("gündüz parlama yok, gece tam; gün batımında aydınlıklar turuncuya kayar", () => {
    const noon = colorGradeAt(12, 0);
    const sunset = colorGradeAt(18.2, 0.3);
    const night = colorGradeAt(23, 1);
    expect(noon.glow).toBe(0);
    expect(night.glow).toBe(1);
    expect(sunset.highlightTint[2]).toBeLessThan(noon.highlightTint[2]);
    expect(sunset.highlightStrength).toBeGreaterThan(noon.highlightStrength);
    expect(night.shadowStrength).toBeGreaterThan(noon.shadowStrength);
  });
});
