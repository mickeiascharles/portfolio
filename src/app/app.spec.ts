import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AppComponent } from './app';
import { LanguageService } from './services/language';
import { ThemeService } from './services/theme';

describe('AppComponent', () => {
  beforeEach(async () => {
    sessionStorage.removeItem('portfolio-intro');
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideZonelessChangeDetection(), provideRouter([])]
    }).compileComponents();
  });

  afterEach(() => {
    TestBed.inject(ThemeService).set('light', false);
    TestBed.inject(LanguageService).setLanguage('pt');
    localStorage.removeItem('portfolio-theme');
    localStorage.setItem('portfolio-language', 'pt');
  });

  it('cria a aplicação', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('mostra a estrutura do portfólio', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.layout-frame')).toBeTruthy();
    expect(compiled.querySelector('app-navbar')).toBeTruthy();
    expect(compiled.querySelector('app-rastro-cursor canvas')).toBeTruthy();
  });

  it('remove a abertura após a animação da assinatura', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const abertura = fixture.nativeElement.querySelector('.intro-overlay') as HTMLElement;

    abertura.dispatchEvent(new AnimationEvent('animationend', {
      bubbles: true,
      animationName: 'sumirAbertura',
    }));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.intro-overlay')).toBeNull();
  });

  it('não monta a abertura na segunda carga da sessão', () => {
    TestBed.createComponent(AppComponent).detectChanges();
    const segunda = TestBed.createComponent(AppComponent);
    segunda.detectChanges();
    expect(segunda.nativeElement.querySelector('.intro-overlay')).toBeNull();
  });

  it('alterna o tema com aria-pressed e aria-label em PT e EN', () => {
    const theme = TestBed.inject(ThemeService);
    const language = TestBed.inject(LanguageService);
    theme.set('light', false);
    language.setLanguage('pt');
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const toggle = fixture.nativeElement.querySelector('.theme-toggle') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(toggle.getAttribute('aria-label')).toBe('Ativar tema escuro');
    toggle.click();
    fixture.detectChanges();
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(toggle.getAttribute('aria-label')).toBe('Ativar tema claro');
    language.setLanguage('en');
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-label')).toBe('Switch to light theme');
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-label')).toBe('Switch to dark theme');
  });
});
