import { describe, expect, it } from "vitest";
import type { Character } from "../types";
import {
  cinemaDistance,
  compileBar,
  compileEpisode,
  lensFor,
  newScene,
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
import { BAR_GROW, PORTAL_IN, PORTAL_OUT, barAt, countValue, hourAt, overlaysAt, peopleAt, portalAt, splitCallLine, tagWindowAt, timedCaptionAt } from "./overlays";
import { cameraAt, totalDuration } from "./reel";
import { SKILLS } from "../world3d/story/combat";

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
    // Sinemanın kapıya uçuş saniyesi atlanır: kapı sahnenin 0,4. saniyesinde parlamaya başlar.
    expect(script.arrival).toEqual({ at: -0.6, heroes: ["mhellingtr"] });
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
    expect(script.performances).toMatchObject([{ hero: "mhellingtr", skill: "takimyildiz-atisi", at: 0.5 }]);
    expect(script.performances).toHaveLength(1);
    // Kahraman sahnenin başından yerinde durur; bitince kahramanların görünmediği sahneye (burada bölümün sonuna) kadar bekler.
    const cue = script.performances![0];
    expect(cue.early).toBeGreaterThan(0.5);
    expect(cue.at + SKILLS["takimyildiz-atisi"].length + cue.stay!).toBeCloseTo(episodeDuration(d));
    const gone: EpisodeDoc = { ...d, scenes: [d.scenes[0], { ...d.scenes[1], effect: { kind: "yok" }, people: "yok" }, d.scenes[2]] };
    const held = compileEpisode(gone, env).performances![0];
    expect(held.at + SKILLS["takimyildiz-atisi"].length + held.stay!).toBeCloseTo(Math.max(held.at + SKILLS["takimyildiz-atisi"].length, d.scenes[0].duration));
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

describe("sinema kamerası", () => {
  const cinema = (camera: "goz" | "havadan" | "harita", motion: "inis" | "kayma" | "ucus" | "sabit", zoom = 16): EpisodeDoc => {
    const doc = defaultEpisode(1);
    doc.scenes = [{ ...newScene("Harita"), motion: "sabit" }, { ...newScene("Sinema"), camera, motion, zoom, place: "oba" }];
    return doc;
  };

  it("yakınlık uzaklığa çevrilir: en yakın baş ve omuz, en uzak bütün ada; arada sürekli", () => {
    expect(cinemaDistance(22)).toBeCloseTo(5);
    expect(cinemaDistance(1)).toBeCloseTo(600);
    expect(cinemaDistance(18)).toBeGreaterThan(10);
    expect(cinemaDistance(18)).toBeLessThan(15);
    for (let z = 1; z < 22; z++) expect(cinemaDistance(z)).toBeGreaterThan(cinemaDistance(z + 1));
  });

  it("merceğin yüksekliği: göz hizası karakterin baş hizasına yakın, alçak açı yerden, havadan ufku görür", () => {
    const eye = lensFor("goz", 12);
    expect(eye.rise + eye.look).toBeGreaterThan(5.5);
    expect(eye.rise + eye.look).toBeLessThan(9);
    expect(lensFor("alcak", 20).rise + lensFor("alcak", 20).look).toBeCloseTo(1.4);
    const sky = lensFor("havadan", 400);
    expect(Math.asin(sky.rise / sky.distance)).toBeLessThan((45 / 2) * (Math.PI / 180));
  });

  it("sinema sahnesinin iki ucu da mercekli; harita sahnesi merceksiz", () => {
    const script = compileEpisode(cinema("goz", "sabit"), env);
    expect(script.shots[0].from.lens).toBeUndefined();
    expect(script.shots[1].from.lens?.fov).toBe(40);
    expect(script.shots[1].to.lens?.distance).toBeCloseTo(cinemaDistance(16) * 0.95);
    expect(cameraAt(script.shots, script.shots[0].duration + 1).pose.lens).toBeDefined();
    expect(cameraAt(script.shots, 1).pose.lens).toBeUndefined();
  });

  it("iniş havadan başlar ve göz hizasına iner; uçuş harita çekiminden gelince havadan alçalır", () => {
    const fall = compileEpisode(cinema("goz", "inis"), env).shots[1];
    expect(fall.from.lens!.rise).toBeGreaterThan(fall.to.lens!.rise * 10);
    const fly = compileEpisode(cinema("goz", "ucus"), env).shots[1];
    expect(fly.from.lens!.distance).toBeGreaterThan(300);
    expect(fly.to.lens!.distance).toBeCloseTo(cinemaDistance(16));
  });

  it("yana kayma bakılan noktayı bir yandan öbür yana kaydırır (iki uçta eşit)", () => {
    const shot = compileEpisode(cinema("goz", "kayma"), env).shots[1];
    expect(shot.from.lens!.side).toBeCloseTo(-shot.to.lens!.side!);
    expect(Math.abs(shot.from.lens!.side!)).toBeGreaterThan(5);
    const map = compileEpisode(cinema("harita", "kayma", 8), env).shots[1];
    expect(Math.hypot(map.to.x - map.from.x, map.to.z - map.from.z)).toBeCloseTo(40);
  });

  it("eski bölüm dosyalarında kamera yoksa harita kamerası kullanılır; bilinmeyen kamera düzeltilir", () => {
    const raw = JSON.parse(JSON.stringify(defaultEpisode(2)));
    delete raw.scenes[0].camera;
    raw.scenes[1].camera = "drone";
    raw.scenes[2].camera = "alcak";
    const doc = normalizeEpisode(raw)!;
    expect(doc.scenes.map((s) => s.camera).slice(0, 3)).toEqual(["harita", "harita", "alcak"]);
  });
});

describe("dur adını bul, kapanış çağrısı ve üst çubuk", () => {
  const followers = [
    { name: "kara.sahin", cls: "okyeli" as const },
    { name: "Demir", cls: "kalkaneri" as const },
    { name: "Ayça", cls: "ocakcan" as const },
  ];

  it("liste haritadaki takipçileri sırasıyla taşır; {sayi} takipçi sayısıyla dolar", () => {
    const doc = defaultEpisode(1);
    doc.scenes[0].overlays = [newOverlay("liste", 0), newOverlay("cagri", 1)];
    const script = compileEpisode(doc, { ...env, followers });
    const list = script.overlays!.find((o) => o.content.kind === "liste")!.content;
    expect(list).toMatchObject({ kind: "liste", title: "DUR! ADINI BUL", sub: "3 yoldaş obada" });
    expect(list.kind === "liste" && list.names.map((n) => n.name)).toEqual(["kara.sahin", "Demir", "Ayça"]);
    const call = script.overlays!.find((o) => o.content.kind === "cagri")!.content;
    expect(call.kind === "cagri" && call.lines[0]).toEqual({ verb: "TAKİP ET", result: "yarın Kut Kapısı'ndan sen doğ" });
  });

  it("çağrı satırı oka, -> işaretine ya da dikey çizgiye göre ayrılır; oksuz satır yalnızca eylemdir", () => {
    expect(splitCallLine("BEĞEN -> ateşe bir odun")).toEqual({ verb: "BEĞEN", result: "ateşe bir odun" });
    expect(splitCallLine("PAYLAŞ | bir arkadaşını getir")).toEqual({ verb: "PAYLAŞ", result: "bir arkadaşını getir" });
    expect(splitCallLine("TAKİP ET")).toEqual({ verb: "TAKİP ET", result: "" });
  });

  it("üst çubuk bir sonraki eşiği gösterir; elle verilen sayı haritadakinin yerine geçer", () => {
    const base = { goal: null, showAt: 0, mystery: false };
    expect(compileBar({ ...base, show: true, value: null, gained: 2, growAt: 3 }, 3)).toEqual({ from: 1, value: 3, goal: 5, reward: "Gözcü kulesi", growAt: 3 });
    expect(compileBar({ ...base, show: true, value: 12, gained: 0, growAt: 0 }, 3)?.goal).toBe(15);
    expect(compileBar({ ...base, show: true, value: 80, gained: 0, growAt: 0 }, 3)?.goal).toBeNull();
    expect(compileBar({ ...base, show: false, value: null, gained: 0, growAt: 3 }, 3)).toBeNull();
  });

  it("büyük hedefli çubuk: hedefe kadarki büyüme aşamaları işaret olur; açılış kancasında çubuk gizli kalabilir", () => {
    const bar = compileBar({ show: true, value: null, gained: 1, growAt: 20, goal: 100, showAt: 3, mystery: false }, 1)!;
    expect(bar).toMatchObject({ from: 0, value: 1, goal: 100, reward: "", growAt: 20, showAt: 3 });
    expect(bar.milestones?.map((m) => m.value)).toEqual([5, 10, 15, 25, 35, 50]);
    expect(bar.milestones?.[0].name).toBe("Gözcü kulesi");
    // Hedef küçükse ondan büyük aşamalar işaret olmaz.
    expect(compileBar({ show: true, value: 3, gained: 0, growAt: 0, goal: 20, showAt: 0, mystery: false }, 1)!.milestones?.map((m) => m.value)).toEqual([5, 10, 15]);
  });

  it("gizemli çubuk: yoldaş sayısı senaryoya hiç girmez, yol ve hedef görünür", () => {
    const bar = compileBar({ show: true, value: null, gained: 7, growAt: 20, goal: 100, showAt: 3, mystery: true }, 7)!;
    expect(bar).toMatchObject({ from: 0, value: 0, goal: 100, mystery: true, showAt: 3 });
    expect(bar.milestones?.map((m) => m.value)).toEqual([5, 10, 15, 25, 35, 50]);
    expect(barAt(bar, 30).flash).toBe(0);
    // Hedef boşsa gizemli çubuk 100'e giden yol olur; elle verilen sayı da gizli kalır.
    expect(compileBar({ show: true, value: 42, gained: 0, growAt: 0, goal: null, showAt: 0, mystery: true }, 7)).toMatchObject({ value: 0, goal: 100 });
    // Eski kayıtlarda alan yok: gizemli değil.
    expect(normalizeEpisode({ ...defaultEpisode(1), bar: { show: true, value: null, gained: 0, growAt: 3, goal: 100, showAt: 0 } })?.bar.mystery).toBe(false);
  });

  it("çubuk dolma anından sonra BAR_GROW saniyede dolar, sonra kısa bir parıltı", () => {
    const bar = { from: 2, value: 6, goal: 10, reward: "x", growAt: 3 };
    expect(barAt(bar, 0)).toEqual({ value: 2, exact: 2, flash: 0 });
    expect(barAt(bar, 3 + BAR_GROW / 4).value).toBeGreaterThan(2);
    expect(barAt(bar, 3 + BAR_GROW / 4).value).toBeLessThan(6);
    expect(barAt(bar, 3 + BAR_GROW)).toEqual({ value: 6, exact: 6, flash: 1 });
    expect(barAt(bar, 3 + BAR_GROW / 2).exact % 1).not.toBe(0);
    expect(barAt(bar, 3 + BAR_GROW + 5).flash).toBe(0);
    expect(barAt({ ...bar, from: 6 }, 99).flash).toBe(0);
  });

  it("eski bölüm dosyasında çubuk yoksa kapalı gelir; yeni kartlar dosyaya yazılıp geri okunur", () => {
    const raw = JSON.parse(JSON.stringify(defaultEpisode(3)));
    delete raw.bar;
    expect(normalizeEpisode(raw)!.bar.show).toBe(false);
    const doc = defaultEpisode(3);
    doc.scenes[1].overlays = [newOverlay("liste", 0.5), newOverlay("cagri", 1)];
    const back = normalizeEpisode(JSON.parse(JSON.stringify(doc)))!;
    expect(back.bar).toEqual(doc.bar);
    expect(back.scenes[1].overlays.map((o) => o.kind)).toEqual(["liste", "cagri"]);
  });
});

describe("portal geçişi, sahnedeki kişiler ve sınıf kartı", () => {
  it("portal kesmeden önce −1 → 0, sonra 0 → 1; geçiş yoksa null", () => {
    const cuts = [10];
    expect(portalAt(cuts, 10 - PORTAL_OUT - 0.01)).toBeNull();
    expect(portalAt(cuts, 10 - PORTAL_OUT)).toBeCloseTo(-1);
    expect(portalAt(cuts, 10 - PORTAL_OUT / 2)).toBeCloseTo(-0.5);
    expect(portalAt(cuts, 10)).toBe(0);
    expect(portalAt(cuts, 10 + PORTAL_IN / 2)).toBeCloseTo(0.5);
    expect(portalAt(cuts, 10 + PORTAL_IN)).toBeNull();
    expect(portalAt([], 10)).toBeNull();
  });

  it("kişi penceresi yoksa herkes görünür", () => {
    const list = [{ at: 2, duration: 3, mode: "yok" as const }];
    expect(peopleAt(list, 1.9)).toBe("hepsi");
    expect(peopleAt(list, 2)).toBe("yok");
    expect(peopleAt(list, 5)).toBe("hepsi");
  });

  it("portallı sahnelerin başı geçiş olur (ilk sahne hariç); kimse/kahramanlar pencereleri sahne boyunca", () => {
    const doc = defaultEpisode(1);
    const scenes = doc.scenes.slice(0, 3).map((s, i) => ({ ...s, transition: "portal" as const, people: i === 1 ? ("yok" as const) : ("kahramanlar" as const) }));
    const script = compileEpisode({ ...doc, scenes }, env);
    const starts = sceneStarts({ ...doc, scenes });
    expect(script.portals).toEqual([starts[1], starts[2]]);
    expect(script.people?.map((p) => [p.at, p.mode])).toEqual([
      [0, "kahramanlar"],
      [starts[1], "yok"],
      [starts[2], "kahramanlar"],
    ]);
    expect(compileEpisode(defaultEpisode(1), env).portals ?? []).toEqual([]);
  });

  it("sınıf kartı platform yazmaz (sınıfı kura seçer): sınıfın Türkçe adını ve işini yazar; bilinmeyen sınıf savaşçıya döner", () => {
    const doc = defaultEpisode(1);
    doc.scenes[0].overlays = [{ ...newOverlay("sinif", 0.5), cls: "okyeli" } as never];
    const card = compileEpisode(doc, env).overlays!.find((o) => o.content.kind === "sinif")!.content;
    expect(card).toEqual({ kind: "sinif", cls: "okyeli", badge: "Üç sınıftan biri", title: "Okçu", name: "Okyeli", line: "Uzaktan vurur, yolu açar" });
    const raw = JSON.parse(JSON.stringify(doc));
    raw.scenes[0].overlays[0].cls = "buyucu";
    expect(normalizeEpisode(raw)!.scenes[0].overlays[0]).toMatchObject({ kind: "sinif", cls: "kalkaneri" });
  });

  it("geçiş ve kişi seçimi dosyaya yazılıp geri okunur; bilinmeyen değer varsayılana döner", () => {
    const doc = defaultEpisode(1);
    doc.scenes[1] = { ...doc.scenes[1], transition: "portal", people: "yok" };
    doc.bar = { ...doc.bar, goal: 100, showAt: 3 };
    const back = normalizeEpisode(JSON.parse(JSON.stringify(doc)))!;
    expect(back.scenes[1]).toMatchObject({ transition: "portal", people: "yok" });
    expect(back.bar).toMatchObject({ goal: 100, showAt: 3 });
    const raw = JSON.parse(JSON.stringify(doc));
    raw.scenes[1].transition = "solma";
    raw.scenes[1].people = "kimi";
    expect(normalizeEpisode(raw)!.scenes[1]).toMatchObject({ transition: "kesme", people: "hepsi" });
  });

  it("kapıya dalış: yüksekten başlar, kapının kalbine göz hizasında yaklaşır; kamera hiçbir an hedefin tepesine çıkmaz", () => {
    const heartEnv: CompileEnv = { ...env, resolve: (place) => (place === "kapi" ? { x: 1600, y: 1105, heart: 26 } : env.resolve(place)) };
    const doc = defaultEpisode(1);
    doc.scenes = [{ ...doc.scenes[0], place: "kapi", camera: "goz", motion: "dalis", zoom: 11, duration: 3 }];
    const script = compileEpisode(doc, heartEnv);
    const shot = script.shots[0];
    expect(shot.ease).toBe("in");
    expect(shot.from.lens).toMatchObject({ look: 26, pitched: true });
    expect(shot.to.lens).toMatchObject({ look: 26, pitched: true });
    expect(shot.from.lens!.rise / shot.from.lens!.distance).toBeGreaterThan(0.5);
    expect(shot.to.lens!.distance).toBeLessThan(shot.from.lens!.distance / 5);
    // Yükseklik uzaklıkla orantılı ara değerlenir: eğim düzgünce azalır, yükseklik uzaklığı hiç geçmez.
    let slope = Infinity;
    for (let t = 0; t <= 3; t += 0.25) {
      const lens = cameraAt(script.shots, t).pose.lens!;
      expect(lens.rise).toBeLessThan(lens.distance);
      expect(lens.rise / lens.distance).toBeLessThanOrEqual(slope + 1e-9);
      slope = lens.rise / lens.distance;
    }
    // Yerin kalbi bilinmiyorsa merceğin baktığı yüksekliğe dalar.
    expect(compileEpisode(doc, env).shots[0].to.lens!.look).toBeGreaterThan(0);
  });
});
