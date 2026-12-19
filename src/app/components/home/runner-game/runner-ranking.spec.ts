import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RankingBackend, RankingEntry, loadFirestoreBackend } from './ranking-firestore';
import {
  NAME_KEY,
  PLAYER_KEY,
  RANKING_BACKEND,
  RunnerRanking,
  SEND_GAP_MS,
  isOffensive,
  isPlausibleScore,
  maxPlausibleScore,
  sanitizeName,
  scoreAfter,
  validateName,
} from './runner-ranking';

type FakeBackend = RankingBackend & {
  push(rows: RankingEntry[]): void;
  fail(): void;
  saves: Array<[string, string, number]>;
  unsubscribed: number;
};

function fakeBackend(): FakeBackend {
  let next: (rows: RankingEntry[]) => void = () => undefined;
  let fail: () => void = () => undefined;
  const backend: FakeBackend = {
    saves: [],
    unsubscribed: 0,
    watchTop: (_size, onNext, onFail) => {
      next = onNext;
      fail = onFail;
      return () => backend.unsubscribed++;
    },
    countAbove: jasmine.createSpy('countAbove').and.returnValue(Promise.resolve(41)),
    save: (id, name, score) => {
      backend.saves.push([id, name, score]);
      return Promise.resolve();
    },
    push: (rows) => next(rows),
    fail: () => fail(),
  };
  return backend;
}

describe('runner ranking validation', () => {
  it('trims names, accepts accents and rejects short, long or control-character names', () => {
    expect(sanitizeName('  Ana   Júlia  ')).toBe('Ana Júlia');
    expect(validateName('  Ana   Júlia  ')).toBeNull();
    expect(validateName('Mick_2026')).toBeNull();
    expect(validateName('A')).toBe('length');
    expect(validateName('   ')).toBe('length');
    expect(validateName('x'.repeat(17))).toBe('length');
    expect(validateName('Mi\u0000ck')).toBe('invalid');
    expect(validateName('Mi\u200Bck')).toBe('invalid');
  });

  it('filters PT and EN profanity including accents, spacing and leetspeak without false positives', () => {
    for (const name of ['porra', 'C4r4lh0', 'f u c k', 'Sh1t', 'Desgraça', 'cu', 'Ass', 'puta']) {
      expect(isOffensive(name)).withContext(name).toBeTrue();
      expect(validateName(name)).withContext(name).toBe('invalid');
    }
    for (const name of ['Computador', 'Cunha', 'Cassia', 'Dickson', 'Pauline', 'Mickeias']) {
      expect(isOffensive(name)).withContext(name).toBeFalse();
    }
  });

  it('derives the plausible score ceiling from the game speed curve', () => {
    expect(scoreAfter(0)).toBe(0);
    expect(scoreAfter(10)).toBe(130);
    expect(scoreAfter(60)).toBe(938);
    expect(maxPlausibleScore(10)).toBe(scoreAfter(11));
    expect(maxPlausibleScore(100000)).toBe(99999);
    expect(isPlausibleScore(130, 10)).toBeTrue();
    expect(isPlausibleScore(scoreAfter(11) + 1, 10)).toBeFalse();
    expect(isPlausibleScore(5000, 3)).toBeFalse();
    expect(isPlausibleScore(12.5, 10)).toBeFalse();
    expect(isPlausibleScore(0, 10)).toBeFalse();
  });

  it('keeps a full boss run under the ceiling because slow motion only slows the score', () => {
    const wallSeconds = 300;
    const gameSeconds = wallSeconds - 2 * 0.9 * (1 - 0.35);
    expect(isPlausibleScore(scoreAfter(gameSeconds), wallSeconds)).toBeTrue();
    expect(scoreAfter(gameSeconds)).toBeGreaterThan(2900);
  });

  it('skips Firebase entirely while no config exists', async () => {
    expect(await loadFirestoreBackend(null)).toBeNull();
  });
});

describe('RunnerRanking', () => {
  let backend: FakeBackend;
  let loader: jasmine.Spy;

  const create = () => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), { provide: RANKING_BACKEND, useValue: loader }],
    });
    return TestBed.inject(RunnerRanking);
  };

  beforeEach(() => {
    localStorage.removeItem(NAME_KEY);
    localStorage.removeItem(PLAYER_KEY);
    backend = fakeBackend();
    loader = jasmine.createSpy('loader').and.callFake(() => Promise.resolve(backend));
  });

  afterEach(() => {
    jasmine.clock().uninstall();
    localStorage.removeItem(NAME_KEY);
    localStorage.removeItem(PLAYER_KEY);
  });

  it('creates and persists a random player id within the rules length', () => {
    const ranking = create();
    expect(ranking.playerId.length).toBeGreaterThanOrEqual(16);
    expect(ranking.playerId.length).toBeLessThanOrEqual(40);
    expect(localStorage.getItem(PLAYER_KEY)).toBe(ranking.playerId);
    TestBed.resetTestingModule();
    expect(create().playerId).toBe(ranking.playerId);
  });

  it('marks the ranking unavailable when there is no config or the backend fails to load', async () => {
    loader.and.returnValue(Promise.resolve(null));
    const ranking = create();
    const connecting = ranking.connect();
    expect(ranking.state()).toBe('loading');
    await connecting;
    expect(ranking.state()).toBe('unavailable');
    ranking.disconnect();
    loader.and.returnValue(Promise.reject(new Error('offline')));
    await ranking.connect();
    expect(ranking.state()).toBe('unavailable');
  });

  it('streams the top 10, derives the player position and unsubscribes on disconnect', async () => {
    const ranking = create();
    await ranking.connect();
    expect(ranking.state()).toBe('loading');
    backend.push([]);
    expect(ranking.state()).toBe('ready');
    expect(ranking.top()).toEqual([]);
    backend.push([
      { id: 'a', name: 'Ana', score: 900 },
      { id: ranking.playerId, name: 'Mick', score: 500 },
    ]);
    expect(ranking.position()).toBe(2);
    backend.fail();
    expect(ranking.state()).toBe('unavailable');
    ranking.disconnect();
    expect(backend.unsubscribed).toBe(1);
    expect(ranking.state()).toBe('idle');
    expect(ranking.top()).toEqual([]);
  });

  it('counts higher scores to place players outside the top 10', async () => {
    const ranking = create();
    await ranking.connect();
    backend.push([{ id: 'a', name: 'Ana', score: 900 }]);
    await ranking.locate(120);
    expect(backend.countAbove).toHaveBeenCalledWith(120);
    expect(ranking.position()).toBe(42);
  });

  it('saves names only when valid', () => {
    const ranking = create();
    expect(ranking.saveName('x')).toBeFalse();
    expect(ranking.saveName('  Mick  ')).toBeTrue();
    expect(ranking.name()).toBe('Mick');
    expect(localStorage.getItem(NAME_KEY)).toBe('Mick');
  });

  it('debounces records into one write per player and respects the rules cooldown', async () => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 18, 12));
    const ranking = create();
    ranking.saveName('Mick');
    await ranking.connect();
    expect(ranking.submit(100, 10)).toBeTrue();
    expect(ranking.submit(120, 11)).toBeTrue();
    jasmine.clock().tick(700);
    expect(backend.saves).toEqual([[ranking.playerId, 'Mick', 120]]);
    expect(ranking.submit(200, 15)).toBeTrue();
    jasmine.clock().tick(5000);
    expect(backend.saves.length).toBe(1);
    jasmine.clock().tick(SEND_GAP_MS);
    expect(backend.saves[1]).toEqual([ranking.playerId, 'Mick', 200]);
  });

  it('refuses implausible scores, missing names and sends nothing while unavailable', async () => {
    jasmine.clock().install();
    const ranking = create();
    await ranking.connect();
    expect(ranking.submit(100, 10)).toBeFalse();
    ranking.saveName('Mick');
    expect(ranking.submit(99999, 5)).toBeFalse();
    ranking.disconnect();
    expect(ranking.submit(100, 10)).toBeFalse();
    jasmine.clock().tick(20000);
    expect(backend.saves).toEqual([]);
  });

  it('flushes a pending record when the game closes before the debounce', async () => {
    jasmine.clock().install();
    const ranking = create();
    ranking.saveName('Mick');
    await ranking.connect();
    ranking.submit(150, 20);
    ranking.disconnect();
    expect(backend.saves).toEqual([[ranking.playerId, 'Mick', 150]]);
    jasmine.clock().tick(2000);
    expect(backend.saves.length).toBe(1);
  });
});
