/**
 * GÜNLÜK BÖLÜM KATMANLARI — kompozitörün 1080 × 1920 tuvaline çizilir (compositor.ts → drawReelFrame):
 *
 *   ad plakaları  karakterlerin başının üstünde ad (seçilen adla) ve @kullanıcı adı, sınıf renginde; kahramanlarda
 *                 haritadaki etiketin aynısı: nadirlik renginde parlayan kenar, nadirlik taşı, ad ve kademe
 *   kapak         üstte "OBA-TALES · 5. GÜN" ve bölümün adı (damganın yerine)
 *   şerit         damganın altında kayarak gelen renkli tek satır
 *   paneller      dünün kararı, sayaç, kural, soru, sınıf kartı ve kapanış çağrısı: üstten alta, aynı anda açık olanlar alt alta
 *   üst çubuk     damganın altında obanın yoldaş sayısı ve hedefi (kapak açıkken gizli). Büyük hedefte (ör. 100) bir yol:
 *                 büyüme aşamaları üstünde elmas, sıradaki aşama sağ üstte yazar; dolgu ışıldar, dolunca parlar ve "+N" çıkar
 *   liste         "DUR! ADINI BUL": ekran kararır, bütün takipçilerin adları sınıf renginde sütun sütun belirir
 *   portal        sahneler arası ışıklı geçiş (drawPortal): Kut Kapısı'nın halkası büyür, ekran ışığa boğulur, yeni sahne
 *                 ışığın içinden çıkar (dünyanın üstüne, yazıların altına çizilir)
 *
 * Yazılar altyazının (y ≈ 1240) üstünde kalır; sığmayan panel çizilmez. Hepsi açılırken hafifçe büyür ve belirir.
 */
import { RARITY_INFO } from "../content/rarities";
import { RARITY_COLORS } from "../game/palette";
import { withSuffix } from "../lib/text";
import type { ClassId, Rarity } from "../types";
import { CLASS_COLORS, FONT, GOLD, INK, REEL, WHITE, framedPanel, outlinedText, wrapText } from "./canvasKit";
import { countValue, type ActiveOverlay, type ListedName, type OverlayContent, type Tone } from "./overlays";

export interface ScreenTag {
  /** Tuvaldeki yer: karakterin başının üstü. */
  x: number;
  y: number;
  name: string;
  handle: string;
  cls: ClassId | null;
  /** Kahramansa nadirliği (plakası haritadaki kahraman etiketi gibi çizilir); değilse null. */
  hero?: Rarity | null;
  /** Kahramanın plakasında kademe yerine yazan unvan (content/story.ts → heroTagTitle); yoksa null. */
  title?: string | null;
}

export interface EpisodeFrame {
  overlays: ActiveOverlay[];
  tags: { list: ScreenTag[]; presence: number } | null;
  /** Kapak yazısı açıkken üstteki OBA-TALES damgası çizilmez (kapak onu içerir). */
  hideStamp: boolean;
  /** Üst çubuğun o anki hâli (overlays.ts → barAt). */
  bar?: BarFrame | null;
}

export interface BarFrame {
  value: number;
  /** Dolumun kesirli hâli (dolgu bununla akar). */
  exact?: number;
  goal: number | null;
  reward: string;
  /** Dolma bitince parıltı (1 → 0). */
  flash: number;
  /** Bu bölümde gelenler (dolunca "+N" yazar). */
  gained?: number;
  /** Büyük hedefe giden yoldaki aşamalar. */
  milestones?: readonly { value: number; name: string }[];
  /** Saniye (ışıltı ve nabız bununla akar). */
  t?: number;
  /** Gizemli çubuk: sayı yerine "???", dolgu yerine yolda dolaşan pus. */
  mystery?: boolean;
}

const PANEL_X = 90;
const PANEL_W = REEL.width - PANEL_X * 2;
const PAD = 44;
/** Paneller bu çizginin altına inmez (altyazı alanı). */
const PANEL_FLOOR = 1130;
const GAP = 26;

const LIKE = "#ff8a9a";
const HANDLE = "#9fd8ff";
const SOFT = "#c3e0f2";
const TONE_COLORS: Readonly<Record<Tone, { fill: string; edge: string }>> = {
  altin: { fill: "#c9921f", edge: "#7a5410" },
  kizil: { fill: "#c4413a", edge: "#7d221e" },
  mavi: { fill: "#2f6fa8", edge: "#173e63" },
};

const upper = (text: string) => text.toLocaleUpperCase("tr");
const formatCount = (n: number) => n.toLocaleString("tr-TR");

/** Piksel kalp (♥ yazı tipinde olmayabilir): 7 × 6 hücre. */
const HEART = ["0110110", "1111111", "1111111", "0111110", "0011100", "0001000"];
function pixelHeart(ctx: CanvasRenderingContext2D, x: number, y: number, cell: number, color: string) {
  ctx.fillStyle = INK;
  HEART.forEach((row, r) => [...row].forEach((on, c) => on === "1" && ctx.fillRect(x + c * cell - 2, y + r * cell - 2, cell + 4, cell + 4)));
  ctx.fillStyle = color;
  HEART.forEach((row, r) => [...row].forEach((on, c) => on === "1" && ctx.fillRect(x + c * cell, y + r * cell, cell, cell)));
}

/** Açılırken hafif büyüme ve belirme. */
function withPresence(ctx: CanvasRenderingContext2D, presence: number, cx: number, cy: number, draw: () => void) {
  ctx.save();
  ctx.globalAlpha = presence;
  const scale = 0.92 + 0.08 * presence;
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);
  draw();
  ctx.restore();
}

// ── Ad plakaları ───────────────────────────────────────────────────

/** Kahraman etiketinin kenar parıltısı (haritadaki .kb-kahraman --kt-parlak ile aynı). */
const HERO_SHINE: Readonly<Record<Rarity, string>> = {
  siradan: "#e4e9ee",
  nadir: "#b9dcff",
  destansi: "#edbd45",
  efsanevi: "#fff3b8",
  ulu: "#ffc46b",
  goksel: "#ffffff",
};
const HERO_NAME_FONT = `700 34px ${FONT}`;
const HERO_RANK_FONT = `800 20px ${FONT}`;
const HERO_TITLE_FONT = `700 23px ${FONT}`;
const HERO_GEM = 26;
const HERO_PAD = 22;
const HERO_H = 84;

/** İki #rrggbb rengin karışımı (t: b'nin payı). */
function mixHex(a: string, b: string, t: number): string {
  const ch = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `rgb(${[0, 1, 2].map((i) => Math.round(ch(a, i) * (1 - t) + ch(b, i) * t)).join(", ")})`;
}

/** Plakanın ikinci satırı: unvan (olduğu gibi, küçük harfle) ya da büyük harfle "Nadirlik · Kademe". */
function heroLine(tag: ScreenTag, rarity: Rarity): { text: string; font: string; spacing: string } {
  if (tag.title) return { text: tag.title, font: HERO_TITLE_FONT, spacing: "1px" };
  return { text: upper(`${RARITY_INFO[rarity].label} · ${RARITY_INFO[rarity].title}`), font: HERO_RANK_FONT, spacing: "3px" };
}

function heroTagWidth(ctx: CanvasRenderingContext2D, tag: ScreenTag, rarity: Rarity): number {
  ctx.font = HERO_NAME_FONT;
  const name = ctx.measureText(tag.name).width;
  const line = heroLine(tag, rarity);
  ctx.font = line.font;
  ctx.letterSpacing = line.spacing;
  const rank = ctx.measureText(line.text).width;
  ctx.letterSpacing = "0px";
  return HERO_PAD * 2 + HERO_GEM + 14 + Math.max(name, rank);
}

/** Nadirlik taşı: elmas; Ulu'da güneş, Göksel'de dört köşeli yıldız. */
function heroGem(ctx: CanvasRenderingContext2D, cx: number, cy: number, rarity: Rarity) {
  const color = RARITY_COLORS[rarity];
  const shine = HERO_SHINE[rarity];
  const r = HERO_GEM / 2;
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = 16;
  ctx.beginPath();
  if (rarity === "goksel") {
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 - Math.PI / 2;
      const d = i % 2 === 0 ? r * 1.15 : r * 0.32;
      ctx.lineTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d);
    }
  } else if (rarity === "ulu") {
    ctx.arc(cx, cy, r * 0.8, 0, Math.PI * 2);
  } else {
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r * 0.85, cy);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - r * 0.85, cy);
  }
  ctx.closePath();
  const fill = ctx.createRadialGradient(cx - r * 0.2, cy - r * 0.2, 0, cx, cy, r * 1.1);
  fill.addColorStop(0, "#ffffff");
  fill.addColorStop(0.35, shine);
  fill.addColorStop(1, color);
  ctx.fillStyle = fill;
  ctx.fill();
  if (rarity === "ulu") {
    ctx.shadowBlur = 0;
    ctx.lineWidth = 3;
    ctx.strokeStyle = mixHex(color, "#0b1322", 0.45);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.05, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Kahramanın ad etiketi (haritadakiyle aynı): nadirlik renginde parlayan kenar, taş, ad ve kademe; alt ucu başını gösterir. */
function drawHeroTag(ctx: CanvasRenderingContext2D, tag: ScreenTag, rarity: Rarity, box: { x: number; y: number; w: number; h: number }) {
  const color = RARITY_COLORS[rarity];
  const shine = HERO_SHINE[rarity];
  const ground = mixHex("#0b1322", color, 0.12);
  const { x, y, w, h } = box;
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 18);
  ctx.shadowColor = color;
  ctx.shadowBlur = 30;
  ctx.fillStyle = ground;
  ctx.fill();
  ctx.shadowBlur = 0;
  const edge = ctx.createLinearGradient(x, y, x + w, y + h);
  [color, shine, color, shine, color].forEach((c, i) => edge.addColorStop(i / 4, c));
  ctx.lineWidth = 5;
  ctx.strokeStyle = edge;
  ctx.stroke();
  // Aşağı bakan uç
  ctx.beginPath();
  ctx.moveTo(tag.x - 15, y + h - 2);
  ctx.lineTo(tag.x + 15, y + h - 2);
  ctx.lineTo(tag.x, y + h + 17);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  heroGem(ctx, x + HERO_PAD + HERO_GEM / 2, y + h / 2, rarity);
  const tx = x + HERO_PAD + HERO_GEM + 14;
  ctx.font = HERO_NAME_FONT;
  ctx.shadowColor = color;
  ctx.shadowBlur = 16;
  ctx.fillStyle = WHITE;
  ctx.fillText(tag.name, tx, y + 31);
  ctx.shadowBlur = 0;
  const line = heroLine(tag, rarity);
  ctx.font = line.font;
  ctx.letterSpacing = line.spacing;
  ctx.fillStyle = color;
  ctx.fillText(line.text, tx, y + 62);
  ctx.letterSpacing = "0px";
  ctx.restore();
}

function drawTags(ctx: CanvasRenderingContext2D, tags: readonly ScreenTag[], presence: number) {
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  const hits = (x: number, y: number, w: number, h: number) => placed.find((p) => x < p.x + p.w && x + w > p.x && y < p.y + p.h && y + h > p.y);
  ctx.save();
  ctx.globalAlpha = presence;
  // Kahramanlar önce: plakaları yer seçer, yan yana duranlarınki çakışmaz, yukarı dizilir.
  for (const tag of [...tags].filter((t) => t.hero).sort((a, b) => b.y - a.y)) {
    const rarity = tag.hero!;
    const w = heroTagWidth(ctx, tag, rarity);
    const x = Math.min(Math.max(tag.x - w / 2, 10), REEL.width - 10 - w);
    let y = tag.y - HERO_H - 30;
    for (let tries = 0, hit = hits(x, y, w, HERO_H + 20); hit && tries < 4; tries++, hit = hits(x, y, w, HERO_H + 20)) y = hit.y - HERO_H - 22;
    if (y < 230 || y + HERO_H > 1500) continue;
    placed.push({ x, y, w, h: HERO_H + 20 });
    drawHeroTag(ctx, tag, rarity, { x, y, w, h: HERO_H });
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  // Uzaktakiler (ekranda yukarıda) önce: yakındakiler üstte kalır.
  for (const tag of [...tags].filter((t) => !t.hero).sort((a, b) => a.y - b.y)) {
    const showHandle = tag.handle && tag.name.replace(/^@/, "").toLowerCase() !== tag.handle.toLowerCase();
    ctx.font = `700 30px ${FONT}`;
    const nameWidth = ctx.measureText(tag.name).width;
    ctx.font = `600 22px ${FONT}`;
    const handleWidth = showHandle ? ctx.measureText(`@${tag.handle}`).width : 0;
    const w = Math.max(nameWidth, handleWidth) + 30;
    const h = showHandle ? 66 : 44;
    const x = tag.x - w / 2;
    const y = tag.y - h - 14;
    if (y < 230 || y + h > 1500 || x < 10 || x + w > REEL.width - 10) continue;
    if (placed.some((p) => x < p.x + p.w && x + w > p.x && y < p.y + p.h && y + h > p.y)) continue;
    placed.push({ x, y, w, h });
    const color = tag.cls ? CLASS_COLORS[tag.cls] : GOLD;
    ctx.fillStyle = "rgba(13, 27, 46, 0.82)";
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y + h - 4, w, 4);
    // Aşağı bakan küçük uç
    ctx.beginPath();
    ctx.moveTo(tag.x - 8, y + h);
    ctx.lineTo(tag.x + 8, y + h);
    ctx.lineTo(tag.x, y + h + 10);
    ctx.closePath();
    ctx.fill();
    ctx.font = `700 30px ${FONT}`;
    outlinedText(ctx, tag.name, tag.x, y + 23, color, 6);
    if (showHandle) {
      ctx.font = `600 22px ${FONT}`;
      outlinedText(ctx, `@${tag.handle}`, tag.x, y + 48, SOFT, 5);
    }
  }
  ctx.restore();
}

// ── Kapak ve şerit ─────────────────────────────────────────────────

/** Kapağın kapladığı alanın alt kenarı (paneller bunun altından başlar). */
function drawCover(ctx: CanvasRenderingContext2D, content: Extract<OverlayContent, { kind: "kapak" }>, presence: number): number {
  ctx.save();
  ctx.font = `700 64px ${FONT}`;
  const titleLines = content.title.trim() ? wrapText(ctx, upper(content.title), 940, 2) : [];
  const bottom = 300 + titleLines.length * 82;
  const band = ctx.createLinearGradient(0, 120, 0, bottom + 60);
  band.addColorStop(0, "rgba(13, 27, 46, 0)");
  band.addColorStop(0.25, `rgba(13, 27, 46, ${0.72 * presence})`);
  band.addColorStop(0.8, `rgba(13, 27, 46, ${0.72 * presence})`);
  band.addColorStop(1, "rgba(13, 27, 46, 0)");
  ctx.fillStyle = band;
  ctx.fillRect(0, 120, REEL.width, bottom - 60);
  ctx.globalAlpha = presence;
  ctx.translate(0, (1 - presence) * -24);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${titleLines.length ? 80 : 96}px ${FONT}`;
  outlinedText(ctx, `OBA-TALES · ${content.day}. GÜN`, REEL.width / 2, 222, GOLD, 14);
  ctx.font = `700 64px ${FONT}`;
  titleLines.forEach((line, i) => outlinedText(ctx, line, REEL.width / 2, 318 + i * 82, WHITE, 12));
  ctx.restore();
  return bottom + 40;
}

const RIBBON_H = 76;
function drawRibbon(ctx: CanvasRenderingContext2D, content: Extract<OverlayContent, { kind: "serit" }>, y: number, presence: number) {
  const { fill, edge } = TONE_COLORS[content.tone];
  ctx.save();
  ctx.font = `700 44px ${FONT}`;
  const text = wrapText(ctx, content.text, 860, 1)[0] ?? "";
  const w = ctx.measureText(text).width + 90;
  const x = (REEL.width - w) / 2 - (1 - presence) * 240;
  ctx.globalAlpha = presence;
  // Uçları çentikli şerit
  ctx.fillStyle = edge;
  ctx.fillRect(x + 6, y + 8, w, RIBBON_H);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(x - 22, y);
  ctx.lineTo(x + w + 22, y);
  ctx.lineTo(x + w, y + RIBBON_H / 2);
  ctx.lineTo(x + w + 22, y + RIBBON_H);
  ctx.lineTo(x - 22, y + RIBBON_H);
  ctx.lineTo(x, y + RIBBON_H / 2);
  ctx.closePath();
  ctx.fill();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  outlinedText(ctx, text, x + w / 2, y + RIBBON_H / 2 + 2, WHITE, 8);
  ctx.restore();
}

// ── Paneller ───────────────────────────────────────────────────────

type PanelContent = Extract<OverlayContent, { kind: "karar" | "sayac" | "kural" | "soru" | "cagri" | "sinif" }>;

/** Sınıf kartındaki rozetin rengi ("ÜÇ SINIFTAN BİRİ"). */
const CLASS_BADGE = { fill: "#2f6fa8", edge: "#173e63" };

/** 0 → 1 yumuşak çıkış (açılan parçalar biraz taşıp oturur). */
const popIn = (k: number) => {
  const c = Math.min(1, Math.max(0, k));
  return 1 + 2.2 * (c - 1) ** 3 + 1.2 * (c - 1) ** 2;
};
const TEXT_W = PANEL_W - PAD * 2;

/** Panelin yüksekliği ve çizimi (aynı ölçümle). */
function layoutPanel(ctx: CanvasRenderingContext2D, content: PanelContent): { height: number; draw: (y: number, local: number) => void } {
  const left = PANEL_X + PAD;
  const right = PANEL_X + PANEL_W - PAD;
  const center = REEL.width / 2;
  switch (content.kind) {
    case "karar": {
      ctx.font = `600 40px ${FONT}`;
      const lines = content.text.trim() ? wrapText(ctx, `“${content.text.trim()}”`, TEXT_W, 3) : [];
      const height = 196 + lines.length * 54 + (lines.length ? 10 : -30);
      return {
        height,
        draw: (y) => {
          framedPanel(ctx, PANEL_X, y, PANEL_W, height);
          ctx.textBaseline = "middle";
          ctx.textAlign = "left";
          ctx.font = `700 46px ${FONT}`;
          outlinedText(ctx, "DÜNÜN KARARI", left, y + 62, GOLD, 9);
          ctx.textAlign = "right";
          const likes = formatCount(content.likes);
          outlinedText(ctx, likes, right, y + 62, LIKE, 9);
          pixelHeart(ctx, right - ctx.measureText(likes).width - 66, y + 44, 7, LIKE);
          ctx.textAlign = "left";
          ctx.font = `700 42px ${FONT}`;
          if (content.handle) outlinedText(ctx, `@${content.handle}`, left, y + 128, HANDLE, 8);
          ctx.font = `600 40px ${FONT}`;
          lines.forEach((line, i) => outlinedText(ctx, line, left, y + 188 + i * 54, WHITE, 8));
        },
      };
    }
    case "sayac": {
      const height = content.sub.trim() ? 224 : 176;
      return {
        height,
        draw: (y, local) => {
          framedPanel(ctx, PANEL_X, y, PANEL_W, height);
          ctx.textBaseline = "middle";
          const value = formatCount(countValue(content.value, local));
          const label = upper(content.label);
          ctx.font = `700 120px ${FONT}`;
          const vw = ctx.measureText(value).width;
          ctx.font = `700 62px ${FONT}`;
          const lw = label ? ctx.measureText(label).width + 26 : 0;
          const startX = center - (vw + lw) / 2;
          ctx.textAlign = "left";
          ctx.font = `700 120px ${FONT}`;
          outlinedText(ctx, value, startX, y + 96, GOLD, 14);
          if (label) {
            ctx.font = `700 62px ${FONT}`;
            outlinedText(ctx, label, startX + vw + 26, y + 104, WHITE, 10);
          }
          if (content.sub.trim()) {
            ctx.textAlign = "center";
            ctx.font = `600 38px ${FONT}`;
            outlinedText(ctx, wrapText(ctx, content.sub, TEXT_W, 1)[0] ?? "", center, y + 178, SOFT, 7);
          }
        },
      };
    }
    case "kural": {
      const hasTitle = !!content.title.trim();
      const top = hasTitle ? 150 : 70;
      const height = top + content.lines.length * 74 + (content.lines.length ? 10 : 0);
      return {
        height,
        draw: (y) => {
          framedPanel(ctx, PANEL_X, y, PANEL_W, height);
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          if (hasTitle) {
            ctx.font = `700 58px ${FONT}`;
            outlinedText(ctx, upper(content.title), center, y + 72, GOLD, 10);
          }
          ctx.font = `600 44px ${FONT}`;
          content.lines.forEach((line, i) => outlinedText(ctx, wrapText(ctx, line, TEXT_W, 1)[0] ?? "", center, y + top + i * 74, WHITE, 8));
        },
      };
    }
    case "soru": {
      ctx.font = `700 54px ${FONT}`;
      const question = content.question.trim() ? wrapText(ctx, content.question, TEXT_W, 2) : [];
      const hasTitle = !!content.title.trim();
      const qTop = hasTitle ? 150 : 74;
      const oTop = qTop + question.length * 68 + 24;
      const height = oTop + content.options.length * 66 + 20;
      return {
        height,
        draw: (y) => {
          framedPanel(ctx, PANEL_X, y, PANEL_W, height);
          ctx.textBaseline = "middle";
          ctx.textAlign = "center";
          if (hasTitle) {
            ctx.font = `700 50px ${FONT}`;
            outlinedText(ctx, upper(content.title), center, y + 70, GOLD, 9);
          }
          ctx.font = `700 54px ${FONT}`;
          question.forEach((line, i) => outlinedText(ctx, line, center, y + qTop + i * 68, WHITE, 10));
          ctx.textAlign = "left";
          ctx.font = `600 44px ${FONT}`;
          content.options.forEach((option, i) => {
            const oy = y + oTop + i * 66;
            ctx.fillStyle = INK;
            ctx.fillRect(left + 4, oy - 15, 30, 30);
            ctx.fillStyle = GOLD;
            ctx.fillRect(left + 8, oy - 11, 22, 22);
            outlinedText(ctx, wrapText(ctx, option, TEXT_W - 60, 1)[0] ?? "", left + 56, oy + 2, WHITE, 8);
          });
        },
      };
    }
    case "cagri": {
      // Eylem (altın) → sonuç (beyaz): her etkileşimin dünyada neye dönüştüğü.
      const hasTitle = !!content.title.trim();
      const top = hasTitle ? 160 : 76;
      const rows = content.lines.filter((l) => l.verb || l.result);
      const height = top + rows.length * 112 + 6;
      return {
        height,
        draw: (y, local) => {
          framedPanel(ctx, PANEL_X, y, PANEL_W, height);
          ctx.textBaseline = "middle";
          if (hasTitle) {
            ctx.textAlign = "center";
            ctx.font = `700 62px ${FONT}`;
            outlinedText(ctx, upper(content.title), center, y + 78, GOLD, 11);
          }
          rows.forEach((row, i) => {
            // Satırlar sırayla belirir.
            const k = Math.min(1, Math.max(0, (local - 0.2 - i * 0.35) / 0.25));
            if (k <= 0) return;
            ctx.save();
            ctx.globalAlpha *= k;
            const ry = y + top + i * 112;
            ctx.textAlign = "left";
            ctx.font = `700 48px ${FONT}`;
            const verb = upper(row.verb);
            outlinedText(ctx, wrapText(ctx, verb, TEXT_W, 1)[0] ?? "", left + (1 - k) * -30, ry, GOLD, 4);
            if (row.result) {
              ctx.font = `600 40px ${FONT}`;
              outlinedText(ctx, wrapText(ctx, `→ ${row.result}`, TEXT_W - 30, 1)[0] ?? "", left + 30, ry + 50, WHITE, 3);
            }
            ctx.restore();
          });
        },
      };
    }
    case "sinif": {
      // Rozet ("ÜÇ SINIFTAN BİRİ") → büyük sınıf adı (sınıf renginde) → sınıfın adı → ne yaptığı; parçalar sırayla açılır.
      const color = CLASS_COLORS[content.cls];
      const brand = CLASS_BADGE;
      const height = 352;
      return {
        height,
        draw: (y, local) => {
          framedPanel(ctx, PANEL_X, y, PANEL_W, height);
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          const step = (at: number) => Math.min(1, Math.max(0, (local - at) / 0.3));

          // Rozet: "ÜÇ SINIFTAN BİRİ"
          const k1 = step(0.05);
          if (k1 > 0) {
            ctx.save();
            ctx.globalAlpha *= k1;
            ctx.font = `700 40px ${FONT}`;
            const badge = upper(content.badge);
            const bw = ctx.measureText(badge).width + 56;
            const bx = center - bw / 2;
            const by = y + 38 + (1 - k1) * -14;
            ctx.fillStyle = INK;
            ctx.fillRect(bx - 4, by - 4, bw + 8, 64);
            ctx.fillStyle = brand.edge;
            ctx.fillRect(bx, by + 6, bw, 50);
            ctx.fillStyle = brand.fill;
            ctx.fillRect(bx, by, bw, 50);
            outlinedText(ctx, badge, center, by + 27, WHITE, 4);
            ctx.restore();
          }

          // Büyük sınıf adı: taşıp oturur.
          const k2 = step(0.4);
          if (k2 > 0) {
            ctx.save();
            const s = popIn(k2);
            const cy = y + 168;
            ctx.translate(center, cy);
            ctx.scale(s, s);
            ctx.translate(-center, -cy);
            ctx.globalAlpha *= Math.min(1, k2 * 2);
            ctx.font = `700 118px ${FONT}`;
            // Koyu panelde ince kontur: kalın kontur C gibi harflerin ağzını kapatıp O'ya çevirir.
            outlinedText(ctx, upper(content.title), center, cy, color, 7);
            ctx.restore();
            // Adın iki yanında küçük elmaslar
            ctx.save();
            ctx.globalAlpha *= k2;
            ctx.font = `700 118px ${FONT}`;
            const tw = ctx.measureText(upper(content.title)).width;
            for (const side of [-1, 1]) {
              const dx = center + side * (tw / 2 + 44);
              ctx.fillStyle = INK;
              ctx.beginPath();
              ctx.moveTo(dx, cy - 22);
              ctx.lineTo(dx + 22, cy);
              ctx.lineTo(dx, cy + 22);
              ctx.lineTo(dx - 22, cy);
              ctx.closePath();
              ctx.fill();
              ctx.fillStyle = GOLD;
              ctx.beginPath();
              ctx.moveTo(dx, cy - 13);
              ctx.lineTo(dx + 13, cy);
              ctx.lineTo(dx, cy + 13);
              ctx.lineTo(dx - 13, cy);
              ctx.closePath();
              ctx.fill();
            }
            ctx.restore();
          }

          const k3 = step(0.75);
          if (k3 > 0) {
            ctx.save();
            ctx.globalAlpha *= k3;
            ctx.font = `700 44px ${FONT}`;
            outlinedText(ctx, `${upper(content.name)} SINIFI`, center, y + 252 + (1 - k3) * 16, GOLD, 3);
            ctx.restore();
          }
          const k4 = step(1.0);
          if (k4 > 0 && content.line.trim()) {
            ctx.save();
            ctx.globalAlpha *= k4;
            ctx.font = `600 38px ${FONT}`;
            outlinedText(ctx, wrapText(ctx, content.line, TEXT_W, 1)[0] ?? "", center, y + 308 + (1 - k4) * 16, WHITE, 3);
            ctx.restore();
          }
        },
      };
    }
  }
}

// ── Üst çubuk ──────────────────────────────────────────────────────

const BAR_X = 70;
const BAR_W = REEL.width - BAR_X * 2;
const BAR_Y = 224;
const BAR_H = 112;
/** Çubuk varken kartlar bu kadar aşağıdan başlar. */
const BAR_SHIFT = 84;
const TRACK_X = BAR_X + 28;
const TRACK_W = BAR_W - 56 - 40;
const TRACK_Y = BAR_Y + 70;
const TRACK_H = 26;

/**
 * Sayının çubuktaki yeri (0–1). Aşamalı büyük hedefte karekök ölçeği: ilk aşamalar (5, 10, 15…) sola yığılmaz, yol
 * boyunca dağılır; ilk yoldaşlar da çubukta görünür bir iz bırakır.
 */
export function barPosition(value: number, goal: number, road: boolean): number {
  const k = Math.min(1, Math.max(0, value / Math.max(1, goal)));
  return road ? Math.sqrt(k) : k;
}

function diamond(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, edge = INK) {
  ctx.fillStyle = edge;
  ctx.beginPath();
  ctx.moveTo(x, y - r - 5);
  ctx.lineTo(x + r + 5, y);
  ctx.lineTo(x, y + r + 5);
  ctx.lineTo(x - r - 5, y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r, y);
  ctx.closePath();
  ctx.fill();
}

/** Gizemli çubuğun dolgusu: yol boyunca sürüklenen pus bulutları (iri piksel bloklar); dolgunun nerede bittiği görünmez. */
function drawMist(ctx: CanvasRenderingContext2D, t: number) {
  const block = 13;
  const cols = Math.ceil(TRACK_W / block);
  const rows = 2;
  const h = TRACK_H / rows;
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const wave = Math.sin(c * 0.37 - t * 1.6 + r * 1.3) * Math.sin(c * 0.11 + t * 0.7 - r * 0.6);
      const a = 0.12 + 0.3 * Math.max(0, wave) + 0.06 * Math.sin(c * 1.9 + t * 3 + r);
      if (a <= 0.02) continue;
      ctx.fillStyle = `rgba(195, 224, 242, ${Math.min(0.55, a)})`;
      ctx.fillRect(TRACK_X + c * block, TRACK_Y + r * h, Math.min(block, TRACK_W - c * block), Math.ceil(h));
    }
  }
}

function drawBar(ctx: CanvasRenderingContext2D, bar: BarFrame) {
  ctx.save();
  const t = bar.t ?? 0;
  const goal = bar.goal ?? Math.max(1, bar.value);
  const milestones = bar.milestones ?? [];
  const road = milestones.length > 0;
  const exact = bar.exact ?? bar.value;
  const mystery = bar.mystery === true;

  // Zemin: koyu panel, altın üst çizgi.
  ctx.fillStyle = INK;
  ctx.fillRect(BAR_X - 6, BAR_Y - 6, BAR_W + 12, BAR_H + 12);
  ctx.fillStyle = "rgba(13, 27, 46, 0.9)";
  ctx.fillRect(BAR_X, BAR_Y, BAR_W, BAR_H);
  ctx.fillStyle = "rgba(237, 189, 69, 0.85)";
  ctx.fillRect(BAR_X, BAR_Y, BAR_W, 5);

  // Üst satır: "OBA 1 / 100" solda, sıradaki aşama ya da ödül sağda.
  ctx.textBaseline = "middle";
  const ty = BAR_Y + 38;
  ctx.textAlign = "left";
  ctx.font = `700 32px ${FONT}`;
  outlinedText(ctx, "OBA", TRACK_X, ty, GOLD, 7);
  let x = TRACK_X + ctx.measureText("OBA").width + 14;
  ctx.font = `700 46px ${FONT}`;
  const count = mystery ? "???" : formatCount(bar.value);
  const pop = bar.flash > 0 ? 1 + 0.18 * bar.flash : mystery ? 1 + 0.05 * Math.sin(t * 4) : 1;
  ctx.save();
  ctx.translate(x, ty);
  ctx.scale(pop, pop);
  outlinedText(ctx, count, 0, 0, WHITE, 9);
  ctx.restore();
  x += ctx.measureText(count).width * pop + 10;
  if (bar.goal !== null) {
    ctx.font = `700 32px ${FONT}`;
    outlinedText(ctx, `/ ${formatCount(bar.goal)}`, x, ty + 2, SOFT, 7);
  }
  ctx.textAlign = "right";
  ctx.font = `700 28px ${FONT}`;
  const next = road && !mystery ? milestones.find((m) => bar.value < m.value) : null;
  const right = mystery
    ? "KAÇ KİŞİYİZ? SİTEDE GÖR"
    : road
    ? next
      ? `SIRADAKİ: ${withSuffix(next.value, "de").toLocaleUpperCase("tr")} ${upper(next.name)}`
      : `HEDEF ${formatCount(goal)}`
    : bar.goal === null
      ? upper(bar.reward)
      : `${withSuffix(bar.goal, "de").toLocaleUpperCase("tr")} ${upper(bar.reward)}`;
  outlinedText(ctx, wrapText(ctx, right, BAR_W * 0.56, 1)[0] ?? "", BAR_X + BAR_W - 24, ty + 2, mystery ? "#8fe9ff" : road ? SOFT : WHITE, 2);

  // Yol: koyu oluk, altın dolgu.
  ctx.fillStyle = INK;
  ctx.fillRect(TRACK_X - 4, TRACK_Y - 4, TRACK_W + 8, TRACK_H + 8);
  ctx.fillStyle = "rgba(246, 211, 111, 0.12)";
  ctx.fillRect(TRACK_X, TRACK_Y, TRACK_W, TRACK_H);
  const fillW = mystery ? 0 : Math.round(TRACK_W * barPosition(exact, goal, road));
  if (mystery) drawMist(ctx, t);
  if (fillW > 0) {
    const grad = ctx.createLinearGradient(0, TRACK_Y, 0, TRACK_Y + TRACK_H);
    grad.addColorStop(0, "#fff0b8");
    grad.addColorStop(0.45, GOLD);
    grad.addColorStop(1, "#c08a1c");
    ctx.fillStyle = grad;
    ctx.fillRect(TRACK_X, TRACK_Y, fillW, TRACK_H);
    // Dolgunun içinde soldan sağa akan ışıltı.
    ctx.save();
    ctx.beginPath();
    ctx.rect(TRACK_X, TRACK_Y, fillW, TRACK_H);
    ctx.clip();
    const sweep = TRACK_X - 120 + ((t * 260) % (TRACK_W + 240));
    ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
    ctx.beginPath();
    ctx.moveTo(sweep, TRACK_Y + TRACK_H);
    ctx.lineTo(sweep + 26, TRACK_Y);
    ctx.lineTo(sweep + 60, TRACK_Y);
    ctx.lineTo(sweep + 34, TRACK_Y + TRACK_H);
    ctx.closePath();
    ctx.fill();
    if (bar.flash > 0) {
      ctx.fillStyle = `rgba(255, 250, 230, ${0.75 * bar.flash})`;
      ctx.fillRect(TRACK_X, TRACK_Y, fillW, TRACK_H);
    }
    ctx.restore();
  }
  // Küçük hedefte her yoldaş bir bölme.
  if (!road && goal <= 50 && goal > 1) {
    ctx.fillStyle = "rgba(27, 20, 36, 0.55)";
    for (let i = 1; i < goal; i++) ctx.fillRect(Math.round(TRACK_X + (TRACK_W * i) / goal) - 1, TRACK_Y, 3, TRACK_H);
  }

  // Aşamalar: yolun üstünde elmas (ulaşılan altın, sıradaki nabız atar).
  const cy = TRACK_Y + TRACK_H / 2;
  for (const m of milestones) {
    const mx = TRACK_X + TRACK_W * barPosition(m.value, goal, road);
    const reached = !mystery && bar.value >= m.value;
    const isNext = next === m;
    const r = isNext ? 11 + 2 * Math.sin(t * 5) : 9;
    diamond(ctx, mx, cy, r, reached ? GOLD : isNext ? "#8fe9ff" : "#3a4f68");
  }
  // Yolun ucunda hedef: büyük elmas ve sayı.
  if (road) {
    const gx = TRACK_X + TRACK_W + 22;
    diamond(ctx, gx, cy, 15, !mystery && bar.value >= goal ? GOLD : "#2a3b52", INK);
    ctx.fillStyle = GOLD;
    ctx.fillRect(gx - 2, cy - 9, 4, 18);
  }
  // Dolgunun ucunda parlayan baş.
  if (fillW > 0) {
    const hx = TRACK_X + fillW;
    const glow = ctx.createRadialGradient(hx, cy, 0, hx, cy, 40);
    const pulse = 0.55 + 0.25 * Math.sin(t * 6) + 0.4 * bar.flash;
    glow.addColorStop(0, `rgba(255, 246, 214, ${Math.min(1, pulse)})`);
    glow.addColorStop(1, "rgba(255, 246, 214, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(hx - 40, cy - 40, 80, 80);
    diamond(ctx, hx, cy, 8, WHITE);
  }
  // Dolunca "+N" yukarı süzülür.
  if (bar.flash > 0 && (bar.gained ?? 0) > 0) {
    const hx = TRACK_X + fillW;
    ctx.globalAlpha = Math.min(1, bar.flash * 1.6);
    ctx.textAlign = "center";
    ctx.font = `700 44px ${FONT}`;
    outlinedText(ctx, `+${formatCount(bar.gained ?? 0)}`, Math.min(hx + 30, BAR_X + BAR_W - 60), TRACK_Y + 70 - (1 - bar.flash) * 30, GOLD, 9);
  }
  ctx.restore();
}

// ── "Dur, adını bul" listesi ───────────────────────────────────────

const LIST_TOP = 470;
const LIST_BOTTOM = 1150;
const LIST_X = 70;
const LIST_W = REEL.width - LIST_X * 2;
/** Bundan fazla ad sığmaz: son satırda "+N yoldaş daha" yazar. */
const LIST_MAX = 120;

function drawList(ctx: CanvasRenderingContext2D, content: Extract<OverlayContent, { kind: "liste" }>, presence: number, local: number) {
  ctx.save();
  ctx.fillStyle = `rgba(8, 14, 26, ${0.8 * presence})`;
  ctx.fillRect(0, 0, REEL.width, REEL.height);
  ctx.globalAlpha = presence;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  // Başlığın solunda durdurma işareti (iki çubuk): "videoyu durdur".
  ctx.font = `700 92px ${FONT}`;
  const title = upper(content.title || "DUR! ADINI BUL");
  const tw = Math.min(ctx.measureText(title).width, 860);
  const px = REEL.width / 2 - tw / 2 - 74;
  ctx.fillStyle = INK;
  ctx.fillRect(px - 6, 262, 64, 88);
  ctx.fillStyle = WHITE;
  ctx.fillRect(px + 2, 270, 18, 72);
  ctx.fillRect(px + 32, 270, 18, 72);
  outlinedText(ctx, title, REEL.width / 2 + 34, 306, GOLD, 14);
  if (content.sub.trim()) {
    ctx.font = `600 42px ${FONT}`;
    outlinedText(ctx, wrapText(ctx, content.sub, 900, 1)[0] ?? "", REEL.width / 2, 398, WHITE, 8);
  }

  const all = content.names;
  const overflow = all.length > LIST_MAX ? all.length - (LIST_MAX - 1) : 0;
  const names: (ListedName & { more?: boolean })[] = overflow ? [...all.slice(0, LIST_MAX - 1), { name: `+${formatCount(overflow)} yoldaş daha`, cls: null, more: true }] : all;
  if (names.length) {
    const cols = names.length <= 12 ? 2 : names.length <= 45 ? 3 : 4;
    const rows = Math.ceil(names.length / cols);
    const lineH = Math.min(68, (LIST_BOTTOM - LIST_TOP) / rows);
    const size = Math.max(18, Math.floor(lineH * 0.66));
    const colW = LIST_W / cols;
    // Adlar sütun sütun, yukarıdan aşağı sırayla belirir (en çok 1,4 saniyede hepsi).
    const step = Math.min(0.05, 1.4 / names.length);
    ctx.font = `700 ${size}px ${FONT}`;
    names.forEach((n, i) => {
      const k = Math.min(1, Math.max(0, (local - 0.25 - i * step) / 0.18));
      if (k <= 0) return;
      const col = Math.floor(i / rows);
      const row = i % rows;
      const x = LIST_X + col * colW + colW / 2;
      const y = LIST_TOP + row * lineH + lineH / 2;
      ctx.globalAlpha = presence * k;
      const color = n.more ? SOFT : n.cls ? CLASS_COLORS[n.cls] : WHITE;
      outlinedText(ctx, wrapText(ctx, n.name, colW - 16, 1)[0] ?? "", x, y, color, Math.max(4, Math.round(size / 6)));
    });
  }
  ctx.restore();
}

/** Günlük bölüm katmanlarını çizer: ad plakaları en altta, sonra kapak, şeritler ve paneller. */
export function drawEpisodeLayer(ctx: CanvasRenderingContext2D, frame: EpisodeFrame) {
  if (frame.tags && frame.tags.list.length) drawTags(ctx, frame.tags.list, frame.tags.presence);

  let top = 330;
  const covered = frame.overlays.some((o) => o.content.kind === "kapak");
  if (frame.bar && !covered) {
    drawBar(ctx, frame.bar);
    top += BAR_SHIFT;
  }
  for (const o of frame.overlays) {
    if (o.content.kind === "kapak") top = Math.max(top, drawCover(ctx, o.content, o.presence));
  }
  const ribbons = frame.overlays.filter((o) => o.content.kind === "serit");
  let ribbonY = Math.max(top - 70, 262);
  for (const o of ribbons) {
    if (o.content.kind !== "serit") continue;
    drawRibbon(ctx, o.content, ribbonY, o.presence);
    ribbonY += RIBBON_H + 18;
  }
  if (ribbons.length) top = Math.max(top, ribbonY + 20);

  let y = top;
  for (const o of frame.overlays) {
    const content = o.content;
    if (content.kind === "kapak" || content.kind === "serit" || content.kind === "liste") continue;
    ctx.save();
    const { height, draw } = layoutPanel(ctx, content);
    if (y + height <= PANEL_FLOOR) {
      withPresence(ctx, o.presence, REEL.width / 2, y + height / 2, () => draw(y, o.local));
      y += height + GAP;
    }
    ctx.restore();
  }

  // Liste her şeyin üstünde (ekranı karartır).
  for (const o of frame.overlays) if (o.content.kind === "liste") drawList(ctx, o.content, o.presence, o.local);
}

// ── Portal geçişi ──────────────────────────────────────────────────

/** Geçiş çeyrek çözünürlükte çizilip keskin büyütülür (piksel görünümü). */
const PORTAL_SCALE = 4;
const PW = REEL.width / PORTAL_SCALE;
const PH = REEL.height / PORTAL_SCALE;
let portalCanvas: HTMLCanvasElement | null = null;

const RUNE = "#8fe9ff";
const RUNE_DEEP = "#3fc6ff";
const MOTE = "#ffe9a8";
const LIGHT = "rgba(236, 251, 255,";

/** Sabit sözde rastgele (aynı karede aynı kıvılcım). */
const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * Portal geçişi (overlays.ts → portalAt). phase −1 → 0: Kut Kapısı'nın runik halkası ekranın ortasında açılıp büyür,
 * kıvılcımlar içine çekilir, ekran ışığa boğulur. 0 → 1: yeni sahne ışığın içinden çıkar, halka ekranın dışına
 * taşar, kıvılcımlar dışarı saçılır.
 */
export function drawPortal(ctx: CanvasRenderingContext2D, phase: number, t: number) {
  if (!portalCanvas) {
    portalCanvas = document.createElement("canvas");
    portalCanvas.width = PW;
    portalCanvas.height = PH;
  }
  const p = portalCanvas.getContext("2d");
  if (!p) return;
  p.clearRect(0, 0, PW, PH);
  const cx = PW / 2;
  const cy = PH * 0.46;
  const before = phase < 0;
  const k = before ? 1 + phase : phase;
  const far = Math.hypot(PW, PH) / 2 + 12;

  // Halkanın yarıçapı ve ışığın yoğunluğu
  const r = before ? 6 + far * 0.95 * k ** 2.4 : far * (0.95 + 0.7 * k);
  const white = before ? Math.min(1, Math.max(0, (k - 0.45) / 0.5)) ** 1.6 : Math.max(0, 1 - k / 0.7) ** 1.4;
  const ringAlpha = before ? Math.min(1, k * 4) : Math.max(0, 1 - k / 0.55);

  // Halkanın içi: ortası beyaz, kenarı buz mavisi ışık
  if (before) {
    const inner = p.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, r));
    inner.addColorStop(0, `${LIGHT} ${0.55 + 0.45 * k})`);
    inner.addColorStop(0.7, `rgba(159, 232, 255, ${0.35 + 0.5 * k})`);
    inner.addColorStop(1, `rgba(63, 198, 255, ${0.5 + 0.4 * k})`);
    p.fillStyle = inner;
    p.beginPath();
    p.arc(cx, cy, r, 0, Math.PI * 2);
    p.fill();
    // İçeride dönen sarmal kollar
    p.fillStyle = `${LIGHT} ${0.7})`;
    for (let arm = 0; arm < 3; arm++) {
      for (let s = 0; s < 40; s++) {
        const f = s / 40;
        const a = arm * ((Math.PI * 2) / 3) + f * 4.2 + t * 4;
        const rr = r * f * 0.95;
        const size = 1 + Math.round(f * 2);
        p.fillRect(Math.round(cx + Math.cos(a) * rr), Math.round(cy + Math.sin(a) * rr), size, size);
      }
    }
  }

  // Runik halka: dönen, kesik kesik parlayan taşlar
  if (ringAlpha > 0) {
    p.save();
    p.globalAlpha = ringAlpha;
    const thick = before ? 3 + Math.round(k * 4) : 7;
    const steps = Math.max(24, Math.round(r * 1.6));
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2 + t * 1.8;
      const band = Math.floor(((i / steps) * 18 + t * 6) % 3);
      const wob = Math.sin(a * 5 + t * 7) * 1.5;
      const x = Math.round(cx + Math.cos(a) * (r + wob));
      const y = Math.round(cy + Math.sin(a) * (r + wob));
      p.fillStyle = "#123049";
      p.fillRect(x - 1, y - 1, thick + 2, thick + 2);
      p.fillStyle = band === 0 ? "#ffffff" : band === 1 ? RUNE : RUNE_DEEP;
      p.fillRect(x, y, thick, thick);
    }
    p.restore();
  }

  // Kıvılcımlar: önce halkaya çekilir, sonra dışarı saçılır
  const count = 70;
  for (let i = 0; i < count; i++) {
    const seed = hash(i);
    const a = seed * Math.PI * 2 + (before ? t * (0.6 + hash(i + 9) * 0.8) : 0);
    const life = (hash(i + 3) + t * (0.7 + hash(i + 5))) % 1;
    const dist = before ? far * (1.1 - life) * (0.6 + 0.6 * hash(i + 7)) + r * 0.2 : far * (0.1 + k * (0.6 + hash(i + 7) * 1.1));
    const alpha = before ? Math.min(1, k * 3) * (0.4 + 0.6 * life) : Math.max(0, 1 - k / (0.6 + 0.4 * hash(i + 11)));
    if (alpha <= 0.02) continue;
    const x = Math.round(cx + Math.cos(a) * dist);
    const y = Math.round(cy + Math.sin(a) * dist * 1.1);
    p.globalAlpha = alpha;
    p.fillStyle = i % 3 === 0 ? MOTE : i % 3 === 1 ? "#ffffff" : RUNE;
    if (i % 4 === 0) {
      // Artı biçimli büyük kıvılcım
      p.fillRect(x - 2, y, 5, 1);
      p.fillRect(x, y - 2, 1, 5);
    } else {
      p.fillRect(x, y, 2, 2);
    }
  }
  p.globalAlpha = 1;

  // Ekranı kaplayan ışık
  if (white > 0) {
    p.fillStyle = `${LIGHT} ${white})`;
    p.fillRect(0, 0, PW, PH);
  }

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(portalCanvas, 0, 0, REEL.width, REEL.height);
  ctx.restore();
}
