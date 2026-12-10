import { describe, expect, it } from "vitest";
import { worldStateSchema } from "../schemas/data";
import type { Character, DayMark, WorldState } from "../types";
import { chronicleOf, latestMarks } from "./chronicle";

const at = "2026-12-10T12:00:00.000Z";
const minimalWorld = {
  version: 1,
  seed: 1,
  fogSoftness: 24,
  revealedRegions: ["kutada"],
  glimpses: [],
  socialLinks: { instagram: null, tiktok: null, youtube: null },
  updatedAt: at,
};

const world = (patch: Partial<WorldState> = {}): WorldState => ({ ...worldStateSchema.parse(minimalWorld), ...patch });
const follower = (patch: Partial<Character> = {}) => ({ id: "kopuz_okcu", roleType: "follower" as const, joinedDay: 2, ...patch });

describe("günün izi: şema", () => {
  it("yazılmazsa iz yok; eski dosyalar olduğu gibi geçer", () => {
    expect(worldStateSchema.parse(minimalWorld).dayMarks).toEqual([]);
  });

  it("aynı gün aynı yere iki iz düşülmez; olay 3–60 harf; sahipsiz iz olur", () => {
    const mark = { day: 3, place: "kut_kapisi", text: "Kapı ilk kez açıldı" };
    const one = worldStateSchema.parse({ ...minimalWorld, dayMarks: [mark] });
    expect(one.dayMarks[0].by).toBeNull();
    expect(worldStateSchema.safeParse({ ...minimalWorld, dayMarks: [mark, { ...mark, text: "Başka bir şey oldu" }] }).success).toBe(false);
    expect(worldStateSchema.safeParse({ ...minimalWorld, dayMarks: [mark, { ...mark, day: 4 }] }).success).toBe(true);
    expect(worldStateSchema.safeParse({ ...minimalWorld, dayMarks: [{ ...mark, text: "ah" }] }).success).toBe(false);
    expect(worldStateSchema.safeParse({ ...minimalWorld, dayMarks: [{ ...mark, place: "olmayan_yer" }] }).success).toBe(false);
  });
});

describe("karakterin hikâyesi", () => {
  it("takipçi: doğduğu günle başlar; eski kayıtta gün yazmaz", () => {
    expect(chronicleOf(follower(), world())).toEqual([{ key: "dogus", kind: "dogus", day: 2, text: "Kut Kapısı'ndan doğdu" }]);
    expect(chronicleOf(follower({ joinedDay: undefined }), world())[0].day).toBeNull();
  });

  it("kahraman: Kut Kapısı'ndan geçiş sırası", () => {
    const w = world({ story: { day: 1, arrivals: [{ id: "mhellingtr", at }, { id: "egetunce", at }], welcome: "uclu", openings: [] } });
    expect(chronicleOf({ id: "egetunce", roleType: "hero" }, w)[0].text).toBe("Kut Kapısı'ndan geçen 2. kahraman");
    expect(chronicleOf({ id: "bintas", roleType: "hero" }, w)).toEqual([]);
  });

  it("ad koyduğu yer ve sahibi olduğu izler güne göre sıralı; günsüz ad sonda; başkasınınkiler girmez", () => {
    const w = world({
      namedPlaces: [
        { place: "fener", name: "Yıldızgözü Feneri", namedBy: "kopuz_okcu" },
        { place: "iskele", name: "Martı İskelesi", namedBy: "kopuz_okcu", day: 4 },
        { place: "senlik_ocagi", name: "Başkasının Ocağı", namedBy: "baska" },
      ],
      dayMarks: [
        { day: 5, place: "kut_kapisi", text: "Kapıyı ilk o açtı", by: "kopuz_okcu" },
        { day: 3, place: "fener", text: "Feneri yaktı", by: "kopuz_okcu" },
        { day: 3, place: "iskele", text: "Sahipsiz bir olay", by: null },
      ],
    });
    expect(chronicleOf(follower(), w).map((l) => [l.kind, l.day, l.text])).toEqual([
      ["dogus", 2, "Kut Kapısı'ndan doğdu"],
      ["iz", 3, "Feneri yaktı"],
      ["ad", 4, "Martı İskelesi adını koydu"],
      ["iz", 5, "Kapıyı ilk o açtı"],
      ["ad", null, "Yıldızgözü Feneri adını koydu"],
    ]);
  });
});

describe("haritada her yerin en yeni izi", () => {
  it("yer başına en büyük günlü iz kalır", () => {
    const marks: DayMark[] = [
      { day: 2, place: "kut_kapisi", text: "Kapı titredi", by: null },
      { day: 5, place: "kut_kapisi", text: "Kapı ilk kez açıldı", by: null },
      { day: 3, place: "fener", text: "Fener yandı", by: null },
    ];
    const latest = latestMarks(marks);
    expect(latest.size).toBe(2);
    expect(latest.get("kut_kapisi")?.text).toBe("Kapı ilk kez açıldı");
    expect(latest.get("fener")?.day).toBe(3);
  });
});
