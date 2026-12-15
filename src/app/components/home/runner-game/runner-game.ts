import { CommonModule } from '@angular/common';
import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  computed,
  effect,
  inject,
  output,
  signal,
} from '@angular/core';
import { LanguageService, RunnerObstacleId } from '../../../services/language';
import { RunnerAudio } from './runner-audio';

type GameState = 'ready' | 'running' | 'gameover';
type ObstacleKind = 'ground' | 'flying';
type Obstacle = {
  id: RunnerObstacleId;
  kind: ObstacleKind;
  x: number;
  y: number;
  width: number;
  height: number;
  phase: number;
};
type DustParticle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  variant?: 'run' | 'dark' | 'light';
};
type MilestoneCallout = {
  value: number;
  life: number;
};
type CelebrationShape = 'square' | 'diamond' | 'star' | 'ribbon';
type CelebrationParticle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  life: number;
  maxLife: number;
  shape: CelebrationShape;
  fill: string;
};

const WIDTH = 600;
const HEIGHT = 240;
const GROUND = 192;
const PLAYER_X = 72;
const STORAGE_KEY = 'portfolio-runner-high-score';
const RESTART_DEBOUNCE_MS = 280;
const CELEBRATION_DURATION = 2.3;
const GROUND_OBSTACLES: RunnerObstacleId[] = ['college', 'bills', 'deadlines', 'bugs', 'dating'];
const FLYING_OBSTACLES: RunnerObstacleId[] = ['email', 'meeting'];

@Component({
  selector: 'app-runner-game',
  imports: [CommonModule],
  templateUrl: './runner-game.html',
  styleUrl: './runner-game.css',
})
export class RunnerGameComponent implements AfterViewInit, OnDestroy {
  @ViewChild('gameCanvas') private canvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('gameWindow') private gameWindow?: ElementRef<HTMLElement>;
  @ViewChild('stage') private stage?: ElementRef<HTMLElement>;

  readonly closed = output<void>();
  readonly language = inject(LanguageService);
  readonly copy = computed(() => this.language.text().home.runnerGame);
  readonly gameState = signal<GameState>('ready');
  readonly isDucking = signal(false);
  readonly score = signal(0);
  readonly best = signal(this.readBest());
  readonly obstacleHit = signal<RunnerObstacleId>('college');
  readonly isNewRecord = signal(false);
  readonly isMuted = signal(false);
  readonly liveMessage = signal('');
  readonly reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  private frame = 0;
  private logicalHeight = HEIGHT;
  private worldOffsetY = 0;
  private resizeObserver?: ResizeObserver;
  private readonly audio = new RunnerAudio();
  private lastTimestamp = 0;
  private elapsed = 0;
  private runPhase = 0;
  private speed = 265;
  private distance = 0;
  private playerY = 0;
  private velocityY = 0;
  private obstacles: Obstacle[] = [];
  private lastObstacle: RunnerObstacleId | undefined;
  private lastCollision = 0;
  private focusFrame = 0;
  private previousPlayerY = 0;
  private spawnCount = 0;
  private consecutiveFlying = 0;
  private nextKind: ObstacleKind | undefined;
  private lastDustStep = -1;
  private dust: DustParticle[] = [];
  private callout: MilestoneCallout | undefined;
  private celebrationFrame = 0;
  private celebrationParticles: CelebrationParticle[] = [];
  private celebrationElapsed = 0;
  private celebrationLastTime = 0;
  private pointerStartY = 0;
  private activePointerId: number | undefined;
  private swipeDucked = false;
  private readonly onKeyDown = (event: KeyboardEvent) => this.handleKey(event);
  private readonly onKeyUp = (event: KeyboardEvent) => this.handleKeyUp(event);
  private readonly onWindowBlur = () => this.resetTouchAndDuck();
  private readonly onResize = () => this.syncCanvasSize();
  private readonly onVisibilityChange = () => {
    if (document.hidden) this.audio.stopMusic();
    else if (this.gameState() === 'running' && !this.isMuted()) this.audio.startMusic(() => this.speed);
  };
  private readonly onAudioUnlock = () => {
    if (this.isMuted()) return;
    this.audio.unlock();
    if (this.gameState() === 'running' && !document.hidden && !this.audio.isMusicRunning()) {
      this.audio.startMusic(() => this.speed);
    }
  };

  constructor() {
    this.isMuted.set(this.audio.isMuted());
    effect(() => {
      this.language.text();
      if (this.gameState() !== 'running') this.draw();
    });
  }

  ngAfterViewInit() {
    this.syncCanvasSize();
    if (typeof ResizeObserver !== 'undefined' && this.stage?.nativeElement) {
      this.resizeObserver = new ResizeObserver(() => this.syncCanvasSize());
      this.resizeObserver.observe(this.stage.nativeElement);
    }
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('orientationchange', this.onResize);
    window.addEventListener('click', this.onAudioUnlock, { passive: true });
    window.addEventListener('touchstart', this.onAudioUnlock, { passive: true });
    window.addEventListener('touchend', this.onAudioUnlock, { passive: true });
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.focusFrame = requestAnimationFrame(() => {
      this.focusFrame = 0;
      this.gameWindow?.nativeElement.focus();
    });
  }

  ngOnDestroy() {
    this.cleanup();
  }

  close() {
    this.cleanup();
    this.closed.emit();
  }

  jump() {
    this.stopDuck();
    if (this.gameState() === 'ready') {
      this.startGame();
      return;
    }
    if (this.gameState() === 'running' && this.playerY === 0) {
      this.velocityY = -390;
      this.audio.playJump();
    }
    if (this.gameState() === 'gameover') this.restart();
  }

  onCanvasPointerDown(event: PointerEvent) {
    event.preventDefault();
    if (!this.isMuted()) this.audio.unlock();
    if (this.gameState() !== 'running' || event.pointerType === 'mouse') {
      this.jump();
      return;
    }
    this.pointerStartY = event.clientY;
    this.activePointerId = event.pointerId;
    this.swipeDucked = false;
    try {
      (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId);
    } catch {}
  }

  onCanvasPointerMove(event: PointerEvent) {
    if (this.activePointerId !== event.pointerId || this.swipeDucked) return;
    if (event.clientY - this.pointerStartY >= 20) {
      this.startDuck();
      this.swipeDucked = true;
    }
  }

  onCanvasPointerUp(event: PointerEvent) {
    if (this.activePointerId !== event.pointerId) return;
    const wasDuck = this.swipeDucked;
    this.activePointerId = undefined;
    this.swipeDucked = false;
    if (wasDuck) this.stopDuck();
    else if (this.gameState() === 'running') this.jump();
  }

  onCanvasPointerCancel(event: PointerEvent) {
    if (this.activePointerId !== event.pointerId) return;
    this.activePointerId = undefined;
    this.swipeDucked = false;
    this.stopDuck();
  }

  onJumpPointer(event: PointerEvent) {
    event.preventDefault();
    if (!this.isMuted()) this.audio.unlock();
    this.jump();
  }

  onDuckStart(event: PointerEvent) {
    event.preventDefault();
    if (!this.isMuted()) this.audio.unlock();
    this.startDuck();
  }

  onDuckEnd(event: PointerEvent) {
    event.preventDefault();
    this.stopDuck();
  }

  startDuck() {
    if (this.gameState() !== 'running') return;
    const wasDucking = this.isDucking();
    this.isDucking.set(true);
    if (!wasDucking) this.audio.playDuck();
    if (this.playerY < 0) this.velocityY = Math.max(this.velocityY, 340);
  }

  toggleMute() {
    const muted = !this.isMuted();
    this.isMuted.set(muted);
    this.audio.setMuted(muted);
    if (muted) this.audio.stopMusic();
    else {
      this.audio.unlock();
      if (this.gameState() === 'running' && !document.hidden) this.audio.startMusic(() => this.speed);
    }
    this.gameWindow?.nativeElement.focus();
  }

  stopDuck() {
    this.isDucking.set(false);
  }

  restart() {
    if (
      this.gameState() !== 'gameover' ||
      performance.now() - this.lastCollision < RESTART_DEBOUNCE_MS
    ) {
      return;
    }
    this.startGame();
  }

  private handleKey(event: KeyboardEvent) {
    const key = event.code;
    if (key === 'Escape') {
      event.preventDefault();
      this.close();
      return;
    }
    if (!this.isMuted()) this.audio.unlock();
    if (['Space', 'ArrowUp', 'KeyW'].includes(key)) {
      event.preventDefault();
      this.jump();
      return;
    }
    if (key === 'ArrowDown' || key === 'KeyS') {
      event.preventDefault();
      this.startDuck();
      return;
    }
    const headerButtonFocused =
      document.activeElement instanceof HTMLElement &&
      Boolean(document.activeElement.closest('.header-btn'));
    if (key === 'Enter' && this.gameState() === 'gameover' && !headerButtonFocused) {
      this.restart();
    }
  }

  private handleKeyUp(event: KeyboardEvent) {
    if (event.code === 'ArrowDown' || event.code === 'KeyS') this.stopDuck();
  }

  private syncCanvasSize() {
    const canvas = this.canvas?.nativeElement;
    const stage = this.stage?.nativeElement;
    const context = canvas?.getContext('2d');
    if (!canvas || !stage || !context) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const bounds = stage.getBoundingClientRect();
    const cssWidth = bounds.width > 0 ? bounds.width : WIDTH;
    if (window.innerWidth > 540) {
      const cssHeight = Math.round((cssWidth * HEIGHT) / WIDTH);
      this.logicalHeight = HEIGHT;
      this.worldOffsetY = 0;
      canvas.width = Math.max(1, Math.round(cssWidth * dpr));
      canvas.height = Math.max(1, Math.round(cssHeight * dpr));
      const scale = canvas.width / WIDTH;
      context.setTransform(scale, 0, 0, scale, 0, 0);
    } else {
      const cssHeight = bounds.height > 0 ? bounds.height : HEIGHT;
      this.logicalHeight = Math.max(HEIGHT, Math.round((WIDTH * cssHeight) / cssWidth));
      this.worldOffsetY = Math.round(Math.max(0, this.logicalHeight - HEIGHT) * 0.82);
      canvas.width = Math.max(1, Math.round(cssWidth * dpr));
      canvas.height = Math.max(1, Math.round(cssHeight * dpr));
      const scale = canvas.width / WIDTH;
      context.setTransform(scale, 0, 0, scale, 0, 0);
    }
    this.draw();
  }

  private resetTouchAndDuck() {
    this.activePointerId = undefined;
    this.swipeDucked = false;
    this.stopDuck();
  }

  private startGame() {
    this.stopCelebration();
    this.gameState.set('running');
    this.isDucking.set(false);
    this.isNewRecord.set(false);
    this.score.set(0);
    this.elapsed = 0;
    this.runPhase = 0;
    this.speed = 265;
    this.distance = 0;
    this.playerY = 0;
    this.previousPlayerY = 0;
    this.velocityY = -390;
    this.audio.playJump();
    this.obstacles = [];
    this.lastObstacle = undefined;
    this.spawnCount = 0;
    this.consecutiveFlying = 0;
    this.nextKind = undefined;
    this.lastDustStep = -1;
    this.dust = [];
    this.callout = undefined;
    this.resetTouchAndDuck();
    this.liveMessage.set(this.copy().liveStarted);
    if (!this.isMuted() && !document.hidden) this.audio.startMusic(() => this.speed);
    this.lastTimestamp = 0;
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame((time) => this.tick(time));
  }

  private tick(timestamp: number) {
    if (this.gameState() !== 'running') return;
    const dt = Math.min((timestamp - (this.lastTimestamp || timestamp)) / 1000, 0.05);
    this.lastTimestamp = timestamp;
    this.elapsed += dt;
    this.speed = Math.min(520, 265 + this.elapsed * 7);
    const points = Math.min(99999, Math.floor(this.elapsed * (12 + (this.speed - 265) / 70)));
    const previousScore = this.score();
    if (points !== previousScore) {
      this.score.set(points);
      if (Math.floor(points / 100) > Math.floor(previousScore / 100)) {
        if (!this.reducedMotion) this.callout = { value: Math.floor(points / 100) * 100, life: 0.65 };
        this.audio.playMilestone();
      }
    }
    this.distance += this.speed * dt;
    this.previousPlayerY = this.playerY;
    this.playerY += this.velocityY * dt;
    if (this.playerY < 0) this.velocityY += (this.isDucking() ? 2450 : 1050) * dt;
    if (this.playerY > 0) {
      this.playerY = 0;
      this.velocityY = 0;
    }
    if (this.previousPlayerY < 0 && this.playerY === 0) this.emitLandingDust();
    if (this.playerY === 0 && this.isDucking()) this.velocityY = 0;
    if (this.playerY === 0) {
      this.runPhase += dt * (this.reducedMotion ? 6 : this.speed / 25);
      if (!this.reducedMotion && Math.floor(this.runPhase / Math.PI) !== this.lastDustStep) {
        this.lastDustStep = Math.floor(this.runPhase / Math.PI);
        if (!this.isDucking()) this.emitDust(PLAYER_X - 6, GROUND - 2, -this.speed * 0.35, -18, 2.5, 0.26);
      }
    }
    this.updateEffects(dt);
    this.moveObstacles(dt);
    if (this.gameState() !== 'running') return;
    this.draw();
    this.frame = requestAnimationFrame((next) => this.tick(next));
  }

  private moveObstacles(dt: number) {
    this.obstacles.forEach((obstacle) => (obstacle.x -= this.speed * dt));
    this.obstacles = this.obstacles.filter((obstacle) => obstacle.x > -90);
    const last = this.obstacles[this.obstacles.length - 1];
    if (!last) {
      this.spawnObstacle('ground');
    } else {
      this.nextKind ??= this.chooseObstacleKind();
      const gap =
        last.kind !== this.nextKind
          ? Math.max(280, this.speed * 1.12)
          : Math.max(230, this.speed * 0.95);
      if (last.x < WIDTH - gap) {
        this.spawnObstacle(this.nextKind);
        this.nextKind = undefined;
      }
    }
    for (const obstacle of this.obstacles) {
      if (this.intersectsPlayer(obstacle)) {
        this.endGame(obstacle.id);
        return;
      }
    }
  }

  private chooseObstacleKind(): ObstacleKind {
    const unlocked = this.score() >= 60 || this.spawnCount >= 3;
    if (unlocked && this.consecutiveFlying < 2 && Math.random() < 0.3) return 'flying';
    return 'ground';
  }

  private spawnObstacle(kind: ObstacleKind) {
    const pool = kind === 'ground' ? GROUND_OBSTACLES : FLYING_OBSTACLES;
    const choices = pool.filter((id) => id !== this.lastObstacle);
    const id = choices[Math.floor(Math.random() * choices.length)];
    const widths: Record<RunnerObstacleId, number> = {
      college: 42,
      bills: 30,
      deadlines: 30,
      bugs: 36,
      dating: 38,
      email: 42,
      meeting: 44,
    };
    const heights: Record<RunnerObstacleId, number> = {
      college: 38,
      bills: 44,
      deadlines: 48,
      bugs: 30,
      dating: 36,
      email: 24,
      meeting: 26,
    };
    const width = widths[id];
    const height = heights[id];
    const flying = kind === 'flying';
    this.obstacles.push({
      id,
      kind,
      x: WIDTH + 20,
      y: flying ? (id === 'email' ? 132 : 130) : GROUND - height,
      width,
      height,
      phase: Math.random() * Math.PI * 2,
    });
    this.lastObstacle = id;
    this.spawnCount++;
    this.consecutiveFlying = flying ? this.consecutiveFlying + 1 : 0;
  }

  private intersectsPlayer(obstacle: Obstacle) {
    const ducking = this.isDucking() && this.playerY === 0;
    const playerLeft = PLAYER_X - (ducking ? 11 : 10);
    const playerRight = PLAYER_X + (ducking ? 14 : 10);
    const playerTop = (ducking ? GROUND - 26 : GROUND - 46) + this.playerY;
    const playerBottom = GROUND + this.playerY;
    if (obstacle.kind === 'flying') {
      const left = obstacle.x + 5;
      const right = obstacle.x + obstacle.width - 5;
      return playerRight > left && playerLeft < right && playerBottom > 134 && playerTop < 155;
    }
    const dimensions: Record<string, { width: number; height: number }> = {
      college: { width: 34, height: 32 },
      bills: { width: 24, height: 38 },
      deadlines: { width: 22, height: 42 },
      bugs: { width: 28, height: 24 },
      dating: { width: 28, height: 30 },
    };
    const hitbox = dimensions[obstacle.id];
    return (
      playerRight > obstacle.x + (obstacle.width - hitbox.width) / 2 &&
      playerLeft < obstacle.x + (obstacle.width + hitbox.width) / 2 &&
      playerBottom > obstacle.y + obstacle.height - hitbox.height &&
      playerTop < obstacle.y + obstacle.height
    );
  }

  private endGame(id: RunnerObstacleId) {
    cancelAnimationFrame(this.frame);
    this.resetTouchAndDuck();
    this.gameState.set('gameover');
    this.lastCollision = performance.now();
    this.obstacleHit.set(id);
    this.isNewRecord.set(this.score() > this.best());
    if (this.isNewRecord()) {
      this.best.set(this.score());
      try {
        localStorage.setItem(STORAGE_KEY, String(this.score()));
      } catch {}
      if (!this.reducedMotion) this.startCelebration();
      this.audio.playNewRecord();
    } else {
      this.audio.playGameOver();
    }
    this.audio.stopMusic();
    const copy = this.copy();
    const announcement = `${copy.liveGameOverPrefix} ${this.score()}. ${copy.liveBestPrefix} ${this.best()}.`;
    this.liveMessage.set(
      this.isNewRecord() ? `${announcement} ${copy.liveNewRecord}` : announcement,
    );
    this.draw();
  }

  private readBest() {
    try {
      return Number(localStorage.getItem(STORAGE_KEY)) || 0;
    } catch {
      return 0;
    }
  }

  private cleanup() {
    this.stopCelebration();
    this.resetTouchAndDuck();
    cancelAnimationFrame(this.frame);
    cancelAnimationFrame(this.focusFrame);
    this.focusFrame = 0;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('orientationchange', this.onResize);
    window.removeEventListener('click', this.onAudioUnlock);
    window.removeEventListener('touchstart', this.onAudioUnlock);
    window.removeEventListener('touchend', this.onAudioUnlock);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.audio.dispose();
  }

  private draw() {
    const canvas = this.canvas?.nativeElement;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;

    const groundY = this.worldOffsetY + GROUND;
    ctx.clearRect(0, 0, WIDTH, this.logicalHeight);
    ctx.fillStyle = '#f6f6f6';
    ctx.fillRect(0, 0, WIDTH, this.logicalHeight);
    this.drawGrid(ctx, groundY);
    if (this.worldOffsetY >= 120) this.drawPortraitSky(ctx);
    this.drawEditorialSun(ctx);
    this.drawAmbientBirds(ctx);
    ctx.save();
    ctx.translate(0, this.worldOffsetY);
    this.drawCloudLayer(
      ctx,
      0.14,
      680,
      [60, 290, 510],
      [32, 46, 28],
      46,
      14,
      6,
      9,
      'rgba(0, 0, 0, 0.12)',
      1,
      false,
    );
    this.drawSkyline(ctx);
    this.drawCloudLayer(
      ctx,
      0.24,
      720,
      [150, 410, 620],
      [62, 54, 72],
      58,
      17,
      7.5,
      11.5,
      'rgba(0, 0, 0, 0.18)',
      1.5,
      true,
    );
    this.drawSpeedLines(ctx);
    this.drawGround(ctx);
    this.drawContactShadows(ctx);
    this.obstacles.forEach((obstacle) => this.drawObstacle(ctx, obstacle));
    this.drawDust(ctx);
    this.drawPlayer(ctx);
    this.drawCallout(ctx);
    ctx.restore();
    this.drawSubsoil(ctx);
    this.drawCelebration(ctx);
  }

  private drawGrid(ctx: CanvasRenderingContext2D, groundY: number) {
    const shift = this.reducedMotion ? 0 : (this.distance * 0.12) % 24;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.038)';
    ctx.lineWidth = 1;
    for (let x = -shift; x < WIDTH; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, groundY);
      ctx.stroke();
    }
    for (let y = groundY % 24; y <= groundY; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(WIDTH, y);
      ctx.stroke();
    }
  }

  private drawPortraitSky(ctx: CanvasRenderingContext2D) {
    this.drawCloudLayer(ctx, 0.06, 700, [110, 390], [this.worldOffsetY * 0.24, this.worldOffsetY * 0.34], 50, 14, 6, 9, 'rgba(0, 0, 0, 0.09)', 1, false);
    this.drawCloudLayer(ctx, 0.1, 740, [240, 560], [this.worldOffsetY * 0.56, this.worldOffsetY * 0.68], 56, 16, 7.5, 11.5, 'rgba(0, 0, 0, 0.12)', 1, false);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.065)';
    ctx.lineWidth = 1;
    for (let y = 72; y < this.worldOffsetY; y += 144) {
      for (const x of [36, 180, 324, 468]) {
        ctx.beginPath();
        ctx.moveTo(x - 2, y);
        ctx.lineTo(x + 2, y);
        ctx.moveTo(x, y - 2);
        ctx.lineTo(x, y + 2);
        ctx.stroke();
      }
    }
  }

  private drawSubsoil(ctx: CanvasRenderingContext2D) {
    const subY = this.worldOffsetY + 240;
    if (this.logicalHeight <= this.worldOffsetY + 246) return;
    ctx.fillStyle = '#f1f1f1';
    ctx.fillRect(0, subY, WIDTH, this.logicalHeight - subY);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.10)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, subY);
    ctx.lineTo(WIDTH, subY);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.06)';
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 10]);
    ctx.beginPath();
    ctx.moveTo(0, subY + 14);
    ctx.lineTo(WIDTH, subY + 14);
    ctx.moveTo(0, subY + 42);
    ctx.lineTo(WIDTH, subY + 42);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.065)';
    const shift = this.reducedMotion ? 0 : (this.distance * 0.5) % 48;
    for (let x = -48 - shift; x < WIDTH; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, subY + 28);
      ctx.lineTo(x + 10, subY + 18);
      ctx.moveTo(x + 20, subY + 54);
      ctx.lineTo(x + 30, subY + 44);
      ctx.stroke();
    }
  }

  private drawEditorialSun(ctx: CanvasRenderingContext2D) {
    const cx = this.worldOffsetY >= 120 ? WIDTH - 78 : WIDTH - 74;
    const cy = this.worldOffsetY >= 120 ? Math.max(38, this.worldOffsetY * 0.28) : 34;
    const angle = !this.reducedMotion && this.gameState() === 'running' ? this.elapsed * 0.08 : 0;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.14)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, 11.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.11)';
    ctx.lineWidth = 1;
    for (let ray = 0; ray < 8; ray++) {
      const rayAngle = angle + (ray * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(rayAngle) * 15, Math.sin(rayAngle) * 15);
      ctx.lineTo(Math.cos(rayAngle) * 19, Math.sin(rayAngle) * 19);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawAmbientBirds(ctx: CanvasRenderingContext2D) {
    const shift = this.reducedMotion ? 0 : (this.distance * 0.18) % 760;
    const baseX = [180, 490];
    const heights =
      this.worldOffsetY >= 120
        ? [this.worldOffsetY * 0.4, this.worldOffsetY * 0.46]
        : [42, 60];
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.17)';
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    baseX.forEach((origin, index) => {
      const x = ((origin - shift + 760) % 760) - 20;
      const y = heights[index];
      const flap = this.reducedMotion ? 0 : Math.sin(this.elapsed * 4.5 + index * 2) * 1.6;
      ctx.beginPath();
      ctx.moveTo(x - 3.5, y + flap);
      ctx.quadraticCurveTo(x - 1.75, y - 2.2, x, y);
      ctx.quadraticCurveTo(x + 1.75, y - 2.2, x + 3.5, y + flap);
      ctx.stroke();
    });
    ctx.restore();
  }

  private drawCloudLayer(
    ctx: CanvasRenderingContext2D,
    parallax: number,
    cycle: number,
    positions: number[],
    heights: number[],
    width: number,
    height: number,
    smallRadius: number,
    middleRadius: number,
    stroke: string,
    lineWidth: number,
    innerLine: boolean,
  ) {
    const shift = this.reducedMotion ? 0 : (this.distance * parallax) % cycle;
    ctx.save();
    ctx.lineJoin = 'round';
    positions.forEach((baseX, index) => {
      const x = (baseX - shift + cycle) % cycle - width;
      const y = heights[index];
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 4, y);
      ctx.quadraticCurveTo(x + 7, y - height * 0.45, x + width * 0.22, y - height * 0.5);
      ctx.arc(x + width * 0.22, y - height * 0.5, smallRadius, Math.PI, 0, false);
      ctx.arc(x + width * 0.5, y - height * 0.4, middleRadius, Math.PI, 0, false);
      ctx.arc(x + width * 0.78, y - height * 0.5, smallRadius, Math.PI, 0, false);
      ctx.quadraticCurveTo(x + width - 4, y - height * 0.25, x + width, y);
      ctx.closePath();
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.fill();
      ctx.stroke();
      if (innerLine) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.045)';
        ctx.fillRect(x + 5, y - 3, width - 10, 2.5);
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.08)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + width * 0.3, y - 4);
        ctx.quadraticCurveTo(x + width * 0.5, y - 6.5, x + width * 0.7, y - 4);
        ctx.stroke();
      }
    });
    ctx.restore();
  }

  private drawSkyline(ctx: CanvasRenderingContext2D) {
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.055)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, GROUND - 8);
    ctx.lineTo(WIDTH, GROUND - 8);
    ctx.stroke();
    const shift = this.reducedMotion ? 0 : (this.distance * 0.08) % WIDTH;
    [0, WIDTH].forEach((tile) => {
      const ox = tile - shift;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.028)';
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.09)';
      ctx.lineWidth = 1;
      ctx.fillRect(ox + 18, 172, 40, 20);
      ctx.strokeRect(ox + 18, 172, 40, 20);
      ctx.fillRect(ox + 64, 160, 28, 32);
      ctx.strokeRect(ox + 64, 160, 28, 32);
      ctx.beginPath();
      ctx.moveTo(ox + 78, 160);
      ctx.lineTo(ox + 78, 154);
      ctx.stroke();
      ctx.fillRect(ox + 118, 176, 52, 16);
      ctx.strokeRect(ox + 118, 176, 52, 16);
      ctx.beginPath();
      ctx.moveTo(ox + 210, 192);
      ctx.lineTo(ox + 210, 178);
      ctx.quadraticCurveTo(ox + 237, 158, ox + 264, 178);
      ctx.lineTo(ox + 264, 192);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillRect(ox + 310, 158, 26, 34);
      ctx.strokeRect(ox + 310, 158, 26, 34);
      ctx.fillRect(ox + 340, 158, 26, 34);
      ctx.strokeRect(ox + 340, 158, 26, 34);
      ctx.fillRect(ox + 418, 174, 54, 18);
      ctx.strokeRect(ox + 418, 174, 54, 18);
      ctx.fillRect(ox + 418, 168, 36, 6);
      ctx.strokeRect(ox + 418, 168, 36, 6);
      ctx.fillRect(ox + 515, 164, 43, 28);
      ctx.strokeRect(ox + 515, 164, 43, 28);
      ctx.fillStyle = '#f6f6f6';
      ctx.fillRect(ox + 522, 164, 20, 5);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.065)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const col of [73, 83]) {
        for (const wy of [166, 173, 180]) {
          ctx.moveTo(ox + col, wy);
          ctx.lineTo(ox + col, wy + 3);
        }
      }
      for (const tx of [319, 327, 349, 357]) {
        ctx.moveTo(ox + tx, 164);
        ctx.lineTo(ox + tx, 184);
      }
      for (const wy of [173, 179, 185]) {
        ctx.moveTo(ox + 522, wy);
        ctx.lineTo(ox + 548, wy);
      }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.11)';
      ctx.lineWidth = 1;
      [104, 190, 286, 492].forEach((tx, index) => {
        const trunk = index % 2 === 0 ? 10 : 8;
        const radius = index % 2 === 0 ? 5.5 : 4.5;
        ctx.beginPath();
        ctx.moveTo(ox + tx, GROUND);
        ctx.lineTo(ox + tx, GROUND - trunk);
        ctx.stroke();
        ctx.fillStyle = '#f6f6f6';
        ctx.beginPath();
        ctx.arc(ox + tx, GROUND - trunk - radius + 1.5, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.10)';
      for (const lx of [178, 394]) {
        ctx.beginPath();
        ctx.moveTo(ox + lx, GROUND);
        ctx.lineTo(ox + lx, GROUND - 14);
        ctx.quadraticCurveTo(ox + lx, GROUND - 16.5, ox + lx + 3, GROUND - 16.5);
        ctx.stroke();
      }
    });
  }

  private drawSpeedLines(ctx: CanvasRenderingContext2D) {
    if (this.reducedMotion || this.gameState() !== 'running' || (this.speed < 360 && !this.isDucking())) return;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.16)';
    ctx.lineWidth = 1;
    const offset = (this.distance * 1.35) % 54;
    [42, 77, 112].forEach((base, index) => {
      const x = (base - offset + WIDTH) % WIDTH;
      const y = 88 + index * 25;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 18 + (index % 2) * 8, y);
      ctx.stroke();
    });
    ctx.beginPath();
    ctx.moveTo(PLAYER_X - 48, 158);
    ctx.lineTo(PLAYER_X - 22, 158);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(PLAYER_X - 39, 169);
    ctx.lineTo(PLAYER_X - 20, 169);
    ctx.stroke();
  }

  private drawGround(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, GROUND, WIDTH, 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
    ctx.fillRect(0, 195, WIDTH, 1);
    const groundShift = this.distance % WIDTH;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.18)';
    ctx.lineWidth = 1;
    for (const tileX of [-groundShift, WIDTH - groundShift]) {
      for (let index = 0; index < WIDTH / 38; index++) {
        const x = tileX + index * 38;
        const width = 6 + (index % 3) * 5;
        ctx.fillRect(x, 197, width, 1.2);
        ctx.fillRect(x + 17, 201, Math.max(6, width - 3), 1.2);
      }
      ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      for (let index = 0; index < WIDTH / 29; index++) {
        const x = tileX + index * 29;
        ctx.fillRect(x, 196 + (index % 4), 2, 2);
        ctx.fillRect(x + 11, 202 - (index % 3), 3, 1.5);
      }
      for (let index = 0; index < WIDTH / 120; index++) {
        const x = tileX + index * 120;
        for (let mark = 0; mark < 3; mark++) {
          const gx = x + mark * 4;
          ctx.beginPath();
          ctx.moveTo(gx, 195);
          ctx.lineTo(gx - 3, 199);
          ctx.stroke();
        }
      }
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
      for (const gx of [40, 190, 340, 490]) {
        const x = tileX + gx;
        ctx.beginPath();
        ctx.moveTo(x - 2, GROUND);
        ctx.lineTo(x - 3.5, GROUND - 2.6);
        ctx.moveTo(x, GROUND);
        ctx.lineTo(x, GROUND - 3.5);
        ctx.moveTo(x + 2, GROUND);
        ctx.lineTo(x + 3.5, GROUND - 2.6);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.18)';
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    }
  }

  private drawContactShadows(ctx: CanvasRenderingContext2D) {
    const crouching = this.gameState() === 'running' && this.isDucking() && this.playerY === 0;
    const h = this.playerY < 0 ? Math.max(0.25, 1 + this.playerY / 110) : 1;
    const playerRx = this.playerY < 0 ? 12 * h : crouching ? 16 : 12;
    const playerRy = this.playerY < 0 ? 2.4 * h : 2.6;
    ctx.fillStyle = `rgba(0, 0, 0, ${(0.22 * h).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(PLAYER_X + (crouching ? 2 : 0), GROUND + 0.5, playerRx, playerRy, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const obstacle of this.obstacles) {
      const center = obstacle.x + obstacle.width / 2;
      if (obstacle.kind === 'ground') {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
        ctx.beginPath();
        ctx.ellipse(center, GROUND + 0.5, obstacle.width * 0.42, 2.2, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
        ctx.beginPath();
        ctx.ellipse(center, GROUND + 0.5, 14, 1.8, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private emitDust(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    maxLife: number,
    variant: 'run' | 'dark' | 'light' = 'run',
  ) {
    if (this.reducedMotion) return;
    if (this.dust.length >= 12) this.dust.shift();
    this.dust.push({ x, y, vx, vy, size, life: maxLife, maxLife, variant });
  }

  private emitLandingDust() {
    for (let index = 0; index < 5; index++) {
      this.emitDust(
        PLAYER_X,
        GROUND - 1,
        -75 + index * 30,
        -22 - (index % 3) * 9,
        2.5 + (index % 2),
        0.32,
        index % 2 === 0 ? 'dark' : 'light',
      );
    }
  }

  private updateEffects(dt: number) {
    this.dust = this.dust
      .map((particle) => ({
        ...particle,
        x: particle.x + particle.vx * dt,
        y: particle.y + particle.vy * dt,
        vy: particle.vy + 95 * dt,
        life: particle.life - dt,
      }))
      .filter((particle) => particle.life > 0);
    if (this.callout) {
      this.callout.life -= dt;
      if (this.callout.life <= 0) this.callout = undefined;
    }
  }

  private drawDust(ctx: CanvasRenderingContext2D) {
    if (this.reducedMotion) return;
    this.dust.forEach((particle) => {
      const ratio = particle.life / particle.maxLife;
      if (particle.variant === 'light') {
        ctx.save();
        ctx.globalAlpha = 0.72 * ratio;
        ctx.fillStyle = '#fff';
        ctx.fillRect(particle.x, particle.y, particle.size, particle.size);
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(particle.x, particle.y, particle.size, particle.size);
        ctx.restore();
      } else if (particle.variant === 'dark') {
        ctx.fillStyle = `rgba(58, 58, 58, ${0.48 * ratio})`;
        ctx.fillRect(particle.x, particle.y, particle.size, particle.size);
      } else {
        ctx.fillStyle = `rgba(0, 0, 0, ${0.28 * ratio})`;
        ctx.fillRect(particle.x, particle.y, particle.size, particle.size);
      }
    });
  }

  private drawCallout(ctx: CanvasRenderingContext2D) {
    if (!this.callout || this.reducedMotion) return;
    const progress = 1 - this.callout.life / 0.65;
    const text = `+${this.callout.value}`;
    ctx.font = "700 11px 'Courier New', monospace";
    const width = ctx.measureText(text).width + 10;
    const x = PLAYER_X + 22;
    const y = GROUND - 64 - progress * 14;
    ctx.globalAlpha = 1 - progress;
    ctx.fillStyle = '#fff';
    ctx.fillRect(x, y - 11, width, 15);
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y - 11, width, 15);
    ctx.fillStyle = '#000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + width / 2, y - 3.5);
    ctx.globalAlpha = 1;
  }

  private startCelebration() {
    this.stopCelebration();
    for (let index = 0; index < 36; index++) {
      let x: number;
      let y: number;
      let vx: number;
      let vy: number;
      if (index < 14) {
        x = 96 + Math.random() * 40;
        y = this.worldOffsetY + GROUND - 16 + Math.random() * 14;
        vx = -65 + Math.random() * 175;
        vy = this.worldOffsetY ? -420 + Math.random() * 160 : -340 + Math.random() * 130;
      } else if (index < 28) {
        x = 464 + Math.random() * 40;
        y = this.worldOffsetY + GROUND - 16 + Math.random() * 14;
        vx = -110 + Math.random() * 175;
        vy = this.worldOffsetY ? -420 + Math.random() * 160 : -340 + Math.random() * 130;
      } else {
        x = 180 + Math.random() * 240;
        y = 12 + Math.random() * 18;
        vx = -38 + Math.random() * 76;
        vy = 20 + Math.random() * 36;
      }
      const palette = Math.random();
      const shapeRoll = Math.random();
      this.celebrationParticles.push({
        x,
        y,
        vx,
        vy,
        rot: Math.random() * Math.PI * 2,
        vRot: -6 + Math.random() * 12,
        life: 0,
        maxLife: 1.65 + (index / 35) * 0.65,
        shape:
          shapeRoll < 0.3
            ? 'square'
            : shapeRoll < 0.55
              ? 'diamond'
              : shapeRoll < 0.75
                ? 'star'
                : 'ribbon',
        fill: palette < 0.55 ? '#000' : palette < 0.75 ? '#3a3a3a' : '#fff',
      });
    }
    this.celebrationFrame = requestAnimationFrame((time) => this.tickCelebration(time));
  }

  private tickCelebration(timestamp: number) {
    this.celebrationFrame = 0;
    if (this.gameState() !== 'gameover') {
      this.stopCelebration();
      return;
    }
    const dt = Math.min(
      (timestamp - (this.celebrationLastTime || timestamp)) / 1000,
      0.05,
    );
    this.celebrationLastTime = timestamp;
    this.celebrationElapsed += dt;
    this.celebrationParticles = this.celebrationParticles
      .map((particle) => {
        const vy = particle.vy + 320 * dt;
        const vx = particle.vx * Math.max(0, 1 - 0.55 * dt);
        return {
          ...particle,
          vx,
          vy,
          x: particle.x + vx * dt,
          y: particle.y + vy * dt,
          rot: particle.rot + particle.vRot * dt,
          life: particle.life + dt,
        };
      })
      .filter((particle) => particle.life < particle.maxLife);
    this.draw();
    if (
      this.celebrationElapsed >= CELEBRATION_DURATION ||
      this.celebrationParticles.length === 0
    ) {
      this.stopCelebration();
      this.draw();
      return;
    }
    this.celebrationFrame = requestAnimationFrame((time) => this.tickCelebration(time));
  }

  private stopCelebration() {
    cancelAnimationFrame(this.celebrationFrame);
    this.celebrationFrame = 0;
    this.celebrationParticles = [];
    this.celebrationElapsed = 0;
    this.celebrationLastTime = 0;
  }

  private drawCelebration(ctx: CanvasRenderingContext2D) {
    if (this.gameState() !== 'gameover' || !this.isNewRecord()) return;
    if (this.reducedMotion) {
      const cy = Math.round(this.logicalHeight * 0.45);
      const accents: Array<{
        x: number;
        y: number;
        shape: CelebrationShape;
        fill: string;
        rot: number;
        size: number;
      }> = [
        { x: 88, y: cy - 52, shape: 'star', fill: '#000', rot: 0, size: 5.5 },
        { x: 124, y: cy - 16, shape: 'diamond', fill: '#fff', rot: 0, size: 6 },
        { x: 66, y: cy + 22, shape: 'square', fill: '#000', rot: 0.35, size: 5.5 },
        { x: 142, y: cy - 66, shape: 'star', fill: '#3a3a3a', rot: 0, size: 3.5 },
        { x: 512, y: cy - 52, shape: 'star', fill: '#000', rot: 0, size: 5.5 },
        { x: 476, y: cy - 16, shape: 'diamond', fill: '#fff', rot: 0, size: 6 },
        { x: 534, y: cy + 22, shape: 'square', fill: '#000', rot: -0.35, size: 5.5 },
        { x: 458, y: cy - 66, shape: 'star', fill: '#3a3a3a', rot: 0, size: 3.5 },
      ];
      accents.forEach((accent) =>
        this.drawCelebrationShape(
          ctx,
          accent.x,
          accent.y,
          accent.shape,
          accent.fill,
          accent.rot,
          accent.size,
          1,
        ),
      );
      ctx.globalAlpha = 1;
      return;
    }
    this.celebrationParticles.forEach((particle) => {
      const alpha = Math.max(0, Math.min(1, (particle.maxLife - particle.life) / 0.55));
      this.drawCelebrationShape(
        ctx,
        particle.x,
        particle.y,
        particle.shape,
        particle.fill,
        particle.rot,
        particle.shape === 'square' || particle.shape === 'star' ? 5.5 : 6,
        alpha,
      );
    });
    ctx.globalAlpha = 1;
  }

  private drawCelebrationShape(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    shape: CelebrationShape,
    fill: string,
    rotation: number,
    size: number,
    alpha: number,
  ) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.globalAlpha = alpha;
    if (shape === 'ribbon') {
      ctx.scale(1, Math.max(0.25, Math.abs(Math.cos(rotation * 2))));
      ctx.fillStyle = fill;
      ctx.fillRect(-4.5, -1.3, 9, 2.6);
      if (fill === '#fff') {
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(-4.5, -1.3, 9, 2.6);
      }
    } else if (shape === 'square' || shape === 'diamond') {
      if (shape === 'diamond') ctx.rotate(Math.PI / 4);
      ctx.fillStyle = fill;
      ctx.fillRect(-size / 2, -size / 2, size, size);
      if (fill === '#fff') {
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(-size / 2, -size / 2, size, size);
      }
    } else {
      ctx.beginPath();
      for (let point = 0; point < 8; point++) {
        const angle = (Math.PI * point) / 4 - Math.PI / 2;
        const radius = point % 2 === 0 ? size : 1.8;
        const pointX = Math.cos(angle) * radius;
        const pointY = Math.sin(angle) * radius;
        if (point === 0) ctx.moveTo(pointX, pointY);
        else ctx.lineTo(pointX, pointY);
      }
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      if (fill === '#fff') {
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawPlayer(ctx: CanvasRenderingContext2D) {
    const state = this.gameState();
    const crouching = state === 'running' && this.isDucking() && this.playerY === 0;
    const running = state === 'running' && this.playerY === 0;
    const bob = this.reducedMotion
      ? 0
      : running && !crouching
        ? -Math.abs(Math.sin(this.runPhase)) * 2.4
        : 0;
    const x = PLAYER_X;
    const floor = GROUND + this.playerY + bob;
    const duckPhase = this.runPhase * 1.7;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const drawLeg = (
      hipX: number,
      hipY: number,
      footX: number,
      footY: number,
      kneeX: number,
      kneeY: number,
      color: string,
      width: number,
    ) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(hipX, hipY);
      ctx.quadraticCurveTo(kneeX - 2, kneeY - 2, kneeX, kneeY);
      ctx.quadraticCurveTo(footX - 1, footY - 2, footX, footY);
      ctx.stroke();
      const angle = Math.atan2(footY - kneeY, footX - kneeX) * 0.18;
      this.drawSneaker(ctx, footX, footY, angle);
    };

    const drawArm = (
      shoulderX: number,
      shoulderY: number,
      elbowX: number,
      elbowY: number,
      handX: number,
      handY: number,
      color: string,
    ) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(shoulderX, shoulderY);
      ctx.quadraticCurveTo(elbowX - 1, elbowY - 2, elbowX, elbowY);
      ctx.quadraticCurveTo(handX + 2, handY - 1, handX, handY);
      ctx.stroke();
    };

    if (crouching) {
      const footA = x - 8 + Math.sin(duckPhase) * 9;
      const footB = x + 8 + Math.sin(duckPhase + Math.PI) * 9;
      drawLeg(x - 8, floor - 13, footA, floor - 2.5, (x - 8 + footA) / 2 + 3, floor - 8, '#2b2b2b', 4.6);
      drawLeg(x - 2, floor - 11, footB, floor - 2.5, (x - 2 + footB) / 2 + 4, floor - 7, '#000', 5);
      drawArm(x + 5, floor - 19, x + 10, floor - 13, x + 8, floor - 16, '#3a3a3a');
      this.drawDuckTorso(ctx, x, floor);
      drawArm(x + 7, floor - 20, x + 14, floor - 17, x + 13, floor - 20, '#000');
      this.drawFaceAndCap(ctx, x + 15, floor - 22, 0, 'ducking');
    } else if (this.playerY < 0) {
      drawLeg(x - 1, floor - 15, x - 12, floor - 5, x - 6, floor - 9, '#2b2b2b', 4.6);
      drawLeg(x + 3, floor - 15, x + 7, floor - 4, x + 10, floor - 10, '#000', 5);
      drawArm(x + 2, floor - 31, x - 5, floor - 38, x - 9, floor - 35, '#3a3a3a');
      this.drawStandingTorso(ctx, x, floor, 2);
      drawArm(x + 10, floor - 31, x + 17, floor - 39, x + 19, floor - 43, '#000');
      this.drawFaceAndCap(ctx, x + 8, floor - 46, this.velocityY < 0 ? -0.06 : 0.05, 'jumping');
    } else {
      const angleA = this.runPhase;
      const angleB = this.runPhase + Math.PI;
      const footA = running ? x + Math.sin(angleA) * 11 : x - 5;
      const footB = running ? x + Math.sin(angleB) * 11 : x + 6;
      const footYA = running ? floor - 3 - Math.max(0, Math.cos(angleA)) * 7.5 : floor - 3;
      const footYB = running ? floor - 3 - Math.max(0, Math.cos(angleB)) * 7.5 : floor - 3;
      const kneeAX = running ? (x - 1 + footA) / 2 + 4.5 + Math.max(0, Math.sin(angleA)) * 2.5 : x - 2;
      const kneeBX = running ? (x - 1 + footB) / 2 + 4.5 + Math.max(0, Math.sin(angleB)) * 2.5 : x + 2;
      const kneeAY = running ? (floor - 14 + footYA) / 2 - 1.5 : floor - 9;
      const kneeBY = running ? (floor - 14 + footYB) / 2 - 1.5 : floor - 8;
      drawLeg(x - 1, floor - 14, footB, footYB, kneeBX, kneeBY, '#2b2b2b', 4.6);
      drawArm(
        x + 1,
        floor - 29,
        x - 4 + Math.sin(this.runPhase) * 6,
        floor - 22,
        x - 5 + Math.sin(this.runPhase) * 8,
        floor - 24,
        '#3a3a3a',
      );
      this.drawStandingTorso(ctx, x, floor, running ? 2.5 : 0.5);
      drawLeg(x + 1, floor - 14, footA, footYA, kneeAX, kneeAY, '#000', 5);
      drawArm(
        x + 10,
        floor - 29,
        x + 10 + Math.sin(this.runPhase + Math.PI) * 6,
        floor - 22,
        x + 13 + Math.sin(this.runPhase + Math.PI) * 8,
        floor - 24,
        '#000',
      );
      this.drawFaceAndCap(
        ctx,
        x + 8,
        floor - 46,
        this.reducedMotion ? 0 : Math.sin(this.runPhase * 2) * 0.04,
        state,
      );
    }

    if (!this.reducedMotion && this.playerY < -2 && this.velocityY < -240) {
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x - 5, GROUND - 4);
      ctx.lineTo(x - 5, GROUND - 9);
      ctx.moveTo(x + 6, GROUND - 6);
      ctx.lineTo(x + 6, GROUND - 11);
      ctx.stroke();
    }

    if (state === 'gameover') this.drawImpact(ctx, x + 16, floor - 43);
    ctx.restore();
  }

  private drawSneaker(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(-4.5, -1.2);
    ctx.quadraticCurveTo(-3.8, -4, 0, -4);
    ctx.lineTo(3.4, -3.5);
    ctx.quadraticCurveTo(5, -2.5, 4.8, 0);
    ctx.lineTo(-4.5, 0);
    ctx.closePath();
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1.6;
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-1.2, -1);
    ctx.lineTo(0.8, -2.5);
    ctx.moveTo(0.6, -3.5);
    ctx.lineTo(1.8, -3.3);
    ctx.moveTo(1.9, -2.6);
    ctx.lineTo(3.1, -2.4);
    ctx.stroke();
    ctx.fillStyle = '#000';
    ctx.fillRect(-4.5, 0, 9.3, 1.6);
    ctx.restore();
  }

  private drawStandingTorso(ctx: CanvasRenderingContext2D, x: number, floor: number, lean: number) {
    ctx.beginPath();
    ctx.moveTo(x - 8, floor - 30);
    ctx.quadraticCurveTo(x - 10, floor - 32, x - 6, floor - 33);
    ctx.lineTo(x + 7 + lean, floor - 33);
    ctx.quadraticCurveTo(x + 12 + lean, floor - 31, x + 11, floor - 26);
    ctx.lineTo(x + 9, floor - 13);
    ctx.quadraticCurveTo(x + 1, floor - 11, x - 8, floor - 13);
    ctx.closePath();
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(x + 2 + lean * 0.4, floor - 33, 3.2, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    ctx.strokeStyle = '#3a3a3a';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - 6, floor - 16);
    ctx.quadraticCurveTo(x, floor - 14, x + 8, floor - 16);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + 8, floor - 31);
    ctx.lineTo(x + 12, floor - 25);
    ctx.stroke();
  }

  private drawDuckTorso(ctx: CanvasRenderingContext2D, x: number, floor: number) {
    ctx.beginPath();
    ctx.moveTo(x - 15, floor - 18);
    ctx.quadraticCurveTo(x - 12, floor - 24, x - 6, floor - 25);
    ctx.lineTo(x + 9, floor - 22);
    ctx.quadraticCurveTo(x + 13, floor - 21, x + 12, floor - 17);
    ctx.lineTo(x + 6, floor - 10);
    ctx.quadraticCurveTo(x - 3, floor - 10, x - 12, floor - 12);
    ctx.closePath();
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
  }

  private drawFaceAndCap(
    ctx: CanvasRenderingContext2D,
    centerX: number,
    headY: number,
    tilt: number,
    pose: GameState | 'ducking' | 'jumping',
  ) {
    const gameover = pose === 'gameover';
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(centerX - 6, headY + 5, 3, 7, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(centerX - 6, headY + 7);
    ctx.bezierCurveTo(centerX - 10, headY + 11, centerX - 7, headY + 16, centerX - 3, headY + 16);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(centerX - 5, headY + 15);
    ctx.bezierCurveTo(centerX - 7, headY + 5, centerX + 4, headY - 1, centerX + 10, headY + 4);
    ctx.lineTo(centerX + 12, headY + 11);
    ctx.quadraticCurveTo(centerX + 11, headY + 16, centerX + 5, headY + 17);
    ctx.lineTo(centerX - 2, headY + 16);
    ctx.closePath();
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1.8;
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#000';
    if (gameover) {
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(centerX + 5, headY + 8);
      ctx.lineTo(centerX + 9, headY + 12);
      ctx.moveTo(centerX + 9, headY + 8);
      ctx.lineTo(centerX + 5, headY + 12);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(centerX + 5, headY + 15, 2.2, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(centerX + 7, headY + 8, 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(centerX + 7.5, headY + 7.4, 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#3a3a3a';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(centerX + 4.5, headY + 5);
      ctx.quadraticCurveTo(centerX + 7, headY + 3.8, centerX + 9, headY + 5);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(centerX + 7, headY + 14);
      ctx.lineTo(centerX + 9, headY + 14);
      ctx.stroke();
    }
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(centerX + 10, headY + 10);
    ctx.quadraticCurveTo(centerX + 13, headY + 11, centerX + 10, headY + 12);
    ctx.stroke();

    ctx.save();
    ctx.translate(
      centerX + (gameover ? -1 : 0),
      headY + (gameover ? -4 : 0),
    );
    const rotation = gameover
      ? -0.2
      : pose === 'jumping'
        ? this.reducedMotion
          ? 0
          : this.velocityY < 0
            ? -0.05
            : 0.04
        : pose === 'running'
          ? tilt
          : 0;
    ctx.rotate(rotation);
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.moveTo(10.5, 2.8);
    ctx.quadraticCurveTo(9.5, -5.8, 0.5, -6.2);
    ctx.quadraticCurveTo(-8.2, -5.8, -9.2, 3.2);
    ctx.quadraticCurveTo(-15.5, 3.8, -20, 6.2);
    ctx.quadraticCurveTo(-15, 8.8, -8.5, 7.6);
    ctx.quadraticCurveTo(1.5, 6.4, 10.5, 2.8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(5.5, 2);
    ctx.quadraticCurveTo(0.5, -3.6, -5.8, 0.8);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(6.2, 3.6);
    ctx.quadraticCurveTo(8.2, 1.4, 9.6, 2.9);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(0, -4, 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawImpact(ctx: CanvasRenderingContext2D, x: number, y: number) {
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1.5;
    [[-12, -5, -17, -9], [10, -7, 15, -12], [-13, 7, -18, 9], [12, 5, 17, 8]].forEach((line) => {
      ctx.beginPath();
      ctx.moveTo(x + line[0], y + line[1]);
      ctx.lineTo(x + line[2], y + line[3]);
      ctx.stroke();
    });
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.moveTo(x, y - 7);
    ctx.lineTo(x + 1.8, y - 1.8);
    ctx.lineTo(x + 7, y);
    ctx.lineTo(x + 1.8, y + 1.8);
    ctx.lineTo(x, y + 7);
    ctx.lineTo(x - 1.8, y + 1.8);
    ctx.lineTo(x - 7, y);
    ctx.lineTo(x - 1.8, y - 1.8);
    ctx.closePath();
    ctx.fill();
  }

  private drawObstacle(ctx: CanvasRenderingContext2D, obstacle: Obstacle) {
    if (obstacle.kind === 'flying') {
      this.drawFlyingObstacle(ctx, obstacle);
      this.drawFlyingTag(ctx, obstacle);
      return;
    }
    this.drawGroundObstacle(ctx, obstacle);
    this.drawGroundTag(ctx, obstacle);
  }

  private drawGroundObstacle(ctx: CanvasRenderingContext2D, obstacle: Obstacle) {
    const { x, y, width, height, id } = obstacle;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    if (id === 'college') {
      ctx.fillRect(x, y + 20, 31, 16);
      ctx.strokeRect(x, y + 20, 31, 16);
      ctx.fillRect(x + 5, y + 4, 31, 17);
      ctx.strokeRect(x + 5, y + 4, 31, 17);
      ctx.strokeStyle = '#3a3a3a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 17, y + 8);
      ctx.lineTo(x + 34, y + 8);
      ctx.moveTo(x + 17, y + 13);
      ctx.lineTo(x + 34, y + 13);
      ctx.stroke();
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.moveTo(x + 12, y + 3);
      ctx.lineTo(x + 23, y);
      ctx.lineTo(x + 35, y + 3);
      ctx.lineTo(x + 23, y + 7);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x + 23, y + 4);
      ctx.quadraticCurveTo(x + 28, y + 10, x + 25, y + 14);
      ctx.quadraticCurveTo(x + 23, y + 16, x + 22, y + 14);
      ctx.stroke();
      ctx.fillStyle = '#000';
      ctx.fillRect(x + 31, y + 24, 2, 5);
    } else if (id === 'bills') {
      ctx.fillStyle = '#000';
      ctx.fillRect(x + 5, y + 3, 24, height - 2);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(x + 3, y + 1);
      for (let tooth = 0; tooth < 4; tooth++) {
        ctx.lineTo(x + 3 + tooth * 6, y + 4);
        ctx.lineTo(x + 6 + tooth * 6, y + 1);
      }
      ctx.lineTo(x + 27, y + 1);
      ctx.lineTo(x + 27, y + height);
      ctx.lineTo(x + 3, y + height);
      ctx.closePath();
      ctx.fill();
      ctx.strokeRect(x + 3, y + 2, 24, height - 2);
      ctx.fillStyle = '#000';
      ctx.font = 'bold 22px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('$', x + 15, y + 25);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.fillRect(x + 8, y + 28, 14, 1);
      ctx.fillRect(x + 8, y + 30.5, 11, 1);
      ctx.fillStyle = '#000';
      [7, 11, 15, 19, 23].forEach((bar, index) => ctx.fillRect(x + bar, y + 33, index % 2 ? 1 : 1.5, 7));
    } else if (id === 'deadlines') {
      ctx.fillStyle = '#000';
      ctx.fillRect(x + 1, y, 28, 4);
      ctx.fillRect(x + 1, y + height - 4, 28, 4);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(x + 4, y + 5);
      ctx.lineTo(x + 26, y + 5);
      ctx.lineTo(x + 16, y + 22);
      ctx.lineTo(x + 14, y + 22);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.moveTo(x + 14, y + 18);
      ctx.lineTo(x + 16, y + 21);
      ctx.lineTo(x + 18, y + 18);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(x + 14, y + 21, 2, 6);
      ctx.fillRect(x + 5, y + 29, 20, 13);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 8, y + 31);
      ctx.lineTo(x + 8, y + 40);
      ctx.stroke();
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + 5, y + 29);
      ctx.lineTo(x + 25, y + 29);
      ctx.stroke();
    } else if (id === 'bugs') {
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.ellipse(x + 23, y + 18, 10, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(x + 10, y + 15, 7, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(x + 7, y + 13, 0.75, 0, Math.PI * 2);
      ctx.arc(x + 7, y + 16.5, 0.75, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + 22, y + 8);
      ctx.lineTo(x + 22, y + 28);
      ctx.stroke();
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 1.5;
      for (let leg = 0; leg < 3; leg++) {
        const lx = x + 11 + leg * 7;
        ctx.beginPath();
        ctx.moveTo(lx, y + 20);
        ctx.quadraticCurveTo(lx - 4, y + 23, lx - 5, y + 28);
        ctx.moveTo(lx, y + 17);
        ctx.quadraticCurveTo(lx - 3, y + 13, lx - 5, y + 9);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(x + 6, y + 10);
      ctx.quadraticCurveTo(x + 2, y + 4, x + 4, y + 2);
      ctx.moveTo(x + 11, y + 9);
      ctx.quadraticCurveTo(x + 9, y + 3, x + 12, y + 1);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.moveTo(x + 19, y + height - 2);
      ctx.bezierCurveTo(x + 3, y + 24, x + 3, y + 2, x + 19, y + 11);
      ctx.bezierCurveTo(x + 35, y + 2, x + 35, y + 24, x + 19, y + height - 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.lineJoin = 'miter';
      ctx.beginPath();
      ctx.moveTo(x + 19, y + 7);
      ctx.lineTo(x + 15, y + 16);
      ctx.lineTo(x + 22, y + 20);
      ctx.lineTo(x + 17, y + 28);
      ctx.stroke();
      ctx.fillStyle = '#000';
      ctx.fillRect(x + 16, y + 3, 1.5, 1.5);
      ctx.fillRect(x + 21, y + 4, 1.5, 1.5);
    }
    ctx.restore();
  }

  private drawGroundTag(ctx: CanvasRenderingContext2D, obstacle: Obstacle) {
    const label = this.copy().obstacles[obstacle.id];
    const center = obstacle.x + obstacle.width / 2;
    ctx.fillStyle = '#000';
    ctx.fillRect(center - 1.5, GROUND - 0.5, 3, 3);
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(center, GROUND + 2);
    ctx.lineTo(center, 207);
    ctx.stroke();
    this.drawTag(ctx, label, center, 208, false);
  }

  private drawFlyingTag(ctx: CanvasRenderingContext2D, obstacle: Obstacle) {
    const center = obstacle.x + obstacle.width / 2;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(center, 119);
    ctx.lineTo(center, 125);
    ctx.stroke();
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.moveTo(center - 3, 124);
    ctx.lineTo(center + 3, 124);
    ctx.lineTo(center, 128);
    ctx.closePath();
    ctx.fill();
    this.drawTag(ctx, this.copy().obstacles[obstacle.id], center, 100, true);
  }

  private drawTag(
    ctx: CanvasRenderingContext2D,
    label: string,
    center: number,
    y: number,
    inverted: boolean,
  ) {
    ctx.font = "700 13px 'Courier New', monospace";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const width = ctx.measureText(label).width + 12;
    const tagX = center - width / 2;
    ctx.fillStyle = inverted ? 'rgba(0, 0, 0, 0.25)' : '#000';
    ctx.fillRect(tagX + 2, y + 2, width, 20);
    ctx.fillStyle = inverted ? '#000' : '#fff';
    ctx.fillRect(tagX, y, width, 20);
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(tagX, y, width, 20);
    ctx.fillStyle = inverted ? '#fff' : '#000';
    ctx.fillText(label, center, y + 10);
  }

  private drawFlyingObstacle(ctx: CanvasRenderingContext2D, obstacle: Obstacle) {
    const hover = this.reducedMotion ? 0 : Math.sin(this.elapsed * 6 + obstacle.phase) * 2;
    const flap = this.reducedMotion ? 3 : Math.sin(this.elapsed * 15 + obstacle.phase) * 7;
    const cx = obstacle.x + obstacle.width / 2;
    const cy = obstacle.y + obstacle.height / 2 + hover;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    if (obstacle.id === 'email') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
      ctx.fillRect(cx - 11, cy - 6.5, 26, 17);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(cx - 13, cy - 8.5);
      ctx.lineTo(cx + 13, cy - 8.5);
      ctx.lineTo(cx + 13, cy + 8.5);
      ctx.lineTo(cx - 13, cy + 8.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 12, cy - 7);
      ctx.lineTo(cx, cy + 1);
      ctx.lineTo(cx + 12, cy - 7);
      ctx.stroke();
      ctx.fillStyle = '#000';
      ctx.fillRect(cx - 2, cy - 1, 4, 4);
      this.drawEmailWing(ctx, cx - 14, cy, -flap, 1);
      this.drawEmailWing(ctx, cx + 14, cy, flap, -1);
    } else {
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.32)';
      ctx.lineWidth = 1;
      for (const radius of [5, 8]) {
        ctx.beginPath();
        ctx.arc(cx - 13, cy - 8, radius, Math.PI * 0.9, Math.PI * 1.45);
        ctx.stroke();
      }
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 2;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.moveTo(cx - 13, cy - 8);
      ctx.quadraticCurveTo(cx + 11, cy - 11, cx + 13, cy + 4);
      ctx.lineTo(cx + 7, cy + 10);
      ctx.lineTo(cx - 13, cy + 10);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx - 13, cy - 1);
      ctx.lineTo(cx - 19, cy + 2);
      ctx.lineTo(cx - 13, cy + 4);
      ctx.fill();
      ctx.fillStyle = '#fff';
      [-5, 1, 7].forEach((dot) => {
        ctx.beginPath();
        ctx.arc(cx + dot, cy, 1.6, 0, Math.PI * 2);
        ctx.fill();
      });
      this.drawMeetingWing(ctx, cx - 8, cy - 6, flap, 1);
      this.drawMeetingWing(ctx, cx + 8, cy - 6, -flap, -1);
    }
    ctx.restore();
  }

  private drawEmailWing(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    flap: number,
    side: -1 | 1,
  ) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(side, 1);
    ctx.rotate((flap * Math.PI) / 180);
    ctx.beginPath();
    ctx.moveTo(0, 1);
    ctx.quadraticCurveTo(-5, -5, -11, -9);
    ctx.quadraticCurveTo(-12, 0, -4, 5);
    ctx.closePath();
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-4, -1);
    ctx.lineTo(-8, -4);
    ctx.moveTo(-3.5, 1.5);
    ctx.lineTo(-7.5, -0.5);
    ctx.stroke();
    ctx.restore();
  }

  private drawMeetingWing(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    flap: number,
    side: -1 | 1,
  ) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(side, 1);
    const lift = this.reducedMotion ? -3 : -flap;
    ctx.fillStyle = '#000';
    ctx.strokeStyle = '#000';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-9, lift - 5, -14, lift);
    ctx.quadraticCurveTo(-7, lift + 3, 0, 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-3, 1);
    ctx.lineTo(-9, lift + 1);
    ctx.stroke();
    ctx.restore();
  }
}
