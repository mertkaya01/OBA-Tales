import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { worldStateSchema } from "../../src/schemas/data";
import type { RosterFile } from "../../src/types";
import { addMark, chronicleState, removeMark } from "./chronicle";
import { applyEntries, FILES, saveRoster } from "./followers";

// Panel kuralları gerçek veriye dokunmadan denenir: FILES geçici kopyalara çevrilir, sonda geri alınır.
const real = { ...FILES };
let dir = "";
const world = () => worldStateSchema.parse(JSON.parse(readFileSync(FILES.world, "utf8")));
const empty: RosterFile = { version: 1, season: 1, generatedAt: "2026-12-01T00:00:00.000Z", characters: [] };

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "oba-tarihce-"));
  const base = worldStateSchema.parse(JSON.parse(readFileSync(real.world, "utf8")));
  const seed = { ...base, story: { ...base.story, day: 4 }, namedPlaces: [], dayMarks: [], growth: [] };
  FILES.world = join(dir, "world.json");
  FILES.season = join(dir, "season.json");
  FILES.roster = join(dir, "roster.json");
  writeFileSync(FILES.world, JSON.stringify(seed));
  writeFileSync(FILES.season, readFileSync(real.season, "utf8"));
  const { roster } = applyEntries(
    [
      { platform: "instagram", handle: "zq.iz.sahibi", displayName: "" },
      { platform: "tiktok", handle: "zq.ikinci", displayName: "" },
    ],
    { roster: empty, day: 4 },
  );
  writeFileSync(FILES.roster, JSON.stringify(roster));
});

afterAll(() => {
  Object.assign(FILES, real);
  rmSync(dir, { recursive: true, force: true });
});

describe("panel: günün izi", () => {
  it("yeni gelen o günün numarasıyla doğar", () => {
    const roster = JSON.parse(readFileSync(FILES.roster, "utf8")) as RosterFile;
    expect(roster.characters.every((c) => c.joinedDay === 4)).toBe(true);
  });

  it("gün yazılmazsa bugünün günü; sahibi kullanıcı adından bulunur", () => {
    const r = addMark({ place: "kut_kapisi", text: "  Kapı   ilk kez açıldı ", handle: "@ZQ.iz.sahibi" });
    expect(r.marks[0]).toMatchObject({ day: 4, place: "kut_kapisi", text: "Kapı ilk kez açıldı", by: { handle: "zq.iz.sahibi" } });
    expect(world().dayMarks).toHaveLength(1);
  });

  it("aynı gün aynı yere ikinci iz, haritada olmayan sahip ve kısa olay reddedilir; hiçbir şey yazılmaz", () => {
    expect(() => addMark({ place: "kut_kapisi", text: "Bir daha açıldı" })).toThrow(/zaten bir iz var/);
    expect(() => addMark({ day: 5, place: "fener", text: "Fener yandı", handle: "kimse_yok_zq" })).toThrow(/haritada yok/);
    expect(() => addMark({ day: 5, place: "fener", text: "ah" })).toThrow(/3–60/);
    expect(world().dayMarks).toHaveLength(1);
  });

  it("kahraman da sahip olabilir; izler yeniden eskiye listelenir ve silinir", () => {
    addMark({ day: 6, place: "fener", text: "Feneri Kaya yaktı", handle: "mhellingtr" });
    const state = chronicleState();
    expect(state.marks.map((m) => m.day)).toEqual([6, 4]);
    expect(state.marks[0].by?.id).toBe("mhellingtr");
    removeMark(state.marks[0].index);
    expect(world().dayMarks.map((m) => m.text)).toEqual(["Kapı ilk kez açıldı"]);
  });
});

describe("panel: sahibi haritadan çıkınca", () => {
  it("izi kalır, sahipsiz olur", () => {
    const roster = JSON.parse(readFileSync(FILES.roster, "utf8")) as RosterFile;
    saveRoster({ ...roster, characters: roster.characters.filter((c) => c.handle !== "zq.iz.sahibi") });
    expect(world().dayMarks).toEqual([{ day: 4, place: "kut_kapisi", text: "Kapı ilk kez açıldı", by: null }]);
  });
});
