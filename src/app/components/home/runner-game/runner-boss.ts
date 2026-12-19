import { Debris, EFFECT_INK, clamp01, createDebris, drawExplosion } from './runner-effects';

export type Lane = 'low' | 'high';
export type BossState = 'enter' | 'fight' | 'dying' | 'gone';
export type BossShot = { x: number; y: number; startY: number; laneY: number; vx: number; lane: Lane; age: number };
export type PlayerBullet = { x: number; y: number; age: number };
export type DamageText = { x: number; y: number; age: number; value: number };
export type HitBox = { left: number; right: number; top: number; bottom: number };
export type BossAtlas = { dia?: HTMLImageElement; noite?: HTMLImageElement };
export type BossUpdate = { fired: number; hits: number; defeated: boolean };

export const BOSS_GROUND = 192;
export const LOW_LANE = BOSS_GROUND - 16;
export const HIGH_LANE = BOSS_GROUND - 66;
export const SHOT_RADIUS = 5;
export const DAMAGE = 5;
export const FIRE_COOLDOWN = 0.25;
export const BULLET_SPEED = 760;
export const ENTER_DURATION = 1.4;
export const DYING_DURATION = 1;
export const CHARGE_TIME = 0.25;
export const BOSS_HP: Record<1 | 2, number> = { 1: 100, 2: 150 };

const BODY: [number, number, number, number] = [0, 0, 280, 328];
const CANNON: [number, number, number, number] = [282, 0, 200, 104];
const ATLAS_SCALE = 4;
const BODY_W = BODY[2] / ATLAS_SCALE;
const BODY_H = BODY[3] / ATLAS_SCALE;
const CANNON_W = CANNON[2] / ATLAS_SCALE;
const CANNON_H = CANNON[3] / ATLAS_SCALE;
const SHOULDER: [number, number] = [-23, 5];
const JOINT: [number, number] = [41, 13];
const MUZZLE = 38;
const EYES: Array<[number, number]> = [[-12, -17.5], [6, -17.5]];
const SAME_LANE_GAP = 0.36;
const SWITCH_LANE_GAP = 0.78;
const VOLLEYS: Lane[][][] = [
  [['low'], ['high']],
  [['low', 'high'], ['high', 'low'], ['low', 'low'], ['high', 'high']],
  [['low', 'high', 'low'], ['high', 'high', 'low'], ['low', 'low', 'high']],
];

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

export function volleyFor(fraction: number, index: number): Lane[] {
  const tier = fraction > 2 / 3 ? 0 : fraction > 1 / 3 ? 1 : 2;
  const options = VOLLEYS[tier];
  return options[index % options.length];
}

export function laneY(lane: Lane) {
  return lane === 'low' ? LOW_LANE : HIGH_LANE;
}

export function overlaps(a: HitBox, b: HitBox) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

export class RunnerBoss {
  readonly maxHp: number;
  hp: number;
  state: BossState = 'enter';
  age = 0;
  stateAge = 0;
  x: number;
  y = 108;
  shots: BossShot[] = [];
  bullets: PlayerBullet[] = [];
  texts: DamageText[] = [];
  flash = 0;
  recoil = 0;
  cooldown = 0;
  private queue: Array<{ lane: Lane; wait: number }> = [];
  private volleyIndex = 0;
  private nextVolley = 1.1;
  private aim = 0;
  private debris: Debris[] = [];

  constructor(
    readonly level: 1 | 2,
    private viewWidth: number,
    private readonly random: () => number = Math.random,
  ) {
    this.maxHp = BOSS_HP[level];
    this.hp = this.maxHp;
    this.x = viewWidth + BODY_W;
  }

  get fighting() {
    return this.state === 'fight';
  }

  get alive() {
    return this.state === 'enter' || this.state === 'fight';
  }

  get fraction() {
    return this.hp / this.maxHp;
  }

  get muzzle(): [number, number] {
    const jx = this.x + SHOULDER[0] + this.recoil;
    const jy = this.y + SHOULDER[1];
    return [jx - Math.cos(this.aim) * MUZZLE, jy - Math.sin(this.aim) * MUZZLE];
  }

  get body(): HitBox {
    return { left: this.x - 30, right: this.x + 30, top: this.y - 38, bottom: this.y + 50 };
  }

  get charging() {
    const next = this.queue[0];
    return Boolean(next) && next.wait <= CHARGE_TIME;
  }

  resize(viewWidth: number) {
    this.viewWidth = viewWidth;
  }

  shoot(fromX: number, fromY: number) {
    if (!this.fighting || this.cooldown > 0) return false;
    this.bullets.push({ x: fromX, y: fromY, age: 0 });
    this.cooldown = FIRE_COOLDOWN;
    return true;
  }

  update(dt: number, hazard: (arrival: number) => boolean = () => false): BossUpdate {
    const result: BossUpdate = { fired: 0, hits: 0, defeated: false };
    this.age += dt;
    this.stateAge += dt;
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.flash = Math.max(0, this.flash - dt);
    this.recoil = Math.max(0, this.recoil - dt * 30);
    const target = this.viewWidth - 66;
    if (this.state === 'enter') {
      const t = clamp01(this.stateAge / ENTER_DURATION);
      this.x = this.viewWidth + BODY_W + (target - this.viewWidth - BODY_W) * easeOutCubic(t);
      if (t >= 1) this.setState('fight');
    } else if (this.state !== 'gone') {
      this.x = target + Math.sin(this.age * 0.9) * 6;
    }
    this.y = 108 + Math.sin(this.age * 1.7) * 5;
    if (this.state === 'dying' && this.stateAge >= DYING_DURATION) this.setState('gone');
    if (this.fighting) result.fired = this.updateFiring(dt, hazard);
    const lane = this.queue[0]?.lane ?? 'low';
    const jy = this.y + SHOULDER[1];
    const desired = Math.atan2(laneY(lane) - jy, 160) * 0.5;
    this.aim += (desired - this.aim) * Math.min(1, dt * 8);
    for (const shot of this.shots) {
      shot.age += dt;
      shot.x += shot.vx * dt;
      shot.y = shot.startY + (shot.laneY - shot.startY) * easeOutCubic(clamp01(shot.age / 0.3));
    }
    this.shots = this.shots.filter((shot) => shot.x > -20 && this.state !== 'gone');
    const body = this.body;
    for (const bullet of this.bullets) {
      bullet.age += dt;
      bullet.x += BULLET_SPEED * dt;
      if (this.fighting && bullet.x >= body.left && bullet.y > body.top && bullet.y < body.bottom) {
        bullet.age = Number.POSITIVE_INFINITY;
        result.hits++;
        this.hp = Math.max(0, this.hp - DAMAGE);
        this.flash = 0.12;
        this.texts.push({ x: bullet.x - 4 + (this.random() - 0.5) * 10, y: bullet.y - 6, age: 0, value: DAMAGE });
        if (this.hp === 0) {
          result.defeated = true;
          this.debris = createDebris(10, this.random);
          this.queue = [];
          this.setState('dying');
          break;
        }
      }
    }
    this.bullets = this.bullets.filter((bullet) => bullet.age !== Number.POSITIVE_INFINITY && bullet.x < this.viewWidth + 12);
    for (const text of this.texts) text.age += dt;
    this.texts = this.texts.filter((text) => text.age < 0.7);
    return result;
  }

  hitPlayer(player: HitBox): BossShot | undefined {
    return this.shots.find((shot) =>
      overlaps(player, { left: shot.x - SHOT_RADIUS, right: shot.x + SHOT_RADIUS, top: shot.y - SHOT_RADIUS, bottom: shot.y + SHOT_RADIUS }),
    );
  }

  draw(ctx: CanvasRenderingContext2D, atlas: BossAtlas, mix: number, reduced: boolean) {
    if (this.state === 'gone') return this.drawTexts(ctx);
    const dying = this.state === 'dying';
    const t = this.stateAge / DYING_DURATION;
    if (!dying || t < 0.35) {
      ctx.save();
      if (dying) {
        ctx.globalAlpha = 1 - t / 0.35;
        if (!reduced) ctx.translate(Math.sin(this.age * 90) * 2, Math.cos(this.age * 70) * 2);
      }
      this.drawFlame(ctx, reduced);
      this.drawPart(ctx, atlas, mix, BODY, this.x - BODY_W / 2, this.y - BODY_H / 2, BODY_W, BODY_H);
      ctx.save();
      ctx.translate(this.x + SHOULDER[0] + this.recoil, this.y + SHOULDER[1]);
      ctx.rotate(this.aim);
      this.drawPart(ctx, atlas, mix, CANNON, -JOINT[0], -JOINT[1], CANNON_W, CANNON_H);
      ctx.restore();
      this.drawEyes(ctx, reduced);
      ctx.restore();
    }
    for (const shot of this.shots) this.drawShot(ctx, shot, reduced);
    if (dying) drawExplosion(ctx, this.x, this.y, t, this.debris, reduced);
    this.drawBullets(ctx);
    this.drawTexts(ctx);
  }

  private setState(state: BossState) {
    this.state = state;
    this.stateAge = 0;
    if (state === 'dying' || state === 'gone') this.shots = state === 'gone' ? [] : this.shots;
  }

  private updateFiring(dt: number, hazard: (arrival: number) => boolean) {
    let fired = 0;
    if (!this.queue.length) {
      this.nextVolley -= dt;
      if (this.nextVolley <= 0) {
        const lanes = volleyFor(this.fraction, this.volleyIndex++);
        let wait = CHARGE_TIME;
        lanes.forEach((lane, index) => {
          if (index) wait += lanes[index - 1] === lane ? SAME_LANE_GAP : SWITCH_LANE_GAP;
          this.queue.push({ lane, wait });
        });
        const damage = 1 - this.fraction;
        this.nextVolley = 1.7 - 0.8 * damage + (this.level === 2 ? 0.4 : 0);
      }
      return 0;
    }
    for (const item of this.queue) item.wait -= dt;
    while (this.queue.length && this.queue[0].wait <= 0) {
      const item = this.queue[0];
      const vx = -(300 + 20 * this.level + 60 * (1 - this.fraction));
      const [mx, my] = this.muzzle;
      const arrival = (mx - 72) / -vx;
      if (hazard(arrival)) {
        for (const pending of this.queue) pending.wait += 0.3;
        break;
      }
      this.queue.shift();
      this.shots.push({ x: mx, y: my, startY: my, laneY: laneY(item.lane), vx, lane: item.lane, age: 0 });
      this.recoil = 4;
      fired++;
    }
    return fired;
  }

  private drawPart(
    ctx: CanvasRenderingContext2D,
    atlas: BossAtlas,
    mix: number,
    [sx, sy, sw, sh]: [number, number, number, number],
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ) {
    const day = atlas.dia;
    const night = atlas.noite;
    if (!day && !night) {
      ctx.fillStyle = '#535868';
      ctx.strokeStyle = EFFECT_INK;
      ctx.lineWidth = 1.5;
      ctx.fillRect(dx + 4, dy + 4, dw - 8, dh - 8);
      ctx.strokeRect(dx + 4, dy + 4, dw - 8, dh - 8);
      return;
    }
    if (day && mix < 1) ctx.drawImage(day, sx, sy, sw, sh, dx, dy, dw, dh);
    if (night && mix > 0) {
      ctx.save();
      ctx.globalAlpha *= mix;
      ctx.drawImage(night, sx, sy, sw, sh, dx, dy, dw, dh);
      ctx.restore();
    }
    if (this.flash > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha *= 0.85;
      ctx.drawImage(day ?? night!, sx, sy, sw, sh, dx, dy, dw, dh);
      ctx.restore();
    }
  }

  private drawFlame(ctx: CanvasRenderingContext2D, reduced: boolean) {
    const flicker = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(this.age * 38);
    const fx = this.x;
    const fy = this.y + 36;
    ctx.save();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = EFFECT_INK;
    ctx.fillStyle = '#FF8A2F';
    ctx.beginPath();
    ctx.moveTo(fx - 5, fy);
    ctx.quadraticCurveTo(fx, fy + 14 + 5 * flicker, fx + 5, fy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFE08A';
    ctx.beginPath();
    ctx.moveTo(fx - 2.5, fy);
    ctx.quadraticCurveTo(fx, fy + 7 + 3 * flicker, fx + 2.5, fy);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawEyes(ctx: CanvasRenderingContext2D, reduced: boolean) {
    const pulse = reduced ? 0.6 : 0.55 + 0.25 * Math.sin(this.age * 6) + (this.charging ? 0.3 : 0);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const [ex, ey] of EYES) {
      const cx = this.x + ex;
      const cy = this.y + ey;
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 9);
      glow.addColorStop(0, `rgba(255, 70, 50, ${0.55 * pulse})`);
      glow.addColorStop(1, 'rgba(255, 40, 30, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(cx - 9, cy - 9, 18, 18);
    }
    if (this.charging) {
      const [mx, my] = this.muzzle;
      const charge = 1 - clamp01((this.queue[0]?.wait ?? 0) / CHARGE_TIME);
      const glow = ctx.createRadialGradient(mx, my, 0, mx, my, 4 + 7 * charge);
      glow.addColorStop(0, 'rgba(255, 220, 200, 0.95)');
      glow.addColorStop(0.4, 'rgba(255, 70, 40, 0.8)');
      glow.addColorStop(1, 'rgba(255, 40, 30, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(mx, my, 4 + 7 * charge, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawShot(ctx: CanvasRenderingContext2D, shot: BossShot, reduced: boolean) {
    ctx.save();
    if (!reduced) {
      const trail = ctx.createLinearGradient(shot.x, shot.y, shot.x + 26, shot.y);
      trail.addColorStop(0, 'rgba(255, 80, 40, 0.75)');
      trail.addColorStop(1, 'rgba(255, 80, 40, 0)');
      ctx.fillStyle = trail;
      ctx.fillRect(shot.x, shot.y - 3, 26, 6);
    }
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = EFFECT_INK;
    ctx.fillStyle = shot.lane === 'low' ? '#FF5A36' : '#FF3B6B';
    ctx.beginPath();
    ctx.arc(shot.x, shot.y, SHOT_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFE3D6';
    ctx.beginPath();
    ctx.arc(shot.x - 1.4, shot.y - 1.4, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawBullets(ctx: CanvasRenderingContext2D) {
    if (!this.bullets.length) return;
    ctx.save();
    ctx.lineCap = 'round';
    for (const bullet of this.bullets) {
      ctx.strokeStyle = 'rgba(255, 214, 71, 0.55)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(bullet.x - 14, bullet.y);
      ctx.lineTo(bullet.x, bullet.y);
      ctx.stroke();
      ctx.strokeStyle = '#FFF6C2';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(bullet.x - 9, bullet.y);
      ctx.lineTo(bullet.x + 1, bullet.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawTexts(ctx: CanvasRenderingContext2D) {
    if (!this.texts.length) return;
    ctx.save();
    ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = EFFECT_INK;
    ctx.fillStyle = '#FFD447';
    for (const text of this.texts) {
      const k = text.age / 0.7;
      ctx.globalAlpha = 1 - k * k;
      const y = text.y - 16 * easeOutCubic(k);
      ctx.strokeText(`-${text.value}`, text.x, y);
      ctx.fillText(`-${text.value}`, text.x, y);
    }
    ctx.restore();
  }
}

export class RunnerBossAtlas {
  readonly atlas: BossAtlas = {};
  private readonly images: HTMLImageElement[] = [];

  load() {
    if (this.images.length > 0) return;
    for (const phase of ['dia', 'noite'] as const) {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        this.atlas[phase] = img;
      };
      img.src = `assets/runner/boss-${phase}.webp`;
      this.images.push(img);
    }
  }

  dispose() {
    for (const img of this.images) {
      img.onload = null;
      img.removeAttribute('src');
    }
    this.images.length = 0;
    this.atlas.dia = undefined;
    this.atlas.noite = undefined;
  }
}
