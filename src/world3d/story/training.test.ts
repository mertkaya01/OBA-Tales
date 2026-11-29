import { describe, expect, it } from "vitest";
import { ARRIVAL_ORDER } from "../../content/story";
import { ARROW_STAY, dummyState, fieldPoint, LANE_GAP, LANE_PROPS, lanePoint, type Field, type WorldImpact } from "./training";

const at = { x: 10, z: 0 };
const hit = (over: Partial<WorldImpact>): WorldImpact => ({ at: 0, x: 10, z: 0, power: 1, kind: "vurus", dur: 0, fromX: 0, fromZ: 0, ...over });

describe("talim meydanının düzeni", () => {
  it("şeritler yan yana, hedefler öne: doğuya bakan meydanda öne +x, sola kuzey (−z)", () => {
    const field: Field = { origin: { x: 0, z: 0 }, yaw: Math.PI / 2 };
    const p = fieldPoint(field, 10, 3);
    expect(p.x).toBeCloseTo(10);
    expect(p.z).toBeCloseTo(-3);
    const mh = lanePoint(field, "mhellingtr", { ahead: 0, left: 0 });
    const bt = lanePoint(field, "bintas", { ahead: 0, left: 0 });
    expect(mh.z).toBeCloseTo(-LANE_GAP);
    expect(bt.z).toBeCloseTo(LANE_GAP);
  });

  it("hedefler birbirine ve başka şeritlere girmez", () => {
    const field: Field = { origin: { x: 0, z: 0 }, yaw: -Math.PI / 2 };
    const pts = ARRIVAL_ORDER.flatMap((hero) => LANE_PROPS[hero].map((p) => lanePoint(field, hero, p)));
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) expect(Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z)).toBeGreaterThan(4.5);
  });
});

describe("kuklanın tepkisi", () => {
  it("vuruşta vuruşun tersine sallanır, sonra durulur", () => {
    const s = dummyState(at, [hit({ at: 1 })], 1.05);
    expect(Math.abs(s.wobble)).toBeGreaterThan(0.1);
    expect(s.dirX).toBeCloseTo(1);
    expect(Math.abs(dummyState(at, [hit({ at: 1 })], 4).wobble)).toBe(0);
    expect(dummyState(at, [hit({ at: 1 })], 0.9).wobble).toBe(0);
  });

  it("uzaktaki isabete tepki vermez", () => {
    expect(dummyState(at, [hit({ x: 20 })], 0.1).wobble).toBe(0);
  });

  it("ateşte yanar, söndükten sonra kararır ve yavaşça eski rengine döner", () => {
    const burn = hit({ kind: "yanma", dur: 2 });
    expect(dummyState(at, [burn], 1).fire).toBeGreaterThan(0.9);
    const after = dummyState(at, [burn], 2.5);
    expect(after.fire).toBe(0);
    expect(after.char).toBeGreaterThan(0.8);
    expect(dummyState(at, [burn], 12).char).toBe(0);
  });

  it("oklar saplanır ve bir süre kalır; buz kırağı tutturur", () => {
    const arrows = [hit({ kind: "ok", at: 1 }), hit({ kind: "ok", at: 1.4 })];
    expect(dummyState(at, arrows, 2).arrows).toHaveLength(2);
    expect(dummyState(at, arrows, 1 + ARROW_STAY + 1).arrows).toHaveLength(0);
    expect(dummyState(at, [hit({ kind: "buz" })], 0.5).frost).toBeGreaterThan(0.5);
  });
});
