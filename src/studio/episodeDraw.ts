/**
 * GÜNLÜK BÖLÜM KATMANLARI — kompozitörün 1080 × 1920 tuvaline çizilir (compositor.ts → drawReelFrame):
 *
 *   ad plakaları  karakterlerin başının üstünde ad (seçilen adla) ve @kullanıcı adı, sınıf renginde
 *   kapak         üstte "OBA-TALES · 5. GÜN" ve bölümün adı (damganın yerine)
 *   şerit         damganın altında kayarak gelen renkli tek satır
 *   paneller      dünün kararı, sayaç, kural ve soru: üstten alta, aynı anda açık olanlar alt alta dizilir
 *
 * Yazılar altyazının (y ≈ 1240) üstünde kalır; sığmayan panel çizilmez. Hepsi açılırken hafifçe büyür ve belirir.
 */
import type { ClassId } from "../types";
import { CLASS_COLORS, FONT, GOLD, INK, REEL, WHITE, framedPanel, outlinedText, wrapText } from "./canvasKit";
import { countValue, type ActiveOverlay, type OverlayContent, type Tone } from "./overlays";

export interface ScreenTag {
  /** Tuvaldeki yer: karakterin başının üstü. */
  x: number;
  y: number;
  name: string;
  handle: string;
  cls: ClassId | null;
}

export interface EpisodeFrame {
  overlays: ActiveOverlay[];
  tags: { list: ScreenTag[]; presence: number } | null;
  /** Kapak yazısı açıkken üstteki OBA-TALES damgası çizilmez (kapak onu içerir). */
  hideStamp: boolean;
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

function drawTags(ctx: CanvasRenderingContext2D, tags: readonly ScreenTag[], presence: number) {
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  ctx.save();
  ctx.globalAlpha = presence;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  // Uzaktakiler (ekranda yukarıda) önce: yakındakiler üstte kalır.
  for (const tag of [...tags].sort((a, b) => a.y - b.y)) {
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

type PanelContent = Extract<OverlayContent, { kind: "karar" | "sayac" | "kural" | "soru" }>;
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
  }
}

/** Günlük bölüm katmanlarını çizer: ad plakaları en altta, sonra kapak, şeritler ve paneller. */
export function drawEpisodeLayer(ctx: CanvasRenderingContext2D, frame: EpisodeFrame) {
  if (frame.tags && frame.tags.list.length) drawTags(ctx, frame.tags.list, frame.tags.presence);

  let top = 330;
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
    if (content.kind === "kapak" || content.kind === "serit") continue;
    ctx.save();
    const { height, draw } = layoutPanel(ctx, content);
    if (y + height <= PANEL_FLOOR) {
      withPresence(ctx, o.presence, REEL.width / 2, y + height / 2, () => draw(y, o.local));
      y += height + GAP;
    }
    ctx.restore();
  }
}
