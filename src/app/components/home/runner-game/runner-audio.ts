const MUTED_KEY = 'portfolio-runner-muted';
const LOW_NOTES = [110, 0, 110, 0, 130.8, 0, 164.8, 0, 98, 0, 98, 0, 82.4, 0, 98, 0];
const HIGH_NOTES = [0, 0, 329.6, 0, 0, 392, 0, 0, 0, 0, 440, 0, 0, 392, 0, 329.6];
type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };

export class RunnerAudio {
  private context?: AudioContext;
  private master?: GainNode;
  private musicTimer?: number;
  private musicStep = 0;
  private musicSpeed = 265;
  private readonly nodes = new Set<AudioScheduledSourceNode>();
  private readonly musicNodes = new Set<AudioScheduledSourceNode>();
  private mutedState: boolean;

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

  setMuted(muted: boolean) {
    try {
      window.localStorage.setItem(MUTED_KEY, muted ? '1' : '0');
    } catch {}
    if (muted) this.stopMusic();
    this.mutedState = muted;
  }

  unlock() {
    try {
      if (!this.context) {
        const AudioContextConstructor = window.AudioContext || (window as AudioWindow).webkitAudioContext;
        if (!AudioContextConstructor) return;
        this.context = new AudioContextConstructor();
        this.master = this.context.createGain();
        this.master.gain.value = 0.18;
        this.master.connect(this.context.destination);
      }
      if (this.context.state === 'suspended') void this.context.resume().catch(() => undefined);
      return this.context;
    } catch {
      return undefined;
    }
  }

  playJump() {
    this.sweep('triangle', 280, 560, 95, 105, 0.14);
  }

  playDuck() {
    this.sweep('sine', 210, 125, 65, 75, 0.09);
  }

  playMilestone() {
    this.sequence('square', [[1046, 55], [1318, 95]], 0.07, 10);
  }

  playGameOver() {
    this.sequence('triangle', [[330, 85], [262, 85], [185, 180, 140]], 0.12, 10);
  }

  playNewRecord() {
    this.sequence('triangle', [[523, 70], [659, 70], [784, 70], [1046, 240]], 0.13, 10);
    this.sequence('square', [[523, 70], [659, 70], [784, 70], [1046, 240]], 0.035, 10);
  }

  startMusic(getSpeed: () => number) {
    this.stopMusic();
    if (this.isMuted()) return;
    this.musicStep = 0;
    this.musicSpeed = getSpeed();
    this.scheduleMusicStep(getSpeed);
  }

  stopMusic() {
    if (this.musicTimer !== undefined) {
      window.clearTimeout(this.musicTimer);
      this.musicTimer = undefined;
    }
    for (const node of this.musicNodes) {
      try {
        node.stop();
      } catch {}
      try {
        node.disconnect();
      } catch {}
      this.nodes.delete(node);
    }
    this.musicNodes.clear();
  }

  dispose() {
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
    const context = this.context;
    this.context = undefined;
    this.master = undefined;
    if (context) {
      try {
        void context.close().catch(() => undefined);
      } catch {}
    }
  }

  private scheduleMusicStep(getSpeed: () => number) {
    const context = this.unlock();
    if (!context || this.isMuted() || document.hidden) return;
    this.musicSpeed = getSpeed();
    const low = LOW_NOTES[this.musicStep];
    const high = HIGH_NOTES[this.musicStep];
    if (low) this.note('triangle', low, 95, 0.045, undefined, undefined, 0, true);
    if (high) this.note('sine', high, 95, 0.026, undefined, undefined, 0, true);
    this.musicStep = (this.musicStep + 1) % LOW_NOTES.length;
    const interval = 114 - Math.min(1, Math.max(0, (this.musicSpeed - 265) / 255)) * 22;
    this.musicTimer = window.setTimeout(() => this.scheduleMusicStep(getSpeed), interval);
  }

  private sweep(type: OscillatorType, from: number, to: number, sweepMs: number, durationMs: number, gain: number) {
    const context = this.unlock();
    if (!context || this.isMuted()) return;
    this.note(type, from, durationMs, gain, to, sweepMs);
  }

  private sequence(type: OscillatorType, notes: number[][], gain: number, gap: number) {
    const context = this.unlock();
    if (!context || this.isMuted()) return;
    let offset = 0;
    for (const [frequency, duration, endFrequency] of notes) {
      this.note(type, frequency, duration, gain, endFrequency, undefined, offset / 1000);
      offset += duration + gap;
    }
  }

  private note(type: OscillatorType, frequency: number, durationMs: number, gainValue: number, endFrequency?: number, sweepMs?: number, delay = 0, music = false) {
    const context = this.context;
    const master = this.master;
    if (!context || !master || this.isMuted()) return;
    try {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = context.currentTime + delay;
      const duration = durationMs / 1000;
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, start);
      if (endFrequency) oscillator.frequency.linearRampToValueAtTime(endFrequency, start + (sweepMs ?? durationMs) / 1000);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(gainValue, start + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(gain);
      gain.connect(master);
      this.nodes.add(oscillator);
      if (music) this.musicNodes.add(oscillator);
      oscillator.onended = () => {
        this.nodes.delete(oscillator);
        this.musicNodes.delete(oscillator);
        try {
          oscillator.disconnect();
          gain.disconnect();
        } catch {}
      };
      oscillator.start(start);
      oscillator.stop(start + duration);
    } catch {}
  }
}
