import { describe, expect, it } from "vitest";
import { at } from "./storyClock";
import { LEISURE_CLIPS, leisureFits, leisureOfDay, pickLeisure } from "./leisure";

describe("boş vakit", () => {
  it("her kimlik üç günde beş uğraşın hepsine sırası gelir", () => {
    for (const id of ["mhellingtr", "egetunce", "bintas", "utkumataraci", "takipci-1", "takipci-42"]) {
      const seen = new Set<string>();
      for (let d = 20784; d < 20787; d++) for (const clip of leisureOfDay(id, d)) seen.add(clip);
      expect([...seen].sort(), id).toEqual([...LEISURE_CLIPS].sort());
    }
  });

  it("aynı gün aynı kimliğe aynı uğraşlar; kimlikler arasında çeşitlilik var", () => {
    expect(leisureOfDay("bintas", 20784)).toEqual(leisureOfDay("bintas", 20784));
    const firsts = new Set(Array.from({ length: 20 }, (_, i) => leisureOfDay(`takipci-${i}`, 20784)[0]));
    expect(firsts.size).toBeGreaterThan(2);
  });

  it("yıldız gözlemi gece, uyuklama geç saatte; uymayan uğraş atlanır", () => {
    expect(leisureFits("gozlem", at(19))).toBe(false);
    expect(leisureFits("gozlem", at(22))).toBe(true);
    expect(leisureFits("uyu", at(21))).toBe(false);
    expect(leisureFits("uyu", at(0, 30))).toBe(true);
    expect(leisureFits("kopuz", at(19))).toBe(true);
    for (let d = 20784; d < 20800; d++) {
      const pick = pickLeisure("egetunce", d, at(19, 30), 0.2);
      if (pick) expect(["gozlem", "uyu"]).not.toContain(pick);
    }
  });
});
