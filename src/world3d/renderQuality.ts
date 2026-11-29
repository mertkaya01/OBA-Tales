/**
 * GÖRÜNTÜ KALİTESİ — sitedeki 3D dünyanın çözünürlük kademeleri ve yavaş cihazda kendiliğinden düşme (saf, testli).
 *
 *   kademe 0  dünya pikseli 1 CSS pikseli, cihazın gerçek pikseliyle (telefon ve küçük ekran: en ince ayrıntı)
 *   kademe 1  dünya pikseli 2 CSS pikseli, cihazın gerçek pikseliyle (masaüstü)
 *   kademe 2  eski hâl: tuval CSS çözünürlüğünde (dpr 1), dünya pikseli 2 CSS pikseli (en hafif)
 *
 * Başlangıç: kısa kenarı 600 CSS pikselden küçük ekran kademe 0'dan, diğerleri kademe 1'den başlar. Kareler
 * ortalamada 40 ms'yi (25 kare/sn) aşarsa bir kademe düşülür; görüntü bir an yeniden kurulur.
 * Piksel boyunun cihaz pikseline yuvarlanması: PixelPipeline.tsx → devicePixelSize
 */

export interface RenderLevel {
  /** Bir dünya pikseli kaç CSS pikseli. */
  pixelSize: number;
  /** Tuvalin cihaz piksel oranı. */
  dpr: number;
}

/** Yüksek çözünürlüklü ekranlarda en çok bu orana kadar çizilir (3'ün üstü fark etmez, yalnızca yorar). */
const MAX_DPR = 3;
/** Kısa kenarı bundan küçük ekran telefon sayılır. */
const SMALL_SCREEN = 600;

/**
 * Bir dünya pikselinin cihaz pikseli olarak boyu: CSS boyu × dpr, tam sayıya yuvarlanır (,75 ve üstü yukarı, gerisi
 * aşağı: kararsızlıkta daha ince). %125 ölçekte 2 × 1,25 = 2,5 → 2, %150'de 3, telefonda 1 × 3 = 3.
 */
export function devicePixelSize(pixelSize: number, dpr: number): number {
  return Math.max(1, Math.floor(pixelSize * dpr + 0.25));
}

export function renderLevels(devicePixelRatio: number): RenderLevel[] {
  const dpr = Math.min(MAX_DPR, Math.max(1, devicePixelRatio || 1));
  return [
    { pixelSize: 1, dpr },
    { pixelSize: 2, dpr },
    { pixelSize: 2, dpr: 1 },
  ];
}

/** Adresle seçilen kademe: ?netlik=yuksek | orta | dusuk (karşılaştırmak için); yoksa null. */
const LEVEL_PARAM: Readonly<Record<string, number>> = { yuksek: 0, orta: 1, dusuk: 2 };

export function initialLevel(width: number, height: number, search = ""): number {
  const forced = new URLSearchParams(search).get("netlik");
  if (forced && forced in LEVEL_PARAM) return LEVEL_PARAM[forced];
  return Math.min(width, height) < SMALL_SCREEN ? 0 : 1;
}

/** Adresle kademe seçildiyse yavaşlıkta kendiliğinden düşülmez. */
export function levelForced(search = ""): boolean {
  const forced = new URLSearchParams(search).get("netlik");
  return !!forced && forced in LEVEL_PARAM;
}

/** Kare sürelerini izler: ısınmadan sonra ortalama çok uzunsa "yavaş" der. */
export class FrameMonitor {
  private skipped = 0;
  private total = 0;
  private count = 0;
  private readonly warmup: number;
  private readonly window: number;
  private readonly slowFrame: number;

  constructor(warmup = 45, window = 90, slowFrame = 1 / 25) {
    this.warmup = warmup;
    this.window = window;
    this.slowFrame = slowFrame;
  }

  /** Bir karenin süresi (saniye). Yavaşlık anlaşılınca true döner ve sayaç sıfırlanır. */
  push(delta: number): boolean {
    // Sekme arka plana geçince gelen uzun boşluklar sayılmaz.
    if (!(delta > 0) || delta > 0.5) return false;
    if (this.skipped < this.warmup) {
      this.skipped++;
      return false;
    }
    this.total += delta;
    this.count++;
    if (this.count < this.window) return false;
    const slow = this.total / this.count > this.slowFrame;
    this.reset();
    return slow;
  }

  reset(): void {
    this.skipped = 0;
    this.total = 0;
    this.count = 0;
  }
}
