import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LanguageService } from '../../../services/language';
import { RunnerBossHudComponent } from './runner-boss-hud';

describe('RunnerBossHudComponent', () => {
  let fixture: ComponentFixture<RunnerBossHudComponent>;
  const render = (hp: number, max: number, level: number) => {
    fixture.componentRef.setInput('hp', hp);
    fixture.componentRef.setInput('max', max);
    fixture.componentRef.setInput('level', level);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  beforeEach(async () => {
    localStorage.removeItem('portfolio-language');
    await TestBed.configureTestingModule({ imports: [RunnerBossHudComponent], providers: [provideZonelessChangeDetection()] }).compileComponents();
    fixture = TestBed.createComponent(RunnerBossHudComponent);
  });

  it('shows the boss name, level, health percent and an accessible progress bar', () => {
    const element = render(75, 150, 2);
    const bar = element.querySelector('[role="progressbar"]') as HTMLElement;
    expect(element.textContent).toContain('BUG-9000');
    expect(element.textContent).toContain('v2');
    expect(element.textContent).toContain('50%');
    expect(bar.getAttribute('aria-valuenow')).toBe('50');
    expect(bar.getAttribute('aria-valuemax')).toBe('100');
    expect(bar.getAttribute('aria-label')).toBe('Vida do chefe');
    expect(element.textContent).toContain('CLIQUE / TOQUE / F: ATIRAR');
  });

  it('shows the remaining lives as hearts with an accessible label', () => {
    fixture.componentRef.setInput('lives', 1);
    fixture.componentRef.setInput('maxLives', 3);
    const element = render(50, 100, 2);
    const lives = element.querySelector('.boss-lives') as HTMLElement;
    expect(lives.querySelectorAll('i').length).toBe(3);
    expect(lives.querySelectorAll('i.is-lost').length).toBe(2);
    expect(lives.getAttribute('aria-label')).toBe('Vidas: 1/3');
  });

  it('follows the language and stays empty at zero health', () => {
    TestBed.inject(LanguageService).setLanguage('en');
    const element = render(0, 100, 1);
    expect(element.textContent).toContain('0%');
    expect(element.textContent).toContain('CLICK / TAP / F: SHOOT');
    expect(element.querySelector('[role="progressbar"]')!.getAttribute('aria-label')).toBe('Boss health');
  });
});
