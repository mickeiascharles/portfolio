import { Component, computed, inject, input } from '@angular/core';
import { LanguageService } from '../../../services/language';

@Component({
  selector: 'app-runner-boss-hud',
  templateUrl: './runner-boss-hud.html',
  styleUrl: './runner-boss-hud.css',
})
export class RunnerBossHudComponent {
  readonly hp = input.required<number>();
  readonly max = input.required<number>();
  readonly level = input.required<number>();
  readonly lives = input(0);
  readonly maxLives = input(0);
  private readonly language = inject(LanguageService);
  readonly copy = computed(() => this.language.text().home.runnerGame);
  readonly hearts = computed(() => Array.from({ length: this.maxLives() }, (_, index) => index < this.lives()));
  readonly percent = computed(() => Math.round((100 * this.hp()) / Math.max(1, this.max())));
}
