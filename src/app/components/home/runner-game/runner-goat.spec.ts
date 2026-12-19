import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LanguageService } from '../../../services/language';
import { ADLIB, RunnerAudio } from './runner-audio';
import { GOAT_DURATION, GOAT_IMAGE, GOAT_TEXTURE, RunnerGoatComponent, isNewLeader, readDevGoat } from './runner-goat';

describe('GOAT celebration', () => {
  it('only crowns a score above the known global first place', () => {
    const top = [
      { id: 'a', name: 'Ana', score: 4200 },
      { id: 'b', name: 'Bia', score: 3000 },
    ];
    expect(isNewLeader(4201, 'ready', top)).toBeTrue();
    expect(isNewLeader(4200, 'ready', top)).toBeFalse();
    expect(isNewLeader(3500, 'ready', top)).toBeFalse();
    expect(isNewLeader(10, 'ready', [])).toBeTrue();
    expect(isNewLeader(0, 'ready', [])).toBeFalse();
    expect(isNewLeader(9999, 'loading', top)).toBeFalse();
    expect(isNewLeader(9999, 'unavailable', [])).toBeFalse();
  });

  it('reads ?runnerGoat=1 only in dev mode', () => {
    expect(readDevGoat('?runnerGoat=1', true)).toBeTrue();
    expect(readDevGoat('?runnerStart=1250&runnerGoat=1', true)).toBeTrue();
    expect(readDevGoat('?runnerGoat=1', false)).toBeFalse();
    expect(readDevGoat('?runnerGoat=0', true)).toBeFalse();
    expect(readDevGoat('', true)).toBeFalse();
  });

  describe('RunnerGoatComponent', () => {
    let fixture: ComponentFixture<RunnerGoatComponent>;
    let done: jasmine.Spy;

    beforeEach(async () => {
      jasmine.clock().install();
      await TestBed.configureTestingModule({
        imports: [RunnerGoatComponent],
        providers: [provideZonelessChangeDetection()],
      }).compileComponents();
      TestBed.inject(LanguageService).setLanguage('pt');
      fixture = TestBed.createComponent(RunnerGoatComponent);
      done = jasmine.createSpy('done');
      fixture.componentInstance.done.subscribe(done);
      fixture.detectChanges();
    });

    afterEach(() => {
      fixture.destroy();
      jasmine.clock().uninstall();
      TestBed.inject(LanguageService).setLanguage('pt');
    });

    it('shows the goat, the big GOAT! title, confetti and the new first place message', () => {
      const element = fixture.nativeElement as HTMLElement;
      const img = element.querySelector('.goat-img') as HTMLImageElement;
      expect(img.getAttribute('src')).toBe(GOAT_IMAGE);
      expect(img.getAttribute('alt')).toBe('');
      const rider = img.closest('.goat-rider') as HTMLElement;
      expect(rider.getAttribute('aria-hidden')).toBe('true');
      expect(getComputedStyle(rider).aspectRatio).toBe('640 / 623');
      expect(getComputedStyle(rider).animationName.split(', ').map((name) => name.replace(/^.*_/, ''))).toEqual(['goat-run', 'goat-gallop', 'goat-brake']);
      expect(element.querySelector('.goat-dust.is-trail')).toBeTruthy();
      expect(element.querySelector('.goat-dust.is-brake')).toBeTruthy();
      expect(element.querySelector('.goat-flash')).toBeTruthy();
      expect((element.querySelector('.goat-glint') as HTMLElement).style.getPropertyValue('--art')).toContain(GOAT_IMAGE);
      expect(element.querySelector('.goat-title')!.textContent).toContain('GOAT!');
      expect(element.textContent).toContain('NOVO 1º LUGAR DO RANKING GLOBAL');
      expect(element.querySelectorAll('.goat-confetti').length).toBe(22);
      expect((element.querySelector('.goat') as HTMLElement).style.getPropertyValue('--concrete')).toContain(GOAT_TEXTURE);
      expect(element.querySelector('.goat-poster')!.getAttribute('aria-hidden')).toBe('true');
      expect(element.querySelector('.goat-sheet .goat-rays')).toBeTruthy();
      const colors = Array.from(element.querySelectorAll('.goat-confetti'), (piece) => (piece as HTMLElement).style.backgroundColor);
      expect(new Set(colors).size).toBe(6);
      expect(colors).toContain('rgb(214, 59, 47)');
      expect(colors).toContain('rgb(17, 17, 20)');
      expect(colors).toContain('rgb(245, 241, 232)');
      expect(element.querySelector('[role="alertdialog"]')!.getAttribute('aria-labelledby')).toBe('runner-goat-title');
      TestBed.inject(LanguageService).setLanguage('en');
      fixture.detectChanges();
      expect(element.textContent).toContain('NEW #1 ON THE GLOBAL RANKING');
      expect(element.textContent).toContain('Click, tap or press a key');
    });

    it('finishes by itself after the celebration and only once', () => {
      jasmine.clock().tick(GOAT_DURATION - 1);
      expect(done).not.toHaveBeenCalled();
      jasmine.clock().tick(2);
      expect(done).toHaveBeenCalledTimes(1);
      (fixture.nativeElement as HTMLElement).click();
      expect(done).toHaveBeenCalledTimes(1);
    });

    it('can be skipped with a click or tap and keeps the text when the art fails', () => {
      const element = fixture.nativeElement as HTMLElement;
      element.querySelector('.goat-img')!.dispatchEvent(new Event('error'));
      fixture.detectChanges();
      expect(element.querySelector('.goat-img')).toBeNull();
      expect(element.querySelector('.goat-rider')).toBeNull();
      expect(element.querySelector('.goat-title')).toBeTruthy();
      element.click();
      expect(done).toHaveBeenCalledTimes(1);
      jasmine.clock().tick(GOAT_DURATION);
      expect(done).toHaveBeenCalledTimes(1);
    });
  });

  describe('GOAT anthem', () => {
    const node = () => {
      const param = () => ({ value: 0, setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined, cancelScheduledValues: () => undefined, setTargetAtTime: () => undefined });
      return { frequency: param(), gain: param(), Q: param(), detune: param(), delayTime: param(), type: '', curve: null, oversample: '', buffer: null, connect: () => undefined, disconnect: () => undefined, start: () => undefined, stop: () => undefined, onended: null };
    };
    const fakeContext = () => ({
      currentTime: 0,
      sampleRate: 8000,
      createOscillator: jasmine.createSpy('osc').and.callFake(node),
      createGain: node,
      createBiquadFilter: jasmine.createSpy('filter').and.callFake(node),
      createWaveShaper: jasmine.createSpy('shaper').and.callFake(node),
      createDelay: jasmine.createSpy('delay').and.callFake(node),
      createBuffer: () => ({ getChannelData: () => new Float32Array(8) }),
      createBufferSource: node,
    });
    const setup = () => {
      const audio = new RunnerAudio();
      const internal = audio as any;
      const context = fakeContext();
      internal.master = node();
      internal.sessionActive = true;
      spyOn(internal, 'withRunningContext').and.callFake((run: (ctx: unknown) => void) => run(context));
      return { audio, internal, context };
    };

    it('shapes a rapper OW YEAH from formant vowels with a falling shout pitch', () => {
      expect(ADLIB.length).toBe(2);
      const [ow, yeah] = ADLIB;
      expect(ow.vowels[0][1]).toBeGreaterThan(650);
      expect(ow.vowels[ow.vowels.length - 1][1]).toBeLessThan(400);
      expect(ow.vowels[ow.vowels.length - 1][2]).toBeLessThan(1000);
      expect(yeah.vowels[0][2]).toBeGreaterThan(2000);
      expect(yeah.vowels[0][1]).toBeLessThan(350);
      expect(yeah.vowels[yeah.vowels.length - 1][1]).toBeGreaterThan(650);
      expect(yeah.at).toBeGreaterThan(ow.at + ow.dur);
      for (const syllable of ADLIB) {
        const peak = Math.max(...syllable.pitch.map(([, hz]) => hz));
        expect(syllable.pitch[syllable.pitch.length - 1][1]).toBeLessThan(peak);
        expect(syllable.pitch[syllable.pitch.length - 1][0]).toBeCloseTo(syllable.dur);
      }
    });

    it('plays the fanfare with the brake impact and the ad-lib, with drive and a short echo', () => {
      const { audio, internal, context } = setup();
      const tone = spyOn(internal, 'tone').and.callThrough();
      const adlib = spyOn(internal, 'adlib').and.callThrough();
      const syllable = spyOn(internal, 'syllable').and.callThrough();
      audio.playGoat();
      expect(adlib).toHaveBeenCalledTimes(1);
      expect(adlib.calls.mostRecent().args[1]).toBeGreaterThan(1);
      expect(syllable).toHaveBeenCalledTimes(4);
      expect(context.createWaveShaper).toHaveBeenCalledTimes(1);
      expect(context.createDelay).toHaveBeenCalledTimes(1);
      expect(context.createBiquadFilter.calls.count()).toBeGreaterThan(14);
      expect(internal.bleat).toBeUndefined();
      const last = Math.max(...tone.calls.allArgs().map(([, t]: any[]) => t.at + t.dur));
      expect(last).toBeGreaterThan(3);
      expect(last).toBeLessThan(4);
      audio.dispose();
    });

    it('stays silent when muted or while the local track silences effects', () => {
      const { audio, context } = setup();
      audio.setMuted(true);
      audio.playGoat();
      expect(context.createOscillator).not.toHaveBeenCalled();
      audio.setMuted(false);
      audio.setEffectsSilenced(true);
      audio.playGoat();
      expect(context.createOscillator).not.toHaveBeenCalled();
      expect(context.createWaveShaper).not.toHaveBeenCalled();
      audio.dispose();
    });
  });
});
