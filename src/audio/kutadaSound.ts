/**
 * KUTADA'NIN SESLERİ — adada olup biteni duyurur (Web Audio, kodla üretilir; ses dosyası yok).
 *
 *   sürekli  ocak (uğultu ve çıtırtı), rüzgâr, gece cırcır böcekleri, ateş başında sohbet mırıltısı
 *   olay     balta "tok"u, kuş cıvıltısı, yayın gıcırtısı ve tıngırtısı, okun saplanması; avda geyiğin soluğu ve
 *            toynakları, havalanan kuşların kanatları, tavşanın ayak vuruşu; kampta kazanın fokurtusu, akşam kopuz,
 *            gece horlama; av vakti başlarken av borusu; demircinin örsü, köprüde ve yapıda çekiç; ateş başında
 *            gülüşme; istife düşen odunların tokluğu; ocağa odun atılınca alevin harlaması
 *
 * Seviye ve sağ-sol dengesi sahneden gelir (KutadaSoundDirector): ses, kameranın baktığı yere yakınsa duyulur,
 * ekranın solundaysa soldan gelir. Tarayıcılar sesi ancak bir tıklamadan sonra başlatır: hep bir düğmeyle açılır.
 */

export interface SoundBeds {
  /** Ocak (0–1) ve ekrandaki yeri (−1 sol … 1 sağ). */
  fire: number;
  firePan: number;
  wind: number;
  crickets: number;
  /** Ateş başında sohbet mırıltısı (0–1: kaç kişinin konuştuğu ve uzaklık) ve ekrandaki yeri. */
  chatter: number;
  chatterPan: number;
}

export function soundSupported(): boolean {
  return typeof window !== "undefined" && typeof window.AudioContext === "function";
}

export class KutadaSound {
  readonly ctx: AudioContext;
  private readonly master: GainNode;
  private readonly noise: AudioBuffer;
  private readonly fireGain: GainNode;
  private readonly firePan: StereoPannerNode;
  private readonly windGain: GainNode;
  private readonly cricketGain: GainNode;
  private readonly chatterGain: GainNode;
  private readonly chatterPan: StereoPannerNode;
  private chatterLevel = 0;
  private readonly timers: number[] = [];
  private readonly sources: AudioScheduledSourceNode[] = [];
  private closed = false;

  constructor() {
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0;
    this.master.gain.setTargetAtTime(0.9, this.ctx.currentTime, 0.6);
    const limiter = this.ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.ratio.value = 5;
    this.master.connect(limiter);
    limiter.connect(this.ctx.destination);

    this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    // Ocak: alçak uğultu + rastgele çıtırtılar, ikisi de aynı seviye ve sağ-sol düğümünden.
    this.firePan = this.ctx.createStereoPanner();
    this.firePan.connect(this.master);
    this.fireGain = this.gainNode(0, this.firePan);
    const rumble = this.loopNoise();
    const rumbleFilter = this.filter("lowpass", 260, 0.7);
    rumble.connect(rumbleFilter);
    rumbleFilter.connect(this.gainNode(0.5, this.fireGain));
    this.every(70, () => {
      if (Math.random() < 0.38) this.crackle();
    });

    // Rüzgâr: bant geçiren gürültü, frekansı yavaşça gezinir.
    this.windGain = this.gainNode(0, this.master);
    const wind = this.loopNoise();
    const windFilter = this.filter("bandpass", 420, 0.6);
    wind.connect(windFilter);
    windFilter.connect(this.windGain);
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoDepth = this.gainNode(180, windFilter.frequency);
    lfo.connect(lfoDepth);
    lfo.start();
    this.sources.push(lfo);

    // Cırcır böcekleri: tiz bir ton, üçlü vuruşlarla açılıp kapanır.
    this.cricketGain = this.gainNode(0, this.master);
    const tone = this.ctx.createOscillator();
    tone.frequency.value = 4400;
    const chirpGate = this.gainNode(0, this.cricketGain);
    tone.connect(chirpGate);
    tone.start();
    this.sources.push(tone);
    // Sohbet mırıltısı: uzaktan, boğuk hece hece konuşma (kelimeler seçilmez); konuşan çoksa heceler sıklaşır.
    this.chatterPan = this.ctx.createStereoPanner();
    this.chatterPan.connect(this.master);
    this.chatterGain = this.gainNode(0, this.chatterPan);
    this.every(80, () => {
      if (this.chatterLevel > 0.01 && Math.random() < 0.3 + 0.5 * this.chatterLevel) this.syllable();
    });

    this.every(620, () => {
      const t = this.ctx.currentTime + 0.02;
      for (let k = 0; k < 3; k++) {
        const s = t + k * 0.055 + Math.random() * 0.01;
        chirpGate.gain.setValueAtTime(0, s);
        chirpGate.gain.linearRampToValueAtTime(0.05, s + 0.012);
        chirpGate.gain.linearRampToValueAtTime(0, s + 0.04);
      }
    });
  }

  async resume(): Promise<void> {
    if (this.ctx.state !== "running") await this.ctx.resume();
  }

  /** Sesi yavaşça kısıp kapatır. */
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.timers.forEach((t) => window.clearInterval(t));
    this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
    await new Promise((r) => window.setTimeout(r, 450));
    this.sources.forEach((s) => {
      try {
        s.stop();
      } catch {
        // zaten durmuş
      }
    });
    await this.ctx.close();
  }

  /** Sürekli seslerin seviyeleri (her karede çağrılabilir; geçiş yumuşaktır). */
  setBeds(beds: SoundBeds): void {
    const t = this.ctx.currentTime;
    this.fireGain.gain.setTargetAtTime(beds.fire * 0.55, t, 0.25);
    this.firePan.pan.setTargetAtTime(Math.max(-1, Math.min(1, beds.firePan)), t, 0.25);
    this.windGain.gain.setTargetAtTime(beds.wind * 0.18, t, 0.8);
    this.cricketGain.gain.setTargetAtTime(beds.crickets, t, 0.8);
    this.chatterLevel = beds.chatter;
    this.chatterGain.gain.setTargetAtTime(Math.min(1, beds.chatter) * 0.5, t, 0.6);
    this.chatterPan.pan.setTargetAtTime(Math.max(-1, Math.min(1, beds.chatterPan)), t, 0.4);
  }

  /** Ateş başında biri güler: "ha-ha-ha", perdesi düşerek (voice 0–1: kalından inceye). */
  laugh(level: number, pan: number, voice = 0.5): void {
    if (level < 0.01) return;
    const out = this.voice(level * 0.55, pan);
    const base = 140 + voice * 150;
    const count = 3 + Math.floor(Math.random() * 3);
    let t = this.ctx.currentTime + 0.01;
    for (let k = 0; k < count; k++) {
      const length = 0.08 + Math.random() * 0.04;
      const pitch = base * (1.12 - k * 0.05) * (0.97 + Math.random() * 0.06);
      const osc = this.ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(pitch, t);
      osc.frequency.linearRampToValueAtTime(pitch * 0.88, t + length);
      // "a" sesi: iki ses yolu (formant) ve biraz nefes.
      const f1 = this.filter("bandpass", 780, 3);
      const f2 = this.filter("bandpass", 1250, 4);
      osc.connect(f1);
      osc.connect(f2);
      const loud = 0.9 * (1 - (k / count) * 0.5);
      f1.connect(this.env(t, loud, 0.012, length, out));
      f2.connect(this.env(t, loud * 0.5, 0.012, length, out));
      osc.start(t);
      osc.stop(t + length + 0.1);
      const breath = this.burst(t, length);
      const air = this.filter("bandpass", 1500, 1);
      breath.connect(air);
      air.connect(this.env(t, 0.18, 0.01, length, out));
      t += length + 0.05 + Math.random() * 0.03;
    }
  }

  /** İstife bir bağ odun bırakılır: kütükler tok tok düşer, yerine oturur. */
  logs(level: number, pan: number): void {
    if (level < 0.01) return;
    const out = this.voice(level * 0.5, pan);
    let t = this.ctx.currentTime + 0.005;
    const count = 2 + (Math.random() < 0.5 ? 1 : 0);
    for (let k = 0; k < count; k++) {
      const knock = this.ctx.createOscillator();
      const f = 130 + Math.random() * 70;
      knock.frequency.setValueAtTime(f, t);
      knock.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.1);
      knock.connect(this.env(t, 0.8 * (1 - k * 0.25), 0.002, 0.12, out));
      knock.start(t);
      knock.stop(t + 0.18);
      const wood = this.burst(t, 0.05);
      const band = this.filter("bandpass", 650 + Math.random() * 450, 2);
      wood.connect(band);
      band.connect(this.env(t, 0.5 * (1 - k * 0.2), 0.001, 0.06, out));
      t += 0.07 + Math.random() * 0.08;
    }
    const settle = this.burst(t, 0.2);
    const low = this.filter("lowpass", 320, 0.8);
    settle.connect(low);
    low.connect(this.env(t, 0.3, 0.01, 0.2, out));
  }

  /** Ocağa odun atılır: alev bir an harlar (boğuk bir "huff"), sonra sık sık çıtırdar. */
  feed(level: number, pan: number): void {
    if (level < 0.01) return;
    const out = this.voice(level * 0.5, pan);
    const t = this.ctx.currentTime + 0.005;
    const air = this.burst(t, 0.6);
    const low = this.filter("lowpass", 250, 0.8);
    low.frequency.setValueAtTime(250, t);
    low.frequency.linearRampToValueAtTime(900, t + 0.15);
    low.frequency.exponentialRampToValueAtTime(300, t + 0.6);
    air.connect(low);
    low.connect(this.env(t, 0.5, 0.08, 0.5, out));
    for (let k = 0; k < 10; k++) {
      const at = t + 0.05 + Math.random() * 0.9;
      const tick = this.burst(at, 0.02);
      const high = this.filter("highpass", 1800 + Math.random() * 2500, 0.8);
      tick.connect(high);
      high.connect(this.env(at, 0.12 + Math.random() * 0.25, 0.001, 0.02 + Math.random() * 0.03, out));
    }
  }

  /** Balta gövdeye iner: kuru, tok bir vuruş. */
  axe(level: number, pan: number): void {
    if (level < 0.01) return;
    const t = this.ctx.currentTime + 0.005;
    const out = this.voice(level, pan);
    const thump = this.ctx.createOscillator();
    thump.frequency.setValueAtTime(170, t);
    thump.frequency.exponentialRampToValueAtTime(70, t + 0.12);
    thump.connect(this.env(t, 0.9, 0.002, 0.14, out));
    thump.start(t);
    thump.stop(t + 0.2);
    const crack = this.burst(t, 0.06);
    const band = this.filter("bandpass", 900 + Math.random() * 300, 1.4);
    crack.connect(band);
    band.connect(this.env(t, 0.7, 0.001, 0.07, out));
  }

  /** Örs: demirin örse çarpışı; parlak, uzun çınlayan metal (uyumsuz kısmi sesler) ve kısa bir vuruş. */
  anvil(level: number, pan: number): void {
    if (level < 0.01) return;
    const t = this.ctx.currentTime + 0.005;
    const out = this.voice(level * 0.55, pan);
    for (const [freq, gain, decay] of [
      [1180, 0.5, 0.9],
      [2650, 0.28, 0.6],
      [3920, 0.16, 0.4],
      [5310, 0.08, 0.25],
    ] as const) {
      const osc = this.ctx.createOscillator();
      osc.frequency.setValueAtTime(freq * (0.98 + Math.random() * 0.04), t);
      osc.connect(this.env(t, gain, 0.001, decay, out));
      osc.start(t);
      osc.stop(t + decay + 0.1);
    }
    const hit = this.burst(t, 0.03);
    const high = this.filter("highpass", 2500, 0.7);
    hit.connect(high);
    high.connect(this.env(t, 0.6, 0.001, 0.03, out));
  }

  /** Çekiç: tahtaya (kalas, iskele) çakılan kısa, tok vuruş. */
  hammer(level: number, pan: number): void {
    if (level < 0.01) return;
    const t = this.ctx.currentTime + 0.005;
    const out = this.voice(level * 0.8, pan);
    const knock = this.ctx.createOscillator();
    knock.frequency.setValueAtTime(320, t);
    knock.frequency.exponentialRampToValueAtTime(140, t + 0.06);
    knock.connect(this.env(t, 0.8, 0.001, 0.08, out));
    knock.start(t);
    knock.stop(t + 0.12);
    const tick = this.burst(t, 0.03);
    const band = this.filter("bandpass", 1600, 1.6);
    tick.connect(band);
    band.connect(this.env(t, 0.5, 0.001, 0.04, out));
  }

  /** Kuş cıvıltısı: iki-dört kısa, kayan nota. */
  chirp(level: number, pan: number): void {
    if (level < 0.01) return;
    const out = this.voice(level * 0.35, pan);
    const notes = 2 + Math.floor(Math.random() * 3);
    let t = this.ctx.currentTime + 0.01;
    const base = 2600 + Math.random() * 1400;
    for (let k = 0; k < notes; k++) {
      const osc = this.ctx.createOscillator();
      osc.type = "sine";
      const f = base * (0.9 + Math.random() * 0.3);
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * (1.2 + Math.random() * 0.4), t + 0.07);
      osc.connect(this.env(t, 0.6, 0.005, 0.08, out));
      osc.start(t);
      osc.stop(t + 0.1);
      t += 0.09 + Math.random() * 0.05;
    }
  }

  /** Yay bırakılır: kirişin tıngırtısı ve okun vızıltısı. */
  bow(level: number, pan: number): void {
    if (level < 0.01) return;
    const t = this.ctx.currentTime + 0.005;
    const out = this.voice(level, pan);
    const string = this.ctx.createOscillator();
    string.type = "triangle";
    string.frequency.setValueAtTime(210, t);
    string.frequency.exponentialRampToValueAtTime(180, t + 0.25);
    string.connect(this.env(t, 0.5, 0.002, 0.25, out));
    string.start(t);
    string.stop(t + 0.3);
    const whoosh = this.burst(t + 0.02, 0.3);
    const band = this.filter("bandpass", 1800, 2);
    band.frequency.setValueAtTime(2400, t);
    band.frequency.exponentialRampToValueAtTime(900, t + 0.3);
    whoosh.connect(band);
    band.connect(this.env(t + 0.02, 0.35, 0.03, 0.25, out));
  }

  /** Ok saplanır (toprağa ya da ava): boğuk bir vuruş. */
  thud(level: number, pan: number): void {
    if (level < 0.01) return;
    const t = this.ctx.currentTime + 0.005;
    const out = this.voice(level, pan);
    const hit = this.burst(t, 0.08);
    const low = this.filter("lowpass", 500, 0.8);
    hit.connect(low);
    low.connect(this.env(t, 0.9, 0.001, 0.09, out));
  }

  /** Yay gerilir: ahşabın ve kirişin kısa gıcırtısı. */
  draw(level: number, pan: number): void {
    if (level < 0.01) return;
    const t = this.ctx.currentTime + 0.005;
    const out = this.voice(level * 0.5, pan);
    const creak = this.ctx.createOscillator();
    creak.type = "sawtooth";
    creak.frequency.setValueAtTime(95, t);
    creak.frequency.linearRampToValueAtTime(140, t + 0.5);
    const band = this.filter("bandpass", 900, 6);
    creak.connect(band);
    band.connect(this.env(t, 0.25, 0.15, 0.45, out));
    creak.start(t);
    creak.stop(t + 0.7);
  }

  /** Geyik ürker: burnundan sert bir soluk. */
  snort(level: number, pan: number): void {
    if (level < 0.01) return;
    const t = this.ctx.currentTime + 0.005;
    const out = this.voice(level * 0.8, pan);
    for (const [at, length] of [[0, 0.16], [0.22, 0.12]] as const) {
      const breath = this.burst(t + at, length);
      const band = this.filter("bandpass", 650, 1.2);
      breath.connect(band);
      band.connect(this.env(t + at, 0.7, 0.01, length, out));
    }
  }

  /** Dörtnala kaçış: yere vuran toynakların dağınık tıkırtısı. */
  hooves(level: number, pan: number, count = 8): void {
    if (level < 0.01) return;
    const out = this.voice(level * 0.7, pan);
    let t = this.ctx.currentTime + 0.01;
    for (let k = 0; k < count; k++) {
      const hit = this.burst(t, 0.04);
      const low = this.filter("lowpass", 700 + Math.random() * 300, 1);
      hit.connect(low);
      low.connect(this.env(t, 0.6 * (1 - k / (count + 2)), 0.001, 0.05, out));
      t += k % 2 ? 0.17 : 0.07;
    }
  }

  /** Kuşlar birden havalanır: kanat pırpırı ve telaşlı cıvıltılar. */
  flap(level: number, pan: number): void {
    if (level < 0.01) return;
    const out = this.voice(level * 0.6, pan);
    let t = this.ctx.currentTime + 0.005;
    for (let k = 0; k < 10; k++) {
      const wing = this.burst(t, 0.035);
      const band = this.filter("bandpass", 1300 + Math.random() * 900, 0.9);
      wing.connect(band);
      band.connect(this.env(t, 0.5, 0.003, 0.04, out));
      t += 0.045 + Math.random() * 0.03;
    }
    this.chirp(level * 1.4, pan);
    window.setTimeout(() => this.chirp(level, pan), 180);
  }

  /** Tavşan sezince arka ayağını yere vurur. */
  thump(level: number, pan: number): void {
    if (level < 0.01) return;
    const t = this.ctx.currentTime + 0.005;
    const out = this.voice(level * 0.6, pan);
    const osc = this.ctx.createOscillator();
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(55, t + 0.08);
    osc.connect(this.env(t, 0.8, 0.002, 0.09, out));
    osc.start(t);
    osc.stop(t + 0.12);
  }

  /** Kazan fokurdar: alçak, yuvarlak bir kabarcık. */
  bubble(level: number, pan: number): void {
    if (level < 0.01) return;
    const t = this.ctx.currentTime + 0.005;
    const out = this.voice(level * 0.35, pan);
    const osc = this.ctx.createOscillator();
    osc.type = "sine";
    const f = 220 + Math.random() * 160;
    osc.frequency.setValueAtTime(f, t);
    osc.frequency.exponentialRampToValueAtTime(f * 1.9, t + 0.06);
    osc.connect(this.env(t, 0.5, 0.004, 0.07, out));
    osc.start(t);
    osc.stop(t + 0.1);
  }

  /** Kopuz teli: kısa, tınılı bir nota (frekans ezgiden gelir). */
  pluck(level: number, pan: number, frequency: number): void {
    if (level < 0.01) return;
    const t = this.ctx.currentTime + 0.005;
    const out = this.voice(level * 0.45, pan);
    for (const [mult, gain] of [[1, 0.6], [2, 0.25], [3, 0.1]] as const) {
      const osc = this.ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(frequency * mult, t);
      osc.connect(this.env(t, gain, 0.004, 0.9 / mult, out));
      osc.start(t);
      osc.stop(t + 1);
    }
  }

  /** Uyuyan biri hafifçe horlar: alçak, titrek bir soluk. */
  snore(level: number, pan: number): void {
    if (level < 0.01) return;
    const t = this.ctx.currentTime + 0.005;
    const out = this.voice(level * 0.3, pan);
    const breath = this.burst(t, 0.9);
    const low = this.filter("lowpass", 260, 3);
    const flutter = this.ctx.createOscillator();
    flutter.frequency.value = 28;
    const depth = this.gainNode(120, low.frequency);
    flutter.connect(depth);
    flutter.start(t);
    flutter.stop(t + 1);
    breath.connect(low);
    low.connect(this.env(t, 0.5, 0.35, 0.55, out));
  }

  /** Av borusu: boynuzdan iki uzun, bir kısa ses (av vakti başlar). Alçak, buğulu; perde nefesle hafif kayar. */
  horn(level: number, pan: number): void {
    if (level < 0.01) return;
    const start = this.ctx.currentTime + 0.01;
    const out = this.voice(level * 0.5, pan);
    const notes: readonly [number, number, number][] = [
      [0, 1.1, 196],
      [1.25, 1.1, 196],
      [2.5, 0.55, 247],
      [3.1, 1.6, 196],
    ];
    for (const [at, length, freq] of notes) {
      const t = start + at;
      const body = this.ctx.createOscillator();
      body.type = "sawtooth";
      body.frequency.setValueAtTime(freq * 0.97, t);
      body.frequency.linearRampToValueAtTime(freq, t + 0.12);
      body.frequency.linearRampToValueAtTime(freq * 0.985, t + length);
      const tone = this.filter("lowpass", 900, 1.2);
      tone.frequency.setValueAtTime(500, t);
      tone.frequency.linearRampToValueAtTime(1300, t + 0.15);
      tone.frequency.linearRampToValueAtTime(800, t + length);
      body.connect(tone);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.5, t + 0.1);
      g.gain.setValueAtTime(0.45, t + length - 0.15);
      g.gain.exponentialRampToValueAtTime(0.0001, t + length + 0.25);
      tone.connect(g);
      g.connect(out);
      body.start(t);
      body.stop(t + length + 0.3);
    }
  }

  // ── yardımcılar ──
  private gainNode(value: number, to: AudioNode | AudioParam): GainNode {
    const g = this.ctx.createGain();
    g.gain.value = value;
    g.connect(to as AudioNode);
    return g;
  }

  private filter(type: BiquadFilterType, frequency: number, q: number): BiquadFilterNode {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = q;
    return f;
  }

  private loopNoise(): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.loopStart = Math.random();
    src.start(0, Math.random() * 1.5);
    this.sources.push(src);
    return src;
  }

  private burst(t: number, length: number): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.start(t, Math.random() * 1.5, length + 0.05);
    return src;
  }

  private env(t: number, level: number, attack: number, decay: number, out: AudioNode): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(out);
    return g;
  }

  /** Tek seferlik bir ses için seviye ve sağ-sol düğümü (kısa sürede kendiliğinden atılır). */
  private voice(level: number, pan: number): AudioNode {
    const panner = this.ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    panner.connect(this.master);
    return this.gainNode(Math.min(1, level), panner);
  }

  /** Mırıltının bir hecesi: kayan perdeli bir ses, iki ses yolundan (rastgele ünlü), boğuk (uzaktan). */
  private syllable(): void {
    const t = this.ctx.currentTime + Math.random() * 0.04;
    const length = 0.07 + Math.random() * 0.16;
    const pitch = 105 + Math.random() * 130;
    const osc = this.ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(pitch, t);
    osc.frequency.linearRampToValueAtTime(pitch * (0.85 + Math.random() * 0.3), t + length);
    const f1 = this.filter("bandpass", 350 + Math.random() * 500, 4);
    const f2 = this.filter("bandpass", 900 + Math.random() * 900, 5);
    const muffle = this.filter("lowpass", 1300, 0.7);
    osc.connect(f1);
    osc.connect(f2);
    f1.connect(muffle);
    f2.connect(this.gainNode(0.5, muffle));
    muffle.connect(this.env(t, 0.9, 0.03, length, this.chatterGain));
    osc.start(t);
    osc.stop(t + length + 0.1);
  }

  private crackle(): void {
    const t = this.ctx.currentTime + Math.random() * 0.05;
    const tick = this.burst(t, 0.03);
    const high = this.filter("highpass", 1800 + Math.random() * 2500, 0.8);
    tick.connect(high);
    high.connect(this.env(t, 0.25 + Math.random() * 0.6, 0.001, 0.02 + Math.random() * 0.04, this.fireGain));
  }

  private every(ms: number, fn: () => void): void {
    this.timers.push(window.setInterval(fn, ms));
  }
}
