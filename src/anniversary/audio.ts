/**
 * Tiny Web Audio synth for the Anniversary Quiz.
 *
 * Every sound is generated in the browser (no audio files, nothing to load,
 * nothing for the CSP to allow). The first user gesture unlocks the context;
 * the mute preference is persisted in localStorage and shared by every screen.
 */

export type SoundName =
  | 'tap'
  | 'select'
  | 'next'
  | 'back'
  | 'lock'
  | 'join'
  | 'message'
  | 'revealClick'
  | 'scoreTick'
  | 'scoreReveal'
  | 'celebrate'
  | 'cakeReady'
  | 'knife'
  | 'blow'
  | 'confetti'
  | 'activity'
  | 'timer'
  | 'timerTick'
  | 'timeUp'
  | 'done'
  | 'finale'
  | 'firework'
  | 'again'
  | 'error';

const SOUND_KEY = 'love.sound.v1';

type ToneOptions = {
  freq: number;
  to?: number;
  type?: OscillatorType;
  at?: number;
  dur?: number;
  gain?: number;
  attack?: number;
  pan?: number;
};

type NoiseOptions = {
  at?: number;
  dur?: number;
  gain?: number;
  type?: BiquadFilterType;
  from?: number;
  to?: number;
  q?: number;
};

class LoveAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private muted = false;
  private lastFirework = 0;

  constructor() {
    if (typeof window === 'undefined') return;
    try {
      this.muted = window.localStorage.getItem(SOUND_KEY) === 'muted';
    } catch {
      this.muted = false;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      window.localStorage.setItem(SOUND_KEY, muted ? 'muted' : 'on');
    } catch {
      // ignore
    }
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.85, this.ctx.currentTime, 0.02);
    }
  }

  toggle(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /** Call from a user gesture to satisfy autoplay policies. */
  unlock(): void {
    if (typeof window === 'undefined') return;
    try {
      const ctx = this.ensure();
      if (ctx && ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    } catch {
      // audio is a nice-to-have, never let it break the experience
    }
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;
    const Ctor: typeof AudioContext | undefined =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    const ctx = new Ctor();
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.85;
    master.connect(ctx.destination);
    this.ctx = ctx;
    this.master = master;

    // 1.2 s of white noise for whooshes, knife slices, confetti and fireworks.
    const length = Math.floor(ctx.sampleRate * 1.2);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    this.noise = buffer;
    return ctx;
  }

  private tone(o: ToneOptions): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const t0 = ctx.currentTime + (o.at ?? 0);
    const dur = o.dur ?? 0.25;
    const peak = o.gain ?? 0.06;
    const attack = o.attack ?? 0.008;

    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(Math.max(20, o.freq), t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(g);
    if (o.pan && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, o.pan));
      g.connect(panner);
      panner.connect(master);
    } else {
      g.connect(master);
    }
    osc.start(t0);
    osc.stop(t0 + dur + 0.06);
  }

  private noiseBurst(o: NoiseOptions): void {
    const ctx = this.ctx;
    const master = this.master;
    const buffer = this.noise;
    if (!ctx || !master || !buffer) return;
    const t0 = ctx.currentTime + (o.at ?? 0);
    const dur = o.dur ?? 0.3;
    const peak = o.gain ?? 0.08;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = o.type ?? 'bandpass';
    filter.Q.value = o.q ?? 0.8;
    filter.frequency.setValueAtTime(Math.max(40, o.from ?? 1200), t0);
    if (o.to) filter.frequency.exponentialRampToValueAtTime(Math.max(40, o.to), t0 + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(t0, Math.random() * 0.4);
    src.stop(t0 + dur + 0.06);
  }

  /** A soft music-box bell: fundamental + shimmering partial. */
  private bell(freq: number, at = 0, gain = 0.05, dur = 0.55): void {
    this.tone({ freq, at, dur, gain, type: 'sine', attack: 0.006 });
    this.tone({ freq: freq * 2.01, at, dur: dur * 0.55, gain: gain * 0.32, type: 'sine' });
    this.tone({ freq: freq * 3.98, at, dur: dur * 0.28, gain: gain * 0.12, type: 'sine' });
  }

  play(name: SoundName, param = 0): void {
    if (this.muted || typeof window === 'undefined') return;
    let ctx: AudioContext | null = null;
    try {
      ctx = this.ensure();
    } catch {
      return;
    }
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);

    try {
      switch (name) {
        case 'tap':
          this.tone({ freq: 720, to: 960, dur: 0.07, gain: 0.035, type: 'triangle' });
          break;

        case 'select':
          this.bell(880, 0, 0.045, 0.22);
          this.bell(1318.5, 0.055, 0.04, 0.3);
          break;

        case 'next':
          this.noiseBurst({ from: 500, to: 2600, dur: 0.22, gain: 0.035, type: 'bandpass', q: 1.2 });
          this.tone({ freq: 587, to: 784, dur: 0.18, gain: 0.045, type: 'triangle', at: 0.04 });
          break;

        case 'back':
          this.tone({ freq: 660, to: 440, dur: 0.16, gain: 0.04, type: 'triangle' });
          break;

        case 'lock':
          this.tone({ freq: 130, to: 70, dur: 0.28, gain: 0.16, type: 'sine' });
          this.bell(1046.5, 0.06, 0.045, 0.5);
          this.bell(1318.5, 0.13, 0.04, 0.55);
          this.noiseBurst({ from: 3200, to: 700, dur: 0.3, gain: 0.028, type: 'bandpass', q: 0.7 });
          break;

        case 'join':
          [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.bell(f, i * 0.075, 0.05, 0.5));
          this.noiseBurst({ from: 1800, to: 5200, dur: 0.5, gain: 0.018, type: 'bandpass', q: 0.6, at: 0.12 });
          break;

        case 'message':
          this.bell(1174.7, 0, 0.04, 0.4);
          this.bell(1568, 0.12, 0.034, 0.45);
          break;

        case 'revealClick':
          this.tone({ freq: 72, to: 46, dur: 0.2, gain: 0.2, type: 'sine' });
          this.tone({ freq: 68, to: 44, dur: 0.22, gain: 0.16, type: 'sine', at: 0.19 });
          this.bell(880, 0.05, 0.045, 0.6);
          break;

        case 'scoreTick': {
          const f = 620 + Math.max(0, Math.min(1, param)) * 760;
          this.tone({ freq: f, dur: 0.05, gain: 0.028, type: 'sine' });
          break;
        }

        case 'scoreReveal':
          [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568].forEach((f, i) =>
            this.bell(f, i * 0.085, 0.055, 0.7)
          );
          [523.25, 659.25, 783.99, 1046.5].forEach((f) =>
            this.tone({ freq: f, at: 0.5, dur: 1.3, gain: 0.028, type: 'triangle', attack: 0.06 })
          );
          this.noiseBurst({ from: 2200, to: 6500, dur: 0.9, gain: 0.026, type: 'bandpass', q: 0.7, at: 0.42 });
          break;

        case 'celebrate':
          [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.bell(f, i * 0.09, 0.06, 0.6));
          [523.25, 659.25, 783.99, 1046.5].forEach((f) =>
            this.tone({ freq: f, at: 0.38, dur: 1.1, gain: 0.032, type: 'triangle', attack: 0.05 })
          );
          this.noiseBurst({ from: 3000, to: 7000, dur: 0.6, gain: 0.03, type: 'highpass', at: 0.36 });
          [1568, 2093, 2637].forEach((f, i) => this.bell(f, 0.75 + i * 0.11, 0.03, 0.4));
          break;

        case 'cakeReady':
          this.tone({ freq: 300, to: 920, dur: 0.09, gain: 0.06, type: 'sine' });
          this.bell(1318.5, 0.07, 0.045, 0.35);
          break;

        case 'knife':
          this.noiseBurst({ from: 5200, to: 700, dur: 0.42, gain: 0.075, type: 'bandpass', q: 1.0 });
          this.tone({ freq: 190, to: 85, dur: 0.22, gain: 0.11, type: 'sine', at: 0.26 });
          this.noiseBurst({ from: 900, to: 320, dur: 0.5, gain: 0.05, type: 'lowpass', q: 0.5, at: 0.42 });
          break;

        case 'blow':
          this.noiseBurst({ from: 800, to: 260, dur: 0.45, gain: 0.05, type: 'lowpass', q: 0.4 });
          break;

        case 'confetti':
          this.tone({ freq: 220, to: 60, dur: 0.13, gain: 0.12, type: 'sine' });
          this.noiseBurst({ from: 2800, to: 500, dur: 0.55, gain: 0.065, type: 'bandpass', q: 0.6 });
          [1046.5, 1318.5, 1568, 2093].forEach((f, i) => this.bell(f, 0.08 + i * 0.055, 0.03, 0.4));
          break;

        case 'activity':
          [392, 523.25, 659.25, 783.99].forEach((f, i) =>
            this.tone({ freq: f, at: i * 0.07, dur: 0.2, gain: 0.055, type: 'triangle' })
          );
          this.bell(1046.5, 0.28, 0.04, 0.4);
          break;

        case 'timer':
          this.bell(783.99, 0, 0.05, 0.35);
          this.bell(1046.5, 0.12, 0.05, 0.4);
          break;

        case 'timerTick':
          this.tone({ freq: 980, dur: 0.06, gain: 0.04, type: 'sine' });
          break;

        case 'timeUp':
          [659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => this.bell(f, i * 0.1, 0.055, 0.6));
          this.noiseBurst({ from: 1800, to: 5200, dur: 0.55, gain: 0.03, type: 'bandpass', q: 0.6, at: 0.05 });
          break;

        case 'done':
          this.bell(783.99, 0, 0.05, 0.45);
          this.bell(1046.5, 0.09, 0.05, 0.5);
          this.bell(1318.5, 0.18, 0.05, 0.6);
          [523.25, 659.25].forEach((f) => this.tone({ freq: f, at: 0.2, dur: 0.7, gain: 0.035, type: 'triangle', attack: 0.04 }));
          break;

        case 'finale':
          this.noiseBurst({ from: 600, to: 5200, dur: 0.7, gain: 0.032, type: 'bandpass', q: 0.7 });
          [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => this.bell(f, i * 0.1, 0.06, 0.75));
          [523.25, 659.25, 783.99, 1046.5].forEach((f) =>
            this.tone({ freq: f, at: 0.5, dur: 1.6, gain: 0.035, type: 'triangle', attack: 0.06 })
          );
          [1318.5, 1568, 2093, 2637].forEach((f, i) => this.bell(f, 0.95 + i * 0.12, 0.035, 0.5));
          this.noiseBurst({ from: 3200, to: 8000, dur: 0.9, gain: 0.026, type: 'highpass', at: 0.9 });
          break;

        case 'firework': {
          const now = Date.now();
          if (now - this.lastFirework < 140) return;
          this.lastFirework = now;
          this.noiseBurst({ from: 1500, to: 260, dur: 0.5, gain: 0.026, type: 'bandpass', q: 0.6 });
          this.noiseBurst({ from: 4200, to: 5200, dur: 0.3, gain: 0.018, type: 'highpass', at: 0.06 });
          break;
        }

        case 'again':
          this.tone({ freq: 523, to: 392, dur: 0.16, gain: 0.045, type: 'triangle' });
          this.noiseBurst({ from: 500, to: 2800, dur: 0.3, gain: 0.03, type: 'bandpass', q: 1, at: 0.12 });
          [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.bell(f, 0.2 + i * 0.07, 0.05, 0.5));
          break;

        case 'error':
          this.tone({ freq: 260, to: 200, dur: 0.14, gain: 0.05, type: 'triangle' });
          this.tone({ freq: 220, to: 170, dur: 0.16, gain: 0.05, type: 'triangle', at: 0.12 });
          break;

        default:
          break;
      }
    } catch {
      // Sound must never interrupt the celebration.
    }
  }
}

export const audio = new LoveAudio();
