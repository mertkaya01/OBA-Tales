import { describe, expect, it } from "vitest";
import { VILLAGES } from "../../src/content/sites";
import { getTerrain } from "../../src/game/terrainCache";
import { createVisibility } from "../../src/game/visibility";
import { toClassInfo } from "../../src/content/classes";
import { defaultTitle, drawClass } from "../../src/lib/rules";
import { starter } from "../../src/test/starter";
import type { ClassId, RosterFile } from "../../src/types";
import { addFollower, deleteFollower, fixPlatformBadges, homeOptions, listFollowers, patchFollower, planRebalance, pointProblem, rebalance, type EditContext } from "./followerEdit";

const SEED = 20261124;
const konuk = VILLAGES.find((v) => v.id === "konuk_obasi")!;
const ctx: EditContext = {
  terrain: getTerrain(SEED),
  seed: SEED,
  visibility: createVisibility(["kutada"], []),
  arrivalPoint: () => ({ x: 1600, y: 1160 }),
  now: new Date("2026-11-27T10:00:00Z"),
};

function roster(): RosterFile {
  const at = { x: 1600, y: 1160 };
  return {
    version: 1,
    season: 1,
    generatedAt: "2026-11-27T09:00:00.000Z",
    characters: [
      starter({ handle: "kartal.oglu", displayName: "Kartal", platform: "instagram", region: "kutada", coordinates: at }),
      starter({ handle: "ayaz_okcu", displayName: "Ayaz", platform: "tiktok", linkedPlatforms: ["instagram"], region: "kutada", coordinates: at }),
      starter({ handle: "bilge.ozan", platform: "youtube", region: "kutada", coordinates: at }),
    ],
  };
}

describe("yönetim panelinde takipçi düzenleme", () => {
  it("listeler, arar, süzer ve sayfalar", () => {
    const r = roster();
    expect(listFollowers(r).total).toBe(3);
    expect(listFollowers(r, { ara: "AYAZ" }).items.map((c) => c.handle)).toEqual(["ayaz_okcu"]);
    expect(listFollowers(r, { platform: "instagram" }).total).toBe(2); // bağlı platform da sayılır
    expect(listFollowers(r, { boyut: 5, sayfa: 9 }).page).toBe(1);
  });

  it("ad, unvan, nadirlik, puan ve rozet değişir; otomatik unvan nadirliği izler, elle yazılan korunur", () => {
    const r = roster();
    let { roster: next, character } = patchFollower(r, "kartal_oglu", { displayName: "Kartal Oğlu", rarity: "destansi", points: 120 }, ctx);
    expect(character.displayName).toBe("Kartal Oğlu");
    expect(character.title).toBe(defaultTitle("destansi", "kalkaneri"));
    expect(character.points).toBe(120);
    expect(character.updatedAt).toBe(ctx.now!.toISOString());
    ({ roster: next, character } = patchFollower(next, "kartal_oglu", { title: "Kutada'nın Kalkanı", badges: ["ilk_adim"] }, ctx));
    expect(character.title).toBe("Kutada'nın Kalkanı");
    expect(character.badges).toEqual(["ilk_adim"]);
    ({ character } = patchFollower(next, "kartal_oglu", { rarity: "efsanevi" }, ctx));
    expect(character.title).toBe("Kutada'nın Kalkanı");
    ({ character } = patchFollower(next, "kartal_oglu", { title: "" }, ctx));
    expect(character.title).toBe(defaultTitle("destansi", "kalkaneri"));
  });

  it("ana platform sınıfı değiştirmez; platform sayısı değişince çok platform rozeti güncellenir", () => {
    const { character } = patchFollower(roster(), "kartal_oglu", { platform: "youtube", linkedPlatforms: ["instagram", "tiktok"] }, ctx);
    expect(character.class.id).toBe("kalkaneri");
    expect(character.linkedPlatforms).toEqual(["youtube", "instagram", "tiktok"]);
    expect(character.badges).toContain("oba_onculugu");
    expect(character.badges).not.toContain("cift_iz");
  });

  it("sınıf panelden elle değişir; otomatik unvan yeni sınıfı izler", () => {
    const { character } = patchFollower(roster(), "kartal_oglu", { class: "okyeli" }, ctx);
    expect(character.class).toEqual(toClassInfo("okyeli"));
    expect(character.title).toBe(defaultTitle(character.rarity, "okyeli"));
    expect(() => patchFollower(roster(), "kartal_oglu", { class: "buyucu" as never }, ctx)).toThrow(/sınıf/);
  });

  it("geçersiz değişiklikleri reddeder", () => {
    const r = roster();
    expect(() => patchFollower(r, "kartal_oglu", { rarity: "ulu" }, ctx)).toThrow(/Efsanevi/);
    expect(() => patchFollower(r, "kartal_oglu", { displayName: "  " }, ctx)).toThrow(/boş/);
    expect(() => patchFollower(r, "kartal_oglu", { points: -3 }, ctx)).toThrow(/Puan/);
    expect(() => patchFollower(r, "yok_boyle", { points: 3 }, ctx)).toThrow(/listede yok/);
  });

  it("yer: obada boş bir yer, Kut Kapısı ya da haritadan seçilen kuru ve açık bir nokta", () => {
    const r = roster();
    const inVillage = patchFollower(r, "bilge_ozan", { home: { kind: "oba", village: "konuk_obasi" } }, ctx).character;
    expect(Math.hypot(inVillage.coordinates.x - konuk.center.x, inVillage.coordinates.y - konuk.center.y)).toBeLessThan(konuk.radius * 1.15);
    expect(pointProblem(inVillage.coordinates, ctx)).toBeNull();
    expect(inVillage.region).toBe("kutada");
    expect(patchFollower(r, "bilge_ozan", { home: { kind: "kapi" } }, ctx).character.coordinates).toEqual({ x: 1600, y: 1160 });
    expect(() => patchFollower(r, "bilge_ozan", { home: { kind: "nokta", x: 30, y: 30 } }, ctx)).toThrow(/denizde/);
    expect(() => patchFollower(r, "bilge_ozan", { home: { kind: "nokta", x: konuk.center.x, y: konuk.center.y } }, ctx)).toThrow(/çadır|yapı/);
    // Karartılı bir obaya taşınamaz.
    const hidden = VILLAGES.find((v) => v.id && v.region !== "kutada")!;
    expect(() => patchFollower(r, "bilge_ozan", { home: { kind: "oba", village: hidden.id! } }, ctx)).toThrow(/açılmadı/);
    expect(homeOptions(ctx.visibility).map((h) => h.id)).toEqual(["kapi", "konuk_obasi"]);
  });

  it("elle ekler (aynı kullanıcı adını iki kez eklemez) ve siler", () => {
    const { roster: added, character } = addFollower(roster(), { handle: "@yeni.yoldas", displayName: "Yeni", platform: "tiktok" }, ctx);
    expect(character.handle).toBe("yeni.yoldas");
    // Sınıf platformdan değil kuradan: dengedeki obada üçünden biri (adın tohumuyla).
    expect(character.class.id).toBe(drawClass("yeni.yoldas", roster().characters));
    expect(added.characters).toHaveLength(4);
    expect(() => addFollower(added, { handle: "YENI.YOLDAS", platform: "instagram" }, ctx)).toThrow(/zaten/);
    expect(() => addFollower(added, { handle: "boşluk var", platform: "instagram" }, ctx)).toThrow(/geçerli/);
    expect(deleteFollower(added, character.id).characters).toHaveLength(3);
  });

  it("elle eklenen, obada en az kişinin olduğu sınıfa düşer", () => {
    const allShields = { ...roster(), characters: roster().characters.map((c) => ({ ...c, class: toClassInfo("kalkaneri") })) };
    const first = addFollower(allShields, { handle: "ilk.gelen", platform: "instagram" }, ctx);
    expect(first.character.class.id).not.toBe("kalkaneri");
    const second = addFollower(first.roster, { handle: "ikinci.gelen", platform: "instagram" }, ctx);
    expect(new Set([first.character.class.id, second.character.class.id])).toEqual(new Set(["okyeli", "ocakcan"]));
  });

  it("elle eklenen, payı 0 olan sınıfa düşmez", () => {
    const closed = { ...ctx, classDraw: { weights: { kalkaneri: 1, okyeli: 0, ocakcan: 0 } } };
    expect(addFollower(roster(), { handle: "tek.sinif", platform: "tiktok" }, closed).character.class.id).toBe("kalkaneri");
  });

  it("çok platform rozeti elle verilmez: platform sayısından kurulur, Kurucu Oba takipçiye geçmez", () => {
    // Paneldeki eski hata: rozet listesi ve platformlar birlikte değişince eski Çift İz kalıyordu.
    const three = patchFollower(roster(), "ayaz_okcu", { linkedPlatforms: ["instagram", "youtube"], badges: ["cift_iz", "oba_onculugu", "ozan_dostu", "kurucu_oba"] }, ctx).character;
    expect(three.badges).toEqual(["oba_onculugu", "ozan_dostu"]);
    const one = patchFollower(roster(), "kartal_oglu", { badges: ["cift_iz", "ilk_adim"] }, ctx).character;
    expect(one.badges).toEqual(["ilk_adim"]);
  });

  it("eski kayıtlardaki uyuşmayan rozetleri topluca düzeltir, doğru olanlara dokunmaz", () => {
    const r = roster();
    r.characters[0] = { ...r.characters[0], badges: ["cift_iz", "gunozu_bekcisi"] };
    r.characters[1] = { ...r.characters[1], linkedPlatforms: ["tiktok", "instagram", "youtube"], badges: ["cift_iz", "oba_onculugu"] };
    const { roster: fixed, fixed: handles } = fixPlatformBadges(r, ctx.now);
    expect(handles).toEqual(["kartal.oglu", "ayaz_okcu"]);
    expect(fixed.characters.map((c) => c.badges)).toEqual([["gunozu_bekcisi"], ["oba_onculugu"], []]);
    expect(fixPlatformBadges(fixed).fixed).toEqual([]);
  });

  it("dengele: oba paylara uygunsa kimse yer değiştirmez", () => {
    expect(planRebalance(roster().characters)).toEqual([]);
  });

  it("dengele: en az kişi yer değiştirir; fazlası olan sınıftan en son katılanlar geçer, eskiler kalır", () => {
    const at = { x: 1600, y: 1160 };
    const shield = (handle: string) => starter({ handle, platform: "instagram", region: "kutada", coordinates: at, classId: "kalkaneri" });
    const r: RosterFile = { ...roster(), characters: ["bir", "iki", "uc", "dort", "bes"].map((h) => shield(`kalkan.${h}`)) };
    r.characters.push(starter({ handle: "yay.bir", platform: "tiktok", region: "kutada", coordinates: at, classId: "okyeli" }));
    // 5 Kalkaneri, 1 Okyeli: hedef 2 / 2 / 2 → 3 kişi geçer, ilk iki Kalkaneri yerinde kalır.
    const moves = planRebalance(r.characters);
    expect(moves.map((m) => m.handle)).toEqual(["kalkan.uc", "kalkan.dort", "kalkan.bes"]);
    expect(moves.every((m) => m.from === "kalkaneri")).toBe(true);
    const after = (cls: ClassId) => r.characters.filter((c) => (moves.find((m) => m.id === c.id)?.to ?? c.class.id) === cls).length;
    expect([after("kalkaneri"), after("okyeli"), after("ocakcan")]).toEqual([2, 2, 2]);
  });

  it("dengele paylara göre yapılır; otomatik unvan yeni sınıfı izler, elle yazılan korunur; özel yoldaş yerinde kalır", () => {
    const at = { x: 1600, y: 1160 };
    const r: RosterFile = {
      ...roster(),
      characters: [
        starter({ handle: "utkumataraci", platform: "instagram", region: "kutada", coordinates: at, classId: "okyeli" }),
        starter({ handle: "yay.iki", platform: "tiktok", region: "kutada", coordinates: at, classId: "okyeli" }),
        { ...starter({ handle: "yay.uc", platform: "tiktok", region: "kutada", coordinates: at, classId: "okyeli" }), title: "Rüzgârın Gözü" },
      ],
    };
    // Okyeli kapandı: özel yoldaş (kendi modeli var) yerinde kalır, ötekiler Kalkaneri ve Ocakcan'a dağılır.
    const settings = { weights: { kalkaneri: 1, okyeli: 0, ocakcan: 1 } };
    const { roster: next, moves } = rebalance(r, settings, ctx.now);
    expect(moves.map((m) => m.handle)).toEqual(["yay.iki", "yay.uc"]);
    const [utku, iki, uc] = next.characters;
    expect(utku.class.id).toBe("okyeli");
    expect(new Set([iki.class.id, uc.class.id])).toEqual(new Set(["kalkaneri", "ocakcan"]));
    expect(iki.title).toBe(defaultTitle(iki.rarity, iki.class.id));
    expect(uc.title).toBe("Rüzgârın Gözü");
    expect(rebalance(next, settings).moves).toEqual([]);
  });

  it("hikâyenin kahramanlarını takipçi olarak eklemez; kadroyla aynı adlı gerçek takipçi ayrı kimlik alır", () => {
    expect(() => addFollower(roster(), { handle: "mhellingtr", platform: "youtube" }, ctx)).toThrow(/kahraman/);
    expect(() => addFollower(roster(), { handle: "@Ege.Tunce", platform: "instagram" }, ctx)).toThrow(/kahraman/);
    const { roster: once, character } = addFollower(roster(), { handle: "kursat", platform: "instagram" }, ctx);
    expect(character.id).toBe("kursat_yoldas");
    expect(character.handle).toBe("kursat");
    // Aynı kimliğe düşen ikinci biri (ör. "Kursat_Yoldas") sayı ekli kimlik alır.
    expect(addFollower(once, { handle: "kursat__yoldas", platform: "tiktok" }, ctx).character.id).toBe("kursat_yoldas_2");
  });
});
