export type GuardianStatus = 'idle' | 'loading' | 'ready' | 'failed';

export const GUARDIAN_SOURCES = ['assets/runner/local/guardian-a.webp', 'assets/runner/local/guardian-b.webp'];
export const GUARDIAN_HEIGHT = 58;
export const GUARDIAN_GAP = 14;
export const GUARDIAN_FADE = 0.8;
const HANDS: Array<[number, number]> = [[0.1, 0.32], [0.9, 0.32]];
const FRAME_TIME = 0.7;

export class RunnerGuardian {
  status: GuardianStatus = 'idle';
  alpha = 0;
  age = 0;
  private visible = false;
  private loaded = 0;
  private readonly frames: HTMLImageElement[] = [];

  constructor(readonly enabled = true) {}

  get available() {
    return this.status === 'ready';
  }

  get shown() {
    return this.alpha > 0;
  }

  load() {
    if (!this.enabled || this.status !== 'idle') return;
    this.status = 'loading';
    for (const src of GUARDIAN_SOURCES) {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        this.loaded++;
        if (this.loaded === GUARDIAN_SOURCES.length && this.status === 'loading') this.status = 'ready';
      };
      img.onerror = () => {
        this.status = 'failed';
      };
      img.src = src;
      this.frames.push(img);
    }
  }

  setVisible(visible: boolean) {
    this.visible = visible && this.available;
  }

  reset() {
    this.visible = false;
    this.alpha = 0;
    this.age = 0;
  }

  update(dt: number) {
    this.age += dt;
    const step = dt / GUARDIAN_FADE;
    this.alpha = this.visible ? Math.min(1, this.alpha + step) : Math.max(0, this.alpha - step);
  }

  draw(ctx: CanvasRenderingContext2D, centerX: number, headTop: number, feet: number, reduced: boolean) {
    if (!this.shown || !this.available) return;
    const img = this.frames[reduced ? 0 : Math.floor(this.age / FRAME_TIME) % this.frames.length];
    if (!img) return;
    const height = GUARDIAN_HEIGHT;
    const width = (img.naturalWidth / img.naturalHeight) * height || height * 0.87;
    const bob = reduced ? 0 : Math.sin(this.age * 1.6) * 1.5;
    const lift = (1 - this.alpha) * 24;
    const bottom = Math.max(headTop - GUARDIAN_GAP, height) + bob - lift;
    const top = bottom - height;
    ctx.save();
    ctx.globalAlpha = this.alpha;
    this.drawBeam(ctx, centerX, bottom - height * 0.12, feet, reduced);
    ctx.drawImage(img, centerX - width / 2, top, width, height);
    const pulse = reduced ? 0.8 : 0.7 + 0.3 * Math.sin(this.age * 4.2);
    ctx.globalCompositeOperation = 'lighter';
    for (const [hx, hy] of HANDS) {
      const x = centerX - width / 2 + hx * width;
      const y = top + hy * height;
      const radius = 7 + 2.5 * pulse;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
      glow.addColorStop(0, `rgba(255, 250, 220, ${0.9 * pulse})`);
      glow.addColorStop(0.35, `rgba(255, 222, 130, ${0.5 * pulse})`);
      glow.addColorStop(1, 'rgba(255, 200, 90, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    ctx.restore();
  }

  dispose() {
    for (const img of this.frames) {
      img.onload = img.onerror = null;
      img.removeAttribute('src');
    }
    this.frames.length = 0;
    this.loaded = 0;
    this.status = 'idle';
    this.reset();
  }

  private drawBeam(ctx: CanvasRenderingContext2D, centerX: number, top: number, feet: number, reduced: boolean) {
    const shimmer = reduced ? 1 : 0.85 + 0.15 * Math.sin(this.age * 2.3);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const spread of [1, 0.66, 0.36]) {
      const beam = ctx.createLinearGradient(0, top, 0, feet + 3);
      beam.addColorStop(0, `rgba(255, 236, 170, ${0.12 * shimmer})`);
      beam.addColorStop(0.75, `rgba(255, 236, 170, ${0.07 * shimmer})`);
      beam.addColorStop(1, 'rgba(255, 236, 170, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(centerX - 9 * spread, top);
      ctx.lineTo(centerX + 9 * spread, top);
      ctx.lineTo(centerX + 20 * spread, feet + 3);
      ctx.lineTo(centerX - 20 * spread, feet + 3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}
