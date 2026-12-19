import { RunnerScenery, UTOPIA_FADE, UTOPIA_LAYERS, UTOPIA_SOURCES, mixColor } from './runner-scenery';

type FakeImage = { src: string; onload: (() => void) | null; onerror: (() => void) | null; removeAttribute: (name: string) => void };

describe('RunnerScenery', () => {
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

  it('loads day and night versions of every utopia layer on demand from the public runner folder', () => {
    const scenery = new RunnerScenery();
    expect(created.length).toBe(0);
    scenery.load();
    scenery.load();
    expect(created.length).toBe(UTOPIA_LAYERS.length * 2);
    expect(created.map((img) => img.src)).toEqual(UTOPIA_SOURCES.map(([, src]) => src));
    expect(created.every((img) => /^assets\/runner\/bg-utopia-[a-z]+-(dia|noite)\.webp$/.test(img.src))).toBeTrue();
    expect(UTOPIA_LAYERS.map(([name]) => name)).toEqual(['utopia-far', 'utopia-skyline', 'utopia-rua', 'utopia-subsolo']);
  });

  it('keeps the normal scenery when a layer fails to load', () => {
    const scenery = new RunnerScenery();
    scenery.load();
    created.slice(1).forEach((img) => img.onload?.());
    created[0].onerror?.();
    expect(scenery.status).toBe('failed');
    scenery.setActive(true);
    scenery.update(5);
    expect(scenery.mix).toBe(0);
    expect(scenery.image('utopia-rua-dia')).toBeUndefined();
  });

  it('crossfades in and out once every layer is ready', () => {
    const scenery = new RunnerScenery();
    scenery.setActive(true);
    scenery.update(1);
    expect(scenery.mix).toBe(0);
    scenery.load();
    created.forEach((img) => img.onload?.());
    expect(scenery.available).toBeTrue();
    expect(scenery.image('utopia-rua-dia')).toBe(created[4] as unknown as HTMLImageElement);
    scenery.setActive(true);
    scenery.update(UTOPIA_FADE / 2);
    expect(scenery.mix).toBeCloseTo(0.5);
    scenery.update(UTOPIA_FADE);
    expect(scenery.mix).toBe(1);
    scenery.setActive(false);
    scenery.update(UTOPIA_FADE / 4);
    expect(scenery.mix).toBeCloseTo(0.75);
    scenery.update(-3);
    expect(scenery.mix).toBeCloseTo(0.75);
    scenery.reset();
    expect(scenery.mix).toBe(0);
    scenery.dispose();
    expect(created.every((img) => img.src === '')).toBeTrue();
    expect(scenery.status).toBe('idle');
  });

  it('paints a golden aqua sky by day and a soft neon sky by night', () => {
    expect(mixColor('#000000', '#FFFFFF', 0)).toBe('rgb(0, 0, 0)');
    expect(mixColor('#000000', '#FFFFFF', 1)).toBe('rgb(255, 255, 255)');
    expect(mixColor('#102030', '#304050', 0.5)).toBe('rgb(32, 48, 64)');
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    const fill = spyOn(ctx, 'fillRect').and.callThrough();
    const scenery = new RunnerScenery();
    scenery.drawSky(ctx, 600, 186, 0, 0);
    expect(fill).not.toHaveBeenCalled();
    for (const night of [0, 0.5, 1]) scenery.drawSky(ctx, 600, 186, night, 0.6);
    expect(fill).toHaveBeenCalledTimes(6);
  });
});
