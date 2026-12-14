import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LanguageService } from '../../../services/language';
import { RunnerGameComponent } from './runner-game';
import { RunnerAudio } from './runner-audio';

describe('RunnerGameComponent', () => {
  let fixture: ComponentFixture<RunnerGameComponent>;
  let component: RunnerGameComponent;
  let language: LanguageService;

  beforeEach(async () => {
    localStorage.removeItem('portfolio-runner-high-score');
    localStorage.removeItem('portfolio-runner-muted');
    await TestBed.configureTestingModule({
      imports: [RunnerGameComponent],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();
    language = TestBed.inject(LanguageService);
    language.setLanguage('pt');
    fixture = TestBed.createComponent(RunnerGameComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('renders an accessible dialog, live region, and Portuguese copy', () => {
    const dialog = fixture.nativeElement.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBe('runner-title');
    expect(fixture.nativeElement.querySelector('[aria-live="polite"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('#runner-title').textContent).toContain('MICK RUN // ./vida');
    expect(fixture.nativeElement.querySelector('.runner-hud').textContent).toContain('RECORDE');
    expect(fixture.nativeElement.textContent).toContain('PRONTO PARA CORRER');
    expect(component.copy().readyHint).toContain('ESPAÇO');
    expect(component.copy().readyHint).toContain('ABAIXAR');
    expect(component.copy().obstaclePrefix).toBe('OBSTÁCULO');
    expect(component.copy().restartButton).toBe('RECOMEÇAR');
    expect(component.copy().obstacles.meeting).toBe('REUNIÃO');
  });

  it('updates the title, HUD, obstacle labels, and controls in English', () => {
    language.setLanguage('en');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#runner-title').textContent).toContain('./life');
    expect(fixture.nativeElement.querySelector('.runner-hud').textContent).toContain('BEST');
    expect(component.copy().obstacles.college).toBe('COLLEGE');
    expect(component.copy().obstacles.email).toBe('EMAIL');
    expect(component.copy().obstacles.meeting).toBe('MEETING');
    expect(component.copy().duckButton).toBe('DUCK');
    expect(component.copy().gameOverTitle).toBe('GAME OVER');
  });

  it('localizes and persists mute without creating audio before a gesture', () => {
    const audio = (component as any).audio;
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
    const playDuck = spyOn((component as any).audio, 'playDuck');
    (component as any).reducedMotion = true;
    component.jump();
    component.startDuck();
    component.startDuck();
    expect(playDuck).toHaveBeenCalledTimes(1);
    expect(component.isMuted()).toBeFalse();
  });

  it('uses proportional mobile canvas sizing and preserves desktop height', () => {
    const originalWidth = window.innerWidth;
    (component as any).stage = {
      nativeElement: { getBoundingClientRect: () => ({ width: 390, height: 632 }) },
    };
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    try {
      (component as any).syncCanvasSize();
      expect((component as any).logicalHeight).toBe(972);
      expect((component as any).worldOffsetY).toBe(600);
      const canvas = fixture.nativeElement.querySelector('canvas') as HTMLCanvasElement;
      const transform = (canvas.getContext('2d') as CanvasRenderingContext2D).getTransform();
      expect(transform.a).toBe(transform.d);
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 768 });
      (component as any).syncCanvasSize();
      expect((component as any).logicalHeight).toBe(240);
      expect((component as any).worldOffsetY).toBe(0);
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
    }
  });

  it('cleans resize observer and listeners when closed', () => {
    const observer = jasmine.createSpyObj<ResizeObserver>('ResizeObserver', ['disconnect']);
    (component as any).resizeObserver = observer;
    const removeWindowListener = spyOn(window, 'removeEventListener').and.callThrough();
    const removeDocumentListener = spyOn(document, 'removeEventListener').and.callThrough();
    component.close();
    expect(observer.disconnect).toHaveBeenCalled();
    expect(removeWindowListener).toHaveBeenCalledWith('resize', (component as any).onResize);
    expect(removeWindowListener).toHaveBeenCalledWith('orientationchange', (component as any).onResize);
    expect(removeDocumentListener).toHaveBeenCalledWith('visibilitychange', (component as any).onVisibilityChange);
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
    const stopMusic = spyOn((component as any).audio, 'stopMusic');
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    try {
      document.dispatchEvent(new Event('visibilitychange'));
      expect(stopMusic).toHaveBeenCalled();
    } finally {
      if (originalHidden) Object.defineProperty(document, 'hidden', originalHidden);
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

  it('renders localized mobile duck and jump buttons with shared button styling', () => {
    const controls = fixture.nativeElement.querySelector('.touch-controls');
    const buttons = fixture.nativeElement.querySelectorAll('.touch-btn');
    expect(controls).toBeTruthy();
    expect(buttons.length).toBe(2);
    expect(buttons[0].getAttribute('aria-label')).toBe('ABAIXAR');
    expect(buttons[0].querySelector('.bi-chevron-down')).toBeTruthy();
    expect(buttons[1].querySelector('.bi-chevron-up')).toBeTruthy();
    expect(buttons[1].textContent).toContain('PULAR');
    buttons[0].dispatchEvent(new PointerEvent('pointerdown', { cancelable: true }));
    expect(component.isDucking()).toBeFalse();
    component.jump();
    buttons[0].dispatchEvent(new PointerEvent('pointerdown', { cancelable: true }));
    fixture.detectChanges();
    expect(component.isDucking()).toBeTrue();
    expect(buttons[0].getAttribute('aria-pressed')).toBe('true');
    expect(buttons[0].classList.contains('is-active')).toBeTrue();
    buttons[0].dispatchEvent(new PointerEvent('pointercancel', { cancelable: true }));
    fixture.detectChanges();
    expect(component.isDucking()).toBeFalse();
    expect(buttons[0].getAttribute('aria-pressed')).toBe('false');
    expect(buttons[0].classList.contains('is-active')).toBeFalse();
    buttons[0].dispatchEvent(new PointerEvent('pointerdown', { cancelable: true }));
    buttons[0].dispatchEvent(new PointerEvent('pointerleave', { cancelable: true }));
    expect(component.isDucking()).toBeFalse();
  });

  it('recognizes a touch swipe down as ducking without jumping on release', () => {
    component.jump();
    (component as any).velocityY = 0;
    const canvas = fixture.nativeElement.querySelector('canvas') as HTMLCanvasElement;
    canvas.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 7,
      pointerType: 'touch',
      clientY: 40,
      cancelable: true,
    }));
    canvas.dispatchEvent(new PointerEvent('pointermove', {
      pointerId: 7,
      pointerType: 'touch',
      clientY: 66,
      cancelable: true,
    }));
    expect(component.isDucking()).toBeTrue();
    canvas.dispatchEvent(new PointerEvent('pointerup', {
      pointerId: 7,
      pointerType: 'touch',
      clientY: 66,
      cancelable: true,
    }));
    expect(component.isDucking()).toBeFalse();
    expect((component as any).velocityY).toBe(0);
  });

  it('jumps on a touch tap without mistaking it for a swipe', () => {
    component.jump();
    (component as any).velocityY = 0;
    const canvas = fixture.nativeElement.querySelector('canvas') as HTMLCanvasElement;
    canvas.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 8,
      pointerType: 'touch',
      clientY: 40,
      cancelable: true,
    }));
    canvas.dispatchEvent(new PointerEvent('pointerup', {
      pointerId: 8,
      pointerType: 'touch',
      clientY: 42,
      cancelable: true,
    }));
    expect((component as any).velocityY).toBe(-390);
  });

  it('calibrates email and meeting to collide standing and pass while ducking', () => {
    component.jump();
    for (const id of ['email', 'meeting'] as const) {
      if (component.gameState() === 'gameover') {
        (component as any).lastCollision = performance.now() - 281;
        component.restart();
      }
      (component as any).playerY = 0;
      const obstacle = {
        id,
        kind: 'flying',
        x: 68,
        y: 132,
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
    (component as any).lastCollision = performance.now() - 281;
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
    (component as any).lastCollision = performance.now() - 281;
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

  it('removes keyup and blur listeners on destroy', () => {
    const removeListener = spyOn(window, 'removeEventListener').and.callThrough();
    fixture.destroy();
    expect(removeListener).toHaveBeenCalledWith('keyup', (component as any).onKeyUp);
    expect(removeListener).toHaveBeenCalledWith('blur', (component as any).onWindowBlur);
  });

  it('disposes audio and disconnects resize observer on destroy', () => {
    const observer = jasmine.createSpyObj<ResizeObserver>('ResizeObserver', ['disconnect']);
    const dispose = spyOn((component as any).audio, 'dispose');
    (component as any).resizeObserver = observer;
    fixture.destroy();
    expect(observer.disconnect).toHaveBeenCalled();
    expect(dispose).toHaveBeenCalled();
  });
});
