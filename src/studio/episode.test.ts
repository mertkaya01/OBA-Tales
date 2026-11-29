import { describe, expect, it } from "vitest";
import type { Character } from "../types";
import {
  compileEpisode,
  defaultEpisode,
  episodeDuration,
  episodeWarnings,
  fillText,
  newOverlay,
  nextDayEpisode,
  normalizeEpisode,
  sceneIndexAt,
  sceneStarts,
  type CompileEnv,
  type EpisodeDoc,
} from "./episode";
import { countValue, hourAt, overlaysAt, tagWindowAt, timedCaptionAt } from "./overlays";
import { cameraAt, totalDuration } from "./reel";

const hero = { id: "mhellingtr", displayName: "mhellingtr" } as Character;
const env: CompileEnv = {
  overview: { x: 1600, y: 1120 },
  resolve: (place) => (place === "oba" ? { x: 1490, y: 1210 } : place === "kapi" ? { x: 1600, y: 1105 } : place.startsWith("kahraman:") ? { x: 1500, y: 1200, follow: place.slice(9) } : null),
  heroById: (id) => (id === "mhellingtr" ? hero : undefined),
  arrivedHeroes: ["mhellingtr"],
};

describe("günlük bölüm şablonu", () => {
  const doc = defaultEpisode(5);

  it("video planındaki sırayla ≈54 saniye", () => {
    expect(doc.scenes.map((s) => s.label)).toEqual(["Açılış", "Dünün kararı", "Sahne", "Sayaçlar", "Düğüm", "Kurallar ve soru"]);
    expect(episodeDuration(doc)).toBeCloseTo(53.5);
    expect(sceneStarts(doc).slice(0, 3)).toEqual([0, 2.5, 6.5]);
    expect(sceneIndexAt(doc, 0)).toBe(0);
    expect(sceneIndexAt(doc, 6.5)).toBe(2);
    expect(sceneIndexAt(doc, 999)).toBe(5);
  });

  it("derlenince sahne sayısı kadar çekim, zamanlı altyazı ve kartlar çıkar", () => {
    const script = compileEpisode({ ...doc, title: "İlk Yoldaşlar" }, env);
    expect(script.template).toBe("gunluk");
    expect(script.shots).toHaveLength(6);
    expect(totalDuration(script.shots)).toBeCloseTo(53.5);
    expect(script.timedCaptions?.[0]).toMatchObject({ at: 0, text: "5. gün. Dün @kullanici bir karar verdi" });
    const kapak = script.overlays?.find((o) => o.content.kind === "kapak");
    expect(kapak?.content).toEqual({ kind: "kapak", day: 5, title: "İlk Yoldaşlar" });
    // Kartların zamanı sahnenin başına eklenir: sayaçlar 4. sahnede (26,5 sn).
    expect(script.overlays?.filter((o) => o.content.kind === "sayac").map((o) => o.at)).toEqual([26.8, 31.1]);
    // Düğüm sahnesi gece, öbürleri bölümün saati.
    expect(script.hours?.map((h) => h.hour)).toEqual([16.5, 16.5, 16.5, 16.5, 22, 16.5]);
    expect(script.tags?.map((t) => t.mode)).toEqual(["kadraj", "kadraj"]);
  });

  it("hareketler: iniş takımadadan, uçuş önceki sahnenin sonundan başlar", () => {
    const d: EpisodeDoc = { ...doc, scenes: [{ ...doc.scenes[0], motion: "inis" }, { ...doc.scenes[1], place: "kapi", motion: "ucus" }] };
    const script = compileEpisode(d, env);
    expect(script.shots[0].from).toMatchObject({ x: 1600, z: 1120, zoom: 1 });
    expect(script.shots[1].from).toEqual(script.shots[0].to);
    expect(script.shots[1].to).toMatchObject({ x: 1600, z: 1105 });
  });

  it("kahramana giden sahnede kamera onu takip eder, takip yumuşakça başlar", () => {
    const d: EpisodeDoc = { ...doc, scenes: [{ ...doc.scenes[0], place: "oba", motion: "sabit" }, { ...doc.scenes[1], place: "kahraman:mhellingtr", motion: "ucus" }] };
    const script = compileEpisode(d, env);
    expect(script.shots[1].to.follow).toBe("mhellingtr");
    const mid = cameraAt(script.shots, d.scenes[0].duration + d.scenes[1].duration / 2);
    expect(mid.from.follow).toBeUndefined();
    expect(mid.to.follow).toBe("mhellingtr");
    expect(mid.k).toBeGreaterThan(0);
    expect(mid.k).toBeLessThan(1);
  });

  it("efektler: doğuş tek sefer, yetenek sahne boyunca", () => {
    const d: EpisodeDoc = {
      ...doc,
      scenes: [
        { ...doc.scenes[0], effect: { kind: "dogus", heroes: [] } },
        { ...doc.scenes[1], effect: { kind: "yetenek", hero: "mhellingtr" } },
        { ...doc.scenes[2], effect: { kind: "yetenek", hero: "yok-boyle-biri" } },
      ],
    };
    const script = compileEpisode(d, env);
    expect(script.arrival).toEqual({ at: 0.4, heroes: ["mhellingtr"] });
    expect(script.skills).toHaveLength(1);
    expect(script.skills?.[0]).toMatchObject({ at: 2.65 });
  });

  it("dünyada yetenek: yalnızca kahramanın kendi yeteneği, sahnenin 0,5. saniyesinde", () => {
    const d: EpisodeDoc = {
      ...doc,
      scenes: [
        { ...doc.scenes[0], effect: { kind: "gosteri", hero: "mhellingtr", skill: "takimyildiz-atisi" } },
        { ...doc.scenes[1], effect: { kind: "gosteri", hero: "mhellingtr", skill: "gun-kilici" } },
        { ...doc.scenes[2], effect: { kind: "gosteri", hero: "mhellingtr", skill: "yok-boyle-bir-sey" } },
      ],
    };
    const script = compileEpisode(d, env);
    expect(script.performances).toEqual([{ hero: "mhellingtr", skill: "takimyildiz-atisi", at: 0.5 }]);
    // Kayıttan okununca da efekt korunur.
    const raw = JSON.parse(JSON.stringify(d));
    expect(normalizeEpisode(raw)?.scenes[0].effect).toEqual({ kind: "gosteri", hero: "mhellingtr", skill: "takimyildiz-atisi" });
  });

  it("{gun} ve {baslik} dolar; ertesi gün kopyası yeni kimlikle", () => {
    expect(fillText("{gun}. gün: {baslik}", { day: 7, title: "Tekgöz" })).toBe("7. gün: Tekgöz");
    const next = nextDayEpisode({ ...doc, title: "Eski" });
    expect(next.day).toBe(6);
    expect(next.title).toBe("");
    expect(next.id).not.toBe(doc.id);
    expect(next.scenes[0].id).not.toBe(doc.scenes[0].id);
    expect(next.scenes.length).toBe(doc.scenes.length);
  });

  it("uyarılar: sığmayan altyazı, taşan kart, boş karar", () => {
    const d: EpisodeDoc = {
      ...doc,
      title: "Ad",
      scenes: [{ ...doc.scenes[1], duration: 2, captions: ["bir iki üç dört beş altı yedi sekiz dokuz on"], overlays: [{ ...newOverlay("karar", 1.5), duration: 3 }] }],
    };
    const warnings = episodeWarnings(d);
    expect(warnings.some((w) => w.includes("sığmıyor"))).toBe(true);
    expect(warnings.some((w) => w.includes("taşıyor"))).toBe(true);
    expect(warnings.some((w) => w.includes("yazanın adı boş"))).toBe(true);
  });
});

describe("içe aktarılan bölümün denetimi", () => {
  it("bozuk alanları düzeltir, bilinmeyen kartı atar", () => {
    const doc = normalizeEpisode({
      day: 3.4,
      title: "x".repeat(200),
      hour: 99,
      weather: "firtina",
      scenes: [
        { label: "A", duration: 500, place: "", motion: "zıpla", zoom: 0, overlays: [{ kind: "patlama" }, { kind: "sayac", value: -5, label: "ODUN" }], captions: ["a", 5] },
        "bozuk",
      ],
    });
    expect(doc).not.toBeNull();
    expect(doc!.day).toBe(3);
    expect(doc!.title).toHaveLength(60);
    expect(doc!.hour).toBe(24);
    expect(doc!.weather).toBe("kar");
    expect(doc!.scenes).toHaveLength(1);
    const s = doc!.scenes[0];
    expect(s).toMatchObject({ duration: 60, place: "oba", motion: "sabit", zoom: 1, captions: ["a"] });
    expect(s.overlays).toEqual([expect.objectContaining({ kind: "sayac", value: 0, label: "ODUN", sub: "" })]);
  });

  it("bölüm olmayan JSON'u reddeder; kendi çıktısını aynen okur", () => {
    expect(normalizeEpisode({ foo: 1 })).toBeNull();
    expect(normalizeEpisode({ scenes: [] })).toBeNull();
    const doc = defaultEpisode(2);
    expect(normalizeEpisode(JSON.parse(JSON.stringify(doc)))).toEqual(doc);
  });
});

describe("zamanlı katmanlar", () => {
  it("kart açılıp kapanır, sayaç sayarak büyür", () => {
    const list = [{ at: 1, duration: 2, content: { kind: "sayac" as const, value: 400, label: "ODUN", sub: "" } }];
    expect(overlaysAt(list, 0.5)).toEqual([]);
    expect(overlaysAt(list, 1.1)[0].presence).toBeCloseTo(0.4);
    expect(overlaysAt(list, 2)[0].presence).toBe(1);
    expect(countValue(400, 0)).toBe(0);
    expect(countValue(400, 0.45)).toBeGreaterThan(200);
    expect(countValue(400, 5)).toBe(400);
  });

  it("altyazı kendi diliminde kelime kelime; uzun satır hızlanır", () => {
    const list = [{ at: 0, duration: 2, text: "bir iki üç dört beş altı yedi sekiz" }];
    expect(timedCaptionAt(list, 0.05)).toBeNull();
    const late = timedCaptionAt(list, 1.7);
    expect(late?.shown).toBe(8);
    expect(timedCaptionAt(list, 2.1)).toBeNull();
  });

  it("ad plakası penceresi ve sahne saati", () => {
    expect(tagWindowAt([{ at: 2, duration: 3, mode: "kadraj", handles: [] }], 3)?.presence).toBe(1);
    expect(tagWindowAt([{ at: 2, duration: 3, mode: "kadraj", handles: [] }], 6)).toBeNull();
    const hours = [
      { at: 0, hour: 17 },
      { at: 10, hour: 22 },
    ];
    expect(hourAt(hours, 5)).toBe(17);
    expect(hourAt(hours, 10)).toBe(22);
    expect(hourAt([], 5)).toBeUndefined();
  });
});
