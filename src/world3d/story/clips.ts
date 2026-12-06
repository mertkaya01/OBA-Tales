/**
 * KLİPLER — her iskeletli modelin taşıdığı ortak repertuvar (scripts/blender/kahraman_iskelet.py → CLIPS).
 *
 *   · Günlük hareketlerin hepsi herkeste: kahraman, kişiye özel yoldaş ya da takipçi, her model aynı klipleri aynı
 *     uzunlukta oynar. Kim ne zaman hangisini oynar, gün düzenleri bilir (daySchedule.ts, yoldasLife.ts, leisure.ts).
 *   · Dövüş kliplerinin uzunluğu donanıma göre değişir (combat.ts → COMBAT_LENGTH).
 *   · Uzunlukları model testleri denetler (heroModel.test.ts, yoldasModel.test.ts).
 */

/** Günlük kliplerin uzunluğu (saniye; her modelde aynı). */
export const DAILY_CLIP_LENGTH = {
  // Gün düzeni
  bosta: 2.4,
  yuru: 1.0,
  kos: 0.62,
  balta: 1.3,
  yay: 2.6,
  topla: 2.2,
  tasi: 1.1,
  otur: 3.0,
  sohbet: 3.0,
  selam: 1.8,
  esne: 3.0,
  cadir: 1.6,
  yika: 2.6,
  sinsi: 1.6,
  // Boş vakit: ısınma, silah bakımı, yıldız gözlemi, ocak başında alev dansı.
  isinma: 3.2,
  bileme: 4.0,
  gozlem: 4.0,
  "alev-dansi": 3.6,
  // Av: iz sürme, pusu, diz çöküp nişan, göğe nişan, hızlı atış, avın başında saygı, sırtlama, asma.
  iz: 4.0,
  pusu: 2.4,
  "diz-nisan": 3.6,
  "gok-nisan": 2.8,
  "cabuk-atis": 1.3,
  saygi: 3.0,
  sirtla: 2.4,
  as: 2.2,
  // Kamp: uyku, kazan başı, kopuz, nöbet, tuzak, çekiç.
  uyu: 4.5,
  kazan: 2.4,
  kopuz: 2.0,
  nobet: 6.0,
  tuzak: 2.4,
  cekic: 1.1,
} as const;
export type DailyClip = keyof typeof DAILY_CLIP_LENGTH;
export const DAILY_CLIPS = Object.keys(DAILY_CLIP_LENGTH) as readonly DailyClip[];

/** Dövüş klipleri: hazır duruş, geri sıçrama, zafer, iki vuruş, imza ve savunma yeteneği (combat.ts). */
export const COMBAT_CLIPS = ["hazir", "kacis", "zafer", "saldiri1", "saldiri2", "yetenek", "koruma"] as const;
export type CombatClip = (typeof COMBAT_CLIPS)[number];

export type Clip = DailyClip | CombatClip;
export const ALL_CLIPS: readonly Clip[] = [...DAILY_CLIPS, ...COMBAT_CLIPS];

/** Bir kez bitip son karesinde kalan klipler; diğerleri döngüdür. */
export const ONE_SHOT_CLIPS: ReadonlySet<Clip> = new Set<Clip>(["esne", "kacis", "zafer", "saldiri1", "saldiri2", "yetenek", "koruma", "sirtla", "as"]);
