// Локальная музыка и семпл рулона, остальные эффекты звучат через Web Audio.

const MASTER_LEVEL = 0.74;
const PAPER_BEATS = [
  { rate: 0.94, filter: 2400, gain: 0.53, offset: 0 },
  { rate: 1.00, filter: 2680, gain: 0.48, offset: 0.005 },
  { rate: 1.05, filter: 2900, gain: 0.50, offset: 0.008 },
  { rate: 1.08, filter: 3150, gain: 0.51, offset: 0.002 },
];

async function fetchAudio(name) {
  const response = await fetch(new URL(`../assets/audio/${name}`, import.meta.url));
  if (!response.ok) throw new Error(`Audio asset: ${name} (${response.status})`);
  return response.arrayBuffer();
}

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.musicDuck = null;
    this.muted = false;
    this.musicOn = false;
    this.musicOffset = 0;
    this.musicLevel = 0.66;
    this.musicVoice = null;
    this.lastCoinAt = -Infinity;
    this.lastSmashAt = -Infinity;
    this.noiseBuf = null;
    this.assets = ['chase.mp3', 'roll.wav'].map(name => fetchAudio(name).catch(() => null));
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : MASTER_LEVEL;
    const limiter = this.ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 12;
    limiter.ratio.value = 5;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.11;
    this.master.connect(limiter).connect(this.ctx.destination);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.musicLevel;
    this.musicDuck = this.ctx.createGain();
    this.musicGain.connect(this.musicDuck).connect(this.master);

    // Буфер шума для подката, удара и хэтов.
    const len = Math.floor(this.ctx.sampleRate * 0.5);
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    const [music, pickup] = this.assets.map(asset => asset
      .then(bytes => bytes && this.ctx.decodeAudioData(bytes))
      .catch(() => null));
    this.ready = Promise.all([
      music.then(buffer => {
        this.musicBuffer = buffer;
        this.playMusic();
      }),
      pickup.then(buffer => { this.pickupBuffer = buffer; }),
    ]);
  }

  resume() {
    if (this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : MASTER_LEVEL, this.ctx.currentTime, 0.012);
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  tone(freq, dur = 0.15, type = 'square', gain = 0.18, freqEnd = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  noise(dur = 0.2, gain = 0.16, freq = 900, q = 0.8, delay = 0, attack = 0) {
    if (!this.ctx || this.muted || !this.noiseBuf) return;
    const t = this.ctx.currentTime + delay;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(attack > 0 ? 0.0001 : gain, t);
    if (attack > 0) g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t);
    s.stop(t + dur + 0.02);
  }

  // --- эффекты ---------------------------------------------------------
  coin(step = 0, multiplier = 1) {
    if (!this.ctx || this.muted) return;
    const time = this.ctx.currentTime;
    // Магнит может собрать несколько рулонов одновременно.
    if (time - this.lastCoinAt < 0.060) return;
    this.lastCoinAt = time;
    const beat = PAPER_BEATS[Math.max(0, step - 1) % PAPER_BEATS.length];
    const rate = beat.rate + (multiplier - 1) * 0.012;
    if (!this.pickupBuffer) {
      this.noise(0.105, 0.11, 1430 * rate, 0.72, 0, 0.015);
      this.noise(0.066, 0.063, 2050 * rate, 0.85, 0.043, 0.012);
      return;
    }

    const source = this.ctx.createBufferSource();
    const softener = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    source.buffer = this.pickupBuffer;
    source.playbackRate.value = rate;
    softener.type = 'lowpass';
    softener.frequency.value = beat.filter;
    softener.Q.value = 0.25;
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(beat.gain, time + 0.008);
    source.connect(softener).connect(gain).connect(this.master);
    source.onended = () => {
      source.disconnect();
      softener.disconnect();
      gain.disconnect();
    };
    source.start(time, beat.offset);
  }

  jump() {
    this.noise(0.115, 0.10, 710, 0.75);
    this.tone(187, 0.155, 'sine', 0.14, 390, 0.021);
  }

  roll() {
    this.noise(0.22, 0.18, 1230, 0.8);
    this.noise(0.125, 0.065, 3500, 0.88, 0.035);
  }

  land() {
    this.tone(86, 0.086, 'sine', 0.16, 46);
    this.noise(0.092, 0.11, 410, 0.7);
  }

  sidestep(grounded) {
    this.noise(0.102, grounded ? 0.089 : 0.047, grounded ? 1320 : 2200, 0.84, 0, 0.01);
  }

  edge() {
    this.noise(0.16, 0.19, 540, 1.05);
    this.tone(187, 0.11, 'triangle', 0.14, 79);
    this.noise(0.075, 0.08, 2740, 2.2, 0.015);
  }

  hit(hard = false) {
    this.tone(hard ? 108 : 147, hard ? 0.25 : 0.18, 'triangle', hard ? 0.36 : 0.24, hard ? 43 : 72);
    this.noise(hard ? 0.22 : 0.13, hard ? 0.24 : 0.18, hard ? 370 : 620, 0.79, 0, 0.006);
    this.noise(0.11, 0.12, 1730, 0.88, 0.026, 0.009);
  }

  smash(type) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastSmashAt < 0.075) return;
    this.lastSmashAt = now;
    const duck = this.musicDuck.gain;
    duck.cancelScheduledValues(now);
    duck.setTargetAtTime(0.32, now, 0.018);
    duck.setTargetAtTime(1, now + 0.19, 0.13);

    const wood = type === 'cargo' || type === 'fence';
    this.tone(160, 0.19, 'triangle', 0.55, 62);
    this.noise(0.14, 0.57, wood ? 1350 : 870, 0.72, 0, 0.003);
    this.noise(0.09, 0.41, wood ? 2240 : 1690, 1.15, 0.030, 0.002);
    for (const [i, delay] of [0.062, 0.109, 0.171].entries()) {
      this.noise(0.065 + i * 0.014, 0.29 - i * 0.05, 2140 + i * 370, 1.2, delay, 0.004);
    }
    if (wood) this.tone(340, 0.10, 'triangle', 0.52, 162, 0.012);
    else this.tone(520, 0.17, 'triangle', 0.16, 280, 0.043);
  }

  shield() { this.tone(1150, 0.16, 'triangle', 0.14); this.tone(1720, 0.2, 'triangle', 0.1, null, 0.05); }

  power(name) {
    if (name === 'turbo') {
      this.tone(105, 0.34, 'triangle', 0.22, 420);
      this.noise(0.32, 0.17, 1760, 0.72, 0, 0.024);
      this.tone(440, 0.19, 'sine', 0.12, 740, 0.12);
    } else if (name === 'backpack') {
      this.noise(0.30, 0.17, 980, 0.65, 0, 0.046);
      [420, 560, 700, 900].forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.1, null, i * 0.05));
    } else if (name === 'plunger') {
      this.tone(320, 0.14, 'sine', 0.14, 180);
    } else {
      this.tone(900, 0.16, 'triangle', 0.12, 1300);
    }
  }

  combo(level) {
    const root = [0, 0, 277, 311, 349, 370, 392, 415, 440][level] || 277;
    const notes = level >= 5 ? [1, 1.26, 1.5, 2] : [1, 1.26, 1.5];
    this.noise(0.18, 0.105, 1210, 0.58, 0.024, 0.032);
    notes.forEach((note, index) => {
      this.tone(root * note, index === notes.length - 1 ? 0.27 : 0.16,
        index === 0 ? 'triangle' : 'sine', 0.117, null, 0.035 + index * 0.061);
    });
  }

  caught() {
    [330, 262, 196, 147].forEach((f, i) => this.tone(f, 0.24, 'sawtooth', 0.16, null, i * 0.13));
    this.noise(0.5, 0.1, 300, 0.5, 0.1);
  }

  introRoll(delay = 0) {
    this.noise(0.36, 0.19, 410, 0.8, delay);
    this.tone(134, 0.42, 'triangle', 0.14, 89, delay);
    this.noise(0.20, 0.19, 2380, 2.2, delay + 0.31);
    this.tone(110, 0.12, 'triangle', 0.17, 59, delay + 0.39);
  }

  payment(delay = 0) {
    this.tone(1046, 0.10, 'square', 0.11, null, delay);
    this.tone(523, 0.20, 'triangle', 0.15, 445, delay + 0.11);
  }

  introDash(delay = 0) {
    this.noise(0.32, 0.14, 1360, 1.05, delay);
    this.noise(0.09, 0.14, 420, 1.1, delay + 0.12);
    this.noise(0.08, 0.12, 490, 1.1, delay + 0.40);
    this.noise(0.08, 0.10, 530, 1.1, delay + 0.65);
  }

  door(closed, delay = 0) {
    this.noise(closed ? 0.16 : 0.31, 0.16, closed ? 440 : 1250, 0.75, delay);
    this.tone(closed ? 135 : 290, 0.13, 'triangle', 0.16, closed ? 80 : 210, delay);
  }

  skid(delay = 0) {
    this.noise(0.44, 0.24, 2170, 2.6, delay);
    this.noise(0.41, 0.18, 1460, 1.4, delay + 0.28);
    this.tone(182, 0.72, 'sawtooth', 0.12, 58, delay + 0.08);
  }

  stopSkid(delay = 0) {
    this.noise(0.19, 0.15, 590, 1.3, delay);
    this.tone(86, 0.19, 'triangle', 0.15, 42, delay);
  }

  escaped(delay = 0) {
    [392, 523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.13, null, delay + i * 0.09));
  }

  warning() {
    this.tone(526, 0.14, 'triangle', 0.08, 712);
    this.tone(290, 0.09, 'sine', 0.048, 373, 0.014);
  }

  ui() { this.tone(525, 0.058, 'triangle', 0.10, 610); }

  // --- музыка ----------------------------------------------------------
  startMusic() {
    if (!this.ctx) return;
    this.resume();
    this.musicOn = true;
    this.playMusic();
  }

  playMusic() {
    if (!this.musicOn || !this.musicBuffer || this.musicVoice) return;
    const started = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    const envelope = this.ctx.createGain();
    source.buffer = this.musicBuffer;
    source.loop = true;
    envelope.gain.setValueAtTime(0, started);
    envelope.gain.linearRampToValueAtTime(1, started + 0.19);
    source.connect(envelope).connect(this.musicGain);
    source.start(started, this.musicOffset);
    source.onended = () => { source.disconnect(); envelope.disconnect(); };
    this.musicVoice = { source, envelope, started };
  }

  stopMusic(rewind = false) {
    this.musicOn = false;
    if (this.musicVoice) {
      const { source, envelope, started } = this.musicVoice;
      const now = this.ctx.currentTime;
      this.musicOffset = (this.musicOffset + now - started) % this.musicBuffer.duration;
      envelope.gain.cancelScheduledValues(now);
      envelope.gain.setValueAtTime(Math.min(1, (now - started) / 0.19), now);
      envelope.gain.linearRampToValueAtTime(0, now + 0.16);
      source.stop(now + 0.17);
      this.musicVoice = null;
    }
    if (rewind) {
      this.musicOffset = 0;
      this.lastCoinAt = -Infinity;
      this.lastSmashAt = -Infinity;
      if (this.musicDuck) {
        const now = this.ctx.currentTime;
        this.musicDuck.gain.cancelScheduledValues(now);
        this.musicDuck.gain.setValueAtTime(1, now);
      }
      this.updateMusic(0);
    }
  }

  updateMusic(intensity) {
    if (!this.musicGain) return;
    const level = Math.round((0.66 + intensity * 0.14) * 50) / 50;
    if (this.musicLevel === level) return;
    this.musicLevel = level;
    this.musicGain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.35);
  }
}
