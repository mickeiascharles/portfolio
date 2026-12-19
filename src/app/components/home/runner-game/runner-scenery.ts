export type BackdropLayer = [name: string, factor: number, top: number, width: number, height: number, day: string, night: string];
export type SceneryStatus = 'idle' | 'loading' | 'ready' | 'failed';

export const UTOPIA_FADE = 1.6;
export const UTOPIA_LAYERS: BackdropLayer[] = [
  ['utopia-far', 0.12, -109, 800, 110, '', ''],
  ['utopia-skyline', 0.25, -109, 800, 110, '', ''],
  ['utopia-rua', 1, 0, 674 / 3, 124 / 3, '', ''],
  ['utopia-subsolo', 1, 124 / 3, 1469 / 3, 142 / 3, '', ''],
];
export const UTOPIA_SOURCES = UTOPIA_LAYERS.flatMap(([name]) =>
  ['dia', 'noite'].map((phase) => [`${name}-${phase}`, `assets/runner/bg-${name}-${phase}.webp`] as const),
);
const UTOPIA_SKY: Array<[number, string, string]> = [
  [0, '#86C9D3', '#111934'],
  [0.5, '#C0E4DA', '#1A294C'],
  [0.82, '#EFE7C6', '#214468'],
  [1, '#F5DAA6', '#2A6476'],
];

export class RunnerScenery {
  status: SceneryStatus = 'idle';
  mix = 0;
  private target = false;
  private loaded = 0;
  private readonly images = new Map<string, HTMLImageElement>();

  get available() {
    return this.status === 'ready';
  }

  load() {
    if (this.status !== 'idle') return;
    this.status = 'loading';
    for (const [key, src] of UTOPIA_SOURCES) {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        this.loaded++;
        if (this.loaded === UTOPIA_SOURCES.length && this.status === 'loading') this.status = 'ready';
      };
      img.onerror = () => {
        this.status = 'failed';
        this.target = false;
      };
      img.src = src;
      this.images.set(key, img);
    }
  }

  setActive(active: boolean) {
    this.target = active && this.available;
  }

  update(dt: number) {
    const step = Math.max(0, dt) / UTOPIA_FADE;
    this.mix = this.target ? Math.min(1, this.mix + step) : Math.max(0, this.mix - step);
  }

  image(key: string) {
    return this.available ? this.images.get(key) : undefined;
  }

  reset() {
    this.target = false;
    this.mix = 0;
  }

  dispose() {
    for (const img of this.images.values()) {
      img.onload = img.onerror = null;
      img.removeAttribute('src');
    }
    this.images.clear();
    this.loaded = 0;
    this.status = 'idle';
    this.reset();
  }

  drawSky(ctx: CanvasRenderingContext2D, width: number, horizon: number, night: number, alpha: number) {
    if (alpha <= 0) return;
    const gradient = ctx.createLinearGradient(0, 0, 0, horizon);
    for (const [stop, day, dark] of UTOPIA_SKY) gradient.addColorStop(stop, mixColor(day, dark, night));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, horizon + 2);
    const glow = ctx.createRadialGradient(width * 0.72, horizon, 0, width * 0.72, horizon, Math.max(width, horizon) * 0.7);
    glow.addColorStop(0, night > 0.5 ? 'rgba(110, 230, 210, 0.14)' : 'rgba(255, 224, 150, 0.26)');
    glow.addColorStop(1, 'rgba(255, 224, 150, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, horizon + 2);
    ctx.restore();
  }
}

export function mixColor(from: string, to: string, amount: number) {
  const a = parseInt(from.slice(1), 16);
  const b = parseInt(to.slice(1), 16);
  const channel = (shift: number) => Math.round(((a >> shift) & 255) * (1 - amount) + ((b >> shift) & 255) * amount);
  return `rgb(${channel(16)}, ${channel(8)}, ${channel(0)})`;
}
