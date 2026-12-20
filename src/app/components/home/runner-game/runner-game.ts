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
  isDevMode,
  output,
  signal,
} from '@angular/core';
import { LanguageService, RunnerObstacleId } from '../../../services/language';
import { RunnerAudio } from './runner-audio';
import { HitBox, RunnerBoss, RunnerBossAtlas } from './runner-boss';
import { RunnerBossHudComponent } from './runner-boss-hud';
import { clamp01, drawSmoke, traceStar } from './runner-effects';
import { RunnerGuardian } from './runner-guardian';
import { BackdropLayer, RunnerScenery, UTOPIA_LAYERS } from './runner-scenery';
import { GOLD_FALLBACK_SECONDS, PRELOAD2_SCORE, PhaseEvent, RunnerPhases, SHINE_DURATION, SMOKE_DURATION, elapsedForScore, readDevStart } from './runner-phases';
import { RunnerSkins, SpriteKey, isMetallic } from './runner-skins';
import { RunnerTracks } from './runner-tracks';
import { RunnerLeaderboardComponent } from './runner-leaderboard';
import { RunnerNameComponent } from './runner-name';
import { RankingEntry, RunnerRanking, scoreAfter } from './runner-ranking';
import { RunnerGoatComponent, isNewLeader, readDevGoat } from './runner-goat';

type GameState = 'name' | 'ready' | 'running' | 'gameover';
type FieldObstacleId = Exclude<RunnerObstacleId, 'laser'>;
type ObstacleKind = 'ground' | 'flying';
type GestureAction = 'none' | 'jump' | 'duck';
type Obstacle = {
  id: FieldObstacleId;
  kind: ObstacleKind;
  x: number;
  y: number;
  width: number;
  height: number;
  phase: number;
};
type Pose = { key: SpriteKey; sx: number; sy: number; rot: number; dx: number; dy: number };
type DustParticle = {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r0: number;
  r1: number;
  age: number;
  life: number;
  light: boolean;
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
const MOBILE_VIEW_WIDTH = 420;
const FULLSCREEN_QUERY = '(max-width: 1024px), (max-height: 500px), (hover: none) and (pointer: coarse) and (max-width: 1366px)';
const HEIGHT = 240;
const GROUND = 192;
const PLAYER_X = 72;
const BOSS_LIVES = [0, 2, 3];
const HURT_GRACE = 1.2;
const BOSS2_GAP_FACTOR = 6;
const NECK_X = PLAYER_X + 15;
const SWIPE_THRESHOLD = 16;
const TAP_MAX_MS = 320;
const DAY_NIGHT_INTERVAL = 300;
const NIGHT_TRANSITION = 2.4;
const STORAGE_KEY = 'portfolio-runner-high-score';
const RESTART_DEBOUNCE_MS = 450;
const CELEBRATION_DURATION = 2.3;
const GAMEOVER_ANIMATION = 0.9;
const GAMEOVER_LIFT = 14;
const DUST_POOL_SIZE = 16;
const INK = '#1E1B22';
const SPRITE_SCALE = 68 / 1739;
const SPRITE_ANCHOR: Record<SpriteKey, number> = { open: 0.63, closed: 0.64, idleB: 0.6, duck: 0.7, duckB: 0.68 };
const SPRITE_SOURCES: Record<SpriteKey, string> = {
  open: 'assets/runner/perna-aberta.webp',
  closed: 'assets/runner/perna-fechada.webp',
  duck: 'assets/runner/agachado-a.webp',
  duckB: 'assets/runner/agachado-b.webp',
  idleB: 'assets/runner/idle-b.webp',
};
const STREET_TOP = GROUND - 6.24;
const BACKDROP_LAYERS: BackdropLayer[] = [
  ['skyline', 0.25, STREET_TOP - 62, 2020 / 3, 63, '', ''],
  ['rua', 1, STREET_TOP, 674 / 3, 124 / 3, '#5B626D', '#2E3340'],
  ['subsolo', 1, STREET_TOP + 124 / 3, 1469 / 3, 142 / 3, '#946150', '#432C30'],
];
const WORLD_BOTTOM = STREET_TOP + 266 / 3;
const UTOPIA_BANDS: BackdropLayer[] = UTOPIA_LAYERS.map(([name, factor, top, ...rest]) => [name, factor, STREET_TOP + top, ...rest]);
const GUARDIAN_HEAD = { standing: 66, ducking: 52 };
const SKY_STOPS: Array<[number, string, string, string, string]> = [
  [0, '#7FA6BA', '#0B1020', '#7FA6BA', '#0B1020'],
  [0.3, '#97B7C2', '#121A2E', '#97B7C2', '#121A2E'],
  [0.55, '#B9C6C0', '#1B2540', '#B9C6C0', '#1B2540'],
  [0.78, '#DCCFB0', '#2B3148', '#DCCFB0', '#2B3148'],
  [1, '#EBCF9F', '#3B3A4E', '#EBCF9F', '#3B3A4E'],
];
const CLOUD_BODY = [-0.08, 0, 0.05, -0.1, 0.15, -0.28, 0.19, -0.5, 0.29, -0.6, 0.35, -0.46, 0.41, -0.86, 0.54, -1, 0.65, -0.84, 0.71, -0.58, 0.79, -0.7, 0.87, -0.4, 0.93, -0.14, 1.08, 0];
const CLOUD_SHADE = [0.02, 0, 0.16, -0.16, 0.5, -0.12, 0.8, -0.2, 0.98, 0];
const FAR_CLOUDS: Array<[number, number, number]> = [[40, 30, 40], [340, 22, 34], [640, 40, 46]];
const NEAR_CLOUDS: Array<[number, number, number]> = [[130, 70, 70], [360, 92, 58], [560, 64, 78], [790, 86, 64]];
const PORTRAIT_CLOUDS: Array<[number, number, number]> = [
  [0.21, 0.13, 64], [0.71, 0.16, 36], [0.93, 0.18, 80], [0.5, 0.32, 72],
  [0.09, 0.62, 50], [0.29, 0.68, 66], [0.62, 0.65, 50], [0.89, 0.66, 68],
];
const MOON_CRATERS: Array<[number, number, number, number]> = [
  [-0.35, -0.3, 0.2, 0.15], [0.3, -0.45, 0.12, 0.1], [0.4, 0.2, 0.22, 0.17], [-0.2, 0.45, 0.14, 0.11], [-0.55, 0.15, 0.1, 0.13],
];
const OBSTACLE_FRAMES: Record<string, [number, number, number, number]> = {
  college: [0, 0, 138, 126],
  'college-borla': [140, 0, 30, 54],
  bills: [172, 0, 102, 144],
  deadlines: [276, 0, 102, 156],
  bugs: [0, 158, 120, 84],
  'bugs-patas-a': [122, 158, 102, 36],
  'bugs-patas-b': [226, 158, 102, 36],
  dating: [0, 244, 126, 120],
  email: [128, 244, 96, 69],
  'email-asa': [226, 244, 54, 57],
  meeting: [282, 244, 114, 78],
  'meeting-asa': [0, 366, 57, 51],
  merge: [59, 366, 132, 114],
  server: [193, 366, 102, 150],
  friday: [297, 366, 120, 126],
  'friday-fogo': [0, 518, 42, 54],
  legacy: [44, 518, 114, 120],
  bsod: [160, 518, 102, 78],
  nullptr: [264, 518, 108, 72],
  'null-cursor': [374, 518, 39, 51],
};
const OBSTACLE_POOLS: Record<ObstacleKind, FieldObstacleId[][]> = {
  ground: [['college', 'bills', 'deadlines', 'bugs', 'dating'], ['merge', 'server', 'friday', 'legacy']],
  flying: [['email', 'meeting'], ['bsod', 'nullptr']],
};
const FLYER_PARTS: Partial<Record<FieldObstacleId, [number, number, string, number, number, number, number, number]>> = {
  email: [28, 19, 'email-asa', 13, 1, -14, -10, 0],
  meeting: [34, 22, 'meeting-asa', 16, 4, -15, -8, 0],
  bsod: [30, 22, 'email-asa', 14, 3, -14, -10, 0],
  nullptr: [32, 20, 'meeting-asa', 9, 2, -15, -8, 6],
};
const CELEBRATION_COLORS = ['#E53935', '#FFD43B', '#2F9E44', '#228BE6', '#9C36B5', '#FF6B6B'];
const OBSTACLE_SIZES: Record<FieldObstacleId, [number, number, number, number]> = {
  college: [42, 38, 34, 32],
  bills: [30, 44, 24, 38],
  deadlines: [30, 48, 22, 42],
  bugs: [36, 30, 28, 24],
  dating: [38, 36, 28, 30],
  email: [42, 24, 0, 0],
  meeting: [44, 26, 0, 0],
  merge: [40, 34, 32, 28],
  server: [30, 46, 24, 40],
  friday: [36, 38, 28, 32],
  legacy: [34, 36, 28, 30],
  bsod: [42, 24, 0, 0],
  nullptr: [44, 24, 0, 0],
};
const RECORD_ACCENTS:Array<[number, number, CelebrationShape, string, number, number]> = [
  [0.15, -52, 'star', '#FFD43B', 0, 5.5],
  [0.21, -16, 'diamond', '#E53935', 0, 6],
  [0.12, 22, 'square', '#228BE6', 0.35, 5.5],
  [0.24, -66, 'star', '#2F9E44', 0, 3.5],
  [0.85, -52, 'star', '#FFD43B', 0, 5.5],
  [0.79, -16, 'diamond', '#9C36B5', 0, 6],
  [0.88, 22, 'square', '#FF6B6B', -0.35, 5.5],
  [0.76, -66, 'star', '#2F9E44', 0, 3.5],
];
const UNLOCK_EVENTS =['pointerdown', 'pointerup', 'touchstart', 'touchend', 'click', 'keydown'] as const;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mod = (value: number, size: number) => ((value % size) + size) % size;
const easeOutQuad = (t: number) => 1 - (1 - t) * (1 - t);
const easeInQuad = (t: number) => t * t;
const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;
const easeOutBack = (t: number) => 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2);
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const pingPong = (time: number, period: number) => 0.5 - 0.5 * Math.cos((2 * Math.PI * time) / period);
const stillPose = (key: SpriteKey): Pose => ({ key, sx: 1, sy: 1, rot: 0, dx: 0, dy: 0 });
const cellHash = (x: number, y: number) =>
  (Math.imul(Math.round(x), 73856093) ^ Math.imul(Math.round(y), 19349663)) >>> 0;

@Component({
  selector: 'app-runner-game',
  imports: [CommonModule, RunnerNameComponent, RunnerLeaderboardComponent, RunnerBossHudComponent, RunnerGoatComponent],
  templateUrl: './runner-game.html',
  styleUrl: './runner-game.css',
})
export class RunnerGameComponent implements AfterViewInit, OnDestroy {
  @ViewChild('gameCanvas') private canvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('gameWindow') private gameWindow?: ElementRef<HTMLElement>;
  @ViewChild('stage') private stage?: ElementRef<HTMLElement>;

  readonly closed = output<void>();
  readonly language = inject(LanguageService);
  private readonly audio = inject(RunnerAudio);
  readonly ranking = inject(RunnerRanking);
  readonly copy = computed(() => this.language.text().home.runnerGame);
  readonly gameState = signal<GameState>('name');
  readonly isDucking = signal(false);
  readonly score = signal(0);
  readonly best = signal(this.readBest());
  readonly obstacleHit = signal<RunnerObstacleId>('college');
  readonly isNewRecord = signal(false);
  readonly goat = signal(false);
  readonly goatLeader = signal<RankingEntry | null>(null);
  readonly isMuted = signal(false);
  readonly isWindowFullscreen = signal(false);
  readonly liveMessage = signal('');
  readonly bossHud = signal<{ hp: number; max: number; level: number; lives: number; maxLives: number } | null>(null);
  readonly reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  private frame = 0;
  private viewWidth = WIDTH;
  private logicalHeight = HEIGHT;
  private worldOffsetY = 0;
  private nightMix = 0;
  private nightTarget = 0;
  private mixV = 0;
  private resizeObserver?: ResizeObserver;
  private lastTimestamp = 0;
  private elapsed = 0;
  private readonly phases = new RunnerPhases();
  private readonly skins = new RunnerSkins();
  private readonly guardian = new RunnerGuardian();
  private readonly scenery = new RunnerScenery();
  private readonly tracks = new RunnerTracks(this.audio);
  private boss: RunnerBoss | null = null;
  private readonly bossAtlas = new RunnerBossAtlas();
  private bossPending: 0 | 1 | 2 = 0;
  private readonly devStart = readDevStart(window.location.search, isDevMode());
  private devRun = false;
  private readonly devGoat = readDevGoat(window.location.search, isDevMode());
  private pointerDownAt = 0;
  private muzzleFlash = 0;
  private lives = 0;
  private hurtAge = Number.POSITIVE_INFINITY;
  private runStartedAt = 0;
  private clock = 0;
  private idleTime = 0;
  private speed = 265;
  private distance = 0;
  private playerY = 0;
  private velocityY = 0;
  private obstacles: Obstacle[] = [];
  private lastObstacle: FieldObstacleId | undefined;
  private lastCollision = 0;
  private focusFrame = 0;
  private previousPlayerY = 0;
  private spawnCount = 0;
  private consecutiveFlying = 0;
  private nextKind: ObstacleKind | undefined;
  private stepPhase = 0;
  private stepCount = 0;
  private runAmplitude = 3.2;
  private jumpAge = Number.POSITIVE_INFINITY;
  private landAge = Number.POSITIVE_INFINITY;
  private duckTarget = false;
  private duckAge = Number.POSITIVE_INFINITY;
  private gameoverAge = 0;
  private pose: Pose = stillPose('idleB');
  private readonly dust: DustParticle[] = Array.from({ length: DUST_POOL_SIZE }, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    r0: 0,
    r1: 0,
    age: 0,
    life: 1,
    light: false,
  }));
  private dustCursor = 0;
  private callout: MilestoneCallout | undefined;
  private celebrationFrame = 0;
  private celebrationParticles: CelebrationParticle[] = [];
  private celebrationElapsed = 0;
  private celebrationLastTime = 0;
  private pointerStartX = 0;
  private pointerStartY = 0;
  private activePointerId: number | undefined;
  private gestureAction: GestureAction = 'none';
  private readonly sprites: Partial<Record<SpriteKey, HTMLImageElement>> = {};
  private spritesReady = false;
  private readonly backdrop: Record<string, HTMLImageElement> = {};
  private readonly celestial = new Map<string, HTMLCanvasElement>();
  private readonly tagWidths = new Map<string, number>();
  private skyGradient?: CanvasGradient;
  private skyGradientKey = '';
  private readonly colorCache = new Map<string, string>();
  private readonly onKeyDown = (event: KeyboardEvent) => this.handleKey(event);
  private readonly onKeyUp = (event: KeyboardEvent) => this.handleKeyUp(event);
  private readonly onWindowBlur = () => this.resetTouchAndDuck();
  private readonly onResize = () => {
    this.syncCanvasSize();
    requestAnimationFrame(() => this.syncCanvasSize());
  };
  private readonly onVisibilityChange = () => {
    this.tracks.setHidden(document.hidden);
    if (document.hidden) this.audio.stopMusic();
    else if (this.gameState() === 'running') this.applyMusic();
  };
  private readonly onAudioUnlock = () => {
    if (this.isMuted()) return;
    this.audio.unlock();
    if (this.gameState() === 'running' && !document.hidden && !this.tracks.active && !this.audio.isMusicRunning()) {
      this.applyMusic();
    }
  };

  constructor() {
    this.isMuted.set(this.audio.isMuted());
    this.tracks.setMuted(this.isMuted());
    this.tracks.setHidden(document.hidden);
    this.tracks.onEnded = (id) => {
      if (id === 'gold') this.phases.endGold();
    };
    this.tracks.onFailed = () => this.applyMusic();
    effect(() => {
      this.language.text();
      if (this.gameState() !== 'running') this.draw();
    });
  }

  ngAfterViewInit() {
    this.syncCanvasSize();
    for (const name of [...BACKDROP_LAYERS.map((layer) => layer[0]), 'obstaculos']) {
      for (const phase of ['dia', 'noite']) {
        const img = new Image();
        img.onload = () =>
          img.decode().then(() => {
            this.backdrop[`${name}-${phase}`] = img;
            if (this.gameState() !== 'running') this.draw();
          }, () => undefined);
        img.src = `assets/runner/${name === 'obstaculos' ? '' : 'bg-'}${name}-${phase}.webp`;
      }
    }
    const keys = Object.keys(SPRITE_SOURCES) as SpriteKey[];
    let loaded = 0;
    for (const key of keys) {
      const img = new Image();
      img.onload = () => {
        this.sprites[key] = img;
        loaded += 1;
        if (loaded === keys.length) {
          this.spritesReady = true;
          if (this.gameState() !== 'running') this.draw();
        }
      };
      img.src = SPRITE_SOURCES[key];
    }
    if (typeof ResizeObserver !== 'undefined' && this.stage?.nativeElement) {
      this.resizeObserver = new ResizeObserver(() => this.syncCanvasSize());
      this.resizeObserver.observe(this.stage.nativeElement);
    }
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('orientationchange', this.onResize);
    for (const eventName of UNLOCK_EVENTS) {
      window.addEventListener(eventName, this.onAudioUnlock, { capture: true, passive: true });
    }
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    document.addEventListener('fullscreenchange', this.onFullscreenChange);
    this.focusFrame = requestAnimationFrame(() => {
      this.focusFrame = 0;
      if (this.gameState() !== 'name') this.gameWindow?.nativeElement.focus();
    });
    this.startAmbient();
    this.ranking.connect();
  }

  ngOnDestroy() {
    this.cleanup();
  }

  close() {
    this.cleanup();
    this.closed.emit();
  }

  confirmName() {
    if (this.gameState() !== 'name') return;
    this.gameState.set('ready');
    this.gameWindow?.nativeElement.focus();
    this.startAmbient();
  }

  jump() {
    this.stopDuck();
    if (this.gameState() === 'ready') {
      this.startGame();
      return;
    }
    if (this.gameState() === 'running' && this.playerY === 0) {
      this.velocityY = -390;
      this.beginJumpAnimation();
      this.audio.playJump();
    }
    if (this.gameState() === 'gameover') this.restart();
  }

  onCanvasPointerDown(event: PointerEvent) {
    event.preventDefault();
    if (!this.isMuted()) this.audio.unlock();
    if (this.gameState() === 'running' && event.pointerType === 'mouse' && this.phases.isBossPhase) {
      this.fire();
      return;
    }
    if (this.gameState() !== 'running' || event.pointerType === 'mouse') {
      this.jump();
      return;
    }
    this.pointerDownAt = performance.now();
    this.pointerStartX = event.clientX;
    this.pointerStartY = event.clientY;
    this.activePointerId = event.pointerId;
    this.gestureAction = 'none';
    try {
      (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId);
    } catch {}
  }

  onCanvasPointerMove(event: PointerEvent) {
    if (this.activePointerId !== event.pointerId || this.gameState() !== 'running') return;
    const deltaX = event.clientX - this.pointerStartX;
    const deltaY = event.clientY - this.pointerStartY;
    if (Math.abs(deltaY) < SWIPE_THRESHOLD || Math.abs(deltaY) < Math.abs(deltaX)) return;
    if (deltaY <= -SWIPE_THRESHOLD) {
      if (this.gestureAction !== 'jump') {
        this.jump();
        this.gestureAction = 'jump';
      }
      this.pointerStartX = event.clientX;
      this.pointerStartY = event.clientY;
    } else if (deltaY >= SWIPE_THRESHOLD) {
      if (this.gestureAction !== 'duck') {
        this.startDuck();
        this.gestureAction = 'duck';
      }
      this.pointerStartX = event.clientX;
      this.pointerStartY = event.clientY;
    }
  }

  onCanvasPointerUp(event: PointerEvent) {
    if (this.activePointerId !== event.pointerId) return;
    const action = this.gestureAction;
    this.activePointerId = undefined;
    this.gestureAction = 'none';
    if (action === 'duck') this.stopDuck();
    else if (action === 'none' && this.gameState() === 'running') {
      if (!this.phases.isBossPhase) this.jump();
      else if (performance.now() - this.pointerDownAt <= TAP_MAX_MS) this.fire();
    }
  }

  onCanvasPointerCancel(event: PointerEvent) {
    if (this.activePointerId !== event.pointerId) return;
    this.activePointerId = undefined;
    this.gestureAction = 'none';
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
    if (muted) this.audio.playClick();
    this.isMuted.set(muted);
    this.audio.setMuted(muted);
    this.tracks.setMuted(muted);
    if (muted) this.audio.stopMusic();
    else {
      this.audio.unlock();
      this.audio.playClick();
      if (this.gameState() === 'running' && !document.hidden) this.applyMusic();
    }
    this.gameWindow?.nativeElement.focus();
  }

  toggleFullscreen() {
    const el = this.gameWindow?.nativeElement;
    if (!el || typeof el.requestFullscreen !== 'function') return;
    try {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      else void el.requestFullscreen().catch(() => undefined);
    } catch {}
    el.focus();
  }

  stopDuck() {
    this.isDucking.set(false);
  }

  fire() {
    const boss = this.boss;
    if (this.gameState() !== 'running' || !boss?.fighting) return false;
    const ducking = this.isDucking() && this.playerY === 0;
    const [x, y] = ducking ? [PLAYER_X + 34, GROUND - 45] : [PLAYER_X + 40, GROUND - 48 + this.playerY];
    if (!boss.shoot(x, y)) return false;
    this.muzzleFlash = 0.07;
    this.audio.playShoot();
    return true;
  }

  finishGoat() {
    if (!this.goat()) return;
    this.goat.set(false);
    this.lastCollision = performance.now();
  }

  restart() {
    if (
      this.gameState() !== 'gameover' ||
      performance.now() - this.lastCollision < RESTART_DEBOUNCE_MS
    ) {
      return;
    }
    this.audio.playClick();
    this.startGame();
  }

  private handleKey(event: KeyboardEvent) {
    const key = event.code;
    if (key === 'Escape') {
      event.preventDefault();
      this.close();
      return;
    }
    if (this.gameState() === 'name') return;
    if (this.goat()) {
      event.preventDefault();
      this.finishGoat();
      return;
    }
    if (!this.isMuted()) this.audio.unlock();
    if (key === 'KeyF') {
      event.preventDefault();
      this.fire();
      return;
    }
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
    if (!this.isFullscreen()) {
      const cssHeight = Math.round((cssWidth * HEIGHT) / WIDTH);
      this.viewWidth = WIDTH;
      this.logicalHeight = HEIGHT;
      this.worldOffsetY = 0;
      canvas.width = Math.max(1, Math.round(cssWidth * dpr));
      canvas.height = Math.max(1, Math.round(cssHeight * dpr));
      const scale = canvas.width / this.viewWidth;
      context.setTransform(scale, 0, 0, scale, 0, 0);
    } else {
      const cssHeight = bounds.height > 0 ? bounds.height : HEIGHT;
      const aspect = cssWidth / cssHeight;
      this.viewWidth = aspect < 1 ? MOBILE_VIEW_WIDTH : Math.max(WIDTH, Math.round(HEIGHT * aspect));
      this.logicalHeight = Math.max(HEIGHT, Math.round((this.viewWidth * cssHeight) / cssWidth));
      this.worldOffsetY = Math.max(0, Math.ceil(this.logicalHeight - WORLD_BOTTOM));
      canvas.width = Math.max(1, Math.round(cssWidth * dpr));
      canvas.height = Math.max(1, Math.round(cssHeight * dpr));
      const scale = canvas.width / this.viewWidth;
      context.setTransform(scale, 0, 0, scale, 0, 0);
    }
    this.celestial.clear();
    this.skyGradient = undefined;
    this.boss?.resize(this.viewWidth);
    this.draw();
  }

  private isFullscreen() {
    return (
      document.fullscreenElement === this.gameWindow?.nativeElement ||
      (window.matchMedia?.(FULLSCREEN_QUERY).matches ?? window.innerWidth <= 540)
    );
  }

  private readonly onFullscreenChange = () => {
    this.isWindowFullscreen.set(document.fullscreenElement === this.gameWindow?.nativeElement);
    this.syncCanvasSize();
  };

  private resetTouchAndDuck() {
    this.activePointerId = undefined;
    this.gestureAction = 'none';
    this.stopDuck();
  }

  private updateNightCycle(dt: number) {
    const target = Math.floor(this.score() / DAY_NIGHT_INTERVAL) % 2 === 1 ? 1 : 0;
    if (target !== this.nightTarget) {
      this.nightTarget = target;
      this.audio.playNight(target === 1);
    }
    if (this.reducedMotion) {
      this.nightMix = target;
      return;
    }
    const step = dt / NIGHT_TRANSITION;
    if (this.nightMix < target) this.nightMix = Math.min(target, this.nightMix + step);
    else if (this.nightMix > target) this.nightMix = Math.max(target, this.nightMix - step);
  }

  private lerpColor(dayHex: string, nightHex: string, mix: number) {
    if (mix <= 0) return dayHex;
    if (mix >= 1) return nightHex;
    const step = Math.round(mix * 100);
    const key = `${dayHex}${nightHex}${step}`;
    const cached = this.colorCache.get(key);
    if (cached) return cached;
    const t = step / 100;
    const d = parseInt(dayHex.slice(1), 16);
    const n = parseInt(nightHex.slice(1), 16);
    const r = Math.round(((d >> 16) & 255) + (((n >> 16) & 255) - ((d >> 16) & 255)) * t);
    const g = Math.round(((d >> 8) & 255) + (((n >> 8) & 255) - ((d >> 8) & 255)) * t);
    const b = Math.round((d & 255) + ((n & 255) - (d & 255)) * t);
    const color = `rgb(${r}, ${g}, ${b})`;
    if (this.colorCache.size > 512) this.colorCache.clear();
    this.colorCache.set(key, color);
    return color;
  }

  private scroll(factor: number) {
    return this.reducedMotion ? 0 : this.distance * factor;
  }

  private startGame() {
    this.stopCelebration();
    this.gameState.set('running');
    this.isDucking.set(false);
    this.isNewRecord.set(false);
    this.goat.set(false);
    this.goatLeader.set(null);
    this.score.set(0);
    this.nightMix = 0;
    this.nightTarget = 0;
    this.elapsed = 0;
    this.runStartedAt = performance.now();
    this.speed = 265;
    this.distance = 0;
    this.playerY = 0;
    this.previousPlayerY = 0;
    this.velocityY = -390;
    this.stepPhase = 0;
    this.stepCount = 0;
    this.landAge = Number.POSITIVE_INFINITY;
    this.duckTarget = false;
    this.duckAge = Number.POSITIVE_INFINITY;
    this.gameoverAge = 0;
    for (const particle of this.dust) particle.active = false;
    this.beginJumpAnimation();
    this.audio.playJump();
    this.obstacles = [];
    this.lastObstacle = undefined;
    this.spawnCount = 0;
    this.consecutiveFlying = 0;
    this.nextKind = undefined;
    this.callout = undefined;
    this.phases.reset();
    this.boss = null;
    this.bossPending = 0;
    this.bossHud.set(null);
    this.guardian.reset();
    this.scenery.reset();
    this.tracks.stop(0);
    this.muzzleFlash = 0;
    this.lives = 0;
    this.hurtAge = Number.POSITIVE_INFINITY;
    this.devRun = this.devStart > 0 || this.devGoat;
    if (this.devStart > 0) {
      this.elapsed = elapsedForScore(this.devStart);
      this.score.set(scoreAfter(this.elapsed));
      if (this.devStart >= PRELOAD2_SCORE) {
        this.phases.skipToSilver();
        this.handlePhaseEvent('preload1');
      }
    }
    this.resetTouchAndDuck();
    this.liveMessage.set(this.copy().liveStarted);
    this.audio.stopMusic();
    this.applyMusic();
    this.lastTimestamp = 0;
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame((time) => this.tick(time));
  }

  private beginJumpAnimation() {
    this.jumpAge = 0;
    const vx = [-60, -95, -130];
    const vy = [-18, -26, -12];
    for (let index = 0; index < 3; index++) {
      this.emitDust(PLAYER_X - 4, GROUND - 1, vx[index], vy[index], 2.5, 4.8, 0.34);
    }
  }

  private tick(timestamp: number) {
    if (this.gameState() !== 'running') return;
    const realDt = Math.max(0, Math.min((timestamp - (this.lastTimestamp || timestamp)) / 1000, 0.05));
    const dt = realDt * this.phases.timeScale;
    this.lastTimestamp = timestamp;
    this.elapsed += dt;
    this.clock += dt;
    this.jumpAge += dt;
    this.landAge += dt;
    this.duckAge += dt;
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
    this.updateNightCycle(dt);
    this.distance += this.speed * dt;
    this.previousPlayerY = this.playerY;
    this.playerY += this.velocityY * dt;
    if (this.playerY < 0) this.velocityY += (this.isDucking() ? 2450 : 1050) * dt;
    if (this.playerY > 0) {
      this.playerY = 0;
      this.velocityY = 0;
    }
    if (this.previousPlayerY < 0 && this.playerY === 0) {
      this.landAge = 0;
      this.stepPhase = 0;
      this.audio.playLand();
      this.emitBurst(PLAYER_X + 2, 6, 0.42);
    }
    if (this.playerY === 0 && this.isDucking()) this.velocityY = 0;
    if (this.playerY === 0) this.advanceStride(dt);
    this.updateDuckTarget();
    this.updateEffects(dt);
    this.updatePose(dt);
    this.moveObstacles(dt);
    if (this.gameState() !== 'running') return;
    this.updateBattle(realDt, dt);
    if (this.gameState() !== 'running') return;
    this.draw();
    this.frame = requestAnimationFrame((next) => this.tick(next));
  }

  private advanceStride(dt: number) {
    const ducking = this.isDucking();
    const stepsPerSecond = this.reducedMotion
      ? 3
      : Math.min(4.4, Math.max(2.9, 2.9 + (this.speed - 265) * 0.006)) * (ducking ? 1.2 : 1);
    this.stepPhase += dt * stepsPerSecond;
    while (this.stepPhase >= 1) {
      this.stepPhase -= 1;
      this.stepCount += 1;
      this.audio.playStep(ducking);
      if (!ducking) this.emitDust(PLAYER_X - 8, GROUND - 1, -this.speed * 0.3, -14, 2.2, 4.2, 0.32);
      else this.emitDust(PLAYER_X + (this.stepCount % 2 ? -14 : 8), GROUND - 1, -this.speed * 0.4, -6, 1.8, 3.2, 0.26);
    }
  }

  private updateDuckTarget() {
    const want = this.gameState() === 'running' && this.isDucking() && this.playerY === 0;
    if (want === this.duckTarget) return;
    this.duckTarget = want;
    this.duckAge = this.reducedMotion ? Number.POSITIVE_INFINITY : 0;
  }

  private startAmbient() {
    if (this.reducedMotion || this.gameState() === 'running') return;
    cancelAnimationFrame(this.frame);
    this.lastTimestamp = 0;
    this.frame = requestAnimationFrame((time) => this.ambientTick(time));
  }

  private ambientTick(timestamp: number) {
    this.frame = 0;
    const state = this.gameState();
    if (state === 'running') return;
    const dt = Math.max(0, Math.min((timestamp - (this.lastTimestamp || timestamp)) / 1000, 0.05));
    this.lastTimestamp = timestamp;
    if (state === 'ready' || state === 'name') {
      this.clock += dt;
      this.idleTime += dt;
      this.updatePose(dt);
      this.draw();
      this.frame = requestAnimationFrame((next) => this.ambientTick(next));
      return;
    }
    const before = this.gameoverAge;
    this.gameoverAge = Math.min(GAMEOVER_ANIMATION, this.gameoverAge + dt);
    if (before < 0.52 && this.gameoverAge >= 0.52) this.emitBurst(NECK_X - 44, 6.5, 0.45);
    this.updateEffects(dt);
    this.updatePose(dt);
    this.draw();
    if (this.gameoverAge < GAMEOVER_ANIMATION) {
      this.frame = requestAnimationFrame((next) => this.ambientTick(next));
    }
  }

  private moveObstacles(dt: number) {
    this.obstacles.forEach((obstacle) => (obstacle.x -= this.speed * dt));
    this.obstacles = this.obstacles.filter((obstacle) => obstacle.x > -90);
    const last = this.obstacles[this.obstacles.length - 1];
    if (!this.phases.spawnsObstacles) {
      this.nextKind = undefined;
    } else if (!last) {
      this.spawnObstacle('ground');
    } else {
      this.nextKind ??= this.chooseObstacleKind();
      const base =
        last.kind !== this.nextKind
          ? Math.max(280, this.speed * 1.12)
          : Math.max(230, this.speed * 0.95);
      const gap = this.phases.phase === 'boss2' ? base * BOSS2_GAP_FACTOR : base;
      if (last.x < this.viewWidth - gap) {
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

  private updateBattle(realDt: number, dt: number) {
    this.muzzleFlash = Math.max(0, this.muzzleFlash - realDt);
    this.hurtAge += realDt;
    for (const event of this.phases.update(realDt, this.score())) this.handlePhaseEvent(event);
    if (this.bossPending && !this.phases.smoking && (this.bossPending === 2 || !this.obstacles.length)) {
      this.boss = new RunnerBoss(this.bossPending, this.viewWidth);
      this.lives = BOSS_LIVES[this.bossPending];
      this.hurtAge = Number.POSITIVE_INFINITY;
      this.bossPending = 0;
      this.syncBossHud();
      this.liveMessage.set(this.copy().liveBoss);
    }
    const boss = this.boss;
    if (boss) {
      const result = boss.update(dt, (arrival) => this.obstacleArrives(arrival));
      if (result.fired) this.audio.playBossShot();
      if (result.hits) {
        this.audio.playBossHit();
        this.syncBossHud();
      }
      if (result.defeated) {
        this.audio.playBossExplode();
        this.phases.bossDefeated();
        this.liveMessage.set(this.copy().liveBossDown);
      }
      if (boss.state === 'gone') {
        this.boss = null;
        this.bossHud.set(null);
      } else {
        const shot = boss.hitPlayer(this.playerBox());
        if (shot && this.hurtAge >= HURT_GRACE) {
          this.lives--;
          if (this.lives <= 0) {
            this.endGame('laser');
            return;
          }
          boss.shots = boss.shots.filter((item) => item !== shot);
          this.hurtAge = 0;
          this.audio.playHurt();
          this.liveMessage.set(this.copy().liveHurt);
          this.syncBossHud();
        }
      }
    }
    this.guardian.setVisible(this.phases.hasGuardian);
    this.guardian.update(realDt);
    this.scenery.setActive(this.phases.phase === 'silver' || this.phases.phase === 'gold');
    this.scenery.update(realDt);
  }

  private handlePhaseEvent(event: PhaseEvent) {
    if (event === 'preload1' || event === 'boss1') {
      this.skins.load('armor');
      this.skins.load('silver');
      this.guardian.load();
      this.scenery.load();
      this.tracks.preload('silver');
      this.bossAtlas.load();
    }
    if (event === 'preload2' || event === 'boss2') {
      this.skins.load('gold');
      this.tracks.preload('gold');
    }
    if (event === 'preload1' || event === 'preload2') return;
    this.audio.playSmoke();
    if (event === 'boss1' || event === 'boss2') this.bossPending = event === 'boss1' ? 1 : 2;
    if (event === 'silver' || event === 'gold') this.audio.playShine();
    this.applyMusic();
  }

  private applyMusic() {
    const music = this.phases.music;
    if (music === 'silver' || music === 'gold') {
      if (this.tracks.current === music) return;
      if (this.tracks.play(music)) {
        this.audio.fadeOutMusic();
        return;
      }
      if (music === 'gold') this.phases.goldLimit = GOLD_FALLBACK_SECONDS;
    } else if (this.tracks.active) {
      this.tracks.stop();
    }
    const style = music === 'dark' ? 'dark' : 'normal';
    const changed = this.audio.getMusicStyle() !== style;
    this.audio.setMusicStyle(style);
    if (this.isMuted() || document.hidden || this.gameState() !== 'running') return;
    if (changed || !this.audio.isMusicRunning()) this.audio.startMusic(() => this.speed);
  }

  private syncBossHud() {
    const boss = this.boss;
    this.bossHud.set(boss ? { hp: boss.hp, max: boss.maxHp, level: boss.level, lives: this.lives, maxLives: BOSS_LIVES[boss.level] } : null);
  }

  private obstacleArrives(arrival: number) {
    return this.obstacles.some((obstacle) => Math.abs((obstacle.x + obstacle.width / 2 - PLAYER_X) / this.speed - arrival) < 0.45);
  }

  private playerBox(): HitBox {
    const ducking = this.isDucking() && this.playerY === 0;
    return {
      left: PLAYER_X - (ducking ? 14 : 10),
      right: PLAYER_X + (ducking ? 16 : 10),
      top: (ducking ? GROUND - 52 : GROUND - 64) + this.playerY,
      bottom: GROUND + this.playerY,
    };
  }

  private chooseObstacleKind(): ObstacleKind {
    if (this.phases.phase === 'boss2') return 'ground';
    const unlocked = this.score() >= 60 || this.spawnCount >= 3;
    if (unlocked && this.consecutiveFlying < 2 && Math.random() < 0.3) return 'flying';
    return 'ground';
  }

  private spawnObstacle(kind: ObstacleKind) {
    const pool = OBSTACLE_POOLS[kind][Math.random() < 0.5 ? 0 : 1];
    const choices = pool.filter((id) => id !== this.lastObstacle);
    const id = choices[Math.floor(Math.random() * choices.length)];
    const [width, height] = OBSTACLE_SIZES[id];
    const flying = kind === 'flying';
    this.obstacles.push({
      id,
      kind,
      x: this.viewWidth + 24,
      y: flying ? (id === 'email' ? 112 : 110) : GROUND - height,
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
    const playerLeft = PLAYER_X - (ducking ? 14 : 10);
    const playerRight = PLAYER_X + (ducking ? 16 : 10);
    const playerTop = (ducking ? GROUND - 38 : GROUND - 46) + this.playerY;
    const playerBottom = GROUND + this.playerY;
    if (obstacle.kind === 'flying') {
      const headTop = (ducking ? GROUND - 52 : GROUND - 64) + this.playerY;
      return (
        PLAYER_X + 24 > obstacle.x + 5 &&
        playerLeft < obstacle.x + obstacle.width - 5 &&
        playerBottom > obstacle.y + 4 &&
        headTop < obstacle.y + 23
      );
    }
    const [, , hitWidth, hitHeight] = OBSTACLE_SIZES[obstacle.id];
    return (
      playerRight > obstacle.x + (obstacle.width - hitWidth) / 2 &&
      playerLeft < obstacle.x + (obstacle.width + hitWidth) / 2 &&
      playerBottom > obstacle.y + obstacle.height - hitHeight &&
      playerTop < obstacle.y + obstacle.height
    );
  }

  private endGame(id: RunnerObstacleId) {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.resetTouchAndDuck();
    this.gameState.set('gameover');
    this.lastCollision = performance.now();
    this.gameoverAge = this.reducedMotion ? GAMEOVER_ANIMATION : 0;
    this.obstacleHit.set(id);
    this.tracks.stop(0.6);
    this.bossHud.set(null);
    this.isNewRecord.set(this.score() > this.best());
    const leads = isNewLeader(this.score(), this.ranking.state(), this.ranking.top());
    let sent = false;
    if (this.isNewRecord()) {
      this.best.set(this.score());
      try {
        localStorage.setItem(STORAGE_KEY, String(this.score()));
      } catch {}
      if (!this.devRun) sent = this.ranking.submit(this.score(), (performance.now() - this.runStartedAt) / 1000);
    }
    const goat = this.devGoat || (sent && leads);
    if (goat) {
      this.goatLeader.set({ id: this.ranking.playerId, name: this.ranking.name() || this.copy().rankingYou, score: this.score() });
      this.goat.set(true);
      this.audio.playGoat();
    } else if (this.isNewRecord()) {
      if (!this.reducedMotion) this.startCelebration();
      this.audio.playNewRecord();
    } else {
      this.audio.playGameOver();
    }
    this.audio.stopMusic(true);
    this.ranking.locate(this.best());
    const copy = this.copy();
    const announcement = `${copy.liveGameOverPrefix} ${this.score()}. ${copy.liveBestPrefix} ${this.best()}.`;
    this.liveMessage.set(
      goat ? `${copy.liveGoat} ${announcement}` : this.isNewRecord() ? `${announcement} ${copy.liveNewRecord}` : announcement,
    );
    this.updatePose(0);
    this.draw();
    this.startAmbient();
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
    this.frame = 0;
    cancelAnimationFrame(this.focusFrame);
    this.focusFrame = 0;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('orientationchange', this.onResize);
    for (const eventName of UNLOCK_EVENTS) {
      window.removeEventListener(eventName, this.onAudioUnlock, true);
    }
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    document.removeEventListener('fullscreenchange', this.onFullscreenChange);
    if (document.fullscreenElement === this.gameWindow?.nativeElement) {
      void document.exitFullscreen().catch(() => undefined);
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.audio.pauseSession();
    this.audio.setMusicStyle('normal');
    this.tracks.dispose();
    this.guardian.dispose();
    this.scenery.dispose();
    this.skins.dispose();
    this.bossAtlas.dispose();
    this.ranking.disconnect();
  }

  private updatePose(dt: number) {
    const target = this.targetPose();
    const smooth =
      !this.reducedMotion && this.gameState() === 'running' && this.playerY < 0 && dt > 0;
    const k = smooth ? 1 - Math.exp(-dt / 0.045) : 1;
    this.pose.key = target.key;
    this.pose.dx = target.dx;
    this.pose.dy = target.dy;
    this.pose.sx += (target.sx - this.pose.sx) * k;
    this.pose.sy += (target.sy - this.pose.sy) * k;
    this.pose.rot += (target.rot - this.pose.rot) * k;
  }

  private targetPose(): Pose {
    const state = this.gameState();
    if (state === 'gameover') return this.gameoverPose();
    if (state === 'ready' || state === 'name') return this.idlePose();
    if (this.playerY < 0) return this.airPose();
    const run = this.runPose();
    if (this.reducedMotion) return this.duckTarget ? this.duckPose() : run;
    if (this.duckTarget) {
      if (this.duckAge < 0.045) {
        const e = easeInQuad(this.duckAge / 0.045);
        return { ...run, sy: lerp(1, 0.8, e), sx: lerp(1, 1.08, e), dy: 0 };
      }
      const duck = this.duckPose();
      if (this.duckAge < 0.1) {
        const e = easeOutBack((this.duckAge - 0.045) / 0.055);
        return { ...duck, sy: duck.sy * lerp(1.1, 1, e) };
      }
      return duck;
    }
    if (this.duckAge < 0.05) {
      const e = easeInQuad(this.duckAge / 0.05);
      const duck = this.duckPose();
      return { ...duck, sy: lerp(1, 1.14, e), sx: lerp(1, 0.94, e) };
    }
    if (this.duckAge < 0.12) {
      const e = easeOutBack((this.duckAge - 0.05) / 0.07);
      return { ...run, sy: run.sy * lerp(0.9, 1, e) };
    }
    if (this.landAge < 0.14) {
      const e = easeOutBack(this.landAge / 0.14);
      return { key: run.key, sy: lerp(0.84, 1, e), sx: lerp(1.12, 1, e), rot: lerp(0.1, run.rot, e), dx: 0, dy: 0 };
    }
    return run;
  }

  private runPose(): Pose {
    const key: SpriteKey = this.stepCount % 2 === 0 ? 'open' : 'closed';
    if (this.reducedMotion) return stillPose(key);
    const speedT = clamp01((this.speed - 265) / 255);
    const p = this.stepPhase;
    this.runAmplitude = lerp(3.2, 2.4, speedT);
    let sy = 1;
    let sx = 1;
    if (p < 0.12) {
      sy = 0.955;
      sx = 1.035;
    } else if (p < 0.5) {
      const e = easeInOutSine((p - 0.12) / 0.38);
      sy = lerp(0.955, 1.025, e);
      sx = lerp(1.035, 0.985, e);
    } else if (p < 0.8) {
      const e = easeInOutSine((p - 0.5) / 0.3);
      sy = lerp(1.025, 1, e);
      sx = lerp(0.985, 1, e);
    }
    return {
      key,
      sx,
      sy,
      rot: lerp(0.055, 0.1, speedT) + 0.012 * Math.sin(2 * Math.PI * p),
      dx: 0.8 * Math.sin(2 * Math.PI * p),
      dy: p < 0.12 ? 0 : -this.runAmplitude * Math.sin((Math.PI * (p - 0.12)) / 0.88),
    };
  }

  private duckPose(): Pose {
    if (this.reducedMotion || this.duckAge < 0.1) return stillPose('duck');
    return { ...stillPose(this.stepCount % 2 ? 'duckB' : 'duck'), dy: -0.8 * Math.sin(Math.PI * this.stepPhase) };
  }

  private airPose(): Pose {
    if (this.reducedMotion) return stillPose('idleB');
    const v = this.velocityY;
    if (this.isDucking()) return { key: 'idleB', sx: 0.9, sy: 1.12, rot: 0.02, dx: 0, dy: 0 };
    if (this.jumpAge < 0.09) {
      const e = easeOutBack(this.jumpAge / 0.09);
      return { key: 'closed', sx: lerp(1.1, 0.95, e), sy: lerp(0.86, 1.08, e), rot: 0.04 * e, dx: 0, dy: 0 };
    }
    if (v < -120) return { key: 'idleB', sx: 0.95, sy: 1.07, rot: 0.04, dx: 0, dy: 0 };
    if (v <= 120) {
      const k = (v + 120) / 240;
      return { key: 'idleB', sx: 1, sy: 1, rot: lerp(0.04, 0.08, k), dx: 0, dy: 0 };
    }
    return { key: 'open', sx: 0.98, sy: 1.03, rot: 0.1, dx: 0, dy: 0 };
  }

  private idlePose(): Pose {
    if (this.reducedMotion) return stillPose('idleB');
    const breath = easeInOutSine(pingPong(this.idleTime, 2.4));
    let sy = 1 + 0.018 * breath;
    const bounce = this.idleTime % 3.6;
    if (this.idleTime > 1 && bounce < 0.22) sy *= lerp(0.96, 1, easeOutBack(bounce / 0.22));
    return { key: 'idleB', sx: 1 - 0.008 * breath, sy, rot: 0, dx: 0, dy: -0.6 * breath };
  }

  private gameoverPose(): Pose {
    if (this.reducedMotion) return { key: 'closed', sx: 1, sy: 1, rot: -0.32, dx: 0, dy: 0 };
    const g = this.gameoverAge;
    if (g < 0.09) return { key: 'closed', sx: 1.12, sy: 0.9, rot: 0, dx: 0, dy: 0 };
    if (g < 0.52) {
      const u = (g - 0.09) / 0.43;
      const e = easeInOutSine(u);
      return {
        key: 'idleB',
        sx: 1,
        sy: 1,
        rot: -1.35 * e,
        dx: -14 * easeOutQuad(u),
        dy: -16 * Math.sin(Math.PI * u) - GAMEOVER_LIFT * e,
      };
    }
    const e = easeOutBack(clamp01((g - 0.52) / 0.14));
    return { key: 'idleB', sx: lerp(0.86, 1, e), sy: lerp(1.1, 1, e), rot: -1.35, dx: -14, dy: -GAMEOVER_LIFT };
  }

  private draw() {
    const canvas = this.canvas?.nativeElement;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    this.mixV = this.reducedMotion ? this.nightMix : easeInOutSine(this.nightMix);
    const mix = this.mixV;
    const streetY = this.worldOffsetY + STREET_TOP;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.clearRect(0, 0, this.viewWidth, this.logicalHeight);
    this.drawSky(ctx, streetY, mix);
    this.scenery.drawSky(ctx, this.viewWidth, streetY, mix, this.scenery.mix);
    if (mix > 0.01) this.drawStars(ctx, streetY, mix);
    this.drawCelestialBody(ctx, streetY, mix);
    if (this.viewWidth < WIDTH) this.drawClouds(ctx, streetY, mix, true);
    ctx.save();
    ctx.translate(0, this.worldOffsetY);
    if (this.viewWidth >= WIDTH) {
      this.drawClouds(ctx, streetY, mix, false);
      this.drawClouds(ctx, streetY, mix, true);
    }
    this.drawBackdrop(ctx, mix);
    this.drawSpeedLines(ctx);
    this.drawContactShadows(ctx, mix);
    this.obstacles.forEach((obstacle) => this.drawObstacle(ctx, obstacle, mix));
    this.boss?.draw(ctx, this.bossAtlas.atlas, mix, this.reducedMotion);
    this.drawDust(ctx, mix);
    const hurt = this.hurtAge < HURT_GRACE;
    if (hurt) {
      ctx.save();
      ctx.globalAlpha = this.reducedMotion || Math.floor(this.hurtAge * 12) % 2 ? 0.55 : 0.2;
    }
    this.drawPlayer(ctx);
    if (hurt) ctx.restore();
    const head = GROUND + this.playerY - (this.isDucking() && this.playerY === 0 ? GUARDIAN_HEAD.ducking : GUARDIAN_HEAD.standing);
    this.guardian.draw(ctx, NECK_X - 4, head, GROUND + this.playerY, this.reducedMotion);
    if (this.muzzleFlash > 0) this.drawMuzzleFlash(ctx);
    if (this.phases.smoking) {
      drawSmoke(ctx, NECK_X - 4, GROUND - 22 + this.playerY, this.phases.smokeAge / SMOKE_DURATION, mix > 0.5);
    }
    this.drawCallout(ctx);
    ctx.restore();
    this.drawCelebration(ctx);
  }

  private drawSpeedLines(ctx: CanvasRenderingContext2D) {
    if (this.reducedMotion || this.gameState() !== 'running' || (this.speed < 360 && !this.isDucking())) return;
    ctx.strokeStyle = this.mixV > 0.5 ? 'rgba(255, 244, 184, 0.36)' : 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 1.2;
    const offset = (this.distance * 1.35) % 54;
    [42, 77, 112].forEach((base, index) => {
      const x = (base - offset + this.viewWidth) % this.viewWidth;
      const y = 88 + index * 25;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 18 + (index % 2) * 8, y);
      ctx.stroke();
    });
    ctx.strokeStyle = this.mixV > 0.5 ? 'rgba(255, 244, 184, 0.25)' : 'rgba(30, 27, 34, 0.22)';
    ctx.beginPath();
    ctx.moveTo(PLAYER_X - 48, 158);
    ctx.lineTo(PLAYER_X - 22, 158);
    ctx.moveTo(PLAYER_X - 39, 169);
    ctx.lineTo(PLAYER_X - 20, 169);
    ctx.stroke();
  }

  private drawSky(ctx: CanvasRenderingContext2D, streetY: number, mix: number) {
    const key = `${Math.round(mix * 100)}|${streetY}`;
    if (!this.skyGradient || this.skyGradientKey !== key) {
      const gradient = ctx.createLinearGradient(0, 0, 0, streetY);
      const full = this.viewWidth < WIDTH;
      for (const [stop, dayFull, nightFull, dayCompact, nightCompact] of SKY_STOPS) {
        if (!full && !dayCompact) continue;
        gradient.addColorStop(stop, this.lerpColor(full ? dayFull : dayCompact, full ? nightFull : nightCompact, mix));
      }
      this.skyGradient = gradient;
      this.skyGradientKey = key;
    }
    ctx.fillStyle = this.skyGradient;
    ctx.fillRect(0, 0, this.viewWidth, streetY);
  }

  private drawStars(ctx: CanvasRenderingContext2D, streetY: number, mix: number) {
    const span = streetY * (this.viewWidth < WIDTH ? 0.6 : 0.5);
    const shift = this.scroll(0.01);
    const width = this.viewWidth;
    ctx.save();
    ctx.globalAlpha = mix;
    ctx.fillStyle = '#F5E9B8';
    for (let index = 0; index < 40; index++) {
      const hash = cellHash(index, 7);
      const size = 1.2 + (hash % 3) * 0.4;
      ctx.fillRect(mod((hash % 997) / 997 * width - shift, width), ((hash >> 10) % 991) / 991 * span, size, size);
    }
    ctx.fillStyle = '#FFF1C4';
    for (let index = 0; index < 8; index++) {
      const hash = cellHash(index, 31);
      const period = 2.2 + (index % 5) * 0.3;
      const pulse = this.reducedMotion ? 1 : 0.85 + 0.15 * Math.sin((this.clock * 2 * Math.PI) / period + index);
      const arm = (3.5 + (hash % 4) * 0.5) * pulse;
      traceStar(ctx, mod(((hash % 983) / 983) * width - shift, width), (0.08 + ((hash >> 9) % 89) / 100) * span, arm, 0.6, 4);
      ctx.fill();
    }
    ctx.restore();
  }

  private celestialSprite(name: 'halo' | 'rays' | 'disc' | 'moon', radius: number) {
    const scale = (this.canvas?.nativeElement.width ?? WIDTH) / this.viewWidth;
    const key = `${name}|${radius}|${scale.toFixed(2)}`;
    const cached = this.celestial.get(key);
    if (cached) return cached;
    const size = Math.ceil(radius * 5);
    const tile = document.createElement('canvas');
    tile.width = tile.height = Math.ceil(size * scale);
    const t = tile.getContext('2d');
    if (t) {
      t.setTransform(scale, 0, 0, scale, (size * scale) / 2, (size * scale) / 2);
      t.lineWidth = 1.3;
      t.lineJoin = 'round';
      const r = radius;
      if (name === 'halo' || name === 'moon') {
        const sun = name === 'halo';
        t.fillStyle = sun ? 'rgba(255, 226, 170, 0.24)' : 'rgba(243, 222, 170, 0.16)';
        t.beginPath();
        t.arc(0, 0, (sun ? 2.1 : 1.6) * r, 0, Math.PI * 2);
        t.fill();
      }
      if (name === 'rays') {
        t.fillStyle = '#F2B65E';
        t.strokeStyle = '#7A5230';
        t.beginPath();
        for (let ray = 0; ray < 16; ray++) {
          const angle = (ray * Math.PI) / 8;
          const length = (ray % 2 ? 1.55 : 1.85) * r;
          const side = ray % 4 < 2 ? 1 : -1;
          const half = 0.21 * r;
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          const at = (u: number, v: number): [number, number] => [cos * u - sin * v, sin * u + cos * v];
          t.moveTo(...at(0.94 * r, -half));
          t.quadraticCurveTo(...at(0.6 * r + 0.5 * length, -half * 0.2 - side * 0.18 * r), ...at(length, side * 0.12 * r));
          t.quadraticCurveTo(...at(0.6 * r + 0.5 * length, half * 0.6 + side * 0.1 * r), ...at(0.94 * r, half));
          t.closePath();
        }
        t.fill();
        t.stroke();
      }
      if (name === 'disc') {
        t.beginPath();
        t.arc(0, 0, r, 0, Math.PI * 2);
        t.fillStyle = '#EFA54E';
        t.fill();
        t.save();
        t.clip();
        t.fillStyle = '#FAD089';
        t.beginPath();
        t.arc(-0.12 * r, -0.12 * r, r, 0, Math.PI * 2);
        t.fill();
        t.restore();
        t.strokeStyle = '#7A5230';
        t.beginPath();
        t.arc(0, 0, r, 0, Math.PI * 2);
        t.stroke();
      }
      if (name === 'moon') {
        t.beginPath();
        t.arc(0, 0, r, 0, Math.PI * 2);
        t.fillStyle = '#EEDFA3';
        t.fill();
        t.save();
        t.clip();
        t.globalAlpha = 0.35;
        t.fillStyle = '#D9C88C';
        t.beginPath();
        t.arc(0.35 * r, -0.35 * r, 1.25 * r, 0, Math.PI * 2);
        t.rect(r, -r, -2 * r, 2 * r);
        t.fill('evenodd');
        t.globalAlpha = 0.8;
        t.fillStyle = '#D4C383';
        for (const [cx, cy, rx, ry] of MOON_CRATERS) {
          t.beginPath();
          t.ellipse(cx * r, cy * r, rx * r, ry * r, cx, 0, Math.PI * 2);
          t.fill();
        }
        t.restore();
        t.strokeStyle = '#3A3548';
        t.beginPath();
        t.arc(0, 0, r, 0, Math.PI * 2);
        t.stroke();
      }
    }
    this.celestial.set(key, tile);
    return tile;
  }

  private drawCelestialBody(ctx: CanvasRenderingContext2D, streetY: number, mix: number) {
    const portrait = this.viewWidth < WIDTH;
    const radius = portrait ? 19 : 15;
    const cx = portrait ? 0.84 * this.viewWidth : this.viewWidth - 74;
    const cy = portrait ? 0.125 * streetY : 46;
    const animate = !this.reducedMotion;
    const size = Math.ceil(radius * 5);
    const blit = (tile: HTMLCanvasElement, y: number, alpha: number, rotation = 0) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(cx, y);
      ctx.rotate(rotation);
      ctx.drawImage(tile, -size / 2, -size / 2, size, size);
      ctx.restore();
    };
    if (mix < 1) {
      const y = cy + (animate ? 30 * mix : 0);
      const pulse = animate ? 0.08 * Math.sin((this.clock * 2 * Math.PI) / 3) : 0;
      blit(this.celestialSprite('halo', radius), y, (1 - mix) * (0.92 + pulse));
      blit(this.celestialSprite('rays', radius), y, 1 - mix, animate ? this.clock * 0.12 : 0);
      blit(this.celestialSprite('disc', radius), y, 1 - mix);
    }
    if (mix > 0) blit(this.celestialSprite('moon', radius), cy + (animate ? 30 * (1 - mix) : 0), mix);
  }

  private drawClouds(ctx: CanvasRenderingContext2D, streetY: number, mix: number, near: boolean) {
    const portrait = this.viewWidth < WIDTH;
    if (portrait && !near) return;
    const clouds = portrait ? PORTRAIT_CLOUDS : near ? NEAR_CLOUDS : FAR_CLOUDS;
    const cycle = portrait ? this.viewWidth + 120 : 900;
    const shift = this.reducedMotion ? 0 : this.distance * (near ? 0.07 : 0.03) + this.clock * (near ? 7 : 4);
    const fill = this.lerpColor('#F3E5CC', '#2E364C', mix);
    const shade = this.lerpColor('#D8BE9C', '#222839', mix);
    const line = this.lerpColor('#5A463C', '#0B0D16', mix);
    ctx.save();
    ctx.lineJoin = 'miter';
    ctx.miterLimit = 3;
    for (const [fx, fy, w] of clouds) {
      const baseX = portrait ? fx * this.viewWidth : fx;
      const x = mod(baseX - shift + w, cycle) - w;
      if (x > this.viewWidth) continue;
      const y = portrait ? fy * streetY : fy;
      const h = 0.34 * w;
      const path = (points: number[]) => {
        ctx.beginPath();
        for (let index = 0; index < points.length; index += 2) ctx.lineTo(x + points[index] * w, y + points[index + 1] * h);
        ctx.closePath();
      };
      path(CLOUD_BODY);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = line;
      ctx.lineWidth = portrait ? 1.2 : 1;
      ctx.stroke();
      path(CLOUD_SHADE);
      ctx.fillStyle = shade;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 0.35 * w, y - 0.46 * h);
      ctx.lineTo(x + 0.39 * w, y - 0.28 * h);
      ctx.moveTo(x + 0.71 * w, y - 0.58 * h);
      ctx.lineTo(x + 0.74 * w, y - 0.4 * h);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawBackdrop(ctx: CanvasRenderingContext2D, mix: number) {
    const utopia = this.scenery.mix;
    BACKDROP_LAYERS.forEach((layer) => {
      const opaque = layer[5] !== '';
      if (utopia < 1) this.drawBand(ctx, layer, mix, opaque ? 1 : 1 - utopia);
    });
    if (utopia <= 0) return;
    const source = (key: string) => this.scenery.image(key);
    UTOPIA_BANDS.forEach((layer) => this.drawBand(ctx, layer, mix, utopia, source));
  }

  private drawBand(
    ctx: CanvasRenderingContext2D,
    [name, factor, top, width, height, day, night]: BackdropLayer,
    mix: number,
    alpha = 1,
    source = (key: string): HTMLImageElement | undefined => this.backdrop[key],
  ) {
    const scale = (this.canvas?.nativeElement.width ?? WIDTH) / this.viewWidth;
    const shift = mod(this.scroll(factor), width);
    for (const [phase, layerAlpha] of [['dia', mix < 1 ? 1 : 0], ['noite', mix]] as const) {
      if (layerAlpha <= 0 || alpha <= 0) continue;
      const img = source(`${name}-${phase}`);
      ctx.globalAlpha = layerAlpha * alpha;
      if (!img) {
        if (day) {
          ctx.fillStyle = phase === 'dia' ? day : night;
          ctx.fillRect(0, top, this.viewWidth, height);
        }
        continue;
      }
      for (let x = -shift; x < this.viewWidth; x += width) {
        const left = Math.round(x * scale) / scale;
        ctx.drawImage(img, left, top, Math.round((x + width) * scale) / scale - left, height);
      }
    }
    ctx.globalAlpha = 1;
  }

  private shadowColor(alpha: number, mix: number) {
    return mix > 0.5
      ? `rgba(5, 6, 15, ${(alpha + 0.08).toFixed(3)})`
      : `rgba(30, 27, 34, ${alpha.toFixed(3)})`;
  }

  private drawContactShadows(ctx: CanvasRenderingContext2D, mix: number) {
    const state = this.gameState();
    const pose = this.pose;
    let cx = NECK_X - 4 + pose.dx;
    let rx = 13;
    let ry = 3;
    let alpha = 0.3;
    if (state === 'gameover') {
      const lying = clamp01(pose.rot / -1.35);
      cx = NECK_X - 2 + pose.dx - 30 * lying;
      rx = lerp(13, 22, lying);
      ry = lerp(3, 3.2, lying);
    } else if (pose.key.startsWith('duck') && this.playerY === 0) {
      cx += 3;
      rx = 17;
      ry = 3.2;
    } else {
      const t = Math.min(1, -this.playerY / 90);
      rx = 13 * (1 - 0.55 * t);
      ry = 3 * (1 - 0.4 * t);
      alpha = 0.3 * (1 - 0.6 * t);
      if (state === 'running' && this.playerY === 0 && !this.reducedMotion) {
        rx += 1.2 * (1 - Math.min(1, Math.abs(pose.dy) / this.runAmplitude));
      }
    }
    ctx.fillStyle = this.shadowColor(alpha, mix);
    ctx.beginPath();
    ctx.ellipse(cx, GROUND + 1, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const obstacle of this.obstacles) {
      const center = obstacle.x + obstacle.width / 2;
      ctx.beginPath();
      if (obstacle.kind === 'ground') {
        const rx = obstacle.id === 'bugs' ? (this.bugStep(obstacle) ? 12.4 : 13) : obstacle.width * 0.42;
        ctx.fillStyle = mix > 0.5 ? 'rgba(5, 6, 15, 0.4)' : 'rgba(30, 27, 34, 0.28)';
        ctx.ellipse(center, GROUND + 1, rx, 2.6, 0, 0, Math.PI * 2);
      } else {
        ctx.fillStyle = this.shadowColor(0.14, mix);
        ctx.ellipse(center, GROUND + 1, 12 * (1 + this.obstacleHover(obstacle) / 30), 1.8, 0, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }

  private emitDust(
    x: number,
    y: number,
    vx: number,
    vy: number,
    r0: number,
    r1: number,
    life: number,
  ) {
    if (this.reducedMotion) return;
    const particle = this.dust[this.dustCursor];
    particle.active = true;
    particle.x = x;
    particle.y = y;
    particle.vx = vx;
    particle.vy = vy;
    particle.r0 = r0;
    particle.r1 = r1;
    particle.age = 0;
    particle.life = life;
    particle.light = this.dustCursor % 2 === 1;
    this.dustCursor = (this.dustCursor + 1) % DUST_POOL_SIZE;
  }

  private emitBurst(x: number, r1: number, life: number) {
    const vx = [-110, -70, -35, 35, 70, 110];
    const vy = [-22, -30, -18, -18, -30, -22];
    for (let index = 0; index < 6; index++) this.emitDust(x, GROUND - 1, vx[index], vy[index], 3, r1, life);
  }

  private updateEffects(dt: number) {
    const friction = Math.pow(0.92, dt * 60);
    for (const particle of this.dust) {
      if (!particle.active) continue;
      particle.age += dt;
      if (particle.age >= particle.life) {
        particle.active = false;
        continue;
      }
      particle.vy += 60 * dt;
      particle.vx *= friction;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
    }
    if (this.callout) {
      this.callout.life -= dt;
      if (this.callout.life <= 0) this.callout = undefined;
    }
  }

  private drawDust(ctx: CanvasRenderingContext2D, mix: number) {
    if (this.reducedMotion) return;
    const night = mix > 0.5;
    ctx.save();
    ctx.lineWidth = 1;
    for (const particle of this.dust) {
      if (!particle.active) continue;
      const t = particle.age / particle.life;
      const r = lerp(particle.r0, particle.r1, easeOutCubic(t));
      const alpha = t < 0.6 ? 1 : 1 - easeInQuad((t - 0.6) / 0.4);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = particle.light ? (night ? '#A6AACB' : '#FFFFFF') : night ? '#8E93B5' : '#F4ECDD';
      ctx.strokeStyle = night ? 'rgba(11, 12, 24, 0.6)' : 'rgba(30, 27, 34, 0.55)';
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, r, 0, Math.PI * 2);
      ctx.moveTo(particle.x + r * 0.6 + r * 0.7, particle.y + 0.4);
      ctx.arc(particle.x + r * 0.6, particle.y + 0.4, r * 0.7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fill();
    }
    ctx.restore();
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
    ctx.fillStyle = '#FFD43B';
    ctx.fillRect(x, y - 11, width, 15);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.strokeRect(x, y - 11, width, 15);
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + width / 2, y - 3.5);
    ctx.globalAlpha = 1;
  }

  private startCelebration() {
    this.stopCelebration();
    const leftBase = this.viewWidth * 0.2;
    const rightBase = this.viewWidth * 0.8;
    for (let index = 0; index < 36; index++) {
      let x: number;
      let y: number;
      let vx: number;
      let vy: number;
      if (index < 14) {
        x = leftBase - 20 + Math.random() * 40;
        y = this.worldOffsetY + GROUND - 16 + Math.random() * 14;
        vx = -65 + Math.random() * 175;
        vy = this.worldOffsetY ? -420 + Math.random() * 160 : -340 + Math.random() * 130;
      } else if (index < 28) {
        x = rightBase - 20 + Math.random() * 40;
        y = this.worldOffsetY + GROUND - 16 + Math.random() * 14;
        vx = -110 + Math.random() * 175;
        vy = this.worldOffsetY ? -420 + Math.random() * 160 : -340 + Math.random() * 130;
      } else {
        x = this.viewWidth * (0.25 + Math.random() * 0.5);
        y = 12 + Math.random() * 18;
        vx = -38 + Math.random() * 76;
        vy = 20 + Math.random() * 36;
      }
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
        fill: CELEBRATION_COLORS[index % CELEBRATION_COLORS.length],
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
      const w = this.viewWidth;
      for (const [fx, dy, shape, fill, rot, size] of RECORD_ACCENTS) {
        this.drawCelebrationShape(ctx, w * fx, cy + dy, shape, fill, rot, size, 1);
      }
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
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 1.3;
    if (shape === 'ribbon') {
      ctx.scale(1, Math.max(0.25, Math.abs(Math.cos(rotation * 2))));
      ctx.fillStyle = fill;
      ctx.fillRect(-4.5, -1.3, 9, 2.6);
      ctx.strokeRect(-4.5, -1.3, 9, 2.6);
    } else if (shape === 'square' || shape === 'diamond') {
      if (shape === 'diamond') ctx.rotate(Math.PI / 4);
      ctx.fillStyle = fill;
      ctx.fillRect(-size / 2, -size / 2, size, size);
      ctx.strokeRect(-size / 2, -size / 2, size, size);
    } else {
      traceStar(ctx, 0, 0, size, 1.8, 4);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawPlayer(ctx: CanvasRenderingContext2D) {
    const state = this.gameState();
    const pose = this.pose;
    const bottom = GROUND + this.playerY - 1 + pose.dy;
    if (this.spritesReady) this.drawSpritePose(ctx, pose, bottom);
    ctx.save();
    ctx.lineCap = 'round';
    if (!this.reducedMotion && state === 'running' && this.playerY < -2) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      if (this.isDucking()) {
        const top = bottom - 74;
        ctx.moveTo(NECK_X - 6, top - 10);
        ctx.lineTo(NECK_X - 6, top);
        ctx.moveTo(NECK_X + 4, top - 12);
        ctx.lineTo(NECK_X + 4, top - 2);
      } else if (this.velocityY < 0 && this.jumpAge < 0.12) {
        ctx.moveTo(PLAYER_X - 5, GROUND - 4);
        ctx.lineTo(PLAYER_X - 5, GROUND - 9);
        ctx.moveTo(PLAYER_X + 6, GROUND - 6);
        ctx.lineTo(PLAYER_X + 6, GROUND - 11);
      }
      ctx.stroke();
    }
    ctx.restore();
    if (state === 'gameover') this.drawGameoverEffects(ctx, bottom);
  }

  private drawGameoverEffects(ctx: CanvasRenderingContext2D, bottom: number) {
    const g = this.gameoverAge;
    const pop = this.reducedMotion ? 1 : easeOutBack(clamp01(g / 0.09));
    const impactScale = pop + 1.1 * Math.max(0, pop - 1);
    ctx.save();
    ctx.translate(NECK_X + 14, GROUND - 56);
    ctx.scale(impactScale, impactScale);
    this.drawImpact(ctx, 0, 0);
    ctx.restore();
    if (this.reducedMotion || g < 0.66) return;
    const rot = this.pose.rot;
    const headDistance = 56;
    const pivotX = NECK_X - 2 + this.pose.dx;
    const headX = pivotX + headDistance * Math.sin(rot);
    const headY = bottom - headDistance * Math.cos(rot) - 10;
    const spin = (g - 0.66) * Math.PI * 2;
    ctx.save();
    ctx.fillStyle = '#FFD447';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1;
    ctx.lineJoin = 'round';
    for (let index = 0; index < 3; index++) {
      const angle = spin + (index * Math.PI * 2) / 3;
      const sx = headX + Math.cos(angle) * 9;
      const sy = headY + Math.sin(angle) * 3;
      traceStar(ctx, sx, sy, 2.5, 1.1, 5);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawSpritePose(ctx: CanvasRenderingContext2D, pose: Pose, bottom: number) {
    const skin = this.phases.skin;
    const frame = skin === 'normal' ? undefined : this.skins.frame(skin, pose.key);
    const img = frame?.img ?? this.sprites[pose.key];
    if (!img) return;
    const h = frame ? frame.height : img.naturalHeight * SPRITE_SCALE;
    const w = frame ? (img.naturalWidth / img.naturalHeight) * h : img.naturalWidth * SPRITE_SCALE;
    const x = 2 - w * (frame ? frame.anchor : SPRITE_ANCHOR[pose.key]);
    ctx.save();
    ctx.translate(NECK_X - 2 + pose.dx, bottom);
    ctx.rotate(pose.rot);
    ctx.scale(pose.sx, pose.sy);
    ctx.drawImage(img, x, -h, w, h);
    const shine = this.phases.shineAge / SHINE_DURATION;
    if (frame && isMetallic(skin) && shine < 1 && !this.reducedMotion) {
      const band = x - 14 + (w + 28) * shine;
      ctx.beginPath();
      ctx.moveTo(band, -h);
      ctx.lineTo(band + 10, -h);
      ctx.lineTo(band - 8, 0);
      ctx.lineTo(band - 18, 0);
      ctx.closePath();
      ctx.clip();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.8 * Math.sin(Math.PI * shine);
      ctx.drawImage(img, x, -h, w, h);
    }
    ctx.restore();
  }

  private drawMuzzleFlash(ctx: CanvasRenderingContext2D) {
    const ducking = this.isDucking() && this.playerY === 0;
    const [x, y] = ducking ? [PLAYER_X + 34, GROUND - 45] : [PLAYER_X + 40, GROUND - 48 + this.playerY];
    ctx.save();
    ctx.fillStyle = '#FFE27A';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1;
    traceStar(ctx, x + 3, y, 6, 2.6, 6);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawImpact(ctx: CanvasRenderingContext2D, x: number, y: number) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    [[-12, -5, -17, -9], [10, -7, 15, -12], [-13, 7, -18, 9], [12, 5, 17, 8]].forEach((line) => {
      ctx.moveTo(x + line[0], y + line[1]);
      ctx.lineTo(x + line[2], y + line[3]);
    });
    ctx.stroke();
    ctx.fillStyle = '#FFD447';
    ctx.lineWidth = 1.4;
    ctx.lineJoin = 'round';
    traceStar(ctx, x, y, 7, 2.55, 4);
    ctx.fill();
    ctx.stroke();
  }

  private drawObstacle(ctx: CanvasRenderingContext2D, obstacle: Obstacle, mix: number) {
    const { x, y, width, height, id } = obstacle;
    const time = this.obstacleTime(obstacle);
    const still = this.reducedMotion;
    const flying = obstacle.kind === 'flying';
    if (!this.backdrop['obstaculos-dia']) {
      ctx.fillStyle = flying ? '#FBF5E6' : '#C2553F';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(x, y, width, height, 4);
      ctx.fill();
      ctx.stroke();
    } else if (flying) {
      const hover = this.obstacleHover(obstacle);
      const wing = still ? 1 : 0.775 + 0.225 * Math.sin(2 * Math.PI * 8 * time);
      const cx = x + width / 2;
      const cy = y + height / 2 + hover;
      const [bw, bh, wingFrame, wingX, wingY, frameX, frameY, offsetX] = FLYER_PARTS[id] ?? FLYER_PARTS.email!;
      for (const side of [1, -1]) {
        ctx.save();
        ctx.translate(cx + offsetX - side * wingX, cy - wingY);
        ctx.scale(side, wing);
        this.drawFrame(ctx, wingFrame, frameX, frameY, mix);
        ctx.restore();
      }
      this.drawFrame(ctx, id, cx - bw / 2, cy - bh / 2, mix);
      if (id === 'nullptr') {
        this.drawFrame(ctx, 'null-cursor', cx - bw / 2 + (still ? 0 : 1.5 * Math.sin(2 * Math.PI * 1.4 * time)), cy - 6, mix);
      }
      if (id === 'meeting') {
        const lit = still ? 9 : Math.floor((time % 1.2) / 0.25);
        ctx.fillStyle = '#FFFFFF';
        for (let index = 0; index < 3; index++) {
          ctx.globalAlpha = index <= lit ? 1 : 0.45;
          ctx.beginPath();
          ctx.arc(cx - 6 + index * 6, cy - 2, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = still ? 1 : 0.7 + 0.3 * Math.sin(2 * Math.PI * 1.5 * time);
        ctx.strokeStyle = '#E5484D';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (const radius of [3, 5.5]) {
          ctx.moveTo(cx - 12 + radius * Math.cos(1.1 * Math.PI), cy - 9 + radius * Math.sin(1.1 * Math.PI));
          ctx.arc(cx - 12, cy - 9, radius, 1.1 * Math.PI, 1.45 * Math.PI);
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    } else {
      ctx.save();
      if (id === 'bills' && !still) {
        ctx.translate(x + width / 2, y + height);
        ctx.rotate(0.04 * Math.sin((2 * Math.PI * time) / 1.6));
        ctx.translate(-(x + width / 2), -(y + height));
      } else if (id === 'merge' && !still) {
        ctx.translate(0.45 * Math.sin(2 * Math.PI * 7 * time), 0);
      } else if (id === 'dating' && !still) {
        const pulse = 1 + 0.06 * easeInOutSine(pingPong(time, 0.9));
        ctx.translate(x + width / 2, y + height);
        ctx.scale(pulse, pulse);
        ctx.translate(-(x + width / 2), -(y + height));
      }
      const stepB = id === 'bugs' && this.bugStep(obstacle);
      this.drawFrame(ctx, id, x, y - (stepB ? 0.5 : 0), mix);
      if (id === 'bugs') this.drawFrame(ctx, stepB ? 'bugs-patas-b' : 'bugs-patas-a', x + 3, y + 21.5, mix);
      if (id === 'college') {
        ctx.translate(x + 35, y + 3.8);
        ctx.rotate(still ? 0 : 0.18 * Math.sin((2 * Math.PI * time) / 1.2));
        this.drawFrame(ctx, 'college-borla', -3, 0, mix);
      }
      if (id === 'server') {
        ctx.fillStyle = '#E5484D';
        ctx.globalAlpha = still || Math.floor(time * 2.5) % 2 === 0 ? 1 : 0.25;
        ctx.beginPath();
        ctx.arc(x + 18.6, y + 11.8, 1.3, 0, Math.PI * 2);
        ctx.fill();
        for (let puff = 0; puff < 2 && !still; puff++) {
          const rise = (time * 0.6 + puff * 0.5) % 1;
          ctx.globalAlpha = 0.5 * (1 - rise);
          ctx.fillStyle = '#9AA3AD';
          ctx.beginPath();
          ctx.arc(x + 8 - rise * 3, y + 4 - rise * 10, 1.5 + rise * 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      if (id === 'legacy' && !still) {
        ctx.fillStyle = '#CFC6B4';
        for (let mote = 0; mote < 2; mote++) {
          const rise = (time * 0.4 + mote * 0.5) % 1;
          ctx.globalAlpha = 0.7 * (1 - rise);
          ctx.beginPath();
          ctx.arc(x + 10 + mote * 12, y + 2 - rise * 8, 0.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      if (id === 'friday') {
        ctx.translate(x + 32, y + 11);
        ctx.scale(1, still ? 1 : 1 + 0.08 * Math.sin(2 * Math.PI * 6 * time));
        this.drawFrame(ctx, 'friday-fogo', -5, -14, mix);
      }
      if (id === 'deadlines') {
        ctx.strokeStyle = '#F2C14E';
        ctx.lineWidth = 1;
        ctx.setLineDash([1.5, 2.5]);
        ctx.lineDashOffset = -18 * time;
        ctx.beginPath();
        ctx.moveTo(x + 15, y + 24);
        ctx.lineTo(x + 15, y + 36);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }
    this.drawTag(ctx, obstacle, mix);
  }

  private drawFrame(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, mix: number) {
    const [sx, sy, sw, sh] = OBSTACLE_FRAMES[name];
    const alpha = ctx.globalAlpha;
    for (const [phase, weight] of [['dia', mix < 1 ? 1 : 0], ['noite', mix]] as const) {
      const img = this.backdrop[`obstaculos-${phase}`];
      if (!img || weight <= 0) continue;
      ctx.globalAlpha = alpha * weight;
      ctx.drawImage(img, sx, sy, sw, sh, x - 2, y - 2, sw / 3, sh / 3);
    }
    ctx.globalAlpha = alpha;
  }

  private obstacleTime(obstacle: Obstacle) {
    return this.reducedMotion ? 0 : this.clock + obstacle.phase;
  }

  private obstacleHover(obstacle: Obstacle) {
    return this.reducedMotion ? 0 : 2.5 * Math.sin((2 * Math.PI * this.obstacleTime(obstacle)) / 1.1);
  }

  private bugStep(obstacle: Obstacle) {
    return !this.reducedMotion && Math.floor(this.obstacleTime(obstacle) * 9) % 2 === 1;
  }

  private drawTag(ctx: CanvasRenderingContext2D, obstacle: Obstacle, mix: number) {
    const label = this.copy().obstacles[obstacle.id];
    const center = obstacle.x + obstacle.width / 2;
    const flying = obstacle.kind === 'flying';
    const font = `700 ${this.viewWidth < WIDTH ? 12 : 11}px Consolas, 'Courier New', monospace`;
    ctx.font = font;
    const key = font + label;
    let width = this.tagWidths.get(key);
    if (width === undefined) {
      width = ctx.measureText(label).width + 12;
      this.tagWidths.set(key, width);
    }
    const left = center - width / 2;
    const top = flying ? 90 + 0.5 * this.obstacleHover(obstacle) : 207;
    ctx.lineWidth = 1.5;
    if (flying) {
      ctx.fillStyle = '#F2C14E';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(center - 3.5, top + 15.5);
      ctx.lineTo(center + 3.5, top + 15.5);
      ctx.lineTo(center, top + 21);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#5E6770';
      ctx.beginPath();
      ctx.moveTo(center, GROUND + 2);
      ctx.lineTo(center, top);
      ctx.stroke();
      ctx.strokeStyle = '#9AA3AD';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(center - 0.4, GROUND + 2);
      ctx.lineTo(center - 0.4, top);
      ctx.stroke();
    }
    const plate = (dx: number, inset: number, fill: string, stroke: string, lineWidth: number) => {
      ctx.beginPath();
      ctx.roundRect(left + dx + inset, top + dx + inset, width - 2 * inset, 16 - 2 * inset, 2.5 - inset);
      ctx.fillStyle = fill;
      if (fill) ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      if (lineWidth) ctx.stroke();
    };
    plate(1.5, 0, 'rgba(30, 27, 34, 0.45)', '', 0);
    plate(0, 0, flying ? '#F2C14E' : '#234E8C', INK, 1.25);
    plate(0, 1.5, '', flying ? INK : 'rgba(255, 255, 255, 0.85)', 1);
    if (!flying && mix > 0) {
      ctx.globalAlpha = 0.6 * mix;
      ctx.strokeStyle = '#FFE2A0';
      ctx.beginPath();
      ctx.moveTo(left + 2.5, top + 0.6);
      ctx.lineTo(left + width - 2.5, top + 0.6);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = flying ? INK : '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, center, top + 8.5);
  }
}
