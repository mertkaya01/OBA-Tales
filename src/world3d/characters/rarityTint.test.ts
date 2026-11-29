import { describe, expect, it } from "vitest";
import { rarityTint } from "./rarityTint";

/** Rengin tonu (derece). */
function hue(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return 0;
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return h * 60;
}

describe("nadirlik renk kaydırma", () => {
  it("efsanevi modelin kızılı efsanevide altına, gökselde turkuaza döner, uluda kalır", () => {
    expect(hue(rarityTint("#8e2420", "efsanevi", "efsanevi"))).toBeCloseTo(41, 0);
    expect(hue(rarityTint("#8e2420", "efsanevi", "goksel"))).toBeCloseTo(178, 0);
    expect(rarityTint("#8e2420", "efsanevi", "ulu")).toBe("#8e2420");
  });

  it("nadir modelin yeşili maviye döner; mavi zaten mavi", () => {
    expect(hue(rarityTint("#2c543a", "nadir", "nadir"))).toBeCloseTo(216, 0);
    expect(rarityTint("#36486a", "nadir", "nadir")).toBe("#36486a");
  });

  it("altın, deri, ten ve gri dokunulmaz; diğer kademeler değişmez", () => {
    for (const keep of ["#e8b33a", "#3a2418", "#d09c70", "#969caa"]) expect(rarityTint(keep, "efsanevi", "efsanevi")).toBe(keep);
    expect(rarityTint("#543866", "destansi", "destansi")).toBe("#543866");
    expect(rarityTint("#3a623e", "siradan", "siradan")).toBe("#3a623e");
  });
});
