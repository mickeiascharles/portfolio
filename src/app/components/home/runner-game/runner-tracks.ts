import { RunnerAudio } from './runner-audio';

export type TrackId = 'silver' | 'gold';
export type TrackStatus = 'loading' | 'ready' | 'failed';
export type TrackSpec = { src: string; start: number; loopFrom: number | null };

export const LOCAL_TRACKS: Record<TrackId, TrackSpec> = {
  silver: { src: 'assets/runner/local/track-silver.mp3', start: 13, loopFrom: 13 },
  gold: { src: 'assets/runner/local/track-gold.mp3', start: 75, loopFrom: null },
};
export const TRACK_FADE_IN = 1.2;
export const TRACK_FADE_OUT = 0.8;
const FALLBACK_VOLUME = 0.45;

type TrackItem = { element: HTMLAudioElement; status: TrackStatus; gain?: GainNode; stopTimer?: number; audible: boolean };

export class RunnerTracks {
  current: TrackId | null = null;
  onEnded: (id: TrackId) => void = () => undefined;
  onFailed: (id: TrackId) => void = () => undefined;
  private readonly items = new Map<TrackId, TrackItem>();
  private muted = false;
  private hidden = false;

  constructor(
    private readonly audio: RunnerAudio,
    private readonly createElement: () => HTMLAudioElement = () => new Audio(),
    readonly enabled = true,
  ) {}

  get active() {
    return this.current !== null;
  }

  get playing() {
    return this.current !== null && this.items.get(this.current)?.audible === true;
  }

  status(id: TrackId): TrackStatus | 'idle' {
    return this.items.get(id)?.status ?? 'idle';
  }

  preload(id: TrackId) {
    if (!this.enabled || this.items.has(id)) return;
    const element = this.createElement();
    const item: TrackItem = { element, status: 'loading', audible: false };
    this.items.set(id, item);
    element.preload = 'auto';
    element.addEventListener('loadedmetadata', () => {
      if (item.status === 'loading') item.status = 'ready';
    });
    element.addEventListener('playing', () => this.setAudible(item, true));
    element.addEventListener('pause', () => this.setAudible(item, false));
    element.addEventListener('error', () => {
      item.status = 'failed';
      this.setAudible(item, false);
      if (this.current === id) {
        this.current = null;
        this.onFailed(id);
      }
    });
    element.addEventListener('ended', () => this.handleEnded(id));
    element.src = LOCAL_TRACKS[id].src;
    try {
      element.load();
    } catch {}
  }

  play(id: TrackId) {
    if (!this.enabled) return false;
    this.preload(id);
    const item = this.items.get(id)!;
    if (item.status === 'failed') return false;
    for (const other of this.items.keys()) if (other !== id && this.current === other) this.stop();
    this.current = id;
    window.clearTimeout(item.stopTimer);
    item.gain ??= this.audio.connectMedia(item.element);
    const seek = () => {
      const { start } = LOCAL_TRACKS[id];
      const duration = item.element.duration;
      item.element.currentTime = Number.isFinite(duration) && start >= duration ? 0 : start;
    };
    if (item.element.readyState >= 1) seek();
    else item.element.addEventListener('loadedmetadata', seek, { once: true });
    if (!item.gain) item.element.volume = FALLBACK_VOLUME;
    else this.audio.fadeMedia(item.gain, 0, 0);
    this.applyMute(item);
    this.start(item);
    if (item.gain) this.audio.fadeMedia(item.gain, 1, TRACK_FADE_IN);
    return true;
  }

  stop(seconds = TRACK_FADE_OUT) {
    const id = this.current;
    this.current = null;
    this.sync();
    if (!id) return;
    const item = this.items.get(id);
    if (!item) return;
    if (item.gain && seconds > 0) {
      this.audio.fadeMedia(item.gain, 0, seconds);
      item.stopTimer = window.setTimeout(() => item.element.pause(), seconds * 1000 + 50);
    } else {
      item.element.pause();
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    for (const item of this.items.values()) this.applyMute(item);
  }

  setHidden(hidden: boolean) {
    this.hidden = hidden;
    const item = this.current ? this.items.get(this.current) : undefined;
    if (!item) return;
    if (hidden) item.element.pause();
    else this.start(item);
  }

  dispose() {
    this.current = null;
    this.audio.setEffectsSilenced(false);
    for (const item of this.items.values()) {
      window.clearTimeout(item.stopTimer);
      try {
        item.element.pause();
        item.element.removeAttribute('src');
        item.element.load();
      } catch {}
      try {
        item.gain?.disconnect();
      } catch {}
    }
    this.items.clear();
  }

  private setAudible(item: TrackItem, audible: boolean) {
    item.audible = audible;
    this.sync();
  }

  private sync() {
    this.audio.setEffectsSilenced(this.playing);
  }

  private start(item: TrackItem) {
    if (this.hidden) return;
    try {
      void Promise.resolve(item.element.play()).catch(() => undefined);
    } catch {}
  }

  private applyMute(item: TrackItem) {
    item.element.muted = this.muted;
  }

  private handleEnded(id: TrackId) {
    if (this.current !== id) return;
    const item = this.items.get(id)!;
    const { loopFrom } = LOCAL_TRACKS[id];
    if (loopFrom !== null) {
      item.element.currentTime = loopFrom;
      this.start(item);
      return;
    }
    item.audible = false;
    this.current = null;
    this.sync();
    this.onEnded(id);
  }
}
