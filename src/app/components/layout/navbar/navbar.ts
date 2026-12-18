import { CommonModule } from '@angular/common';
import { Component, EventEmitter, computed, inject, Output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter, map } from 'rxjs';
import { LanguageService } from '../../../services/language';
import { SomService } from '../../../services/som';

@Component({
  selector: 'app-navbar',
  imports: [CommonModule, RouterLink, RouterLinkActive],
  templateUrl: './navbar.html',
  styleUrl: './navbar.css',
})
export class NavbarComponent {
  readonly language = inject(LanguageService);
  private readonly som = inject(SomService);
  private readonly router = inject(Router);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );
  readonly activeIndex = computed(() => {
    const path = this.url().split(/[?#]/)[0];
    return this.language.text().nav.menuItems.findIndex((item) => item.route === path);
  });

  @Output() linkClicked = new EventEmitter<void>();

  playHoverSound() {
    this.som.tocar('hover.mp3', 0.2);
  }

  playNameSound() {
    this.som.tocar('name.mp3', 0.3);
  }

  handleLinkClick() {
    this.som.tocar('click.mp3', 0.4);
    this.linkClicked.emit();
  }
}
