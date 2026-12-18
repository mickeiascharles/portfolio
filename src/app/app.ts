import { CommonModule } from '@angular/common';
import { Component, ElementRef, HostListener, ViewChild, computed, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { NavbarComponent } from './components/layout/navbar/navbar';
import { RastroCursorComponent } from './components/layout/rastro-cursor/rastro-cursor';
import { LanguageService } from './services/language';
import { SomService } from './services/som';
import { ThemeService } from './services/theme';
import { firstInSession, prefersReducedMotion } from './shared/reveal';

@Component({
  selector: 'app-root',
  imports: [CommonModule, RouterOutlet, NavbarComponent, RastroCursorComponent],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class AppComponent {
  readonly language = inject(LanguageService);
  readonly theme = inject(ThemeService);
  private readonly som = inject(SomService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly mostrarAbertura = signal(!prefersReducedMotion() && firstInSession('portfolio-intro'));
  readonly themeLabel = computed(() =>
    this.theme.isDark() ? this.language.text().common.themeToLight : this.language.text().common.themeToDark,
  );

  @ViewChild('menuToggle') private menuToggle?: ElementRef<HTMLButtonElement>;

  isMenuOpen = false;

  encerrarAbertura(evento: AnimationEvent) {
    if (evento.target === evento.currentTarget && evento.animationName === 'sumirAbertura') {
      this.mostrarAbertura.set(false);
    }
  }

  toggleMenu() {
    this.som.tocar('click.mp3', 0.4);
    this.isMenuOpen = !this.isMenuOpen;
    if (this.isMenuOpen) {
      setTimeout(() => this.host.querySelector<HTMLElement>('.menu-item-wrapper .nav-link')?.focus());
    } else {
      this.menuToggle?.nativeElement.focus();
    }
  }

  closeMenu() {
    this.isMenuOpen = false;
  }

  @HostListener('document:keydown.escape')
  fecharMenuComEsc() {
    if (!this.isMenuOpen) return;
    this.isMenuOpen = false;
    this.menuToggle?.nativeElement.focus();
  }
}
