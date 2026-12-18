import { Component, computed, inject } from '@angular/core';
import { LanguageService } from '../../../services/language';
import { RunnerRanking } from './runner-ranking';

@Component({
  selector: 'app-runner-leaderboard',
  templateUrl: './runner-leaderboard.html',
  styleUrl: './runner-leaderboard.css',
})
export class RunnerLeaderboardComponent {
  readonly ranking = inject(RunnerRanking);
  private readonly language = inject(LanguageService);
  readonly copy = computed(() => this.language.text().home.runnerGame);
  readonly view = computed(() => {
    const state = this.ranking.state();
    if (state === 'ready') return this.ranking.top().length ? 'list' : 'empty';
    return state === 'unavailable' ? 'unavailable' : 'loading';
  });

  pad(score: number) {
    return score.toString().padStart(5, '0');
  }
}
