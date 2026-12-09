import { describe, expect, it } from "vitest";
import { CAST } from "../content/cast";
import { classDrawRule, DEFAULT_CLASS_DRAW, toClassInfo } from "../content/classes";
import { characterSchema, classDrawSchema } from "../schemas/data";
import {
  classCounts,
  classDrawer,
  classTargets,
  cleanHandle,
  compareRarityDesc,
  createStarterCharacter,
  defaultTitle,
  deriveBadges,
  drawCandidates,
  drawClass,
  multiPlatformBadge,
  openClasses,
  raiseRarity,
  rarityAt,
  rarityRank,
  startingRarity,
  uniquePlatforms,
} from "./rules";
import { CLASS_IDS, PLATFORMS, type Character, type ClassDrawSettings, type Platform } from "../types";

describe("sınıf kurası", () => {
  const now = new Date("2026-11-24T15:00:00Z");
  const join = (count: number, platform: Platform, before: Character[] = [], settings?: ClassDrawSettings) => {
    const all = [...before];
    for (let i = 0; i < count; i++) {
      const handle = `${platform}_yoldas_${i}`;
      all.push(createStarterCharacter({ handle, platform, region: "kutada", coordinates: { x: 1600, y: 1150 }, classId: drawClass(handle, all, settings), now }));
    }
    return all;
  };
  const shares = (kalkaneri: number, okyeli: number, ocakcan: number): ClassDrawSettings => ({ weights: { kalkaneri, okyeli, ocakcan } });

  it("bir platformdan on kişi gelse de sınıflar dengede kalır (fark en çok bir)", () => {
    for (const platform of PLATFORMS) {
      const counts = classCounts(join(10, platform));
      expect(Object.values(counts).sort()).toEqual([3, 3, 4]);
    }
  });

  it("platformdan bağımsızdır: üç platform da her sınıfa düşebilir", () => {
    for (const platform of PLATFORMS) {
      const classes = new Set(join(3, platform).map((c) => c.class.id));
      expect(classes).toEqual(new Set(CLASS_IDS));
    }
  });

  it("dengesiz obada önce eksik sınıfı doldurur", () => {
    const crowded = join(5, "instagram").map((c) => ({ ...c, class: toClassInfo("kalkaneri") }));
    expect(drawClass("yeni_gelen", crowded)).not.toBe("kalkaneri");
    const lone = [...crowded, ...join(4, "tiktok").map((c) => ({ ...c, class: toClassInfo("okyeli") }))];
    expect(drawClass("yeni_gelen", lone)).toBe("ocakcan");
  });

  it("aynı ad aynı obada hep aynı sınıfı alır; büyük-küçük harf ve @ fark etmez", () => {
    const oba = join(4, "youtube");
    expect(drawClass("@Kara.Sahin", oba)).toBe(drawClass("kara.sahin", oba));
    expect(drawClass("kara.sahin", oba)).toBe(drawClass("kara.sahin", [...oba]));
  });

  it("yalnızca takipçiler sayılır (kahramanlar ve kadro kurayı etkilemez)", () => {
    expect(classCounts(CAST)).toEqual({ kalkaneri: 0, okyeli: 0, ocakcan: 0 });
    expect(drawClass("biri", CAST)).toBe(drawClass("biri", []));
  });

  it("paylar: 2 : 1 : 1 iken her iki Kalkaneri'ye bir Okyeli, bir Ocakcan düşer", () => {
    expect(classCounts(join(8, "tiktok", [], shares(2, 1, 1)))).toEqual({ kalkaneri: 4, okyeli: 2, ocakcan: 2 });
    expect(classCounts(join(12, "youtube", [], shares(1, 3, 2)))).toEqual({ kalkaneri: 2, okyeli: 6, ocakcan: 4 });
  });

  it("payı 0 olan sınıfa kimse düşmez; hepsi 0 yazılmışsa kura yine üç sınıfa açılır", () => {
    const counts = classCounts(join(9, "instagram", [], shares(1, 0, 1)));
    expect(counts.okyeli).toBe(0);
    expect(counts.kalkaneri + counts.ocakcan).toBe(9);
    expect(openClasses(shares(0, 0, 0))).toEqual([...CLASS_IDS]);
    expect(drawCandidates({ kalkaneri: 0, okyeli: 0, ocakcan: 0 }, shares(0, 0, 0))).toEqual([...CLASS_IDS]);
  });

  it("eşit paylar varsayılanla aynıdır (1 : 1 : 1 ile 3 : 3 : 3 aynı kurayı çeker)", () => {
    const a = join(7, "tiktok", [], shares(3, 3, 3)).map((c) => c.class.id);
    const b = join(7, "tiktok").map((c) => c.class.id);
    expect(a).toEqual(b);
  });

  it("hızlı çekici, her kişi için baştan sayan drawClass'la aynı sonucu verir", () => {
    const settings = shares(2, 1, 3);
    const slow = join(40, "instagram", [], settings).map((c) => c.class.id);
    const drawer = classDrawer([], settings);
    const fast = Array.from({ length: 40 }, (_, i) => drawer.draw(`instagram_yoldas_${i}`));
    expect(fast).toEqual(slow);
    expect(drawer.counts).toEqual(classCounts(join(40, "instagram", [], settings)));
  });

  it("hedef sayılar paylara göre; eşitlikte bugün kalabalık olan sınıf öne alınır", () => {
    expect(classTargets(8, shares(2, 1, 1))).toEqual({ kalkaneri: 4, okyeli: 2, ocakcan: 2 });
    expect(classTargets(8, DEFAULT_CLASS_DRAW, { kalkaneri: 5, okyeli: 2, ocakcan: 1 })).toEqual({ kalkaneri: 3, okyeli: 3, ocakcan: 2 });
    expect(classTargets(8, DEFAULT_CLASS_DRAW, { kalkaneri: 1, okyeli: 2, ocakcan: 5 })).toEqual({ kalkaneri: 2, okyeli: 3, ocakcan: 3 });
  });

  it("panel ayarı: 0–5 tam sayı, en az bir sınıf açık; yazılmamışsa eşit paylar", () => {
    expect(classDrawSchema.parse(undefined)).toEqual({ weights: { kalkaneri: 1, okyeli: 1, ocakcan: 1 } });
    expect(classDrawSchema.safeParse(shares(2, 0, 5)).success).toBe(true);
    expect(classDrawSchema.safeParse(shares(0, 0, 0)).success).toBe(false);
    expect(classDrawSchema.safeParse(shares(6, 1, 1)).success).toBe(false);
    expect(classDrawSchema.safeParse(shares(1.5, 1, 1)).success).toBe(false);
  });

  it("Katıl sayfası kuralı paylara göre anlatır", () => {
    expect(classDrawRule()).toBe("en az kişinin olduğu sınıflardan birine düşersin");
    expect(classDrawRule(shares(2, 1, 1))).toBe("paylarına göre en geride kalan sınıfa düşersin (2 Kalkaneri : 1 Okyeli : 1 Ocakcan)");
    expect(classDrawRule(shares(1, 0, 1))).toBe("Kalkaneri ve Ocakcan arasından en az kişinin olduğuna düşersin; Okyeli şimdilik kapalı");
    expect(classDrawRule(shares(0, 2, 0))).toBe("Okyeli olursun; Kalkaneri ve Ocakcan şimdilik kapalı");
  });
});

describe("nadirlik kademeleri", () => {
  it("sırayı korur ve sınırlarda durur", () => {
    expect(rarityRank("siradan")).toBe(0);
    expect(rarityRank("efsanevi")).toBe(3);
    expect(rarityAt(-4)).toBe("siradan");
    expect(rarityAt(9)).toBe("goksel");
    expect(raiseRarity("nadir")).toBe("destansi");
    expect(raiseRarity("destansi", 5)).toBe("efsanevi");
    expect(raiseRarity("nadir", -3)).toBe("siradan");
    // Ulu ve Göksel yükseltmeyle kazanılmaz; özel kahramanınki olduğu gibi kalır.
    expect(raiseRarity("efsanevi", 2)).toBe("efsanevi");
    expect(raiseRarity("ulu")).toBe("ulu");
    expect(raiseRarity("goksel", -1)).toBe("goksel");
  });

  it("yüksek nadirliği öne sıralar", () => {
    const sorted = (["nadir", "efsanevi", "siradan", "destansi"] as const).slice().sort(compareRarityDesc);
    expect(sorted).toEqual(["efsanevi", "destansi", "nadir", "siradan"]);
  });
});

describe("çoklu abonelik", () => {
  it("2 ve 3 platform bir kademe yükseltir", () => {
    expect(startingRarity(1)).toBe("siradan");
    expect(startingRarity(2)).toBe("nadir");
    expect(startingRarity(3)).toBe("nadir");
  });

  it("platform sayısına göre rozet verir", () => {
    expect(multiPlatformBadge(1)).toBeNull();
    expect(multiPlatformBadge(2)).toBe("cift_iz");
    expect(multiPlatformBadge(3)).toBe("oba_onculugu");
  });

  it("ana platformu başa alır, tekrarları atar", () => {
    expect(uniquePlatforms("tiktok", ["youtube", "tiktok", "youtube"])).toEqual(["tiktok", "youtube"]);
    expect(uniquePlatforms("youtube", ["tiktok", "instagram"])).toEqual(["youtube", "instagram", "tiktok"]);
    expect(uniquePlatforms("instagram")).toEqual(["instagram"]);
  });
});

describe("rozetler", () => {
  it("tek platformlu yeni takipçinin rozeti yoktur", () => {
    expect(deriveBadges({ roleType: "follower", linkedPlatforms: ["tiktok"] })).toEqual([]);
  });

  it("platform, akın ve oy rozetlerini sabit sırayla verir", () => {
    expect(
      deriveBadges({
        roleType: "follower",
        linkedPlatforms: ["instagram", "tiktok", "youtube"],
        joinedEpisodes: [4, 3, 1],
        votesCast: 12,
      }),
    ).toEqual(["oba_onculugu", "ilk_adim", "buzkiran_akini", "ozan_dostu"]);
  });

  it("10 oydan azına Ozan Dostu vermez", () => {
    expect(deriveBadges({ roleType: "follower", linkedPlatforms: ["youtube"], votesCast: 9 })).toEqual([]);
  });

  it("kadro üyelerinin rozetleri kurallarla uyuşur", () => {
    for (const member of CAST) {
      const expected = deriveBadges({ roleType: member.roleType, linkedPlatforms: member.linkedPlatforms });
      expect([...member.badges].sort(), member.id).toEqual([...expected].sort());
    }
  });
});

describe("yeni karakter", () => {
  const now = new Date("2026-11-24T15:00:00Z");

  it("kullanıcı adını sadeleştirir", () => {
    expect(cleanHandle("  @@Buz.Kalkan_42 ")).toBe("Buz.Kalkan_42");
  });

  it("varsayılan unvanı sınıf ve nadirlikten kurar", () => {
    expect(defaultTitle("siradan", "kalkaneri")).toBe("Çırak Kalkaneri");
    expect(defaultTitle("nadir", "okyeli")).toBe("Yoldaş Okyeli");
  });

  it("çift platformlu takipçiyi kurallara göre oluşturur ve şemadan geçer", () => {
    const c = createStarterCharacter({
      handle: "@Buz.Kalkan_42",
      platform: "instagram",
      linkedPlatforms: ["youtube"],
      region: "akinburnu",
      coordinates: { x: 215, y: 560 },
      classId: "kalkaneri",
      now,
    });
    expect(c).toMatchObject({
      id: "buz_kalkan_42",
      handle: "Buz.Kalkan_42",
      displayName: "Buz.Kalkan_42",
      roleType: "follower",
      linkedPlatforms: ["instagram", "youtube"],
      class: { id: "kalkaneri", name: "Kalkaneri", archetype: "savasci" },
      rarity: "nadir",
      title: "Yoldaş Kalkaneri",
      badges: ["cift_iz"],
      updatedAt: "2026-11-24T15:00:00.000Z",
    });
    const parsed = characterSchema.safeParse(c);
    expect(parsed.success, parsed.success ? "" : parsed.error.message).toBe(true);
  });

  it("sınıf verilmezse kura çekilir; platformdan farklı bir sınıf da şemadan geçer", () => {
    const base = { platform: "tiktok" as const, region: "kutada" as const, coordinates: { x: 1600, y: 1150 }, now };
    const drawn = createStarterCharacter({ ...base, handle: "kar_tanesi" });
    expect(drawn.class.id).toBe(drawClass("kar_tanesi"));
    const shield = createStarterCharacter({ ...base, handle: "kar_tanesi", classId: "kalkaneri" });
    expect(shield.title).toBe("Çırak Kalkaneri");
    const parsed = characterSchema.safeParse(shield);
    expect(parsed.success, parsed.success ? "" : parsed.error.message).toBe(true);
  });
});
