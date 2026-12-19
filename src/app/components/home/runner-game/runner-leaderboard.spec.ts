import { computed, provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LanguageService } from '../../../services/language';
import { RunnerLeaderboardComponent } from './runner-leaderboard';
import { RankingEntry, RankingState, RunnerRanking } from './runner-ranking';

describe('RunnerLeaderboardComponent', () => {
  let fixture: ComponentFixture<RunnerLeaderboardComponent>;
  const state = signal<RankingState>('loading');
  const top = signal<RankingEntry[]>([]);
  const remotePosition = signal<number | null>(null);
  const mock = {
    state,
    top,
    playerId: 'player-0000000000000001',
    position: computed(() => {
      const index = top().findIndex((entry) => entry.id === 'player-0000000000000001');
      return index >= 0 ? index + 1 : remotePosition();
    }),
  };

  const text = () => (fixture.nativeElement.textContent as string).replace(/\s+/g, ' ');

  beforeEach(async () => {
    state.set('loading');
    top.set([]);
    remotePosition.set(null);
    await TestBed.configureTestingModule({
      imports: [RunnerLeaderboardComponent],
      providers: [provideZonelessChangeDetection(), { provide: RunnerRanking, useValue: mock }],
    }).compileComponents();
    TestBed.inject(LanguageService).setLanguage('pt');
    fixture = TestBed.createComponent(RunnerLeaderboardComponent);
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('announces loading in a polite live region', () => {
    const live = fixture.nativeElement.querySelector('[aria-live="polite"]') as HTMLElement;
    expect(live).toBeTruthy();
    expect(live.getAttribute('aria-busy')).toBe('true');
    expect(text()).toContain('TOP 10 GLOBAL');
    expect(text()).toContain('CARREGANDO RANKING');
  });

  it('shows unavailable and empty states without a list', () => {
    state.set('unavailable');
    fixture.detectChanges();
    expect(text()).toContain('RANKING INDISPONÍVEL');
    expect(fixture.nativeElement.querySelector('ol')).toBeNull();
    state.set('ready');
    fixture.detectChanges();
    expect(text()).toContain('NINGUÉM NO RANKING AINDA');
    expect(fixture.nativeElement.querySelector('.board-me')).toBeNull();
  });

  it('lists the top 10 in order and highlights the player row', () => {
    const rows = Array.from({ length: 10 }, (_, index) => ({
      id: index === 3 ? mock.playerId : `other-${index}`,
      name: index === 3 ? 'Mick' : `Player ${index}`,
      score: 1000 - index * 50,
    }));
    state.set('ready');
    top.set(rows);
    fixture.detectChanges();
    const items = fixture.nativeElement.querySelectorAll('li') as NodeListOf<HTMLElement>;
    expect(items.length).toBe(10);
    expect(items[0].textContent).toContain('01000');
    const player = fixture.nativeElement.querySelector('li.is-player') as HTMLElement;
    expect(player.getAttribute('aria-current')).toBe('true');
    expect(player.textContent).toContain('Mick');
    expect(player.textContent).toContain('(você)');
    expect(player.querySelector('.board-pos')?.textContent?.trim()).toBe('4');
    expect(text()).toContain('SUA POSIÇÃO: #4');
  });

  it('shows the counted position for players outside the top 10 and updates in English', () => {
    state.set('ready');
    top.set([{ id: 'a', name: 'Ana', score: 900 }]);
    remotePosition.set(37);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('li.is-player')).toBeNull();
    expect(text()).toContain('SUA POSIÇÃO: #37');
    TestBed.inject(LanguageService).setLanguage('en');
    fixture.detectChanges();
    expect(text()).toContain('GLOBAL TOP 10');
    expect(text()).toContain('YOUR RANK: #37');
    state.set('unavailable');
    fixture.detectChanges();
    expect(text()).toContain('LEADERBOARD UNAVAILABLE');
    expect(fixture.nativeElement.querySelector('.board-me')).toBeNull();
  });
  it('puts the new GOAT on top with a trophy and position #1 while the ranking catches up', () => {
    top.set([
      { id: 'other-0000000000000001', name: 'Ana', score: 4200 },
      { id: 'player-0000000000000001', name: 'Mick', score: 900 },
    ]);
    state.set('ready');
    fixture.componentRef.setInput('leader', { id: 'player-0000000000000001', name: 'Mick', score: 5000 });
    fixture.detectChanges();
    const rows = fixture.nativeElement.querySelectorAll('.board-row') as NodeListOf<HTMLElement>;
    expect(rows.length).toBe(2);
    expect(rows[0].classList).toContain('is-goat');
    expect(rows[0].classList).toContain('is-player');
    expect(rows[0].getAttribute('aria-current')).toBe('true');
    expect(rows[0].textContent).toContain('05000');
    expect(rows[0].querySelector('.bi-trophy-fill')!.getAttribute('aria-label')).toBe('Novo 1º lugar');
    expect(rows[1].textContent).toContain('Ana');
    expect(text()).toContain('SUA POSIÇÃO: #1');
    state.set('loading');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.board-row').length).toBe(2);
    fixture.componentRef.setInput('leader', null);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.is-goat')).toBeNull();
  });
});
