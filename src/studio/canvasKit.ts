/**
 * REEL TUVAL ARAÇLARI — kompozitörün (compositor.ts) ve günlük bölüm katmanlarının (episodeDraw.ts) ortak yazı tipi,
 * renkleri ve çizim yardımcıları. 1080 × 1920 tuval üzerinde çalışır.
 */
import type { ClassId } from "../types";

export const REEL = { width: 1080, height: 1920 } as const;

export const FONT = '"Pixelify Sans", ui-monospace, monospace';
export const INK = "#1b1424";
export const GOLD = "#f6d36f";
export const WHITE = "#fbf7ef";

/** Sınıf renkleri (index.css'tekilerin videoda okunan açık tonları). */
export const CLASS_COLORS: Readonly<Record<ClassId, string>> = { kalkaneri: "#ff7a66", okyeli: "#7fd0f2", ocakcan: "#ffc45e" };

/** Kelimeleri genişliğe göre satırlara böler. */
export function wrapWords(ctx: CanvasRenderingContext2D, words: readonly string[], maxWidth: number): string[][] {
  const lines: string[][] = [];
  let line: string[] = [];
  for (const word of words) {
    const next = [...line, word];
    if (line.length > 0 && ctx.measureText(next.join(" ")).width > maxWidth) {
      lines.push(line);
      line = [word];
    } else line = next;
  }
  if (line.length > 0) lines.push(line);
  return lines;
}

/** Kalın mürekkep konturlu yazı (piksel oyun altyazısı gibi). */
export function outlinedText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fill: string, outline = 12) {
  ctx.lineJoin = "round";
  ctx.lineWidth = outline;
  ctx.strokeStyle = INK;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

/** Koyu, üstü ve altı altın çizgili panel. */
export function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, alpha = 0.86) {
  ctx.fillStyle = `rgba(13, 27, 46, ${alpha})`;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "rgba(237, 189, 69, 0.85)";
  ctx.fillRect(x, y, w, 5);
  ctx.fillRect(x, y + h - 5, w, 5);
}

/** Piksel çerçeveli kart zemini: koyu dolgu, 8 px altın çerçeve, içte ince mürekkep çizgisi. */
export function framedPanel(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number) {
  ctx.fillStyle = "rgba(13, 27, 46, 0.92)";
  ctx.fillRect(x, y, width, height);
  ctx.fillStyle = "#edbd45";
  for (const [rx, ry, rw, rh] of [
    [x, y, width, 8],
    [x, y + height - 8, width, 8],
    [x, y, 8, height],
    [x + width - 8, y, 8, height],
  ]) {
    ctx.fillRect(rx, ry, rw, rh);
  }
  ctx.fillStyle = INK;
  ctx.fillRect(x + 8, y + 8, width - 16, 4);
}

/** Metni en çok `maxLines` satıra böler; sığmayan son satır "…" ile biter. */
export function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const lines = wrapWords(ctx, text.split(/\s+/).filter(Boolean), maxWidth).map((l) => l.join(" "));
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
  kept[maxLines - 1] = `${last.trimEnd()}…`;
  return kept;
}
