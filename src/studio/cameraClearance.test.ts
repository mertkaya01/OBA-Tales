import { describe, expect, it } from "vitest";
import { clearedHeight, SOFT, type Blocker } from "./cameraClearance";

const tent: Blocker = { x: 0, z: 0, r: 10, top: 14 };
const look = { x: 40, y: 2, z: 0 };

describe("sinema kamerası çadırların içinden geçmez", () => {
  it("çadırın içindeki kamera en az çatının tepesine çıkar", () => {
    expect(clearedHeight({ x: 0, y: 3, z: 0 }, look, [tent])).toBeGreaterThanOrEqual(tent.top);
  });

  it("önündeki çadır görüşü kapatıyorsa kamera çizgi çatının üstünden geçecek kadar yükselir", () => {
    const camera = { x: -20, y: 4, z: 0 };
    const y = clearedHeight(camera, look, [tent]);
    expect(y).toBeGreaterThan(camera.y);
    // Görüş çizgisi çadırın kameraya bakan yarısını (x ≤ 10 + SOFT) çatının üstünden aşar.
    const exitX = Math.min(tent.x + tent.r + SOFT, camera.x + (look.x - camera.x) * 0.6);
    const k = (exitX - camera.x) / (look.x - camera.x);
    expect(y + (look.y - y) * k).toBeGreaterThanOrEqual(tent.top - 1e-6);
  });

  it("yandaki, arkadaki ve bakılan noktanın dibindeki çadır kamerayı oynatmaz", () => {
    const camera = { x: -20, y: 4, z: 0 };
    expect(clearedHeight(camera, look, [{ ...tent, z: 40 }])).toBe(camera.y);
    expect(clearedHeight(camera, look, [{ ...tent, x: -45 }])).toBe(camera.y);
    expect(clearedHeight(camera, look, [{ ...tent, x: 42 }])).toBe(camera.y);
  });

  it("zaten yeterince yüksek kamera ve bakılan noktadan alçak engel değişmez", () => {
    expect(clearedHeight({ x: -20, y: 80, z: 0 }, look, [tent])).toBe(80);
    expect(clearedHeight({ x: -20, y: 4, z: 0 }, { ...look, y: 20 }, [tent])).toBe(4);
  });

  it("çadır görüş çizgisine yaklaşırken kamera sıçramadan, yavaş yavaş yükselir", () => {
    const heights = Array.from({ length: 41 }, (_, i) => clearedHeight({ x: -20, y: 4, z: 0 }, look, [{ ...tent, z: tent.r + SOFT - i * 0.2 }]));
    for (let i = 1; i < heights.length; i++) expect(Math.abs(heights[i] - heights[i - 1])).toBeLessThan(4);
    expect(heights[0]).toBe(4);
    expect(heights.at(-1)).toBeGreaterThan(20);
  });
});
