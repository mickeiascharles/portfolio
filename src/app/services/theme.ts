import { Injectable, signal } from '@angular/core';

export type Theme = 'light' | 'dark';

const THEME_KEY = 'portfolio-theme';
const THEME_COLORS: Record<Theme, string> = { light: '#ebebeb', dark: '#121214' };

@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly theme = signal<Theme>(this.initialTheme());
  private switchTimer?: number;

  constructor() {
    this.apply(this.theme());
    try {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (event) => {
        if (!this.saved()) this.set(event.matches ? 'dark' : 'light', false);
      });
    } catch {}
  }

  isDark() {
    return this.theme() === 'dark';
  }

  toggle() {
    this.set(this.isDark() ? 'light' : 'dark', true);
  }

  set(theme: Theme, persist: boolean) {
    if (persist) {
      try {
        window.localStorage.setItem(THEME_KEY, theme);
      } catch {}
    }
    if (theme === this.theme()) return;
    const root = document.documentElement;
    if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      root.classList.add('theme-switching');
      window.clearTimeout(this.switchTimer);
      this.switchTimer = window.setTimeout(() => root.classList.remove('theme-switching'), 250);
    }
    this.theme.set(theme);
    this.apply(theme);
  }

  private apply(theme: Theme) {
    document.documentElement.dataset['theme'] = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme]);
  }

  private saved(): Theme | null {
    try {
      const value = window.localStorage.getItem(THEME_KEY);
      return value === 'light' || value === 'dark' ? value : null;
    } catch {
      return null;
    }
  }

  private initialTheme(): Theme {
    const applied = document.documentElement.dataset['theme'];
    if (applied === 'light' || applied === 'dark') return applied;
    const saved = this.saved();
    if (saved) return saved;
    try {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  }
}
