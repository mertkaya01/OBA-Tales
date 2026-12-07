/**
 * ŞU AN NE YAPIYOR? — karakter kartındaki canlı satır: "Şu an ateş başında sohbet ediyor · 01:00'de yatağına geçer".
 *
 *   · Kahramanın (daySchedule.ts) ya da yoldaşın (yoldasLife.ts) gün çizelgesinden okunur; ikisi de her parçasında
 *     "ne yaptığını" (activity) taşır.
 *   · Yoldayken gittiği işle söylenir ("ağaç kesmeye gidiyor"); bir işin arasındaki kısa yürüyüşler o işten sayılır.
 *   · Sıradaki iş, bugünkü çizelgede şimdiki işten sonra gelen ilk başka iştir; gün biterse yarının ilk başka işi (her
 *     gün aynı düzende yaşandığı için bugünkü çizelgenin başından) söylenir.
 *
 * Saf fonksiyonlardır; testleri liveStatus.test.ts içinde.
 */
import { clockWithSuffix } from "../../lib/text";
import { formatHour } from "../living/sky";
import { DAY_SECONDS } from "./storyClock";

interface StatusSegment {
  t0: number;
  t1: number;
  clip: string;
  activity: string;
}

interface ActivityWords {
  /** Şimdi: "ağaç kesiyor". */
  now: string;
  /** Oraya giderken: "ağaç kesmeye" (+ "gidiyor"). */
  to: string;
  /** Sırada: "ağaç kesmeye gider" (saatin arkasından). */
  then: string;
}

const w = (now: string, to: string, then: string): ActivityWords => ({ now, to, then });

/** Kahramanların ve yoldaşların işleri (iki çizelgenin adları çoğunlukla ortak). */
export const ACTIVITY_WORDS: Readonly<Record<string, ActivityWords>> = {
  // Ortak
  uyku: w("yatağında uyuyor", "yatağına", "yatağına geçer"),
  sabah: w("güne hazırlanıyor", "güne hazırlanmaya", "güne hazırlanır"),
  ates: w("ateş başında oturuyor", "ateş başına", "ateş başına geçer"),
  su: w("su taşıyor", "su almaya", "su taşımaya gider"),
  av: w("avda", "ava", "ava çıkar"),
  iz: w("iz sürüyor", "iz sürmeye", "iz sürmeye çıkar"),
  talim: w("talim yapıyor", "talime", "talime çıkar"),
  nobet: w("nöbette", "nöbete", "nöbete geçer"),
  // Kahramanlar
  uyanis: w("uyanıyor", "çadırından çıkmaya", "uyanır"),
  odun: w("ağaç kesiyor", "ağaç kesmeye", "ağaç kesmeye gider"),
  tasima: w("odun taşıyor", "odun taşımaya", "odun taşımaya başlar"),
  toplama: w("çalı ve ot topluyor", "toplamaya", "çalı ve ot toplamaya çıkar"),
  kurutma: w("eti kurutuyor", "kurutma direğine", "eti kurutmaya geçer"),
  // Yoldaşlar
  yemek: w("ateş başında yemek yiyor", "yemeğe", "yemeğe oturur"),
  "odun-tasi": w("odun taşıyor", "odun taşımaya", "odun taşımaya başlar"),
  "odun-kes": w("ağaç kesiyor", "ağaç kesmeye", "ağaç kesmeye gider"),
  meyve: w("meyve topluyor", "meyve toplamaya", "meyve toplamaya gider"),
  tuzak: w("tuzak kuruyor", "tuzak kurmaya", "tuzak kurmaya gider"),
  ot: w("ot topluyor", "ot toplamaya", "ot toplamaya gider"),
  kazan: w("kazanı karıştırıyor", "kazanın başına", "kazanın başına geçer"),
  kopuz: w("kopuz çalıyor", "ateş başına", "kopuzunu alır"),
  sifa: w("kut ateşi töreninde", "kut ateşi törenine", "kut ateşi törenine gider"),
  demirci: w("örste demir dövüyor", "örsün başına", "örsün başına geçer"),
  kopru: w("Kadim Kemer'i onarıyor", "Kadim Kemer'e", "Kadim Kemer'e gider"),
  yapi: w("yeni yapıyı kuruyor", "yapının başına", "yapının başına gider"),
};

/** O anki klibe göre daha doğru söz (ateş başında oturan konuşuyor mu, çalıyor mu…). */
const CLIP_NOW: Readonly<Record<string, string>> = {
  sohbet: "ateş başında sohbet ediyor",
  kopuz: "kopuz çalıyor",
  "alev-dansi": "ateş başında alev dansı yapıyor",
  gozlem: "yıldızları seyrediyor",
  bileme: "silahını biliyor",
  kazan: "kazanı karıştırıyor",
  uyu: "ateş başında uyukluyor",
};
/** Klibe göre söz yalnızca bu işlerde geçerli (avda "gözlem" yıldız seyri değil, ufku kollamaktır). */
const CLIP_AWARE: ReadonlySet<string> = new Set(["ates", "yemek", "sabah", "kopuz", "kazan"]);

export interface LiveStatus {
  /** "ateş başında sohbet ediyor" */
  now: string;
  /** Sıradaki iş ve başladığı an (günün saniyesi; yarına düşerse DAY_SECONDS'tan büyük). */
  next: { then: string; at: number } | null;
}

interface Run {
  activity: string;
  /** İşin başladığı an: oraya yola çıkılan an. */
  start: number;
}

/** Çizelgeyi işlere böler: yürüyüşler gidilen işe katılır, aynı işin arasındaki yürüyüşler o işten sayılır. */
function runsOf(timeline: readonly StatusSegment[]): Run[] {
  const runs: Run[] = [];
  let walkFrom: number | null = null;
  for (const seg of timeline) {
    if (seg.activity === "yol") {
      walkFrom ??= seg.t0;
      continue;
    }
    if (runs.length === 0 || runs[runs.length - 1].activity !== seg.activity) runs.push({ activity: seg.activity, start: walkFrom ?? seg.t0 });
    walkFrom = null;
  }
  return runs;
}

function segmentIndex(timeline: readonly StatusSegment[], seconds: number): number {
  let lo = 0;
  let hi = timeline.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (timeline[mid].t0 <= seconds) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Çizelgeden şimdiki iş ve sıradaki iş; çizelge boşsa null. */
export function liveStatus(timeline: readonly StatusSegment[], seconds: number): LiveStatus | null {
  if (timeline.length === 0) return null;
  const runs = runsOf(timeline);
  if (runs.length === 0) return null;
  const seg = timeline[segmentIndex(timeline, seconds)];
  // Şimdiki iş: başlangıcı geçilmiş son iş (yürüyüş, gittiği işin başlangıcına sayılır).
  let k = 0;
  for (let i = 0; i < runs.length; i++) if (runs[i].start <= seconds) k = i;
  const run = runs[k];
  const words = ACTIVITY_WORDS[run.activity];
  let now: string;
  if (!words) now = "Kutada'da";
  else if (seg.activity === "yol") now = `${words.to} gidiyor`;
  else now = (CLIP_AWARE.has(run.activity) && CLIP_NOW[seg.clip]) || words.now;

  // Sıradaki: bugünden; yoksa yarının (bugünkü düzenin) ilk başka işi.
  let next: LiveStatus["next"] = null;
  const after = runs.slice(k + 1).find((r) => r.activity !== run.activity && ACTIVITY_WORDS[r.activity]);
  if (after) next = { then: ACTIVITY_WORDS[after.activity].then, at: after.start };
  else {
    const tomorrow = runs.find((r) => r.activity !== run.activity && ACTIVITY_WORDS[r.activity]);
    if (tomorrow) next = { then: ACTIVITY_WORDS[tomorrow.activity].then, at: tomorrow.start + DAY_SECONDS };
  }
  return { now, next };
}

/** Kartta gösterilecek iki parça: "ateş başında sohbet ediyor" ve "01:00'de yatağına geçer". */
export function statusText(status: LiveStatus): { now: string; next: string | null } {
  return { now: status.now, next: status.next ? `${clockWithSuffix(formatHour(status.next.at / 3600), "de")} ${status.next.then}` : null };
}
