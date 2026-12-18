import { Injectable } from '@angular/core';

const MUTED_KEY = 'portfolio-runner-muted';
const MASTER_GAIN = 0.62;
const MUSIC_GAIN = 0.5;
const ROOT = 43.65;
const CHORDS: Array<[number, number]> = [[0, 3], [8, 4], [5, 3], [7, 4]];
const LEAD_A: number[][] = [[0, 7], [3, 10], [6, 12], [8, 10], [11, 15], [14, 12]];
const LEAD_B: number[][] = [[0, 12], [2, 10], [4, 8], [7, 7], [10, 8], [12, 3], [14, 5]];
const BASS: number[][] = [[0, 5.2, 0], [6, 2.2, 0], [10, 3.4, 12]];
const hz = (semitones: number) => ROOT * Math.pow(2, semitones / 12);
type Tone = {
  type: OscillatorType;
  f: number;
  to?: number;
  glide?: number;
  at: number;
  dur: number;
  gain: number;
  attack?: number;
  detune?: number;
  vib?: number;
  out?: AudioNode;
  send?: boolean;
  music?: boolean;
};
type Noise = { at: number; dur: number; gain: number; type: BiquadFilterType; f: number; to?: number; q?: number; out?: AudioNode; music?: boolean; attack?: number };
type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };

@Injectable({ providedIn: 'root' })
export class RunnerAudio {
  private context?: AudioContext;
  private master?: GainNode;
  private compressor?: DynamicsCompressorNode;
  private musicTimer?: number;
  private musicStep = 0;
  private musicSpeed = 265;
  private musicSession = 0;
  private musicWanted = false;
  private musicPending = false;
  private speedProvider?: () => number;
  private sessionActive = true;
  private pendingSuspend?: Promise<void>;
  private disposed = false;
  private readonly nodes = new Set<AudioScheduledSourceNode>();
  private readonly musicNodes = new Set<AudioScheduledSourceNode>();
  private musicBus?: GainNode;
  private musicFilter?: BiquadFilterNode;
  private padFilter?: BiquadFilterNode;
  private echo?: DelayNode;
  private drive?: WaveShaperNode;
  private pans: AudioNode[] = [];
  private noiseBuffer?: AudioBuffer;
  private musicNext = 0;
  private night = false;
  private tapeTimer?: number;
  private tapeNodes: AudioScheduledSourceNode[] = [];
  private mutedState: boolean;
  private readonly onContextStateChange = () => {
    if (
      !this.disposed &&
      this.sessionActive &&
      this.context?.state === 'running' &&
      this.musicWanted &&
      !this.isMuted() &&
      !document.hidden &&
      !this.isMusicRunning()
    ) {
      this.ensureMusicLoop();
    }
  };

  constructor() {
    let muted = false;
    try {
      muted = window.localStorage.getItem(MUTED_KEY) === '1';
    } catch {}
    this.mutedState = muted;
  }

  isMuted() {
    return this.mutedState;
  }

  isMusicRunning() {
    return this.musicWanted && (this.musicTimer !== undefined || this.musicPending);
  }

  setMuted(muted: boolean) {
    this.mutedState = muted;
    try {
      window.localStorage.setItem(MUTED_KEY, muted ? '1' : '0');
    } catch {}
    if (muted) this.stopMusic();
  }

  unlock() {
    this.disposed = false;
    this.sessionActive = true;
    try {
      const context = this.ensureContext();
      const master = this.master;
      if (!context || !master) return undefined;
      if (this.isResumable(context) && typeof context.resume === 'function') {
        this.pendingSuspend = undefined;
        void Promise.resolve(context.resume())
          .then(() => {
            if (
              !this.disposed &&
              this.sessionActive &&
              this.context === context &&
              context.state === 'running' &&
              this.musicWanted &&
              !this.isMuted() &&
              !document.hidden &&
              !this.isMusicRunning()
            ) {
              this.ensureMusicLoop();
            }
          })
          .catch(() => undefined);
      }
      this.primeContext(context, master);
      if (
        this.musicWanted &&
        !this.isMuted() &&
        !document.hidden &&
        !this.isMusicRunning()
      ) {
        this.ensureMusicLoop();
      }
      return context;
    } catch {
      return undefined;
    }
  }

  playJump() {
    this.sfx((context, at) => {
      this.noise(context, { at, dur: 0.15, gain: 0.12, type: 'bandpass', f: 700, to: 2600, q: 1.2 });
      this.tone(context, { type: 'triangle', f: 420, to: 900, glide: 0.08, at, dur: 0.13, gain: 0.3 });
      this.tone(context, { type: 'square', f: 880, to: 1760, glide: 0.06, at: at + 0.02, dur: 0.07, gain: 0.04 });
    });
  }

  playLand() {
    this.sfx((context, at) => {
      this.tone(context, { type: 'sine', f: 150, to: 50, glide: 0.1, at, dur: 0.15, gain: 0.3 });
      this.noise(context, { at, dur: 0.09, gain: 0.1, type: 'lowpass', f: 900 });
    });
  }

  playDuck() {
    this.sfx((context, at) => {
      this.noise(context, { at, dur: 0.17, gain: 0.16, type: 'bandpass', f: 2200, to: 600, q: 0.8 });
      this.tone(context, { type: 'triangle', f: 240, to: 150, at, dur: 0.09, gain: 0.12 });
    });
  }

  playStep(ducking: boolean) {
    this.sfx((context, at) => {
      if (ducking) this.noise(context, { at, dur: 0.035, gain: 0.03, type: 'highpass', f: 3200 });
      else this.tone(context, { type: 'sine', f: 1900, at, dur: 0.02, gain: 0.025 });
    }, false);
  }

  playMilestone() {
    this.sfx((context, at) => {
      [1046.5, 1318.5, 1568, 2093].forEach((f, index) => {
        this.tone(context, { type: 'square', f, at: at + index * 0.065, dur: 0.1, gain: 0.08 });
        this.tone(context, { type: 'triangle', f: f / 2, at: at + index * 0.065, dur: 0.1, gain: 0.12 });
      });
    });
  }

  playNight(toNight: boolean) {
    this.night = toNight;
    this.sfx((context, at) => {
      this.noise(context, { at, dur: 1.7, gain: 0.06, type: 'bandpass', f: 400, to: 3200, q: 2, attack: 1.2 });
      this.tone(context, { type: 'sine', f: 220, to: toNight ? 110 : 440, at, dur: 1.7, gain: 0.05, attack: 1 });
      try {
        this.padFilter?.frequency.setTargetAtTime(toNight ? 1700 : 900, at, 0.8);
      } catch {}
    }, false);
  }

  playClick() {
    this.sfx((context, at) => {
      this.noise(context, { at, dur: 0.016, gain: 0.1, type: 'highpass', f: 3000 });
      this.tone(context, { type: 'square', f: 1600, at, dur: 0.014, gain: 0.035 });
    }, false);
  }

  playGameOver() {
    this.sfx((context, at) => {
      this.noise(context, { at, dur: 0.38, gain: 0.34, type: 'lowpass', f: 1400, to: 180 });
      this.tone(context, { type: 'sine', f: 110, to: 38, glide: 0.35, at, dur: 0.42, gain: 0.42 });
      this.tone(context, { type: 'square', f: 440, to: 110, glide: 0.55, at: at + 0.06, dur: 0.6, gain: 0.07 });
      this.tone(context, { type: 'triangle', f: 330, to: 82, glide: 0.55, at: at + 0.06, dur: 0.6, gain: 0.2 });
    });
  }

  playNewRecord() {
    this.sfx((context, at) => {
      [523.3, 659.3, 784, 1046.5].forEach((f, index) => {
        const dur = index === 3 ? 0.3 : 0.09;
        this.tone(context, { type: 'triangle', f, at: at + index * 0.095, dur, gain: 0.3 });
        this.tone(context, { type: 'square', f, at: at + index * 0.095, dur, gain: 0.08 });
      });
    });
  }

  startMusic(getSpeed: () => number) {
    this.stopMusic();
    if (this.disposed || this.isMuted() || document.hidden) return;
    this.sessionActive = true;
    this.musicWanted = true;
    this.speedProvider = getSpeed;
    this.musicStep = 0;
    this.musicNext = 0;
    this.musicSpeed = getSpeed();
    this.ensureMusicLoop();
  }

  stopMusic(tape = false) {
    this.musicWanted = false;
    this.musicPending = false;
    this.speedProvider = undefined;
    this.musicSession++;
    if (this.musicTimer !== undefined) {
      window.clearTimeout(this.musicTimer);
      this.musicTimer = undefined;
    }
    this.clearTape();
    const nodes = [...this.musicNodes];
    this.musicNodes.clear();
    const context = this.context;
    const level = this.musicBus?.gain;
    if (tape && context?.state === 'running' && level && typeof level.linearRampToValueAtTime === 'function') {
      const now = context.currentTime;
      try {
        for (const node of nodes) (node as OscillatorNode).detune?.linearRampToValueAtTime(-2400, now + 0.6);
        level.cancelScheduledValues?.(now);
        level.setValueAtTime(MUSIC_GAIN, now);
        level.linearRampToValueAtTime(0.0001, now + 0.6);
      } catch {}
      this.tapeNodes = nodes;
      this.tapeTimer = window.setTimeout(() => {
        this.tapeTimer = undefined;
        this.clearTape();
      }, 650);
      return;
    }
    this.halt(nodes);
    this.restoreBus();
  }

  pauseSession() {
    this.sessionActive = false;
    this.stopMusic();
    for (const node of this.nodes) {
      try {
        node.stop();
      } catch {}
      try {
        node.disconnect();
      } catch {}
    }
    this.nodes.clear();
    if (
      this.context &&
      this.context.state === 'running' &&
      typeof this.context.suspend === 'function'
    ) {
      try {
        const pending = Promise.resolve(this.context.suspend());
        this.pendingSuspend = pending;
        void pending
          .catch(() => undefined)
          .finally(() => {
            if (this.pendingSuspend === pending) this.pendingSuspend = undefined;
          });
      } catch {
        this.pendingSuspend = undefined;
      }
    }
  }

  dispose() {
    this.disposed = true;
    this.sessionActive = false;
    this.pendingSuspend = undefined;
    this.stopMusic();
    for (const node of this.nodes) {
      try {
        node.stop();
      } catch {}
      try {
        node.disconnect();
      } catch {}
    }
    this.nodes.clear();
    try {
      this.master?.disconnect();
    } catch {}
    for (const node of [this.compressor, this.musicBus, this.musicFilter, this.padFilter, this.echo, this.drive, ...this.pans]) {
      try {
        node?.disconnect();
      } catch {}
    }
    const context = this.context;
    this.detachStateChange(context);
    this.context = undefined;
    this.master = undefined;
    this.compressor = undefined;
    this.musicBus = this.musicFilter = this.padFilter = this.echo = this.drive = this.noiseBuffer = undefined;
    this.pans = [];
    if (context) {
      try {
        void Promise.resolve(context.close()).catch(() => undefined);
      } catch {}
    }
  }

  private isResumable(context: AudioContext) {
    return (
      context.state !== 'closed' &&
      (context.state !== 'running' || this.pendingSuspend !== undefined)
    );
  }

  private detachStateChange(context?: AudioContext) {
    if (context && typeof context.removeEventListener === 'function') {
      try {
        context.removeEventListener('statechange', this.onContextStateChange);
      } catch {}
    }
  }

  private primeContext(context: AudioContext, master: GainNode) {
    try {
      if (
        typeof context.createBuffer !== 'function' ||
        typeof context.createBufferSource !== 'function'
      ) {
        return;
      }
      const buffer = context.createBuffer(1, 1, 22050);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(master);
      source.onended = () => {
        try {
          source.disconnect();
        } catch {}
      };
      source.start(0);
    } catch {}
  }

  private ensureContext() {
    if (this.disposed) return undefined;
    try {
      if (!this.context || this.context.state === 'closed') {
        this.detachStateChange(this.context);
        this.context = undefined;
        this.master = undefined;
        this.compressor = undefined;
        const AudioContextConstructor =
          window.AudioContext || (window as AudioWindow).webkitAudioContext;
        if (!AudioContextConstructor) return undefined;
        const context = new AudioContextConstructor();
        const master = context.createGain();
        master.gain.value = MASTER_GAIN;
        if (typeof context.createDynamicsCompressor === 'function') {
          const compressor = context.createDynamicsCompressor();
          compressor.threshold.value = -14;
          compressor.knee.value = 18;
          compressor.ratio.value = 4;
          compressor.attack.value = 0.004;
          compressor.release.value = 0.12;
          master.connect(compressor);
          compressor.connect(context.destination);
          this.compressor = compressor;
        } else {
          master.connect(context.destination);
        }
        if (typeof context.addEventListener === 'function') {
          context.addEventListener('statechange', this.onContextStateChange);
        }
        this.context = context;
        this.master = master;
        this.buildMusicBus(context, master);
      }
      return this.context;
    } catch {
      return undefined;
    }
  }

  private ensureMusicLoop() {
    if (
      this.disposed ||
      !this.sessionActive ||
      !this.musicWanted ||
      !this.speedProvider ||
      this.isMuted() ||
      document.hidden ||
      this.musicTimer !== undefined ||
      this.musicPending
    ) {
      return;
    }
    const session = ++this.musicSession;
    this.scheduleMusicStep(this.speedProvider, session);
  }

  private withRunningContext(
    action: (context: AudioContext, master: GainNode) => void,
    onFailed?: () => void,
  ) {
    if (this.disposed || !this.sessionActive || this.isMuted()) {
      onFailed?.();
      return;
    }
    const context = this.ensureContext();
    const master = this.master;
    if (!context || !master) {
      onFailed?.();
      return;
    }
    if (context.state === 'running' && this.pendingSuspend === undefined) {
      action(context, master);
      return;
    }
    if (this.isResumable(context) && typeof context.resume === 'function') {
      this.pendingSuspend = undefined;
      try {
        void Promise.resolve(context.resume())
          .then(() => {
            if (
              !this.disposed &&
              this.sessionActive &&
              !this.isMuted() &&
              this.context === context &&
              this.master === master &&
              context.state === 'running'
            ) {
              action(context, master);
            } else {
              onFailed?.();
            }
          })
          .catch(() => {
            onFailed?.();
          });
      } catch {
        onFailed?.();
      }
      return;
    }
    onFailed?.();
  }

  private scheduleMusicStep(getSpeed: () => number, session: number) {
    if (
      this.disposed ||
      !this.sessionActive ||
      !this.musicWanted ||
      this.musicSession !== session ||
      this.isMuted() ||
      document.hidden
    ) {
      return;
    }
    this.musicPending = true;
    this.withRunningContext(
      (context) => {
        if (this.musicSession !== session) return;
        this.musicPending = false;
        if (
          this.disposed ||
          !this.sessionActive ||
          !this.musicWanted ||
          this.isMuted() ||
          document.hidden
        ) {
          return;
        }
        this.musicSpeed = getSpeed();
        const drive = Math.min(1, Math.max(0, (this.musicSpeed - 265) / 255));
        const stepTime = 60 / ((142 + 8 * drive) * 4);
        if (this.musicNext < context.currentTime) this.musicNext = context.currentTime + 0.06;
        while (this.musicNext < context.currentTime + 0.14) {
          this.playBeat(context, this.musicStep, this.musicNext, stepTime, drive);
          this.musicStep++;
          this.musicNext += stepTime;
        }
        this.musicTimer = window.setTimeout(() => {
          this.musicTimer = undefined;
          this.scheduleMusicStep(getSpeed, session);
        }, 30);
      },
      () => {
        if (this.musicSession === session) {
          this.musicPending = false;
        }
      },
    );
  }

  private playBeat(context: AudioContext, step: number, at: number, stepTime: number, drive: number) {
    const bus = this.musicBus;
    if (!bus) return;
    const bar = Math.floor(step / 16);
    const beat = step % 16;
    const level = drive < 0.18 ? 0 : drive < 0.45 ? 1 : 2;
    const [root, third] = CHORDS[Math.floor(bar / 2) % 4];
    const fill = bar % 4 === 3 && beat >= 12;
    const bigFill = bar % 8 === 7 && beat >= 12;
    const music = true;
    if (beat === 0 && bar % 2 === 0) {
      [0, third, 7].forEach((interval, index) => {
        this.tone(context, {
          type: 'sawtooth',
          f: hz(root + interval + 36),
          at,
          dur: stepTime * 32,
          gain: 0.032,
          attack: 0.6,
          detune: index % 2 ? 9 : -9,
          out: this.padFilter ?? bus,
          send: true,
          music,
        });
      });
    }
    if (bar === 0 && beat === 0 && this.musicFilter) {
      try {
        this.musicFilter.frequency.setValueAtTime(420, at);
        this.musicFilter.frequency.exponentialRampToValueAtTime(18000, at + stepTime * 32);
      } catch {}
    }
    const hats = bigFill ? [0, 1 / 3, 2 / 3] : fill ? [0, 0.5] : level > 0 || beat % 2 === 0 ? [0] : [];
    hats.forEach((offset, index) => {
      this.noise(context, {
        at: at + offset * stepTime,
        dur: 0.035,
        gain: (beat % 4 === 0 ? 0.11 : 0.07) * (index ? 0.7 : 1),
        type: 'highpass',
        f: 7200,
        out: this.pans[(step + index) % 2] ?? bus,
        music,
      });
    });
    if (bar < 2) return;
    if (beat === 0 || beat === 10 || (bar % 2 === 1 && beat === 13)) {
      this.tone(context, { type: 'sine', f: 165, to: 42, glide: 0.09, at, dur: 0.24, gain: 0.5, out: bus, music });
    }
    for (const [start, length, slide] of BASS) {
      if (beat !== start) continue;
      this.tone(context, {
        type: 'sine',
        f: hz(root + slide),
        to: hz(root),
        glide: 0.12,
        at,
        dur: stepTime * length,
        gain: 0.5,
        attack: 0.008,
        out: this.drive ?? bus,
        music,
      });
    }
    if (bigFill && beat === 14) {
      this.tone(context, { type: 'sine', f: hz(root), to: hz(root + 5), glide: stepTime * 2, at, dur: stepTime * 2, gain: 0.45, out: this.drive ?? bus, music });
    }
    if (beat === 8 || (fill && beat >= 14) || (bigFill && beat % 2 === 1)) {
      this.tone(context, { type: 'triangle', f: 210, to: 150, at, dur: 0.1, gain: beat === 8 ? 0.16 : 0.09, out: bus, music });
      [0, 0.012, 0.024].forEach((delay) =>
        this.noise(context, { at: at + delay, dur: 0.14, gain: beat === 8 ? 0.24 : 0.12, type: 'bandpass', f: 1900, q: 0.9, out: bus, music }),
      );
    }
    if (level > 0 || bar % 8 >= 4) {
      const arp = [0, third, 7, 12][beat % 4];
      this.tone(context, { type: 'square', f: hz(root + arp + 48), at, dur: stepTime * 0.8, gain: 0.026, out: bus, send: true, music });
    }
    if (level > 1) {
      for (const [start, degree] of bar % 2 ? LEAD_B : LEAD_A) {
        if (start !== beat) continue;
        for (const [type, detune] of [['sawtooth', -8], ['square', 8]] as const) {
          this.tone(context, { type, f: hz(degree + 36), at, dur: stepTime * 2.2, gain: 0.036, detune, vib: 5, out: bus, send: true, music });
        }
      }
    }
  }

  private buildMusicBus(context: AudioContext, master: GainNode) {
    const bus = context.createGain();
    bus.gain.value = MUSIC_GAIN;
    this.musicBus = bus;
    this.pans = [];
    if (typeof context.createBiquadFilter === 'function') {
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 18000;
      bus.connect(filter);
      filter.connect(master);
      this.musicFilter = filter;
      const pad = context.createBiquadFilter();
      pad.type = 'lowpass';
      pad.frequency.value = this.night ? 1700 : 900;
      pad.connect(bus);
      this.padFilter = pad;
    } else {
      bus.connect(master);
    }
    if (typeof context.createDelay === 'function') {
      const delay = context.createDelay(1);
      const feedback = context.createGain();
      const wet = context.createGain();
      delay.delayTime.value = 0.31;
      feedback.gain.value = 0.3;
      wet.gain.value = 0.26;
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(wet);
      wet.connect(bus);
      this.echo = delay;
    }
    if (typeof context.createWaveShaper === 'function') {
      const shaper = context.createWaveShaper();
      const curve = new Float32Array(256);
      for (let index = 0; index < 256; index++) curve[index] = Math.tanh(2.4 * (index / 128 - 1)) / Math.tanh(2.4);
      shaper.curve = curve;
      shaper.connect(bus);
      this.drive = shaper;
    }
    if (typeof context.createStereoPanner === 'function') {
      this.pans = [-0.35, 0.35].map((value) => {
        const pan = context.createStereoPanner();
        pan.pan.value = value;
        pan.connect(bus);
        return pan;
      });
    }
  }

  private sfx(play: (context: AudioContext, at: number) => void, duck = true) {
    if (!this.disposed) this.sessionActive = true;
    this.withRunningContext((context) => {
      play(context, context.currentTime + 0.008);
      const level = this.musicBus?.gain;
      if (!duck || !level || this.tapeTimer !== undefined || typeof level.linearRampToValueAtTime !== 'function') return;
      try {
        const now = context.currentTime;
        level.cancelScheduledValues?.(now);
        level.setValueAtTime(MUSIC_GAIN * 0.55, now);
        level.linearRampToValueAtTime(MUSIC_GAIN, now + 0.24);
      } catch {}
    });
  }

  private tone(context: AudioContext, tone: Tone) {
    if (this.disposed || !this.sessionActive || this.isMuted() || !this.master) return;
    try {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const end = tone.at + tone.dur;
      oscillator.type = tone.type;
      oscillator.frequency.setValueAtTime(tone.f, tone.at);
      if (tone.to) oscillator.frequency.linearRampToValueAtTime(tone.to, tone.at + (tone.glide ?? tone.dur));
      if (tone.detune && oscillator.detune) oscillator.detune.value = tone.detune;
      this.envelope(gain, tone.at, tone.attack ?? 0.005, tone.gain, end);
      oscillator.connect(gain);
      gain.connect(tone.out ?? this.master);
      if (tone.send && this.echo) gain.connect(this.echo);
      this.track(oscillator, tone.music, gain);
      if (tone.vib) {
        const lfo = context.createOscillator();
        const depth = context.createGain();
        lfo.frequency.value = 5.6;
        depth.gain.value = tone.vib;
        lfo.connect(depth);
        depth.connect(oscillator.frequency);
        this.track(lfo, tone.music, depth);
        lfo.start(tone.at);
        lfo.stop(end);
      }
      oscillator.start(tone.at);
      oscillator.stop(end + 0.02);
    } catch {}
  }

  private noise(context: AudioContext, noise: Noise) {
    if (
      this.disposed ||
      !this.sessionActive ||
      this.isMuted() ||
      !this.master ||
      typeof context.createBiquadFilter !== 'function' ||
      typeof context.createBufferSource !== 'function'
    ) {
      return;
    }
    try {
      if (!this.noiseBuffer) {
        const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
        const data = buffer.getChannelData(0);
        for (let index = 0; index < data.length; index++) data[index] = Math.random() * 2 - 1;
        this.noiseBuffer = buffer;
      }
      const source = context.createBufferSource();
      const filter = context.createBiquadFilter();
      const gain = context.createGain();
      const end = noise.at + noise.dur;
      source.buffer = this.noiseBuffer;
      filter.type = noise.type;
      filter.frequency.setValueAtTime(noise.f, noise.at);
      if (noise.to) filter.frequency.exponentialRampToValueAtTime(noise.to, end);
      filter.Q.value = noise.q ?? 0.8;
      this.envelope(gain, noise.at, noise.attack ?? 0.003, noise.gain, end);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(noise.out ?? this.master);
      this.track(source, noise.music, filter, gain);
      source.start(noise.at, Math.random() * 0.5);
      source.stop(end + 0.02);
    } catch {}
  }

  private envelope(gain: GainNode, at: number, attack: number, peak: number, end: number) {
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(peak, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
  }

  private track(node: AudioScheduledSourceNode, music: boolean | undefined, ...chain: AudioNode[]) {
    this.nodes.add(node);
    if (music) this.musicNodes.add(node);
    node.onended = () => {
      this.nodes.delete(node);
      this.musicNodes.delete(node);
      for (const item of [node, ...chain]) {
        try {
          item.disconnect();
        } catch {}
      }
    };
  }

  private halt(nodes: Iterable<AudioScheduledSourceNode>) {
    for (const node of nodes) {
      try {
        node.stop();
      } catch {}
      try {
        node.disconnect();
      } catch {}
      this.nodes.delete(node);
    }
  }

  private clearTape() {
    if (this.tapeTimer !== undefined) {
      window.clearTimeout(this.tapeTimer);
      this.tapeTimer = undefined;
    }
    if (!this.tapeNodes.length) return;
    this.halt(this.tapeNodes);
    this.tapeNodes = [];
    this.restoreBus();
  }

  private restoreBus() {
    const level = this.musicBus?.gain;
    if (!level) return;
    try {
      level.cancelScheduledValues?.(0);
    } catch {}
    level.value = MUSIC_GAIN;
  }
}
