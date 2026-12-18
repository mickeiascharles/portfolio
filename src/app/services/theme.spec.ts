import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { ThemeService } from './theme';

describe('ThemeService', () => {
  const root = document.documentElement;
  let meta: HTMLMetaElement;
  let systemDark = false;

  beforeEach(() => {
    delete root.dataset['theme'];
    localStorage.removeItem('portfolio-theme');
    meta = document.querySelector('meta[name="theme-color"]') ?? document.head.appendChild(document.createElement('meta'));
    meta.name = 'theme-color';
    systemDark = false;
    spyOn(window, 'matchMedia').and.callFake(
      (query: string) =>
        ({
          matches: query.includes('dark') ? systemDark : true,
          addEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
  });

  afterEach(() => {
    localStorage.removeItem('portfolio-theme');
    root.dataset['theme'] = 'light';
  });

  it('uses the saved theme from localStorage', () => {
    localStorage.setItem('portfolio-theme', 'dark');
    const service = TestBed.inject(ThemeService);
    expect(service.theme()).toBe('dark');
    expect(root.dataset['theme']).toBe('dark');
  });

  it('falls back to prefers-color-scheme', () => {
    systemDark = true;
    expect(TestBed.inject(ThemeService).theme()).toBe('dark');
  });

  it('toggles, persists and updates data-theme and theme-color', () => {
    const service = TestBed.inject(ThemeService);
    expect(service.theme()).toBe('light');
    service.toggle();
    expect(service.theme()).toBe('dark');
    expect(localStorage.getItem('portfolio-theme')).toBe('dark');
    expect(root.dataset['theme']).toBe('dark');
    expect(meta.content).toBe('#121214');
    service.toggle();
    expect(localStorage.getItem('portfolio-theme')).toBe('light');
    expect(meta.content).toBe('#ebebeb');
  });

  it('tolerates an unavailable localStorage', () => {
    spyOn(Storage.prototype, 'getItem').and.throwError('blocked');
    spyOn(Storage.prototype, 'setItem').and.throwError('blocked');
    const service = TestBed.inject(ThemeService);
    expect(service.theme()).toBe('light');
    expect(() => service.toggle()).not.toThrow();
    expect(service.theme()).toBe('dark');
  });
});
