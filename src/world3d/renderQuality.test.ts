import { describe, expect, it } from "vitest";
import { FrameMonitor, devicePixelSize, initialLevel, renderLevels } from "./renderQuality";

describe("görüntü kademeleri", () => {
  it("dünya pikseli cihaz pikseline tam sayıyla oturur", () => {
    expect(devicePixelSize(2, 1)).toBe(2);
    expect(devicePixelSize(2, 1.25)).toBe(2);
    expect(devicePixelSize(2, 1.5)).toBe(3);
    expect(devicePixelSize(2, 2)).toBe(4);
    expect(devicePixelSize(1, 3)).toBe(3);
    expect(devicePixelSize(1, 2.625)).toBe(2);
    expect(devicePixelSize(1, 0.5)).toBe(1);
    // Reel Stüdyosu: 720 px tuval, dpr 1,5 → 3 cihaz pikseli → dünya 360 × 640.
    expect(devicePixelSize(2, 1080 / 720)).toBe(3);
  });

  it("telefon en ince kademeden, masaüstü ortadan başlar; dpr 3'te kesilir", () => {
    expect(initialLevel(390, 844)).toBe(0);
    expect(initialLevel(1280, 720)).toBe(1);
    expect(initialLevel(390, 844, "?netlik=dusuk")).toBe(2);
    expect(initialLevel(1280, 720, "?netlik=bilmem")).toBe(1);
    expect(renderLevels(4)).toEqual([
      { pixelSize: 1, dpr: 3 },
      { pixelSize: 2, dpr: 3 },
      { pixelSize: 2, dpr: 1 },
    ]);
    expect(renderLevels(0)[0].dpr).toBe(1);
  });

  it("ısınmadan sonra kareler uzunsa yavaş der; arka plan boşluklarını saymaz", () => {
    const monitor = new FrameMonitor(2, 4, 1 / 25);
    const feed = (d: number, n: number) => Array.from({ length: n }, () => monitor.push(d));
    expect(feed(0.1, 2)).toEqual([false, false]); // ısınma
    expect(feed(0.016, 4)).toEqual([false, false, false, false]); // hızlı
    expect(monitor.push(5)).toBe(false); // sekme arka plandaydı
    feed(0.1, 2); // ısınma yeniden
    expect(feed(0.06, 4)).toEqual([false, false, false, true]);
  });
});
