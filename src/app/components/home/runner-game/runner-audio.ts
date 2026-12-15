const MUTED_KEY = 'portfolio-runner-muted';
const MASTER_GAIN = 0.62;
const LOW_NOTES = [220, 0, 220, 0, 261.6, 0, 329.6, 0, 196, 0, 196, 0, 164.8, 0, 196, 0];
const HIGH_NOTES = [0, 0, 440, 0, 0, 523.3, 0, 0, 0, 0, 659.3, 0, 0, 523.3, 0, 440];
type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };

export class RunnerAudio {
  private context?: AudioContext;
  private master?: GainNode;
  private compressor?: DynamicsCompressorNode;
  private musicTimer?: number;
  private musicStep = 0;
  private musicSpeed = 265;
  private musicSession = 0;
  private musicActive = false;
  private musicPending = false;
  private disposed = false;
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

  isMusicRunning() {
    return this.musicActive && (this.musicTimer !== undefined || this.musicPending);
  }

  setMuted(muted: boolean) {
    this.mutedState = muted;
    try {
      window.localStorage.setItem(MUTED_KEY, muted ? '1' : '0');
    } catch {}
    if (muted) this.stopMusic();
  }

  unlock() {
    if (this.disposed) return undefined;
    try {
      const context = this.ensureContext();
      if (!context) return undefined;
      if (context.state === 'suspended' && typeof context.resume === 'function') {
        void Promise.resolve(context.resume()).catch(() => undefined);
      }
      return context;
    } catch {
      return undefined;
    }
  }

  playJump() {
    this.sweep('triangle', 320, 680, 100, 130, 0.36);
  }

  playDuck() {
    this.sweep('triangle', 260, 145, 75, 95, 0.26);
  }

  playMilestone() {
    this.sequence('square', [[1046.5, 70], [1318.5, 130]], 0.22, 15);
  }

  playGameOver() {
    const notes = [[330, 95], [262, 95], [196, 220, 130]];
    this.sequence('triangle', notes, 0.32, 15);
    this.sequence('square', notes, 0.09, 15);
  }

  playNewRecord() {
    const notes = [[523.3, 80], [659.3, 80], [784.0, 80], [1046.5, 280]];
    this.sequence('triangle', notes, 0.34, 15);
    this.sequence('square', notes, 0.11, 15);
  }

  startMusic(getSpeed: () => number) {
    this.stopMusic();
    if (this.disposed || this.isMuted() || document.hidden) return;
    this.musicActive = true;
    this.musicStep = 0;
    this.musicSpeed = getSpeed();
    const session = ++this.musicSession;
    this.scheduleMusicStep(getSpeed, session);
  }

  stopMusic() {
    this.musicActive = false;
    this.musicPending = false;
    this.musicSession++;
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
    this.disposed = true;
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
    try {
      this.compressor?.disconnect();
    } catch {}
    const context = this.context;
    this.context = undefined;
    this.master = undefined;
    this.compressor = undefined;
    if (context) {
      try {
        void Promise.resolve(context.close()).catch(() => undefined);
      } catch {}
    }
  }

  private ensureContext() {
    if (this.disposed) return undefined;
    try {
      if (!this.context) {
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
        this.context = context;
        this.master = master;
      }
      return this.context;
    } catch {
      return undefined;
    }
  }

  private withRunningContext(
    action: (context: AudioContext, master: GainNode) => void,
    onFailed?: () => void,
  ) {
    if (this.disposed || this.isMuted()) {
      onFailed?.();
      return;
    }
    const context = this.ensureContext();
    const master = this.master;
    if (!context || !master) {
      onFailed?.();
      return;
    }
    if (context.state === 'running') {
      action(context, master);
      return;
    }
    if (context.state === 'suspended' && typeof context.resume === 'function') {
      try {
        void Promise.resolve(context.resume())
          .then(() => {
            if (
              !this.disposed &&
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
      !this.musicActive ||
      this.musicSession !== session ||
      this.isMuted() ||
      document.hidden
    ) {
      return;
    }
    this.musicPending = true;
    this.withRunningContext(
      (context, master) => {
        if (this.musicSession !== session) return;
        this.musicPending = false;
        if (this.disposed || !this.musicActive || this.isMuted() || document.hidden) return;
        this.musicSpeed = getSpeed();
        const step = this.musicStep;
        const low = LOW_NOTES[step];
        const high = HIGH_NOTES[step];
        if (low) {
          this.note(
            context,
            master,
            'triangle',
            low,
            105,
            step % 4 === 0 ? 0.16 : 0.128,
            undefined,
            undefined,
            0,
            true,
          );
        }
        if (high) {
          this.note(context, master, 'triangle', high, 105, 0.1, undefined, undefined, 0, true);
        }
        this.musicStep = (step + 1) % LOW_NOTES.length;
        const interval = 120 - Math.min(1, Math.max(0, (this.musicSpeed - 265) / 255)) * 26;
        this.musicTimer = window.setTimeout(() => this.scheduleMusicStep(getSpeed, session), interval);
      },
      () => {
        if (this.musicSession === session) {
          this.musicPending = false;
          this.musicActive = false;
        }
      },
    );
  }

  private sweep(
    type: OscillatorType,
    from: number,
    to: number,
    sweepMs: number,
    durationMs: number,
    gain: number,
  ) {
    this.withRunningContext((context, master) => {
      this.note(context, master, type, from, durationMs, gain, to, sweepMs);
    });
  }

  private sequence(type: OscillatorType, notes: number[][], gain: number, gap: number) {
    this.withRunningContext((context, master) => {
      let offset = 0;
      for (const [frequency, duration, endFrequency] of notes) {
        this.note(
          context,
          master,
          type,
          frequency,
          duration,
          gain,
          endFrequency,
          undefined,
          offset / 1000,
        );
        offset += duration + gap;
      }
    });
  }

  private note(
    context: AudioContext,
    master: GainNode,
    type: OscillatorType,
    frequency: number,
    durationMs: number,
    gainValue: number,
    endFrequency?: number,
    sweepMs?: number,
    delay = 0,
    music = false,
  ) {
    if (this.disposed || this.isMuted()) return;
    try {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = context.currentTime + 0.008 + delay;
      const duration = durationMs / 1000;
      const holdEnd = start + Math.max(0.012, duration * 0.48);
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, start);
      if (endFrequency) {
        oscillator.frequency.linearRampToValueAtTime(
          endFrequency,
          start + (sweepMs ?? durationMs) / 1000,
        );
      }
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(gainValue, start + 0.006);
      gain.gain.linearRampToValueAtTime(Math.max(0.0001, gainValue * 0.88), holdEnd);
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
      oscillator.stop(start + duration + 0.01);
    } catch {}
  }
}
