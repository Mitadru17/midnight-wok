import type { AudioSettings } from '../sim/types';

/**
 * Procedural Web Audio synthesizer — zero external MP3 dependencies.
 * Generates layered rain-on-tin ambience, wok sizzle/whoosh, hyoshigi clack + pentatonic chimes,
 * and thermal receipt printer stepper + paper tear SFX.
 */
class MidnightSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private rainStarted = false;
  private settings: AudioSettings = {
    masterVolume: 0.7,
    rainVolume: 0.55,
    sfxVolume: 0.75,
    muted: false,
  };

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.rainGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();

      this.rainGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.applySettings(this.settings);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.rainStarted) {
      this.startRainBed(ctx);
    }
  }

  public applySettings(next: AudioSettings) {
    this.settings = next;
    if (!this.ctx || !this.masterGain || !this.rainGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const master = next.muted ? 0 : next.masterVolume;
    this.masterGain.gain.setTargetAtTime(master, now, 0.04);
    this.rainGain.gain.setTargetAtTime(next.rainVolume * 0.42, now, 0.06);
    this.sfxGain.gain.setTargetAtTime(next.sfxVolume * 0.65, now, 0.04);
  }

  private makePinkNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  private startRainBed(ctx: AudioContext) {
    if (!this.rainGain) return;
    this.rainStarted = true;
    const noiseBuf = this.makePinkNoiseBuffer(ctx, 4.0);

    // Layer 1: Low distant street rain rumble
    const lowSrc = ctx.createBufferSource();
    lowSrc.buffer = noiseBuf;
    lowSrc.loop = true;
    const lowFilter = ctx.createBiquadFilter();
    lowFilter.type = 'lowpass';
    lowFilter.frequency.value = 185;
    lowSrc.connect(lowFilter).connect(this.rainGain);
    lowSrc.start();

    // Layer 2: Patter hitting corrugated tin roof
    const tinSrc = ctx.createBufferSource();
    tinSrc.buffer = noiseBuf;
    tinSrc.loop = true;
    const tinFilter = ctx.createBiquadFilter();
    tinFilter.type = 'bandpass';
    tinFilter.frequency.value = 2200;
    tinFilter.Q.value = 0.85;
    const tinGain = ctx.createGain();
    tinGain.gain.value = 0.52;
    tinSrc.connect(tinFilter).connect(tinGain).connect(this.rainGain);
    tinSrc.start();

    // Subtle slow LFO breeze swelling rain intensity
    const lfo = ctx.createOscillator();
    const lfoAmp = ctx.createGain();
    lfo.frequency.value = 0.12;
    lfoAmp.gain.value = 0.18;
    lfo.connect(lfoAmp).connect(tinGain.gain);
    lfo.start();
  }

  public playWokSizzle(intensity = 1.0) {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.settings.muted) return;
    const now = ctx.currentTime;
    const buf = this.makePinkNoiseBuffer(ctx, 0.35);
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(4200, now + 0.14);
    filter.Q.value = 1.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.28 * intensity, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

    src.connect(filter).connect(gain).connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.34);
  }

  public playFlameWhoosh() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.settings.muted) return;
    const now = ctx.currentTime;
    const buf = this.makePinkNoiseBuffer(ctx, 0.5);
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(220, now);
    filter.frequency.exponentialRampToValueAtTime(1450, now + 0.16);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.45);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.45, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

    src.connect(filter).connect(gain).connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.5);
  }

  public playChime(mutation = false) {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.settings.muted) return;
    const now = ctx.currentTime;
    // Wooden hyoshigi click
    const clack = ctx.createOscillator();
    const clackGain = ctx.createGain();
    clack.type = 'triangle';
    clack.frequency.setValueAtTime(1420, now);
    clack.frequency.exponentialRampToValueAtTime(520, now + 0.035);
    clackGain.gain.setValueAtTime(0.18, now);
    clackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    clack.connect(clackGain).connect(this.sfxGain);
    clack.start(now);
    clack.stop(now + 0.05);

    // Yo-scale pentatonic chime notes
    const scale = [587.33, 659.25, 783.99, 880.0, 987.77, 1174.66];
    const notes = mutation ? [scale[0], scale[2], scale[5]] : [scale[Math.floor(Math.random() * scale.length)]];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t = now + idx * 0.075;
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
      osc.connect(g).connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.68);
    });
  }

  public playReceiptTear() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.settings.muted) return;
    const now = ctx.currentTime;
    // Rapid stepper buzz ticks
    for (let i = 0; i < 6; i++) {
      const t = now + i * 0.032;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = 320 + (i % 2) * 80;
      g.gain.setValueAtTime(0.06, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.022);
      osc.connect(g).connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.025);
    }
    // Paper rip burst
    const buf = this.makePinkNoiseBuffer(ctx, 0.25);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'highpass';
    bp.frequency.value = 2600;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.01, now + 0.18);
    g.gain.linearRampToValueAtTime(0.32, now + 0.22);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    src.connect(bp).connect(g).connect(this.sfxGain);
    src.start(now + 0.18);
    src.stop(now + 0.44);
  }

  public playJump() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.settings.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.11);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playLandSplash() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.settings.muted) return;
    const now = ctx.currentTime;
    const buf = this.makePinkNoiseBuffer(ctx, 0.14);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1600, now);
    bp.frequency.exponentialRampToValueAtTime(700, now + 0.12);
    bp.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    src.connect(bp).connect(g).connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.14);
  }
}

export const soundEngine = new MidnightSoundEngine();
