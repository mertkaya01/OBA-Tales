/**
 * SINIFLAR — Kalkaneri (Savaşçı), Okyeli (Menzilli), Ocakcan (Destek).
 * Sınıf platformdan gelmez: obaya katılan yoldaş en az kişinin olduğu sınıflardan birine kurayla düşer (lib/rules.ts →
 * drawClass). Böylece bir platformdan on kişi gelse de on okçu olmaz, oba dengede kalır.
 */
import { CLASS_IDS } from "../types";
import type { Catalog, ClassDefinition, ClassDrawSettings, ClassId, ClassInfo, Platform } from "../types";

export const CLASSES: Catalog<ClassId, ClassDefinition> = {
  kalkaneri: {
    id: "kalkaneri",
    name: "Kalkaneri",
    archetype: "savasci",
    archetypeLabel: "Savaşçı",
    role: "Ön safta durur, arkadaşlarını korur.",
    description:
      "Kalkaneriler obanın duvarıdır. Fırtına ilk onlara çarpar, buz kütleleri ilk onların kalkanında " +
      "durur. Baltalarını yalnızca buzu kırmak ve yol açmak için kullanırlar; asıl güçleri, arkalarındaki " +
      "herkesi güvende tutmaktır.",
    appearance: [
      "Kürk kenarlı kısa ceket",
      "Omuzda parlak pirinç kalkan",
      "Kalın yün atkı",
      "Kısa saplı buz baltası",
    ],
    abilities: [
      "Kalkan Duvarı: kalkanlar yan yana dizilir, rüzgâr ve buz arkaya geçemez.",
      "Oba Narası: yüksek sesle obayı toplar, korkanlara cesaret verir.",
      "Buz Kırıcı: yolu kapatan buz kütlelerini baltasıyla parçalar.",
    ],
  },
  okyeli: {
    id: "okyeli",
    name: "Okyeli",
    archetype: "menzilli",
    archetypeLabel: "Menzilli",
    role: "Uzaktan isabetli atış yapar, keşifle yolu açar.",
    description:
      "Okyeliler rüzgârın yönünü okur, uzak kıyıları ilk onlar görür. Halat oklarıyla uçurumlar arasına " +
      "köprü gerer, buz oklarıyla yolu kapatan sarkıtları düşürürler. Obanın gözü ve haritasıdırlar.",
    appearance: [
      "Hafif deri omuzluk",
      "Fildişi rengi kısa yay",
      "Başlıkta tüy",
      "Koruyucu kar gözlüğü",
    ],
    abilities: [
      "Halat Oku: iki kıyı arasına sağlam bir halat köprüsü gerer.",
      "Buz Oku: yolu kapatan sarkıtları ve buz perdelerini düşürür.",
      "Kartal Gözü: sisin ve karın ardındaki patikaları görür.",
    ],
  },
  ocakcan: {
    id: "ocakcan",
    name: "Ocakcan",
    archetype: "destek",
    archetypeLabel: "Destek",
    role: "Can ve moral yükseltir, ekibi sıcak tutar.",
    description:
      "Ocakcanlar obanın kalbidir. Sıcak çayları üşüyen elleri ısıtır, şifalı otları yorgunluğu alır, " +
      "oba davulları herkesi aynı ritimde buluşturur. Fenerleri yandıkça en karanlık gece bile kısalır.",
    appearance: [
      "Sıcak parlayan küçük el feneri",
      "Renkli ot ve çay keseleri",
      "Sırtında küçük oba davulu",
      "Yumuşak yün pelerin",
    ],
    abilities: [
      "Ocak Çayı: buharı tüten çayıyla canı ve sıcaklığı tazeler.",
      "Oba Davulu: ritmiyle moral yükseltir, kaybolanlara yol gösterir.",
      "Fener Işığı: karanlık patikaları ve sisli koyları aydınlatır.",
    ],
  },
};

/** Platformların görünen adları. */
export const PLATFORM_LABELS: Readonly<Record<Platform, string>> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
};

/** Sınıflar, gösterim sırasıyla. */
export const CLASS_LIST: readonly ClassDefinition[] = CLASS_IDS.map((id) => CLASSES[id]);

/** Karakter verisinde taşınan kısa sınıf bilgisi. */
export function toClassInfo(id: ClassId): ClassInfo {
  const def = CLASSES[id];
  return { id: def.id, name: def.name, archetype: def.archetype };
}

/** Bir sınıfın kuradaki en büyük payı (panelde 0–5). */
export const CLASS_SHARE_MAX = 5;

/** Kuranın varsayılan ayarı: üç sınıf eşit (world.json'da classDraw yazılmamışsa). */
export const DEFAULT_CLASS_DRAW: Readonly<ClassDrawSettings> = Object.freeze({ weights: Object.freeze({ kalkaneri: 1, okyeli: 1, ocakcan: 1 }) });

/** "Okyeli ve Ocakcan" / "Kalkaneri, Okyeli ve Ocakcan" */
function classNames(ids: readonly ClassId[]): string {
  const names = ids.map((id) => CLASSES[id].name);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} ve ${names[names.length - 1]}` : (names[0] ?? "");
}

/**
 * Kuranın kuralı, ikinci tekil kişiyle ("…düşersin"): Katıl sayfası ve önizleme bu cümleyi kullanır. Paylar eşitse
 * "en az kişinin olduğu sınıf", değilse paylar yazılır; payı 0 olan sınıflar "şimdilik kapalı" diye anılır.
 */
export function classDrawRule(settings: ClassDrawSettings = DEFAULT_CLASS_DRAW): string {
  const open = CLASS_IDS.filter((id) => settings.weights[id] > 0);
  const closed = CLASS_IDS.filter((id) => settings.weights[id] <= 0);
  if (open.length === 0) return "en az kişinin olduğu sınıflardan birine düşersin";
  const even = open.every((id) => settings.weights[id] === settings.weights[open[0]]);
  const rule =
    open.length === 1
      ? `${CLASSES[open[0]].name} olursun`
      : even
        ? closed.length
          ? `${classNames(open)} arasından en az kişinin olduğuna düşersin`
          : "en az kişinin olduğu sınıflardan birine düşersin"
        : `paylarına göre en geride kalan sınıfa düşersin (${open.map((id) => `${settings.weights[id]} ${CLASSES[id].name}`).join(" : ")})`;
  return closed.length ? `${rule}; ${classNames(closed)} şimdilik kapalı` : rule;
}
