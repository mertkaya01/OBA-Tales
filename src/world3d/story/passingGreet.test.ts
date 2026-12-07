import { describe, expect, it } from "vitest";
import { findGreetings, GREET, GREET_FAR, GREET_LENGTH, GREET_NEAR, GREET_REST, greetFrame, greetSides, type Walker } from "./passingGreet";

const walker = (id: string, x: number, z: number, yaw: number, extra: Partial<Walker> = {}): Walker => ({ id, x, z, yaw, moving: true, clip: "yuru", activity: "yol", mask: 0, ...extra });

describe("yolda selamlaşma", () => {
  it("karşı karşıya gelen iki yürüyen selamlaşır; yan yana ya da sırt sırta gidenler, uzaktakiler selamlaşmaz", () => {
    const d = (GREET_NEAR + GREET_FAR) / 2;
    expect(findGreetings([walker("a", 0, 0, 0), walker("b", 0, d, Math.PI)], 100, new Map())).toHaveLength(1);
    expect(findGreetings([walker("a", 0, 0, 0), walker("b", 0, d, 0)], 100, new Map())).toHaveLength(0);
    expect(findGreetings([walker("a", 0, 0, Math.PI), walker("b", 0, d, 0)], 100, new Map())).toHaveLength(0);
    expect(findGreetings([walker("a", 0, 0, 0), walker("b", 0, GREET_FAR + 1, Math.PI)], 100, new Map())).toHaveLength(0);
    expect(findGreetings([walker("a", 0, 0, 0), walker("b", 0, GREET_NEAR - 0.5, Math.PI)], 100, new Map())).toHaveLength(0);
  });

  it("yük taşıyan, koşan, avda olan ya da az önce selamlaşan selamlaşmaz; herkes en fazla bir çiftte", () => {
    const d = (GREET_NEAR + GREET_FAR) / 2;
    const b = walker("b", 0, d, Math.PI);
    expect(findGreetings([walker("a", 0, 0, 0, { mask: 4 }), b], 100, new Map())).toHaveLength(0);
    expect(findGreetings([walker("a", 0, 0, 0, { clip: "kos" }), b], 100, new Map())).toHaveLength(0);
    expect(findGreetings([walker("a", 0, 0, 0, { activity: "av" }), b], 100, new Map())).toHaveLength(0);
    expect(findGreetings([walker("a", 0, 0, 0), b], 100, new Map([["a", 100 - GREET_REST / 2]]))).toHaveLength(0);
    expect(findGreetings([walker("a", 0, 0, 0), b], 100, new Map([["a", 100 - GREET_REST]]))).toHaveLength(1);
    expect(findGreetings([walker("a", 0, 0, 0), b, walker("c", 0.5, 0, 0)], 100, new Map())).toHaveLength(1);
  });

  it("durur, birbirine döner, bir kez el sallar, sonra yerine yetişir", () => {
    const d = 5;
    const [sa, sb] = greetSides(walker("a", 0, 0, 0.3), walker("b", 0, d, Math.PI), 10);
    expect(sa.faceYaw).toBeCloseTo(0, 6);
    expect(Math.cos(sb.faceYaw)).toBeCloseTo(-1, 6);
    const start = greetFrame(sa, 10)!;
    expect(start.yaw).toBeCloseTo(0.3, 6);
    expect(start.catchUp).toBe(0);
    const wave = greetFrame(sa, 10 + GREET.turn + 0.5)!;
    expect(wave.clip).toBe("selam");
    expect(wave.yaw).toBeCloseTo(0, 6);
    expect(wave.x).toBe(0);
    const late = greetFrame(sa, 10 + GREET.turn + GREET.wave + GREET.catchUp / 2)!;
    expect(late.catchUp).toBeGreaterThan(0);
    expect(late.catchUp).toBeLessThan(1);
    expect(greetFrame(sa, 10 + GREET_LENGTH + 0.01)).toBeNull();
    expect(greetFrame(sa, 9.9)).toBeNull();
  });
});
