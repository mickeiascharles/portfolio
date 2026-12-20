import { GUARDIAN_FADE, GUARDIAN_GAP, GUARDIAN_HEIGHT, GUARDIAN_SOURCES, RunnerGuardian } from './runner-guardian';
import { RunnerSkins, SKIN_FRAMES, SPRITE_KEYS, isMetallic } from './runner-skins';

type FakeImage = { src: string; onload: (() => void) | null; onerror: (() => void) | null; naturalWidth: number; naturalHeight: number; removeAttribute: (name: string) => void };

describe('local guardian and skins', () => {
  let created: FakeImage[];
  let originalImage: typeof Image;

  beforeEach(() => {
    created = [];
    originalImage = window.Image;
    (window as unknown as { Image: unknown }).Image = function FakeImageConstructor() {
      const img: FakeImage = {
        src: '',
        onload: null,
        onerror: null,
        naturalWidth: 367,
        naturalHeight: 420,
        removeAttribute(name: string) {
          if (name === 'src') this.src = '';
        },
      };
      created.push(img);
      return img;
    };
  });

  afterEach(() => {
    window.Image = originalImage;
  });

  it('loads the published frames on demand, once, with no dev-only switch', () => {
    const guardian = new RunnerGuardian();
    expect(created.length).toBe(0);
    guardian.load();
    guardian.load();
    expect(created.map((img) => img.src)).toEqual(['assets/runner/guardian-a.webp', 'assets/runner/guardian-b.webp']);
    expect(GUARDIAN_SOURCES.some((src) => src.includes('/local/'))).toBeFalse();
    created.forEach((img) => img.onload?.());
    expect(guardian.available).toBeTrue();
  });

  it('keeps the guardian out of the run when its local files are missing', () => {
    const guardian = new RunnerGuardian();
    guardian.load();
    expect(created.map((img) => img.src)).toEqual(GUARDIAN_SOURCES);
    expect(GUARDIAN_SOURCES.every((src) => /^assets\/runner\/guardian-[ab]\.webp$/.test(src))).toBeTrue();
    created[0].onerror?.();
    expect(guardian.status).toBe('failed');
    guardian.setVisible(true);
    guardian.update(2);
    expect(guardian.shown).toBeFalse();
  });

  it('fades the guardian in and out once both frames load, and draws safely', () => {
    const guardian = new RunnerGuardian();
    guardian.load();
    created[0].onload?.();
    expect(guardian.available).toBeFalse();
    created[1].onload?.();
    expect(guardian.available).toBeTrue();
    guardian.setVisible(true);
    guardian.update(GUARDIAN_FADE / 2);
    expect(guardian.alpha).toBeCloseTo(0.5);
    guardian.update(GUARDIAN_FADE);
    expect(guardian.alpha).toBe(1);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    spyOn(ctx, 'drawImage');
    for (const reduced of [false, true]) guardian.draw(ctx, 83, 96, 162, reduced);
    expect(ctx.drawImage).toHaveBeenCalledTimes(2);
    guardian.setVisible(false);
    guardian.update(GUARDIAN_FADE);
    expect(guardian.shown).toBeFalse();
    guardian.dispose();
    expect(created.every((img) => img.src === '')).toBeTrue();
    expect(guardian.status).toBe('idle');
  });

  it('floats centered right above the head, follows the jump and shines a vertical beam on the player', () => {
    const guardian = new RunnerGuardian();
    guardian.load();
    created.forEach((img) => img.onload?.());
    guardian.setVisible(true);
    guardian.update(GUARDIAN_FADE);
    const ctx = document.createElement('canvas').getContext('2d')!;
    const drawImage = spyOn(ctx, 'drawImage');
    const moves: Array<[number, number]> = [];
    spyOn(ctx, 'moveTo').and.callFake((x: number, y: number) => void moves.push([x, y]));
    const placed = (headTop: number, feet: number) => {
      drawImage.calls.reset();
      moves.length = 0;
      guardian.draw(ctx, 83, headTop, feet, true);
      const [, x, y, width, height] = drawImage.calls.mostRecent().args as unknown as number[];
      return { center: x + width / 2, bottom: y + height, height };
    };
    const ground = placed(126, 192);
    expect(ground.center).toBeCloseTo(83);
    expect(ground.height).toBe(GUARDIAN_HEIGHT);
    expect(ground.bottom).toBeCloseTo(126 - GUARDIAN_GAP);
    expect(moves.every(([x]) => Math.abs(x - 83) <= 9)).toBeTrue();
    const jump = placed(56, 122);
    expect(jump.center).toBeCloseTo(83);
    expect(jump.bottom).toBeCloseTo(Math.max(56 - GUARDIAN_GAP, GUARDIAN_HEIGHT));
    expect(jump.bottom - jump.height).toBeGreaterThanOrEqual(0);
  });

  it('loads a skin on demand and only uses it once every frame is ready', () => {
    const skins = new RunnerSkins();
    expect(skins.isReady('normal')).toBeTrue();
    skins.load('normal');
    expect(created.length).toBe(0);
    skins.load('armor');
    skins.load('armor');
    expect(created.length).toBe(SPRITE_KEYS.length);
    expect(created.map((img) => img.src)).toEqual(SPRITE_KEYS.map((key) => `assets/runner/${SKIN_FRAMES.armor[key][0]}`));
    created.slice(0, 4).forEach((img) => img.onload?.());
    expect(skins.isReady('armor')).toBeFalse();
    expect(skins.frame('armor', 'open')).toBeUndefined();
    created[4].onload?.();
    expect(skins.isReady('armor')).toBeTrue();
    expect(skins.frame('armor', 'open')?.height).toBe(SKIN_FRAMES.armor.open[1]);
    expect(skins.frame('silver', 'open')).toBeUndefined();
    skins.dispose();
    expect(skins.isReady('armor')).toBeFalse();
  });

  it('keeps every skin at the body scale of the normal sprite set', () => {
    for (const skin of ['armor', 'silver', 'gold'] as const) {
      for (const key of SPRITE_KEYS) {
        const [file, height, anchor] = SKIN_FRAMES[skin][key];
        expect(file).toMatch(new RegExp(`^skin-${skin}-`));
        expect(height).toBeGreaterThan(55);
        expect(height).toBeLessThan(73);
        expect(anchor).toBeGreaterThan(0.45);
        expect(anchor).toBeLessThan(0.8);
      }
    }
    expect(isMetallic('silver')).toBeTrue();
    expect(isMetallic('gold')).toBeTrue();
    expect(isMetallic('armor')).toBeFalse();
  });
});
