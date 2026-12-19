import { RunnerAudio } from './runner-audio';
import { LOCAL_TRACKS, RunnerTracks, TRACK_FADE_IN } from './runner-tracks';

class FakeAudio extends EventTarget {
  src = '';
  preload = '';
  muted = false;
  paused = true;
  volume = 1;
  currentTime = 0;
  duration = Number.NaN;
  readyState = 0;
  plays = 0;
  load() {}
  play() {
    this.plays++;
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  removeAttribute(name: string) {
    if (name === 'src') this.src = '';
  }
  metadata(duration: number) {
    this.duration = duration;
    this.readyState = 1;
    this.dispatchEvent(new Event('loadedmetadata'));
  }
}

describe('RunnerTracks', () => {
  let elements: FakeAudio[];
  let audio: jasmine.SpyObj<Pick<RunnerAudio, 'connectMedia' | 'fadeMedia' | 'setEffectsSilenced'>>;
  let tracks: RunnerTracks;
  const gain = { gain: { value: 0 }, disconnect: () => undefined } as unknown as GainNode;

  beforeEach(() => {
    jasmine.clock().install();
    elements = [];
    audio = jasmine.createSpyObj('RunnerAudio', ['connectMedia', 'fadeMedia', 'setEffectsSilenced']);
    audio.connectMedia.and.returnValue(gain);
    tracks = new RunnerTracks(audio as unknown as RunnerAudio, () => {
      const element = new FakeAudio();
      elements.push(element);
      return element as unknown as HTMLAudioElement;
    });
  });

  afterEach(() => {
    tracks.dispose();
    jasmine.clock().uninstall();
  });

  it('uses generic local file names that stay out of the published build', () => {
    for (const spec of Object.values(LOCAL_TRACKS)) expect(spec.src).toMatch(/^assets\/runner\/local\/track-(silver|gold)\.mp3$/);
    expect(LOCAL_TRACKS.silver.start).toBe(13);
    expect(LOCAL_TRACKS.silver.loopFrom).toBe(13);
    expect(LOCAL_TRACKS.gold.start).toBe(75);
    expect(LOCAL_TRACKS.gold.loopFrom).toBeNull();
  });

  it('creates no audio element and falls back at once when disabled, so production has no 404', () => {
    const disabled = new RunnerTracks(
      audio as unknown as RunnerAudio,
      () => {
        const element = new FakeAudio();
        elements.push(element);
        return element as unknown as HTMLAudioElement;
      },
      false,
    );
    disabled.preload('silver');
    disabled.preload('gold');
    expect(disabled.play('silver')).toBeFalse();
    expect(disabled.play('gold')).toBeFalse();
    expect(elements.length).toBe(0);
    expect(disabled.status('silver')).toBe('idle');
    expect(disabled.status('gold')).toBe('idle');
    expect(disabled.active).toBeFalse();
    expect(disabled.playing).toBeFalse();
    expect(audio.connectMedia).not.toHaveBeenCalled();
    expect(audio.setEffectsSilenced).not.toHaveBeenCalledWith(true);
    expect(() => disabled.dispose()).not.toThrow();
    expect(tracks.enabled).toBeTrue();
  });

  it('preloads on demand and reports ready or failed', () => {
    expect(tracks.status('silver')).toBe('idle');
    tracks.preload('silver');
    tracks.preload('silver');
    expect(elements.length).toBe(1);
    expect(elements[0].src).toBe(LOCAL_TRACKS.silver.src);
    expect(elements[0].preload).toBe('auto');
    expect(tracks.status('silver')).toBe('loading');
    elements[0].metadata(339);
    expect(tracks.status('silver')).toBe('ready');
    tracks.preload('gold');
    elements[1].dispatchEvent(new Event('error'));
    expect(tracks.status('gold')).toBe('failed');
    expect(tracks.play('gold')).toBeFalse();
    expect(tracks.active).toBeFalse();
  });

  it('starts at the configured offset through the audio graph with a crossfade', () => {
    tracks.preload('silver');
    elements[0].metadata(339);
    expect(tracks.play('silver')).toBeTrue();
    expect(tracks.current).toBe('silver');
    expect(elements[0].currentTime).toBe(13);
    expect(elements[0].plays).toBe(1);
    expect(audio.connectMedia).toHaveBeenCalledOnceWith(elements[0] as unknown as HTMLMediaElement);
    expect(audio.fadeMedia).toHaveBeenCalledWith(gain, 1, TRACK_FADE_IN);
  });

  it('seeks once metadata arrives when played early, and loops the silver track from 13 s', () => {
    expect(tracks.play('silver')).toBeTrue();
    expect(elements[0].currentTime).toBe(0);
    elements[0].metadata(339);
    expect(elements[0].currentTime).toBe(13);
    elements[0].currentTime = 339;
    elements[0].dispatchEvent(new Event('ended'));
    expect(elements[0].currentTime).toBe(13);
    expect(elements[0].plays).toBe(2);
    expect(tracks.current).toBe('silver');
  });

  it('plays the gold track to the end without looping and reports it', () => {
    const ended = jasmine.createSpy('ended');
    tracks.onEnded = ended;
    tracks.play('gold');
    elements[0].metadata(194);
    expect(elements[0].currentTime).toBe(75);
    elements[0].dispatchEvent(new Event('ended'));
    expect(ended).toHaveBeenCalledOnceWith('gold');
    expect(tracks.active).toBeFalse();
  });

  it('falls back when a track fails while playing', () => {
    const failed = jasmine.createSpy('failed');
    tracks.onFailed = failed;
    tracks.play('silver');
    elements[0].dispatchEvent(new Event('error'));
    expect(failed).toHaveBeenCalledOnceWith('silver');
    expect(tracks.active).toBeFalse();
  });

  it('keeps time running while muted, pauses while hidden and fades out on stop', () => {
    tracks.play('silver');
    elements[0].metadata(339);
    tracks.setMuted(true);
    expect(elements[0].muted).toBeTrue();
    expect(elements[0].paused).toBeFalse();
    tracks.setHidden(true);
    expect(elements[0].paused).toBeTrue();
    tracks.setHidden(false);
    expect(elements[0].paused).toBeFalse();
    tracks.stop();
    expect(audio.fadeMedia).toHaveBeenCalledWith(gain, 0, jasmine.any(Number));
    expect(elements[0].paused).toBeFalse();
    jasmine.clock().tick(1000);
    expect(elements[0].paused).toBeTrue();
    expect(tracks.active).toBeFalse();
  });

  it('silences sound effects only while a local track is really playing', () => {
    const silenced = () => audio.setEffectsSilenced.calls.mostRecent()?.args[0];
    tracks.play('silver');
    expect(tracks.playing).toBeFalse();
    expect(audio.setEffectsSilenced).not.toHaveBeenCalledWith(true);
    elements[0].dispatchEvent(new Event('playing'));
    expect(tracks.playing).toBeTrue();
    expect(silenced()).toBeTrue();
    elements[0].dispatchEvent(new Event('pause'));
    expect(silenced()).toBeFalse();
    elements[0].dispatchEvent(new Event('playing'));
    expect(silenced()).toBeTrue();
    tracks.stop();
    expect(silenced()).toBeFalse();
    tracks.play('gold');
    elements[1].dispatchEvent(new Event('playing'));
    expect(silenced()).toBeTrue();
    elements[1].dispatchEvent(new Event('ended'));
    expect(silenced()).toBeFalse();
    tracks.play('gold');
    elements[1].dispatchEvent(new Event('playing'));
    elements[1].dispatchEvent(new Event('error'));
    expect(silenced()).toBeFalse();
    tracks.dispose();
    expect(silenced()).toBeFalse();
  });

  it('uses the element volume when the audio graph is unavailable', () => {
    audio.connectMedia.and.returnValue(undefined);
    tracks.play('silver');
    expect(elements[0].volume).toBeCloseTo(0.45);
    tracks.stop();
    expect(elements[0].paused).toBeTrue();
  });

  it('releases every element on dispose', () => {
    tracks.play('silver');
    tracks.preload('gold');
    tracks.dispose();
    expect(elements.every((element) => element.paused && element.src === '')).toBeTrue();
    expect(tracks.status('silver')).toBe('idle');
    expect(tracks.active).toBeFalse();
  });
});
