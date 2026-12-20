import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LanguageService } from '../../../services/language';
import { RunnerGameComponent } from './runner-game';
import { RunnerAudio } from './runner-audio';
import { RANKING_BACKEND, RunnerRanking } from './runner-ranking';
import { RunnerTracks } from './runner-tracks';

describe('RunnerGameComponent', () => {
  let fixture: ComponentFixture<RunnerGameComponent>;
  let component: RunnerGameComponent;
  let language: LanguageService;

  beforeEach(async () => {
    localStorage.removeItem('portfolio-runner-high-score');
    localStorage.removeItem('portfolio-runner-muted');
    localStorage.setItem('portfolio-runner-name', 'Tester');
    await TestBed.configureTestingModule({
      imports: [RunnerGameComponent],
      providers: [provideZonelessChangeDetection(), { provide: RANKING_BACKEND, useValue: () => Promise.resolve(null) }],
    }).compileComponents();
    language = TestBed.inject(LanguageService);
    language.setLanguage('pt');
    fixture = TestBed.createComponent(RunnerGameComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    component.confirmName();
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    TestBed.inject(RunnerAudio).dispose();
    localStorage.removeItem('portfolio-runner-name');
  });

  it('renders an accessible dialog, live region, and Portuguese copy', () => {
    const dialog = fixture.nativeElement.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBe('runner-title');
    expect(fixture.nativeElement.querySelector('[aria-live="polite"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('#runner-title').textContent.trim()).toBe('MICK RUN');
    expect(fixture.nativeElement.querySelector('.runner-hud').textContent).toContain('RECORDE');
    expect(fixture.nativeElement.textContent).toContain('PRONTO PARA CORRER');
    expect(component.copy().readyHint).toContain('ESPAÇO');
    expect(component.copy().readyHint).toContain('DESLIZE ↑ / ↓');
    expect(component.copy().obstaclePrefix).toBe('OBSTÁCULO');
    expect(component.copy().restartButton).toBe('RECOMEÇAR');
    expect(component.copy().obstacles.meeting).toBe('REUNIÃO');
  });

  it('updates the HUD, obstacle labels, and gesture hint in English with MICK RUN title', () => {
    language.setLanguage('en');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#runner-title').textContent.trim()).toBe('MICK RUN');
    expect(fixture.nativeElement.querySelector('.runner-hud').textContent).toContain('BEST');
    expect(component.copy().readyHint).toContain('SWIPE ↑ / ↓');
    expect(component.copy().obstacles.college).toBe('COLLEGE');
    expect(component.copy().obstacles.email).toBe('EMAIL');
    expect(component.copy().obstacles.meeting).toBe('MEETING');
    expect(component.copy().gameOverTitle).toBe('GAME OVER');
  });

  it('omits footer, touch buttons, runner-hint, and dead copy keys while preserving close actions', () => {
    expect(fixture.nativeElement.querySelector('.runner-footer')).toBeNull();
    expect(fixture.nativeElement.querySelector('.touch-controls')).toBeNull();
    expect(fixture.nativeElement.querySelector('.touch-btn')).toBeNull();
    expect(fixture.nativeElement.querySelector('.runner-hint')).toBeNull();
    expect('controlsHint' in component.copy()).toBeFalse();
    expect('duckButton' in component.copy()).toBeFalse();
    expect('jumpButton' in component.copy()).toBeFalse();

    const closed = jasmine.createSpy('closed');
    component.closed.subscribe(closed);
    (fixture.nativeElement.querySelector('.runner-close') as HTMLButtonElement).click();
    expect(closed).toHaveBeenCalledTimes(1);
    (fixture.nativeElement.querySelector('.runner-overlay') as HTMLElement).click();
    expect(closed).toHaveBeenCalledTimes(2);
  });

  it('localizes and persists mute without creating audio before a gesture', () => {
    const audio = TestBed.inject(RunnerAudio);
    const unlock = spyOn(audio, 'unlock').and.callThrough();
    const button = fixture.nativeElement.querySelector('.runner-mute') as HTMLButtonElement;
    expect(unlock).not.toHaveBeenCalled();
    expect(button.getAttribute('aria-label')).toBe('Silenciar som');
    component.toggleMute();
    fixture.detectChanges();
    expect(button.getAttribute('aria-label')).toBe('Ativar som');
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.classList.contains('is-muted')).toBeTrue();
    expect(localStorage.getItem('portfolio-runner-muted')).toBe('1');
    component.toggleMute();
    fixture.detectChanges();
    expect(localStorage.getItem('portfolio-runner-muted')).toBe('0');
    language.setLanguage('en');
    fixture.detectChanges();
    expect(button.getAttribute('aria-label')).toBe('Mute sound');
    component.toggleMute();
    fixture.detectChanges();
    expect(button.getAttribute('aria-label')).toBe('Unmute sound');
  });

  it('plays duck sound only on transition and does not mute for reduced motion', () => {
    const playDuck = spyOn(TestBed.inject(RunnerAudio), 'playDuck');
    (component as any).reducedMotion = true;
    component.jump();
    component.startDuck();
    component.startDuck();
    expect(playDuck).toHaveBeenCalledTimes(1);
    expect(component.isMuted()).toBeFalse();
  });

  it('fills fullscreen stages in portrait and landscape without distortion and keeps the desktop window', () => {
    const internal = component as unknown as { stage: unknown; isFullscreen: () => boolean; syncCanvasSize: () => void; viewWidth: number; logicalHeight: number; worldOffsetY: number };
    const fullscreen = spyOn(internal, 'isFullscreen').and.returnValue(true);
    const canvas = fixture.nativeElement.querySelector('canvas') as HTMLCanvasElement;
    const cases: Array<[number, number, number, number, number]> = [
      [390, 632, 420, 681, 407],
      [768, 920, 420, 503, 229],
      [820, 1080, 420, 553, 279],
      [844, 300, 675, 240, 0],
      [1180, 720, 600, 366, 92],
    ];
    for (const [width, height, view, logical, offset] of cases) {
      internal.stage = { nativeElement: { getBoundingClientRect: () => ({ width, height }) } };
      internal.syncCanvasSize();
      expect(internal.viewWidth).withContext(width + 'x' + height).toBe(view);
      expect(internal.logicalHeight).withContext(width + 'x' + height).toBe(logical);
      expect(internal.worldOffsetY).withContext(width + 'x' + height).toBe(offset);
      const transform = (canvas.getContext('2d') as CanvasRenderingContext2D).getTransform();
      expect(transform.a).toBeCloseTo(transform.d, 2);
    }
    fullscreen.and.returnValue(false);
    internal.stage = { nativeElement: { getBoundingClientRect: () => ({ width: 1100, height: 440 }) } };
    internal.syncCanvasSize();
    expect(internal.viewWidth).toBe(600);
    expect(internal.logicalHeight).toBe(240);
    expect(internal.worldOffsetY).toBe(0);
  });

  it('recalculates the canvas on resize and orientation change', () => {
    const sync = spyOn(component as unknown as { syncCanvasSize: () => void }, 'syncCanvasSize');
    window.dispatchEvent(new Event('orientationchange'));
    window.dispatchEvent(new Event('resize'));
    expect(sync).toHaveBeenCalledTimes(2);
  });

  it('sizes desktop canvas buffer from real stage width and dpr up to 1260px modal', () => {
    const originalWidth = window.innerWidth;
    spyOn(component as unknown as { isFullscreen: () => boolean }, 'isFullscreen').and.returnValue(false);
    const originalDpr = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
    (component as any).stage = {
      nativeElement: { getBoundingClientRect: () => ({ width: 1256, height: 502 }) },
    };
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 });
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 2 });
    try {
      (component as any).syncCanvasSize();
      const canvas = fixture.nativeElement.querySelector('canvas') as HTMLCanvasElement;
      const transform = (canvas.getContext('2d') as CanvasRenderingContext2D).getTransform();
      expect(canvas.width).toBe(2512);
      expect(canvas.height).toBe(1004);
      expect((component as any).viewWidth).toBe(600);
      expect((component as any).logicalHeight).toBe(240);
      expect((component as any).worldOffsetY).toBe(0);
      expect(transform.a).toBeCloseTo(2512 / 600, 4);
      expect(transform.d).toBeCloseTo(2512 / 600, 4);
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
      if (originalDpr) Object.defineProperty(window, 'devicePixelRatio', originalDpr);
    }
  });

  it('cleans resize observer, capture-phase audio listeners, and pauses audio session on close', () => {
    const observer = jasmine.createSpyObj<ResizeObserver>('ResizeObserver', ['disconnect']);
    const pauseSession = spyOn(TestBed.inject(RunnerAudio), 'pauseSession');
    (component as any).resizeObserver = observer;
    const removeWindowListener = spyOn(window, 'removeEventListener').and.callThrough();
    const removeDocumentListener = spyOn(document, 'removeEventListener').and.callThrough();
    component.close();
    expect(observer.disconnect).toHaveBeenCalled();
    expect(pauseSession).toHaveBeenCalled();
    expect(removeWindowListener).toHaveBeenCalledWith('resize', (component as any).onResize);
    expect(removeWindowListener).toHaveBeenCalledWith('orientationchange', (component as any).onResize);
    expect(removeDocumentListener).toHaveBeenCalledWith('visibilitychange', (component as any).onVisibilityChange);
    for (const eventName of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'click', 'keydown']) {
      expect(removeWindowListener).toHaveBeenCalledWith(eventName, (component as any).onAudioUnlock, true);
    }
  });

  it('handles blocked mute storage writes without failing', () => {
    spyOn(Storage.prototype, 'setItem').and.throwError('blocked');
    expect(() => component.toggleMute()).not.toThrow();
    expect(component.isMuted()).toBeTrue();
  });

  it('falls back safely when Web Audio is unavailable or cannot initialize', () => {
    const audioDescriptor = Object.getOwnPropertyDescriptor(window, 'AudioContext');
    const webkitDescriptor = Object.getOwnPropertyDescriptor(window, 'webkitAudioContext');
    try {
      Object.defineProperty(window, 'AudioContext', { configurable: true, value: undefined });
      Object.defineProperty(window, 'webkitAudioContext', { configurable: true, value: undefined });
      const unavailable = new RunnerAudio();
      expect(() => unavailable.playJump()).not.toThrow();
      expect(() => unavailable.dispose()).not.toThrow();
      Object.defineProperty(window, 'AudioContext', {
        configurable: true,
        value: function () { throw new Error('blocked'); },
      });
      const broken = new RunnerAudio();
      expect(() => broken.playJump()).not.toThrow();
      expect(() => broken.dispose()).not.toThrow();
    } finally {
      if (audioDescriptor) Object.defineProperty(window, 'AudioContext', audioDescriptor);
      if (webkitDescriptor) Object.defineProperty(window, 'webkitAudioContext', webkitDescriptor);
    }
  });

  it('pauses music when the document becomes hidden', () => {
    const originalHidden = Object.getOwnPropertyDescriptor(document, 'hidden');
    const stopMusic = spyOn(TestBed.inject(RunnerAudio), 'stopMusic');
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    try {
      document.dispatchEvent(new Event('visibilitychange'));
      expect(stopMusic).toHaveBeenCalled();
    } finally {
      if (originalHidden) Object.defineProperty(document, 'hidden', originalHidden);
      else delete (document as { hidden?: boolean }).hidden;
    }
  });

  it('starts with keyboard controls and prevents keyboard scrolling', () => {
    const space = new KeyboardEvent('keydown', { code: 'Space', cancelable: true });
    window.dispatchEvent(space);
    expect(space.defaultPrevented).toBeTrue();
    expect(component.gameState()).toBe('running');
    for (const code of ['ArrowUp', 'KeyW']) {
      const key = new KeyboardEvent('keydown', { code, cancelable: true });
      window.dispatchEvent(key);
      expect(key.defaultPrevented).toBeTrue();
    }
  });

  it('starts with a canvas tap', () => {
    const canvas = fixture.nativeElement.querySelector('canvas') as HTMLCanvasElement;
    canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', cancelable: true }));
    expect(component.gameState()).toBe('running');
  });

  it('ducks with ArrowDown and KeyS until keyup', () => {
    component.jump();
    for (const code of ['ArrowDown', 'KeyS']) {
      const downEvent = new KeyboardEvent('keydown', { code, cancelable: true });
      window.dispatchEvent(downEvent);
      expect(downEvent.defaultPrevented).toBeTrue();
      expect(component.isDucking()).toBeTrue();
      window.dispatchEvent(new KeyboardEvent('keyup', { code }));
      expect(component.isDucking()).toBeFalse();
    }
  });

  it('resets ducking when the window loses focus', () => {
    component.jump();
    component.startDuck();
    expect(component.isDucking()).toBeTrue();
    window.dispatchEvent(new Event('blur'));
    expect(component.isDucking()).toBeFalse();
  });

  it('applies fast fall when ducking in the air', () => {
    component.jump();
    (component as any).playerY = -30;
    (component as any).velocityY = -120;
    component.startDuck();
    expect((component as any).velocityY).toBe(340);
  });

  it('triggers immediate jump on touch swipe up and supports fast reversal to duck', () => {
    component.jump();
    (component as any).velocityY = 0;
    const canvas = fixture.nativeElement.querySelector('canvas') as HTMLCanvasElement;
    canvas.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 5,
      pointerType: 'touch',
      clientX: 100,
      clientY: 120,
      cancelable: true,
    }));
    canvas.dispatchEvent(new PointerEvent('pointermove', {
      pointerId: 5,
      pointerType: 'touch',
      clientX: 104,
      clientY: 100,
      cancelable: true,
    }));
    expect((component as any).velocityY).toBe(-390);
    (component as any).playerY = -20;
    canvas.dispatchEvent(new PointerEvent('pointermove', {
      pointerId: 5,
      pointerType: 'touch',
      clientX: 104,
      clientY: 120,
      cancelable: true,
    }));
    expect(component.isDucking()).toBeTrue();
    expect((component as any).velocityY).toBe(340);
    canvas.dispatchEvent(new PointerEvent('pointerup', {
      pointerId: 5,
      pointerType: 'touch',
      clientX: 104,
      clientY: 120,
      cancelable: true,
    }));
    expect(component.isDucking()).toBeFalse();
  });

  it('recognizes a touch swipe down as ducking without jumping on release', () => {
    component.jump();
    (component as any).velocityY = 0;
    const canvas = fixture.nativeElement.querySelector('canvas') as HTMLCanvasElement;
    canvas.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 7,
      pointerType: 'touch',
      clientX: 80,
      clientY: 40,
      cancelable: true,
    }));
    canvas.dispatchEvent(new PointerEvent('pointermove', {
      pointerId: 7,
      pointerType: 'touch',
      clientX: 82,
      clientY: 60,
      cancelable: true,
    }));
    expect(component.isDucking()).toBeTrue();
    canvas.dispatchEvent(new PointerEvent('pointerup', {
      pointerId: 7,
      pointerType: 'touch',
      clientX: 82,
      clientY: 60,
      cancelable: true,
    }));
    expect(component.isDucking()).toBeFalse();
    expect((component as any).velocityY).toBe(0);
  });

  it('ignores horizontal swipes and jumps on a quick tap', () => {
    component.jump();
    (component as any).velocityY = 0;
    const canvas = fixture.nativeElement.querySelector('canvas') as HTMLCanvasElement;
    canvas.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 9,
      pointerType: 'touch',
      clientX: 50,
      clientY: 80,
      cancelable: true,
    }));
    canvas.dispatchEvent(new PointerEvent('pointermove', {
      pointerId: 9,
      pointerType: 'touch',
      clientX: 110,
      clientY: 100,
      cancelable: true,
    }));
    expect(component.isDucking()).toBeFalse();
    expect((component as any).velocityY).toBe(0);
    canvas.dispatchEvent(new PointerEvent('pointercancel', {
      pointerId: 9,
      pointerType: 'touch',
      cancelable: true,
    }));

    canvas.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 8,
      pointerType: 'touch',
      clientX: 50,
      clientY: 40,
      cancelable: true,
    }));
    canvas.dispatchEvent(new PointerEvent('pointerup', {
      pointerId: 8,
      pointerType: 'touch',
      clientX: 51,
      clientY: 42,
      cancelable: true,
    }));
    expect((component as any).velocityY).toBe(-390);
  });

  it('adds IT obstacles with PT/EN labels, balanced pools, standard sizes and safe drawing', () => {
    const internal = component as unknown as {
      obstacles: Array<{ id: string; kind: string; x: number; y: number; width: number; height: number; phase: number }>;
      lastObstacle: string | undefined;
      spawnObstacle: (kind: 'ground' | 'flying') => void;
      intersectsPlayer: (obstacle: object) => boolean;
      drawObstacle: (ctx: CanvasRenderingContext2D, obstacle: object, mix: number) => void;
    };
    const language = TestBed.inject(LanguageService);
    const novos = { merge: ['MERGE CONFLICT', 'MERGE CONFLICT'], server: ['ERRO 500', 'ERROR 500'], friday: ['DEPLOY NA SEXTA', 'FRIDAY DEPLOY'], legacy: ['CÓDIGO LEGADO', 'LEGACY CODE'], bsod: ['TELA AZUL', 'BLUE SCREEN'], nullptr: ['NULL POINTER', 'NULL POINTER'], dating: ['DR', 'DTR'] } as const;
    for (const [id, [pt, en]] of Object.entries(novos)) {
      language.setLanguage('pt');
      expect(component.copy().obstacles[id as keyof typeof novos]).toBe(pt);
      language.setLanguage('en');
      expect(component.copy().obstacles[id as keyof typeof novos]).toBe(en);
    }
    language.setLanguage('pt');
    localStorage.setItem('portfolio-language', 'pt');
    const random = spyOn(Math, 'random');
    const seen = new Set<string>();
    for (const roll of [0.1, 0.7]) {
      for (const pick of [0, 0.3, 0.6, 0.95]) {
        for (const kind of ['ground', 'flying'] as const) {
          internal.obstacles = [];
          internal.lastObstacle = undefined;
          random.and.returnValues(roll, pick, 0.5);
          internal.spawnObstacle(kind);
          const spawned = internal.obstacles[0];
          seen.add(spawned.id);
          expect(spawned.kind).toBe(kind);
          if (kind === 'flying') expect(spawned.y).toBe(spawned.id === 'email' ? 112 : 110);
          else expect(spawned.y + spawned.height).toBe(192);
        }
      }
    }
    random.and.callThrough();
    for (const id of Object.keys(novos).filter((id) => id !== 'dating')) expect(seen.has(id)).withContext(id).toBeTrue();
    for (const id of ['college', 'bills', 'bugs', 'dating', 'email', 'meeting']) expect(seen.has(id)).withContext(id).toBeTrue();
    const sizes = { merge: [40, 34], server: [30, 46], friday: [36, 38], legacy: [34, 36] } as const;
    for (const [id, [width, height]] of Object.entries(sizes)) {
      expect(width).toBeGreaterThanOrEqual(30);
      expect(width).toBeLessThanOrEqual(42);
      expect(height).toBeLessThanOrEqual(48);
      const obstacle = { id, kind: 'ground', x: 68 - width / 2 + 10, y: 192 - height, width, height, phase: 0 };
      expect(internal.intersectsPlayer(obstacle)).withContext(id).toBeTrue();
      obstacle.x = 300;
      expect(internal.intersectsPlayer(obstacle)).withContext(id).toBeFalse();
    }
    const ctx = (fixture.nativeElement.querySelector('canvas') as HTMLCanvasElement).getContext('2d')!;
    for (const id of Object.keys(novos).filter((id) => id !== 'dating')) {
      const flying = id === 'bsod' || id === 'nullptr';
      for (const mix of [0, 0.5, 1]) {
        expect(() => internal.drawObstacle(ctx, { id, kind: flying ? 'flying' : 'ground', x: 200, y: flying ? 110 : 156, width: 40, height: 36, phase: 0.3 }, mix)).not.toThrow();
      }
    }
  });

  it('calibrates every flyer to collide standing and pass while ducking', () => {
    component.jump();
    for (const id of ['email', 'meeting', 'bsod', 'nullptr'] as const) {
      if (component.gameState() === 'gameover') {
        (component as any).lastCollision = performance.now() - 451;
        component.restart();
      }
      (component as any).playerY = 0;
      const obstacle = {
        id,
        kind: 'flying',
        x: 68,
        y: id === 'email' ? 112 : 110,
        width: 44,
        height: 26,
        phase: 0,
      };
      expect((component as any).intersectsPlayer(obstacle)).toBeTrue();
      component.startDuck();
      expect((component as any).intersectsPlayer(obstacle)).toBeFalse();
      expect(component.gameState()).toBe('running');
      (component as any).endGame(id);
      expect(component.gameState()).toBe('gameover');
      expect(component.obstacleHit()).toBe(id);
      expect(component.isDucking()).toBeFalse();
    }
  });

  it('loads high score from local storage and safely handles storage errors', () => {
    localStorage.setItem('portfolio-runner-high-score', '245');
    fixture.destroy();
    fixture = TestBed.createComponent(RunnerGameComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    expect(component.best()).toBe(245);
    spyOn(Storage.prototype, 'getItem').and.throwError('blocked');
    expect(() => TestBed.createComponent(RunnerGameComponent)).not.toThrow();
  });

  it('safely handles blocked high score writes', () => {
    spyOn(Storage.prototype, 'setItem').and.throwError('blocked');
    (component as any).score.set(32);
    expect(() => (component as any).endGame('bills')).not.toThrow();
    expect(component.isNewRecord()).toBeTrue();
  });

  it('announces a new record, stores it, and debounces a restart', () => {
    (component as any).score.set(23);
    (component as any).endGame('college');
    fixture.detectChanges();
    expect(component.isNewRecord()).toBeTrue();
    expect(localStorage.getItem('portfolio-runner-high-score')).toBe('23');
    expect(fixture.nativeElement.textContent).toContain('NOVO RECORDE');
    component.restart();
    expect(component.gameState()).toBe('gameover');
    (component as any).lastCollision = performance.now() - 451;
    component.restart();
    expect(component.gameState()).toBe('running');
  });

  it('shows new-record styling and stops the particle celebration after its duration', () => {
    const requestFrame = spyOn(window, 'requestAnimationFrame').and.returnValue(73);
    const cancelFrame = spyOn(window, 'cancelAnimationFrame').and.callThrough();
    (component as any).score.set(42);
    (component as any).best.set(12);
    (component as any).endGame('college');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.runner-gameover').classList.contains('is-record')).toBeTrue();
    expect(fixture.nativeElement.querySelector('.gameover-card').classList.contains('is-record')).toBeTrue();
    expect((component as any).celebrationParticles.length).toBe(36);
    expect((component as any).celebrationFrame).toBe(73);
    expect(requestFrame).toHaveBeenCalled();
    (component as any).celebrationParticles.forEach((particle: { maxLife: number }) => {
      particle.maxLife = 3;
    });
    let timestamp = 1000;
    while ((component as any).celebrationFrame !== 0 && timestamp < 5000) {
      (component as any).tickCelebration(timestamp);
      timestamp += 50;
    }
    expect((component as any).celebrationFrame).toBe(0);
    expect((component as any).celebrationParticles).toEqual([]);
    expect((component as any).celebrationElapsed).toBe(0);
    expect(cancelFrame).toHaveBeenCalledWith(73);
  });

  it('uses static new-record accents without requesting animation when motion is reduced', () => {
    (component as any).reducedMotion = true;
    const startCelebration = spyOn(component as any, 'startCelebration').and.callThrough();
    const drawCelebration = spyOn(component as any, 'drawCelebration').and.callThrough();
    const drawShape = spyOn(component as any, 'drawCelebrationShape').and.callThrough();
    (component as any).score.set(42);
    (component as any).best.set(12);
    (component as any).endGame('college');
    fixture.detectChanges();
    expect(startCelebration).not.toHaveBeenCalled();
    expect(drawCelebration).toHaveBeenCalled();
    expect((component as any).celebrationFrame).toBe(0);
    expect((component as any).celebrationParticles).toEqual([]);
    expect(fixture.nativeElement.querySelector('.runner-gameover').classList.contains('is-record')).toBeTrue();
    drawShape.calls.reset();
    (component as any).drawCelebration(
      fixture.nativeElement.querySelector('canvas').getContext('2d'),
    );
    expect(drawShape).toHaveBeenCalledTimes(8);
  });

  it('clears the celebration and record state when restarting', () => {
    spyOn(window, 'requestAnimationFrame').and.returnValue(91);
    const cancelFrame = spyOn(window, 'cancelAnimationFrame').and.callThrough();
    (component as any).score.set(42);
    (component as any).best.set(12);
    (component as any).endGame('college');
    (component as any).lastCollision = performance.now() - 451;
    component.restart();
    expect(cancelFrame).toHaveBeenCalledWith(91);
    expect((component as any).celebrationParticles).toEqual([]);
    expect((component as any).celebrationFrame).toBe(0);
    expect(component.isNewRecord()).toBeFalse();
  });

  it('clears the celebration when closed or destroyed', () => {
    const requestFrame = spyOn(window, 'requestAnimationFrame').and.returnValue(92);
    const cancelFrame = spyOn(window, 'cancelAnimationFrame').and.callThrough();
    (component as any).score.set(42);
    (component as any).best.set(12);
    (component as any).endGame('college');
    component.close();
    expect(cancelFrame).toHaveBeenCalledWith(92);
    expect((component as any).celebrationParticles).toEqual([]);
    expect((component as any).celebrationFrame).toBe(0);
    fixture.destroy();

    fixture = TestBed.createComponent(RunnerGameComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    requestFrame.and.returnValue(93);
    (component as any).score.set(42);
    (component as any).best.set(12);
    (component as any).endGame('college');
    fixture.destroy();
    expect(cancelFrame).toHaveBeenCalledWith(93);
    expect((component as any).celebrationParticles).toEqual([]);
    expect((component as any).celebrationFrame).toBe(0);
  });

  it('closes on Escape and removes keydown, keyup, blur, and animation frame listeners', () => {
    const closed = jasmine.createSpy('closed');
    component.closed.subscribe(closed);
    component.jump();
    const cancelFrame = spyOn(window, 'cancelAnimationFrame').and.callThrough();
    const removeListener = spyOn(window, 'removeEventListener').and.callThrough();
    const escape = new KeyboardEvent('keydown', { code: 'Escape', cancelable: true });
    window.dispatchEvent(escape);
    expect(escape.defaultPrevented).toBeTrue();
    expect(closed).toHaveBeenCalledTimes(1);
    expect(cancelFrame).toHaveBeenCalled();
    expect(removeListener).toHaveBeenCalledWith('keydown', (component as any).onKeyDown);
    expect(removeListener).toHaveBeenCalledWith('keyup', (component as any).onKeyUp);
    expect(removeListener).toHaveBeenCalledWith('blur', (component as any).onWindowBlur);
    const secondEscape = new KeyboardEvent('keydown', { code: 'Escape', cancelable: true });
    window.dispatchEvent(secondEscape);
    expect(secondEscape.defaultPrevented).toBeFalse();
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('pauses audio session and disconnects resize observer on destroy', () => {
    const observer = jasmine.createSpyObj<ResizeObserver>('ResizeObserver', ['disconnect']);
    const pauseSession = spyOn(TestBed.inject(RunnerAudio), 'pauseSession');
    (component as any).resizeObserver = observer;
    fixture.destroy();
    expect(observer.disconnect).toHaveBeenCalled();
    expect(pauseSession).toHaveBeenCalled();
  });

  it('waits for suspended AudioContext resume before scheduling and aborts on mute or dispose', async () => {
    const audioDescriptor = Object.getOwnPropertyDescriptor(window, 'AudioContext');
    const createdOscillators: Array<{ start: jasmine.Spy; stop: jasmine.Spy }> = [];
    let resolveResume!: () => void;
    let mockContext!: {
      state: string;
      currentTime: number;
      destination: object;
      resume: jasmine.Spy;
      suspend: jasmine.Spy;
      close: jasmine.Spy;
      addEventListener: jasmine.Spy;
      removeEventListener: jasmine.Spy;
      createGain: jasmine.Spy;
      createOscillator: jasmine.Spy;
      createDynamicsCompressor: jasmine.Spy;
    };

    const installMockContext = () => {
      createdOscillators.length = 0;
      const masterGain = { gain: { value: 0 }, connect: jasmine.createSpy('connect'), disconnect: jasmine.createSpy('disconnect') };
      const compressor = {
        threshold: { value: 0 },
        knee: { value: 0 },
        ratio: { value: 0 },
        attack: { value: 0 },
        release: { value: 0 },
        connect: jasmine.createSpy('connect'),
        disconnect: jasmine.createSpy('disconnect'),
      };
      mockContext = {
        state: 'suspended',
        currentTime: 1,
        destination: {},
        resume: jasmine.createSpy('resume').and.callFake(
          () =>
            new Promise<void>((resolve) => {
              resolveResume = () => {
                mockContext.state = 'running';
                resolve();
              };
            }),
        ),
        suspend: jasmine.createSpy('suspend').and.callFake(() => {
          mockContext.state = 'suspended';
          return Promise.resolve();
        }),
        close: jasmine.createSpy('close').and.returnValue(Promise.resolve()),
        addEventListener: jasmine.createSpy('addEventListener'),
        removeEventListener: jasmine.createSpy('removeEventListener'),
        createGain: jasmine.createSpy('createGain').and.callFake(() => {
          if (mockContext.createGain.calls.count() === 1) return masterGain;
          return {
            gain: {
              value: 0,
              setValueAtTime: jasmine.createSpy('setValueAtTime'),
              linearRampToValueAtTime: jasmine.createSpy('linearRampToValueAtTime'),
              exponentialRampToValueAtTime: jasmine.createSpy('exponentialRampToValueAtTime'),
            },
            connect: jasmine.createSpy('connect'),
            disconnect: jasmine.createSpy('disconnect'),
          };
        }),
        createOscillator: jasmine.createSpy('createOscillator').and.callFake(() => {
          const osc = {
            type: 'sine',
            frequency: {
              setValueAtTime: jasmine.createSpy('setValueAtTime'),
              linearRampToValueAtTime: jasmine.createSpy('linearRampToValueAtTime'),
            },
            connect: jasmine.createSpy('connect'),
            disconnect: jasmine.createSpy('disconnect'),
            start: jasmine.createSpy('start'),
            stop: jasmine.createSpy('stop'),
            onended: null as (() => void) | null,
          };
          createdOscillators.push(osc);
          return osc;
        }),
        createDynamicsCompressor: jasmine.createSpy('createDynamicsCompressor').and.returnValue(compressor),
      };
      Object.defineProperty(window, 'AudioContext', {
        configurable: true,
        value: function () {
          return mockContext;
        },
      });
    };

    try {
      installMockContext();
      const runnerAudio = new RunnerAudio();
      runnerAudio.playJump();
      expect(mockContext.resume).toHaveBeenCalledTimes(1);
      expect(createdOscillators.length).toBe(0);
      resolveResume();
      await Promise.resolve();
      await Promise.resolve();
      expect(createdOscillators.length).toBe(2);
      expect(createdOscillators[0].start).toHaveBeenCalled();
      runnerAudio.dispose();

      installMockContext();
      const mutedAudio = new RunnerAudio();
      mutedAudio.startMusic(() => 265);
      expect(createdOscillators.length).toBe(0);
      mutedAudio.setMuted(true);
      resolveResume();
      await Promise.resolve();
      await Promise.resolve();
      expect(createdOscillators.length).toBe(0);
      mutedAudio.dispose();

      installMockContext();
      const disposedAudio = new RunnerAudio();
      disposedAudio.startMusic(() => 265);
      disposedAudio.dispose();
      resolveResume();
      await Promise.resolve();
      await Promise.resolve();
      expect(createdOscillators.length).toBe(0);
    } finally {
      if (audioDescriptor) Object.defineProperty(window, 'AudioContext', audioDescriptor);
    }
  });

  it('survives consecutive open/close cycles, interrupted state, and retries BGM on statechange', async () => {
    const audioDescriptor = Object.getOwnPropertyDescriptor(window, 'AudioContext');
    const createdOscillators: Array<{ start: jasmine.Spy; stop: jasmine.Spy }> = [];
    const stateListeners: Array<() => void> = [];
    let constructCount = 0;
    let shouldFailResume = false;
    let primeCount = 0;

    const mockContext = {
      state: 'suspended',
      currentTime: 2,
      destination: {},
      resume: jasmine.createSpy('resume').and.callFake(() => {
        if (shouldFailResume) return Promise.reject(new Error('transient'));
        mockContext.state = 'running';
        return Promise.resolve();
      }),
      suspend: jasmine.createSpy('suspend').and.callFake(() => {
        mockContext.state = 'suspended';
        return Promise.resolve();
      }),
      close: jasmine.createSpy('close').and.callFake(() => {
        mockContext.state = 'closed';
        return Promise.resolve();
      }),
      addEventListener: jasmine.createSpy('addEventListener').and.callFake((type: string, fn: () => void) => {
        if (type === 'statechange') stateListeners.push(fn);
      }),
      removeEventListener: jasmine.createSpy('removeEventListener'),
      createBuffer: jasmine.createSpy('createBuffer').and.returnValue({ length: 1 }),
      createBufferSource: jasmine.createSpy('createBufferSource').and.callFake(() => ({
        buffer: null,
        connect: jasmine.createSpy('connect'),
        disconnect: jasmine.createSpy('disconnect'),
        onended: null,
        start: jasmine.createSpy('start').and.callFake(() => {
          primeCount++;
        }),
      })),
      createGain: jasmine.createSpy('createGain').and.callFake(() => ({
        gain: {
          value: 0,
          setValueAtTime: jasmine.createSpy('setValueAtTime'),
          linearRampToValueAtTime: jasmine.createSpy('linearRampToValueAtTime'),
          exponentialRampToValueAtTime: jasmine.createSpy('exponentialRampToValueAtTime'),
        },
        connect: jasmine.createSpy('connect'),
        disconnect: jasmine.createSpy('disconnect'),
      })),
      createOscillator: jasmine.createSpy('createOscillator').and.callFake(() => {
        const osc = {
          type: 'triangle',
          frequency: {
            setValueAtTime: jasmine.createSpy('setValueAtTime'),
            linearRampToValueAtTime: jasmine.createSpy('linearRampToValueAtTime'),
          },
          connect: jasmine.createSpy('connect'),
          disconnect: jasmine.createSpy('disconnect'),
          start: jasmine.createSpy('start'),
          stop: jasmine.createSpy('stop'),
          onended: null as (() => void) | null,
        };
        createdOscillators.push(osc);
        return osc;
      }),
    };

    try {
      Object.defineProperty(window, 'AudioContext', {
        configurable: true,
        value: function () {
          constructCount++;
          return mockContext;
        },
      });
      const sharedAudio = new RunnerAudio();
      for (let cycle = 0; cycle < 5; cycle++) {
        const before = createdOscillators.length;
        sharedAudio.unlock();
        await Promise.resolve();
        expect(mockContext.state).toBe('running');
        sharedAudio.playJump();
        sharedAudio.startMusic(() => 265);
        expect(createdOscillators.length).toBeGreaterThan(before);
        sharedAudio.pauseSession();
        expect(mockContext.state).toBe('suspended');
      }
      expect(constructCount).toBe(1);
      expect(primeCount).toBe(5);

      mockContext.state = 'interrupted';
      shouldFailResume = true;
      sharedAudio.startMusic(() => 265);
      await Promise.resolve();
      await Promise.resolve();
      const countBeforeRecovery = createdOscillators.length;
      shouldFailResume = false;
      mockContext.state = 'running';
      stateListeners.forEach((listener) => listener());
      expect(createdOscillators.length).toBeGreaterThan(countBeforeRecovery);
      sharedAudio.dispose();
    } finally {
      if (audioDescriptor) Object.defineProperty(window, 'AudioContext', audioDescriptor);
    }
  });

  it('queues resume when unlock runs while pauseSession suspend is still in flight', async () => {
    const audioDescriptor = Object.getOwnPropertyDescriptor(window, 'AudioContext');
    let finishSuspend!: () => void;
    const mockContext = {
      state: 'running',
      currentTime: 2,
      destination: {},
      suspend: jasmine.createSpy('suspend').and.callFake(
        () =>
          new Promise<void>((resolve) => {
            finishSuspend = () => {
              mockContext.state = 'suspended';
              resolve();
            };
          }),
      ),
      resume: jasmine.createSpy('resume').and.callFake(() => {
        mockContext.state = 'running';
        return Promise.resolve();
      }),
      close: jasmine.createSpy('close').and.returnValue(Promise.resolve()),
      addEventListener: jasmine.createSpy('addEventListener'),
      removeEventListener: jasmine.createSpy('removeEventListener'),
      createGain: jasmine.createSpy('createGain').and.returnValue({
        gain: { value: 0 },
        connect: jasmine.createSpy('connect'),
        disconnect: jasmine.createSpy('disconnect'),
      }),
    };
    try {
      Object.defineProperty(window, 'AudioContext', {
        configurable: true,
        value: function () {
          return mockContext;
        },
      });
      const audio = new RunnerAudio();
      audio.unlock();
      audio.pauseSession();
      expect(mockContext.state).toBe('running');
      audio.unlock();
      expect(mockContext.resume).toHaveBeenCalledTimes(1);
      finishSuspend();
      await Promise.resolve();
      expect(mockContext.state).toBe('suspended');
      audio.unlock();
      expect(mockContext.resume).toHaveBeenCalledTimes(2);
      expect(mockContext.state).toBe('running');
      audio.dispose();
    } finally {
      if (audioDescriptor) Object.defineProperty(window, 'AudioContext', audioDescriptor);
    }
  });

  it('calibrates master gain, music bus, envelopes, every SFX, layered trap loop and tape stop', () => {
    const audioDescriptor = Object.getOwnPropertyDescriptor(window, 'AudioContext');
    const createdGains: Array<{
      gain: {
        value: number;
        setValueAtTime: jasmine.Spy;
        linearRampToValueAtTime: jasmine.Spy;
        exponentialRampToValueAtTime: jasmine.Spy;
      };
      connect: jasmine.Spy;
      disconnect: jasmine.Spy;
    }> = [];
    const createdOscillators: Array<{ type: string; start: jasmine.Spy; stop: jasmine.Spy }> = [];

    const installRunningContext = (withCompressor: boolean) => {
      createdGains.length = 0;
      createdOscillators.length = 0;
      const destination = { id: 'dest' };
      const compressor = {
        threshold: { value: 0 },
        knee: { value: 0 },
        ratio: { value: 0 },
        attack: { value: 0 },
        release: { value: 0 },
        connect: jasmine.createSpy('compressorConnect'),
        disconnect: jasmine.createSpy('compressorDisconnect'),
      };
      const ctx: Record<string, unknown> = {
        state: 'running',
        currentTime: 2,
        destination,
        resume: jasmine.createSpy('resume').and.returnValue(Promise.resolve()),
        close: jasmine.createSpy('close').and.returnValue(Promise.resolve()),
        createGain: jasmine.createSpy('createGain').and.callFake(() => {
          const node = {
            gain: {
              value: 0,
              setValueAtTime: jasmine.createSpy('setValueAtTime'),
              linearRampToValueAtTime: jasmine.createSpy('linearRampToValueAtTime'),
              exponentialRampToValueAtTime: jasmine.createSpy('exponentialRampToValueAtTime'),
            },
            connect: jasmine.createSpy('gainConnect'),
            disconnect: jasmine.createSpy('gainDisconnect'),
          };
          createdGains.push(node);
          return node;
        }),
        createOscillator: jasmine.createSpy('createOscillator').and.callFake(() => {
          const osc = {
            type: 'sine',
            frequency: {
              setValueAtTime: jasmine.createSpy('setValueAtTime'),
              linearRampToValueAtTime: jasmine.createSpy('linearRampToValueAtTime'),
            },
            connect: jasmine.createSpy('oscConnect'),
            disconnect: jasmine.createSpy('oscDisconnect'),
            start: jasmine.createSpy('start'),
            stop: jasmine.createSpy('stop'),
            onended: null as (() => void) | null,
          };
          createdOscillators.push(osc);
          return osc;
        }),
      };
      if (withCompressor) {
        ctx['createDynamicsCompressor'] = jasmine.createSpy('createDynamicsCompressor').and.returnValue(compressor);
      }
      Object.defineProperty(window, 'AudioContext', {
        configurable: true,
        value: function () {
          return ctx;
        },
      });
      return { destination, compressor };
    };

    try {
      const { destination, compressor } = installRunningContext(true);
      const audio = new RunnerAudio();
      audio.playJump();
      expect(createdGains[0].gain.value).toBeGreaterThanOrEqual(0.5);
      expect(createdGains[0].gain.value).toBeCloseTo(0.62, 2);
      expect(createdGains[0].connect).toHaveBeenCalledWith(compressor);
      expect(compressor.connect).toHaveBeenCalledWith(destination);
      expect(createdGains[1].gain.value).toBeCloseTo(0.5, 2);
      expect(createdGains[1].connect).toHaveBeenCalledWith(createdGains[0]);
      expect(createdGains[2].gain.linearRampToValueAtTime).toHaveBeenCalledTimes(1);
      expect(createdGains[2].gain.exponentialRampToValueAtTime).toHaveBeenCalledTimes(1);
      expect(createdGains[1].gain.setValueAtTime).toHaveBeenCalledWith(0.5 * 0.55, 2);

      audio.playDuck();
      audio.playMilestone();
      audio.playGameOver();
      audio.playNewRecord();
      audio.startMusic(() => 300);
      expect(createdOscillators.length).toBe(2 + 1 + 8 + 3 + 8 + 3);
      expect(createdOscillators.slice(-3).every((osc) => osc.type === 'sawtooth')).toBeTrue();

      const before = createdOscillators.length;
      audio.playLand();
      audio.playStep(false);
      audio.playClick();
      audio.playNight(true);
      expect(createdOscillators.length).toBe(before + 4);

      const internal = audio as unknown as { playBeat: (ctx: unknown, step: number, at: number, st: number, drive: number) => void; context: unknown };
      const calm = createdOscillators.length;
      internal.playBeat(internal.context, 32 + 3, 3, 0.1, 0);
      expect(createdOscillators.length).toBe(calm);
      const hype = createdOscillators.length;
      internal.playBeat(internal.context, 32 + 3, 3, 0.1, 1);
      expect(createdOscillators.slice(hype).map((osc) => osc.type).sort()).toEqual(['sawtooth', 'sine', 'sine', 'square', 'square']);

      const music = createdOscillators.length;
      internal.playBeat(internal.context, 32, 3, 0.1, 1);
      const musicNodes = (audio as unknown as { musicNodes: Set<unknown> }).musicNodes;
      expect(musicNodes.size).toBeGreaterThan(0);
      expect(createdOscillators.length).toBeGreaterThan(music);
      const clock = jasmine.clock();
      clock.install();
      try {
        audio.startMusic(() => 300);
        const tapeStart = createdOscillators.length;
        audio.stopMusic(true);
        expect(createdGains[1].gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.0001, 2.6);
        expect(createdOscillators.slice(tapeStart).some((osc) => osc.stop.calls.count() > 1)).toBeFalse();
        clock.tick(700);
        expect(createdGains[1].gain.value).toBeCloseTo(0.5, 2);
      } finally {
        clock.uninstall();
      }
      audio.dispose();

      const fallback = installRunningContext(false);
      const fallbackAudio = new RunnerAudio();
      fallbackAudio.playJump();
      expect(createdGains[0].connect).toHaveBeenCalledWith(fallback.destination);
      fallbackAudio.dispose();
    } finally {
      if (audioDescriptor) Object.defineProperty(window, 'AudioContext', audioDescriptor);
    }
  });

  it('cycles smoothly between day and night every 300 points and resets to day on startGame', () => {
    const internal = component as unknown as {
      nightMix: number;
      updateNightCycle: (dt: number) => void;
      startGame: () => void;
      draw: () => void;
      obstacles: Array<{
        id: 'college' | 'email';
        kind: 'ground' | 'flying';
        x: number;
        y: number;
        width: number;
        height: number;
        phase: number;
      }>;
    };

    expect(internal.nightMix).toBe(0);
    component.score.set(299);
    internal.updateNightCycle(0.7);
    expect(internal.nightMix).toBe(0);

    component.score.set(300);
    internal.updateNightCycle(1.2);
    expect(internal.nightMix).toBeCloseTo(0.5, 2);
    expect(() => internal.draw()).not.toThrow();

    internal.updateNightCycle(1.3);
    expect(internal.nightMix).toBe(1);
    internal.obstacles = [
      { id: 'college', kind: 'ground', x: 240, y: 158, width: 32, height: 34, phase: 0 },
      { id: 'email', kind: 'flying', x: 360, y: 124, width: 32, height: 22, phase: 0 },
    ];
    expect(() => internal.draw()).not.toThrow();

    component.score.set(600);
    internal.updateNightCycle(1.2);
    expect(internal.nightMix).toBeCloseTo(0.5, 2);
    internal.updateNightCycle(1.3);
    expect(internal.nightMix).toBe(0);

    component.score.set(350);
    internal.updateNightCycle(2.4);
    expect(internal.nightMix).toBe(1);
    internal.startGame();
    expect(internal.nightMix).toBe(0);
  });

  it('switches day and night instantly when prefers-reduced-motion is enabled', () => {
    const matchMediaDescriptor = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: () => ({
        matches: true,
        media: '(prefers-reduced-motion: reduce)',
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }),
    });
    try {
      const reducedFixture = TestBed.createComponent(RunnerGameComponent);
      reducedFixture.detectChanges();
      const reducedComponent = reducedFixture.componentInstance;
      const internal = reducedComponent as unknown as {
        nightMix: number;
        updateNightCycle: (dt: number) => void;
        draw: () => void;
      };

      expect(reducedComponent.reducedMotion).toBeTrue();
      expect(internal.nightMix).toBe(0);

      reducedComponent.score.set(300);
      internal.updateNightCycle(0.016);
      expect(internal.nightMix).toBe(1);
      expect(() => internal.draw()).not.toThrow();

      reducedComponent.score.set(600);
      internal.updateNightCycle(0.016);
      expect(internal.nightMix).toBe(0);
      reducedFixture.destroy();
    } finally {
      if (matchMediaDescriptor) Object.defineProperty(window, 'matchMedia', matchMediaDescriptor);
    }
  });

  it('preserves player standing and ducking hitboxes against ground and flying obstacles', () => {
    const internal = component as unknown as {
      playerY: number;
      intersectsPlayer: (obstacle: {
        id: 'college' | 'email';
        kind: 'ground' | 'flying';
        x: number;
        y: number;
        width: number;
        height: number;
        phase: number;
      }) => boolean;
    };

    const groundObstacle = {
      id: 'college' as const,
      kind: 'ground' as const,
      x: 60,
      y: 154,
      width: 42,
      height: 38,
      phase: 0,
    };
    const flyingObstacle = {
      id: 'email' as const,
      kind: 'flying' as const,
      x: 60,
      y: 112,
      width: 42,
      height: 24,
      phase: 0,
    };

    internal.playerY = 0;
    component.isDucking.set(false);
    expect(internal.intersectsPlayer(groundObstacle)).toBeTrue();
    expect(internal.intersectsPlayer(flyingObstacle)).toBeTrue();

    internal.playerY = -56;
    expect(internal.intersectsPlayer(groundObstacle)).toBeFalse();

    internal.playerY = 0;
    component.isDucking.set(true);
    expect(internal.intersectsPlayer(flyingObstacle)).toBeFalse();
  });
  it('animates the game over fall for 900 ms then stops the frame loop', () => {
    const internal = component as any;
    spyOn(window, 'requestAnimationFrame').and.returnValue(41);
    internal.endGame('bugs');
    expect(internal.gameoverAge).toBe(0);
    let timestamp = 1000;
    for (let index = 0; index < 40; index++) {
      internal.ambientTick(timestamp);
      timestamp += 40;
    }
    expect(internal.gameoverAge).toBe(0.9);
    expect(internal.frame).toBe(0);
    expect(internal.pose.rot).toBeCloseTo(-1.35, 2);
    expect(internal.dust.length).toBe(16);
    expect(() => internal.draw()).not.toThrow();
  });

  it('lets a ducking player clear the raised flying band while standing still collides', () => {
    const internal = component as any;
    const flying = { id: 'meeting', kind: 'flying', x: 60, y: 110, width: 44, height: 26, phase: 0 };
    internal.playerY = 0;
    component.isDucking.set(false);
    expect(internal.intersectsPlayer(flying)).toBeTrue();
    component.isDucking.set(true);
    expect(internal.intersectsPlayer(flying)).toBeFalse();
  });
  it('alternates the two crouched frames at running body scale with dust on each step', () => {
    const internal = component as any;
    const frame = (width: number, height: number) => {
      const sheet = document.createElement('canvas');
      Object.defineProperty(sheet, 'naturalWidth', { value: width });
      Object.defineProperty(sheet, 'naturalHeight', { value: height });
      return sheet;
    };
    internal.sprites.duck = frame(1265, 1434);
    internal.sprites.duckB = frame(1079, 1442);
    internal.spritesReady = true;
    component.jump();
    internal.playerY = 0;
    internal.velocityY = 0;
    component.isDucking.set(true);
    internal.updateDuckTarget();
    internal.duckAge = 0.3;
    internal.stepCount = 0;
    expect(internal.duckPose().key).toBe('duck');
    internal.stepCount = 1;
    expect(internal.duckPose().key).toBe('duckB');
    const ctx = fixture.nativeElement.querySelector('canvas').getContext('2d');
    const drawImage = spyOn(ctx, 'drawImage').and.callThrough();
    internal.updatePose(0.016);
    internal.drawPlayer(ctx);
    const height = drawImage.calls.mostRecent().args[4] as number;
    expect(height).toBeCloseTo((1442 * 68) / 1739, 1);
    const firstStep = internal.stepCount;
    internal.advanceStride(1);
    expect(internal.stepCount).toBeGreaterThan(firstStep);
    expect(internal.dust.some((particle: { active: boolean }) => particle.active)).toBeTrue();
    internal.reducedMotion = true;
    expect(internal.duckPose().key).toBe('duck');
  });
  it('opens on the name screen, keeps game keys for typing and enters the ready screen on confirm', () => {
    fixture.destroy();
    fixture = TestBed.createComponent(RunnerGameComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    expect(component.gameState()).toBe('name');
    expect(fixture.nativeElement.querySelector('app-runner-name')).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('JOGAR COMO');
    const space = new KeyboardEvent('keydown', { code: 'Space', cancelable: true });
    window.dispatchEvent(space);
    expect(space.defaultPrevented).toBeFalse();
    expect(component.gameState()).toBe('name');
    (fixture.nativeElement.querySelector('app-runner-name form') as HTMLFormElement).requestSubmit();
    fixture.detectChanges();
    expect(component.gameState()).toBe('ready');
    expect(fixture.nativeElement.querySelector('app-runner-name')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('PRONTO PARA CORRER');
  });

  it('shows the leaderboard on game over, submits only new records with the run time and disconnects on close', async () => {
    const ranking = TestBed.inject(RunnerRanking);
    const submit = spyOn(ranking, 'submit').and.returnValue(true);
    const locate = spyOn(ranking, 'locate').and.returnValue(Promise.resolve());
    const disconnect = spyOn(ranking, 'disconnect').and.callThrough();
    await new Promise((resolve) => setTimeout(resolve));
    const internal = component as any;
    internal.best.set(500);
    internal.score.set(300);
    internal.endGame('college');
    fixture.detectChanges();
    expect(submit).not.toHaveBeenCalled();
    expect(locate).toHaveBeenCalledWith(500);
    expect(fixture.nativeElement.querySelector('.gameover-card app-runner-leaderboard')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.gameover-card').textContent).toContain('RANKING INDISPONÍVEL');
    expect(fixture.nativeElement.querySelector('.restart-btn')).toBeTruthy();

    internal.gameState.set('running');
    internal.runStartedAt = performance.now() - 20000;
    internal.score.set(700);
    internal.endGame('bugs');
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit.calls.mostRecent().args[0]).toBe(700);
    expect(submit.calls.mostRecent().args[1]).toBeCloseTo(20, 0);
    expect(locate).toHaveBeenCalledWith(700);
    component.close();
    expect(disconnect).toHaveBeenCalled();
  });
  describe('v17 phases', () => {
    const pointer = (type: string, id: number, x: number, y: number, pointerType = 'touch') =>
      new PointerEvent(type, { pointerId: id, pointerType, clientX: x, clientY: y, cancelable: true });
    const enterBoss = () => {
      const internal = component as any;
      component.jump();
      for (const event of internal.phases.update(0.05, 1300)) internal.handlePhaseEvent(event);
      internal.phases.smokeAge = 1;
      internal.obstacles = [];
      internal.updateBattle(0.016, 0.016);
      internal.boss.state = 'fight';
      cancelAnimationFrame(internal.frame);
      return internal;
    };

    it('shoots on mouse click or quick tap only while a boss is on screen and keeps swipes for movement', () => {
      const internal = component as any;
      const canvas = fixture.nativeElement.querySelector('canvas') as HTMLCanvasElement;
      const fire = spyOn(component, 'fire').and.callThrough();
      component.jump();
      internal.playerY = 0;
      internal.velocityY = 0;
      canvas.dispatchEvent(pointer('pointerdown', 1, 50, 50, 'mouse'));
      expect(fire).not.toHaveBeenCalled();
      expect(internal.velocityY).toBe(-390);

      enterBoss();
      internal.playerY = 0;
      internal.velocityY = 0;
      canvas.dispatchEvent(pointer('pointerdown', 2, 50, 50, 'mouse'));
      expect(fire).toHaveBeenCalledTimes(1);
      expect(internal.velocityY).toBe(0);
      expect(internal.boss.bullets.length).toBe(1);

      internal.boss.cooldown = 0;
      canvas.dispatchEvent(pointer('pointerdown', 3, 50, 80));
      canvas.dispatchEvent(pointer('pointerup', 3, 52, 81));
      expect(fire).toHaveBeenCalledTimes(2);
      expect(internal.velocityY).toBe(0);

      const now = performance.now();
      const clock = spyOn(performance, 'now').and.returnValue(now);
      canvas.dispatchEvent(pointer('pointerdown', 4, 50, 80));
      clock.and.returnValue(now + 600);
      canvas.dispatchEvent(pointer('pointerup', 4, 50, 80));
      expect(fire).toHaveBeenCalledTimes(2);
      clock.and.callThrough();

      canvas.dispatchEvent(pointer('pointerdown', 5, 50, 120));
      canvas.dispatchEvent(pointer('pointermove', 5, 52, 60));
      expect(internal.velocityY).toBe(-390);
      canvas.dispatchEvent(pointer('pointerup', 5, 52, 60));
      expect(fire).toHaveBeenCalledTimes(2);
    });

    it('shoots with F during the fight and ignores it outside boss phases', () => {
      const internal = component as any;
      component.jump();
      const event = new KeyboardEvent('keydown', { code: 'KeyF', cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBeTrue();
      expect(internal.boss).toBeNull();
      enterBoss();
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' }));
      expect(internal.boss.bullets.length).toBe(1);
    });

    it('stops spawning during boss 1, waits for the road to clear, then shows the health bar and dark track', () => {
      const internal = component as any;
      const audio = TestBed.inject(RunnerAudio);
      component.jump();
      internal.obstacles = [{ id: 'bugs', kind: 'ground', x: 300, y: 160, width: 30, height: 32, phase: 0 }];
      for (const event of internal.phases.update(0.05, 1300)) internal.handlePhaseEvent(event);
      internal.phases.smokeAge = 1;
      internal.updateBattle(0.016, 0.016);
      expect(internal.boss).toBeNull();
      internal.moveObstacles(0.016);
      expect(internal.obstacles.length).toBe(1);
      internal.obstacles = [];
      internal.moveObstacles(0.016);
      expect(internal.obstacles.length).toBe(0);
      internal.updateBattle(0.016, 0.016);
      expect(internal.boss.level).toBe(1);
      expect(audio.getMusicStyle()).toBe('dark');
      fixture.detectChanges();
      const bar = fixture.nativeElement.querySelector('app-runner-boss-hud [role="progressbar"]') as HTMLElement;
      expect(bar.getAttribute('aria-valuenow')).toBe('100');
      expect(fixture.nativeElement.querySelector('.boss-hint').textContent).toContain('CLIQUE / TOQUE / F: ATIRAR');
      expect(component.liveMessage()).toContain('Chefe');
      cancelAnimationFrame(internal.frame);
    });

    it('spaces obstacles more than five times as far apart and keeps them on the ground during boss 2', () => {
      const internal = component as any;
      const gapFor = (phase: string) => {
        internal.phases.phase = phase;
        internal.phases.phaseTime = 100;
        internal.obstacles = [{ id: 'bugs', kind: 'ground', x: 0, y: 160, width: 30, height: 32, phase: 0 }];
        internal.nextKind = 'ground';
        let distance = 0;
        while (internal.obstacles.length === 1 && distance < 5000) {
          internal.obstacles[0].x = internal.viewWidth - distance;
          internal.moveObstacles(0);
          distance += 5;
        }
        return distance;
      };
      const normal = gapFor('silver');
      const boss2 = gapFor('boss2');
      expect(boss2).toBeGreaterThan(normal * 5);
      internal.phases.phase = 'boss2';
      for (let index = 0; index < 20; index++) expect(internal.chooseObstacleKind()).toBe('ground');
    });

    it('takes a life on the first projectile in boss 1, blinks briefly and ends the run on the second hit', () => {
      const internal = enterBoss();
      const shot = () => [{ x: 72, y: 176, startY: 176, laneY: 176, vx: -320, lane: 'low', age: 1 }];
      internal.playerY = 0;
      expect(component.bossHud()!.lives).toBe(2);
      expect(component.bossHud()!.maxLives).toBe(2);
      internal.boss.shots = shot();
      internal.updateBattle(0.001, 0.001);
      expect(component.gameState()).toBe('running');
      expect(component.bossHud()!.lives).toBe(1);
      expect(internal.boss.shots.length).toBe(0);
      internal.boss.shots = shot();
      internal.updateBattle(0.001, 0.001);
      expect(component.gameState()).toBe('running');
      internal.hurtAge = 5;
      internal.boss.shots = shot();
      internal.updateBattle(0.001, 0.001);
      expect(component.gameState()).toBe('gameover');
      expect(component.obstacleHit()).toBe('laser');
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.obstacle-hit').textContent).toContain('TIRO DO ROBÔ');
      expect(component.bossHud()).toBeNull();
    });

    it('updates the health bar on hits and turns silver after the boss falls, falling back without local files', () => {
      const internal = enterBoss();
      const tracks = internal.tracks;
      spyOn(tracks, 'play').and.returnValue(false);
      internal.boss.hp = 5;
      internal.boss.shoot(internal.boss.x - 40, internal.boss.y);
      for (let index = 0; index < 10; index++) internal.updateBattle(0.016, 0.016);
      expect(internal.phases.inVictory).toBeTrue();
      expect(internal.phases.timeScale).toBeLessThan(1);
      expect(component.liveMessage()).toContain('derrotado');
      for (let index = 0; index < 80; index++) internal.updateBattle(0.016, 0.016);
      expect(internal.phases.phase).toBe('silver');
      expect(internal.boss).toBeNull();
      expect(component.bossHud()).toBeNull();
      expect(internal.guardian.shown).toBeFalse();
      expect(TestBed.inject(RunnerAudio).getMusicStyle()).toBe('normal');
      expect(internal.tracks.active).toBeFalse();
      cancelAnimationFrame(internal.frame);
    });

    it('uses the gold fallback timer when the gold track cannot play', () => {
      const internal = component as any;
      component.jump();
      spyOn(internal.tracks, 'play').and.returnValue(false);
      internal.phases.phase = 'gold';
      internal.applyMusic();
      expect(internal.phases.goldLimit).toBe(60);
      cancelAnimationFrame(internal.frame);
    });

    it('starts from ?runnerStart in dev and never sends that run to the ranking', () => {
      const internal = component as any;
      const ranking = TestBed.inject(RunnerRanking);
      const submit = spyOn(ranking, 'submit');
      internal.devStart = 1250;
      component.jump();
      expect(component.score()).toBeGreaterThanOrEqual(1250);
      expect(component.score()).toBeLessThan(1260);
      internal.endGame('bugs');
      expect(component.isNewRecord()).toBeTrue();
      expect(submit).not.toHaveBeenCalled();
    });

    it('resets phases on restart and releases tracks, guardian and skins on close', () => {
      const internal = enterBoss();
      const tracks = spyOn(internal.tracks, 'dispose').and.callThrough();
      const guardian = spyOn(internal.guardian, 'dispose').and.callThrough();
      const skins = spyOn(internal.skins, 'dispose').and.callThrough();
      internal.endGame('laser');
      internal.lastCollision = -10000;
      component.restart();
      expect(internal.phases.phase).toBe('normal');
      expect(internal.boss).toBeNull();
      expect(TestBed.inject(RunnerAudio).getMusicStyle()).toBe('normal');
      component.close();
      expect(tracks).toHaveBeenCalled();
      expect(guardian).toHaveBeenCalled();
      expect(skins).toHaveBeenCalled();
    });
    it('crossfades to the utopia scenery in the guardian phases and back to the city in boss 2 and after', () => {
      const internal = component as any;
      const scenery = internal.scenery;
      component.jump();
      cancelAnimationFrame(internal.frame);
      spyOn(scenery, 'load');
      for (const event of internal.phases.update(0.05, 1100)) internal.handlePhaseEvent(event);
      expect(scenery.load).toHaveBeenCalled();
      scenery.status = 'ready';
      const settle = (phase: string) => {
        internal.phases.phase = phase;
        internal.phases.phaseTime = 100;
        for (let index = 0; index < 120; index++) internal.updateBattle(0.016, 0.016);
        return scenery.mix;
      };
      expect(settle('normal')).toBe(0);
      expect(settle('silver')).toBe(1);
      expect(() => internal.draw()).not.toThrow();
      expect(settle('boss2')).toBe(0);
      expect(settle('gold')).toBe(1);
      expect(settle('after')).toBe(0);
      scenery.status = 'failed';
      expect(settle('silver')).toBe(0);
      expect(() => internal.draw()).not.toThrow();
    });

    it('mutes every sound effect while the local track plays and lets game over sound after it stops', () => {
      const internal = component as any;
      const audio = TestBed.inject(RunnerAudio);
      const context = spyOn(audio as any, 'withRunningContext');
      audio.setEffectsSilenced(true);
      audio.playJump();
      audio.playStep(false);
      audio.playDuck();
      audio.playShoot();
      audio.playShine();
      audio.playMilestone();
      audio.playNight(true);
      expect(context).not.toHaveBeenCalled();
      component.jump();
      internal.tracks.current = 'silver';
      internal.endGame('laser');
      expect(audio.areEffectsSilenced()).toBeFalse();
      expect(context).toHaveBeenCalled();
    });

    it('runs the guardian phases like production: procedural music, guardian visible and sound effects on', () => {
      const internal = component as any;
      const audio = TestBed.inject(RunnerAudio);
      internal.tracks = new RunnerTracks(audio, undefined, false);
      const play = spyOn(internal.tracks, 'play').and.callThrough();
      component.jump();
      cancelAnimationFrame(internal.frame);
      internal.handlePhaseEvent('preload1');
      expect(internal.tracks.status('silver')).toBe('idle');
      expect(internal.guardian.status).toBe('loading');
      for (const frame of internal.guardian.frames) frame.onload();
      internal.phases.phase = 'silver';
      internal.applyMusic();
      expect(play).toHaveBeenCalledWith('silver');
      expect(internal.tracks.active).toBeFalse();
      expect(audio.areEffectsSilenced()).toBeFalse();
      internal.guardian.setVisible(internal.phases.hasGuardian);
      internal.guardian.update(2);
      expect(internal.guardian.shown).toBeTrue();
      internal.phases.phase = 'gold';
      internal.applyMusic();
      expect(internal.phases.goldLimit).toBe(60);
      expect(audio.areEffectsSilenced()).toBeFalse();
    });

    it('draws the guardian over the player and not to the side', () => {
      const internal = component as any;
      const draw = spyOn(internal.guardian, 'draw');
      component.jump();
      cancelAnimationFrame(internal.frame);
      internal.playerY = -40;
      internal.draw();
      const [, centerX, headTop, feet] = draw.calls.mostRecent().args;
      expect(centerX).toBe(72 + 15 - 4);
      expect(headTop).toBe(192 - 40 - 66);
      expect(feet).toBe(192 - 40);
    });
  });
  describe('GOAT', () => {
    const finishRun = (score: number) => {
      const internal = component as any;
      component.jump();
      cancelAnimationFrame(internal.frame);
      component.score.set(score);
      internal.endGame('bugs');
      fixture.detectChanges();
      return internal;
    };
    const leaderboard = (rows: Array<{ id: string; name: string; score: number }>, sent = true) => {
      const ranking = TestBed.inject(RunnerRanking);
      ranking.state.set('ready');
      ranking.top.set(rows);
      return spyOn(ranking, 'submit').and.returnValue(sent);
    };

    it('celebrates a new global first place with the goat, the anthem and then the ranking with the player on top', () => {
      const audio = TestBed.inject(RunnerAudio);
      const playGoat = spyOn(audio, 'playGoat');
      const playNewRecord = spyOn(audio, 'playNewRecord');
      const submit = leaderboard([{ id: 'other-0000000000000001', name: 'Ana', score: 4200 }]);
      const internal = finishRun(5000);
      expect(submit).toHaveBeenCalledTimes(1);
      expect(component.goat()).toBeTrue();
      expect(playGoat).toHaveBeenCalledTimes(1);
      expect(playNewRecord).not.toHaveBeenCalled();
      expect(component.liveMessage()).toContain('GOAT!');
      expect(component.liveMessage()).toContain('1º lugar');
      const element = fixture.nativeElement as HTMLElement;
      expect(element.querySelector('app-runner-goat .goat-title')!.textContent).toContain('GOAT!');
      expect(element.querySelector('.gameover-card')).toBeNull();
      const restart = spyOn(component, 'restart').and.callThrough();
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', cancelable: true }));
      fixture.detectChanges();
      expect(restart).not.toHaveBeenCalled();
      expect(component.goat()).toBeFalse();
      expect(element.querySelector('app-runner-goat')).toBeNull();
      const first = element.querySelector('.gameover-card .board-row') as HTMLElement;
      expect(first.classList).toContain('is-goat');
      expect(first.textContent).toContain('05000');
      expect(element.querySelector('.board-me')!.textContent).toContain('#1');
      component.restart();
      expect(component.gameState()).toBe('gameover');
      internal.lastCollision = -10000;
      component.restart();
      expect(component.goatLeader()).toBeNull();
    });

    it('opens the ranking when the goat is clicked or the celebration ends', () => {
      leaderboard([]);
      finishRun(800);
      (fixture.nativeElement.querySelector('app-runner-goat') as HTMLElement).click();
      fixture.detectChanges();
      expect(component.goat()).toBeFalse();
      expect(fixture.nativeElement.querySelector('.gameover-card app-runner-leaderboard .is-goat')).toBeTruthy();
    });

    it('keeps the normal record celebration when the score does not beat the global first place or was not sent', () => {
      const audio = TestBed.inject(RunnerAudio);
      const playGoat = spyOn(audio, 'playGoat');
      const playNewRecord = spyOn(audio, 'playNewRecord');
      leaderboard([{ id: 'other-0000000000000001', name: 'Ana', score: 9000 }]);
      finishRun(5000);
      expect(component.isNewRecord()).toBeTrue();
      expect(component.goat()).toBeFalse();
      expect(playNewRecord).toHaveBeenCalledTimes(1);
      expect(fixture.nativeElement.querySelector('.gameover-card .is-goat')).toBeNull();
      localStorage.removeItem('portfolio-runner-high-score');
      (component as any).best.set(0);
      (TestBed.inject(RunnerRanking).submit as jasmine.Spy).and.returnValue(false);
      TestBed.inject(RunnerRanking).top.set([]);
      (component as any).lastCollision = -10000;
      finishRun(6000);
      expect(component.goat()).toBeFalse();
      expect(playGoat).not.toHaveBeenCalled();
    });

    it('forces the celebration with ?runnerGoat=1 in dev without sending anything to the ranking', () => {
      const internal = component as any;
      const submit = leaderboard([{ id: 'other-0000000000000001', name: 'Ana', score: 90000 }]);
      const playGoat = spyOn(TestBed.inject(RunnerAudio), 'playGoat');
      internal.devGoat = true;
      internal.best.set(99999);
      finishRun(120);
      expect(internal.devRun).toBeTrue();
      expect(submit).not.toHaveBeenCalled();
      expect(component.goat()).toBeTrue();
      expect(playGoat).toHaveBeenCalled();
      component.finishGoat();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.gameover-card .is-goat')!.textContent).toContain('00120');
    });
  });
});
