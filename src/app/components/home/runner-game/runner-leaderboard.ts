import { Component, computed, inject, input } from '@angular/core';
import { LanguageService } from '../../../services/language';
import { RANKING_SIZE, RankingEntry, RunnerRanking } from './runner-ranking';

@Component({
  selector: 'app-runner-leaderboard',
  templateUrl: './runner-leaderboard.html',
  styleUrl: './runner-leaderboard.css',
})
export class RunnerLeaderboardComponent {
  readonly ranking = inject(RunnerRanking);
  private readonly language = inject(LanguageService);
  readonly copy = computed(() => this.language.text().home.runnerGame);
  readonly leader = input<RankingEntry | null>(null);
  readonly rows = computed(() => {
    const top = this.ranking.top();
    const leader = this.leader();
    if (!leader) return top;
    return [leader, ...top.filter((entry) => entry.id !== leader.id)].slice(0, RANKING_SIZE);
  });
  readonly position = computed(() => (this.leader() ? 1 : this.ranking.position()));
  readonly view = computed(() => {
    if (this.leader()) return 'list';
    const state = this.ranking.state();
    if (state === 'ready') return this.ranking.top().length ? 'list' : 'empty';
    return state === 'unavailable' ? 'unavailable' : 'loading';
  });

  pad(score: number) {
    return score.toString().padStart(5, '0');
  }
}
