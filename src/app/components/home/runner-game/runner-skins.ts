export type SpriteKey = 'open' | 'closed' | 'duck' | 'duckB' | 'idleB';
export type SkinId = 'normal' | 'armor' | 'silver' | 'gold';
export type SkinFrame = { img: HTMLImageElement; height: number; anchor: number };
type FrameSpec = [file: string, height: number, anchor: number];

export const SPRITE_KEYS: SpriteKey[] = ['open', 'closed', 'duck', 'duckB', 'idleB'];

export const SKIN_FRAMES: Record<Exclude<SkinId, 'normal'>, Record<SpriteKey, FrameSpec>> = {
  armor: {
    open: ['skin-armor-run.webp', 68.59, 0.577],
    closed: ['skin-armor-walk.webp', 70.97, 0.524],
    idleB: ['skin-armor-jump.webp', 69.6, 0.542],
    duck: ['skin-armor-duck.webp', 59.55, 0.616],
    duckB: ['skin-armor-duck2.webp', 59.55, 0.587],
  },
  silver: {
    open: ['skin-silver-run.webp', 68.27, 0.613],
    closed: ['skin-silver-walk.webp', 70.27, 0.618],
    idleB: ['skin-silver-jump.webp', 69.45, 0.583],
    duck: ['skin-silver-duck.webp', 59.05, 0.69],
    duckB: ['skin-silver-duck2.webp', 59.05, 0.682],
  },
  gold: {
    open: ['skin-gold-run.webp', 68.27, 0.613],
    closed: ['skin-gold-walk.webp', 70.27, 0.617],
    idleB: ['skin-gold-jump.webp', 69.45, 0.583],
    duck: ['skin-gold-duck.webp', 59.05, 0.69],
    duckB: ['skin-gold-duck2.webp', 59.05, 0.682],
  },
};

export const isMetallic = (skin: SkinId) => skin === 'silver' || skin === 'gold';

export class RunnerSkins {
  private readonly frames = new Map<SkinId, Partial<Record<SpriteKey, SkinFrame>>>();
  private readonly images: HTMLImageElement[] = [];

  load(skin: SkinId) {
    if (skin === 'normal' || this.frames.has(skin)) return;
    const loaded: Partial<Record<SpriteKey, SkinFrame>> = {};
    this.frames.set(skin, loaded);
    for (const key of SPRITE_KEYS) {
      const [file, height, anchor] = SKIN_FRAMES[skin][key];
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        loaded[key] = { img, height, anchor };
      };
      img.src = `assets/runner/${file}`;
      this.images.push(img);
    }
  }

  isReady(skin: SkinId) {
    if (skin === 'normal') return true;
    const loaded = this.frames.get(skin);
    return Boolean(loaded) && SPRITE_KEYS.every((key) => loaded?.[key]);
  }

  frame(skin: SkinId, key: SpriteKey): SkinFrame | undefined {
    return this.isReady(skin) ? this.frames.get(skin)?.[key] : undefined;
  }

  dispose() {
    for (const img of this.images) {
      img.onload = null;
      img.removeAttribute('src');
    }
    this.images.length = 0;
    this.frames.clear();
  }
}
