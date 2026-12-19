import { Component, OnDestroy, computed, inject, output, signal } from '@angular/core';
import { LanguageService } from '../../../services/language';
import { RankingEntry, RankingState } from './runner-ranking';

export const GOAT_DURATION = 3600;
export const GOAT_IMAGE = 'assets/runner/goat.webp';
export const GOAT_TEXTURE = 'assets/runner/goat-concrete.webp';
const CONFETTI_COLORS = ['#D63B2F', '#111114', '#F5F1E8', '#E6D3B0', '#8E8C86', '#9E241C'];

export const readDevGoat = (search: string, dev: boolean) => dev && new URLSearchParams(search).get('runnerGoat') === '1';

export const isNewLeader = (score: number, state: RankingState, top: RankingEntry[]) =>
  state === 'ready' && score > 0 && (top.length === 0 || score > top[0].score);

@Component({
  selector: 'app-runner-goat',
  templateUrl: './runner-goat.html',
  styleUrl: './runner-goat.css',
  host: { '(click)': 'finish()', '(pointerdown)': '$event.stopPropagation()' },
})
export class RunnerGoatComponent implements OnDestroy {
  readonly done = output<void>();
  readonly image = GOAT_IMAGE;
  readonly texture = `url(${GOAT_TEXTURE})`;
  readonly imageFailed = signal(false);
  readonly confetti = Array.from({ length: 22 }, (_, index) => ({
    x: `${(index * 37 + 7) % 100}%`,
    delay: `${((index * 53) % 90) / 100}s`,
    spin: `${(index % 2 ? 1 : -1) * (300 + ((index * 71) % 360))}deg`,
    color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
  }));
  private readonly language = inject(LanguageService);
  readonly copy = computed(() => this.language.text().home.runnerGame);
  private finished = false;
  private readonly timer = setTimeout(() => this.finish(), GOAT_DURATION);

  finish() {
    if (this.finished) return;
    this.finished = true;
    clearTimeout(this.timer);
    this.done.emit();
  }

  ngOnDestroy() {
    this.finished = true;
    clearTimeout(this.timer);
  }
}
