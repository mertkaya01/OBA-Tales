/**
 * REEL KOMPOZİTÖRÜ — 1080 × 1920 tuvale bir kare çizer:
 *   3D dünya (piksel piksel 3 kat büyütülmüş) · üstte OBA-TALES damgası · ortada kelime kelime piksel altyazı ·
 *   gerektiğinde kural kartı · altta imza (@hesap) · akın reelinde boss'un Öfke çubuğu, perde başlığı ve anılan adlar
 *
 * Yazılar platformların arayüzüyle çakışmasın diye "güvenli alanda" durur (üstte ve altta pay bırakılır).
 * Kayıt bu tuvalden alınır: ekranda görülen, videoda çıkanla aynıdır.
 */
import type { ClassId } from "../types";
import { CLASS_COLORS, FONT, GOLD, INK, REEL, WHITE, framedPanel, outlinedText, panel, wrapWords } from "./canvasKit";
import { drawEpisodeLayer, drawPortal, type EpisodeFrame } from "./episodeDraw";
import type { CaptionState, CardState } from "./reel";

export { REEL } from "./canvasKit";

/** Akın reelinin göstergesi (Akın Günü'nün o anı). */
export interface RaidOverlay {
  boss: string;
  /** 0–100. */
  rage: number;
  title: string;
  caption: string;
  /** Ekrandaki haberler; age = beliren haberin yaşı (saniye). */
  callouts: { text: string; cls: ClassId | null; age: number }[];
}

export interface ReelOverlay {
  caption: CaptionState | null;
  card: CardState | null;
  /** Alttaki imza, ör. "@oba.tales". */
  signature: string;
  raid?: RaidOverlay | null;
  /** Damganın üstüne, kart ve altyazının altına çizilen ek katman (ör. yetenek paneli). */
  extra?: ((ctx: CanvasRenderingContext2D) => void) | null;
  /** Günlük bölüm: ad plakaları ve kapak, karar, sayaç, şerit, kural, soru katmanları. */
  episode?: EpisodeFrame | null;
  /** Sahneler arası portal geçişi (overlays.ts → portalAt): dünyanın üstüne, yazıların altına çizilir. */
  portal?: { phase: number; t: number } | null;
}

function drawCaption(ctx: CanvasRenderingContext2D, caption: CaptionState) {
  ctx.font = `700 70px ${FONT}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const lines = wrapWords(ctx, caption.words, 900);
  const lineHeight = 92;
  const top = 1240 - ((lines.length - 1) * lineHeight) / 2;
  const space = ctx.measureText(" ").width;
  let index = 0;
  lines.forEach((line, row) => {
    const width = ctx.measureText(line.join(" ")).width;
    let x = (REEL.width - width) / 2;
    const y = top + row * lineHeight;
    for (const word of line) {
      const wordWidth = ctx.measureText(word).width;
      if (index < caption.shown) {
        const newest = index === caption.shown - 1;
        // Yeni kelime hafifçe büyüyerek "pat" diye belirir.
        const pop = newest ? 1 + Math.max(0, 0.18 - caption.age) : 1;
        ctx.save();
        ctx.translate(x + wordWidth / 2, y);
        ctx.scale(pop, pop);
        outlinedText(ctx, word, -wordWidth / 2, 0, newest ? GOLD : WHITE);
        ctx.restore();
      }
      x += wordWidth + space;
      index++;
    }
  });
}

function drawCard(ctx: CanvasRenderingContext2D, { card, presence }: CardState) {
  const width = 860;
  const height = 130 + card.lines.length * 74;
  const x = (REEL.width - width) / 2;
  const y = 330;
  ctx.save();
  ctx.globalAlpha = presence;
  // Açılırken hafifçe büyür.
  const scale = 0.9 + 0.1 * presence;
  ctx.translate(REEL.width / 2, y + height / 2);
  ctx.scale(scale, scale);
  ctx.translate(-REEL.width / 2, -(y + height / 2));

  // Piksel çerçeve: dış altın, iç koyu çizgi
  framedPanel(ctx, x, y, width, height);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 58px ${FONT}`;
  outlinedText(ctx, card.title, REEL.width / 2, y + 72, GOLD, 10);
  ctx.font = `600 44px ${FONT}`;
  card.lines.forEach((line, i) => outlinedText(ctx, line, REEL.width / 2, y + 150 + i * 74, WHITE, 8));
  ctx.restore();
}

function drawRaid(ctx: CanvasRenderingContext2D, raid: RaidOverlay) {
  // Üstte boss ve Öfke çubuğu (damganın altında).
  const x = 110;
  const w = REEL.width - 220;
  panel(ctx, x, 248, w, 112);
  ctx.textBaseline = "middle";
  ctx.font = `700 42px ${FONT}`;
  ctx.textAlign = "left";
  outlinedText(ctx, raid.boss, x + 28, 290, WHITE, 8);
  ctx.textAlign = "right";
  outlinedText(ctx, raid.rage > 0 ? `ÖFKE ${raid.rage}` : "SAKİN", x + w - 28, 290, raid.rage > 0 ? "#ff8a5c" : GOLD, 8);
  ctx.fillStyle = INK;
  ctx.fillRect(x + 28, 322, w - 56, 22);
  const fill = (w - 56 - 6) * (raid.rage / 100);
  if (fill > 0) {
    const gradient = ctx.createLinearGradient(x + 31, 0, x + 31 + fill, 0);
    gradient.addColorStop(0, "#e5562b");
    gradient.addColorStop(1, "#f6d36f");
    ctx.fillStyle = gradient;
    ctx.fillRect(x + 31, 325, fill, 16);
  }

  // Anılan yoldaşlar: sağda, kayarak gelir ve 4,5 saniye sonra söner.
  ctx.font = `700 40px ${FONT}`;
  ctx.textAlign = "right";
  raid.callouts.forEach((callout, i) => {
    const slide = Math.min(1, callout.age / 0.25);
    const fade = Math.min(1, Math.max(0, (4.5 - callout.age) / 0.5));
    const y = 760 + i * 92;
    const width = Math.min(900, ctx.measureText(callout.text).width + 56);
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate((1 - slide) * 260, 0);
    panel(ctx, REEL.width - 60 - width, y - 38, width, 76, 0.82);
    outlinedText(ctx, callout.text, REEL.width - 88, y, callout.cls ? CLASS_COLORS[callout.cls] : GOLD, 8);
    ctx.restore();
  });

  // Perde başlığı ve açıklaması: altyazının yerinde.
  ctx.textAlign = "center";
  ctx.font = `700 80px ${FONT}`;
  outlinedText(ctx, raid.title, REEL.width / 2, 1190, GOLD, 14);
  ctx.font = `600 40px ${FONT}`;
  wrapWords(ctx, raid.caption.split(/\s+/), 900).forEach((line, row) => outlinedText(ctx, line.join(" "), REEL.width / 2, 1280 + row * 52, WHITE, 8));
}

/** Bir reel karesi: kaynak (WebGL tuvali) keskin büyütülür, üstüne yazılar çizilir. */
export function drawReelFrame(ctx: CanvasRenderingContext2D, source: CanvasImageSource, overlay: ReelOverlay) {
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(source, 0, 0, REEL.width, REEL.height);
  if (overlay.portal) drawPortal(ctx, overlay.portal.phase, overlay.portal.t);

  // Üst damga (günlük bölümün kapak yazısı açıkken onun içinde yazar)
  if (!overlay.episode?.hideStamp) {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `700 54px ${FONT}`;
    outlinedText(ctx, "OBA-TALES", REEL.width / 2, 190, GOLD, 10);
  }

  if (overlay.raid) drawRaid(ctx, overlay.raid);
  overlay.extra?.(ctx);
  if (overlay.episode) drawEpisodeLayer(ctx, overlay.episode);
  if (overlay.card) drawCard(ctx, overlay.card);
  if (overlay.caption) drawCaption(ctx, overlay.caption);

  if (overlay.signature) {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `700 40px ${FONT}`;
    outlinedText(ctx, overlay.signature, REEL.width / 2, 1560, WHITE, 8);
  }
}

/** Yazı tipinin tuvalde kullanılabilir olmasını bekler (ilk karede yedek yazı tipi görünmesin). */
export async function ensureReelFonts(): Promise<void> {
  try {
    await Promise.all([document.fonts.load(`700 70px ${FONT}`), document.fonts.load(`600 44px ${FONT}`)]);
  } catch {
    // Yazı tipi yüklenemezse yedek yazı tipiyle devam edilir.
  }
}
