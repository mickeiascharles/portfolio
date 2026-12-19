import { scoreAfter } from './runner-ranking';
import {
  BOSS1_SCORE,
  BOSS2_SCORE,
  GOLD_FALLBACK_SECONDS,
  MIN_SILVER_SECONDS,
  PRELOAD1_SCORE,
  PRELOAD2_SCORE,
  REST_SECONDS,
  RunnerPhases,
  SLOW_MOTION_SCALE,
  SMOKE_DURATION,
  VICTORY_DURATION,
  elapsedForScore,
  readDevStart,
} from './runner-phases';

describe('RunnerPhases', () => {
  let phases: RunnerPhases;
  const run = (seconds: number, score: number, step = 0.05) => {
    const events: string[] = [];
    for (let time = 0; time < seconds - 1e-9; time += step) events.push(...phases.update(step, score));
    return events;
  };

  beforeEach(() => {
    phases = new RunnerPhases();
  });

  it('stays normal below 950, preloads the boss assets at 750 and enters boss 1 at 950', () => {
    expect(run(1, 650)).toEqual([]);
    expect(phases.update(0.05, PRELOAD1_SCORE)).toEqual(['preload1']);
    expect(phases.update(0.05, BOSS1_SCORE - 1)).toEqual([]);
    expect(phases.phase).toBe('normal');
    expect(phases.update(0.05, BOSS1_SCORE)).toEqual(['boss1']);
    expect(phases.phase).toBe('boss1');
    expect(phases.music).toBe('dark');
    expect(phases.spawnsObstacles).toBeFalse();
    expect(phases.bossLevel).toBe(1);
    expect(phases.isBossPhase).toBeTrue();
  });

  it('swaps the skin halfway through a 600 ms smoke cloud', () => {
    phases.update(0.05, BOSS1_SCORE);
    expect(SMOKE_DURATION).toBe(0.6);
    expect(phases.smoking).toBeTrue();
    expect(phases.skin).toBe('normal');
    run(0.3, BOSS1_SCORE + 5);
    expect(phases.skin).toBe('armor');
    run(0.3, BOSS1_SCORE + 10);
    expect(phases.smoking).toBeFalse();
  });

  it('plays a short slow motion after the boss falls and then turns silver with the guardian and the silver track', () => {
    phases.update(0.05, BOSS1_SCORE);
    run(1, 1350);
    phases.bossDefeated();
    expect(phases.timeScale).toBe(SLOW_MOTION_SCALE);
    expect(phases.inVictory).toBeTrue();
    const events = run(VICTORY_DURATION + 0.05, 1400);
    expect(events).toEqual(['silver']);
    expect(phases.timeScale).toBe(1);
    expect(phases.phase).toBe('silver');
    expect(phases.music).toBe('silver');
    expect(phases.spawnsObstacles).toBeFalse();
    expect(phases.hasGuardian).toBeFalse();
    run(0.3, 1410);
    expect(phases.skin).toBe('silver');
    expect(phases.hasGuardian).toBeTrue();
    expect(phases.shineAge).toBeLessThan(0.3);
  });

  it('holds obstacles back for a short rest after each boss falls', () => {
    phases.update(0.05, BOSS1_SCORE);
    phases.bossDefeated();
    expect(phases.spawnsObstacles).toBeFalse();
    run(VICTORY_DURATION + 0.05, 1400);
    run(REST_SECONDS - 0.2, 1500);
    expect(phases.spawnsObstacles).toBeFalse();
    run(0.3, 1600);
    expect(phases.spawnsObstacles).toBeTrue();
  });

  it('skips straight to the silver phase so boss 2 can start at its score', () => {
    phases.skipToSilver();
    expect(phases.phase).toBe('silver');
    expect(phases.skin).toBe('silver');
    expect(phases.update(0.05, BOSS2_SCORE)).toEqual(['preload2', 'boss2']);
  });

  it('ignores a second defeat call and repeats the metallic shine periodically', () => {
    phases.update(0.05, BOSS1_SCORE);
    phases.bossDefeated();
    run(0.5, 1400);
    phases.bossDefeated();
    run(0.45, 1400);
    expect(phases.phase).toBe('silver');
    run(0.5, 1410);
    run(4.5, 1500);
    expect(phases.shineAge).toBeLessThan(0.3);
  });

  it('enters boss 2 at 2900 counted from the start, with obstacles still spawning and the guardian gone', () => {
    phases.update(0.05, BOSS1_SCORE);
    phases.bossDefeated();
    run(1.2, 1500);
    expect(phases.update(0.05, PRELOAD2_SCORE)).toEqual(['preload2']);
    expect(run(1, BOSS2_SCORE)).toEqual([]);
    const events = run(MIN_SILVER_SECONDS, BOSS2_SCORE);
    expect(events).toEqual(['boss2']);
    expect(phases.bossLevel).toBe(2);
    expect(phases.music).toBe('dark');
    expect(phases.spawnsObstacles).toBeTrue();
    expect(phases.hasGuardian).toBeFalse();
    run(0.35, BOSS2_SCORE + 20);
    expect(phases.skin).toBe('armor');
  });

  it('turns gold after boss 2 and returns to normal when the gold track ends', () => {
    const toGold = () => {
      phases.update(0.05, BOSS1_SCORE);
      phases.bossDefeated();
      run(1.2, 1500);
      run(MIN_SILVER_SECONDS + 0.1, BOSS2_SCORE);
      phases.bossDefeated();
      return run(1.3, 3100);
    };
    expect(toGold()).toEqual(['gold']);
    expect(phases.skin).toBe('gold');
    expect(phases.music).toBe('gold');
    expect(phases.hasGuardian).toBeTrue();
    expect(run(200, 3200, 0.5)).toEqual([]);
    phases.endGold();
    expect(phases.update(0.05, 3300)).toEqual(['after']);
    run(0.4, 3300);
    expect(phases.skin).toBe('normal');
    expect(phases.music).toBe('normal');
    expect(phases.hasGuardian).toBeFalse();
    expect(run(60, 9000, 0.5)).toEqual([]);
    expect(phases.phase).toBe('after');
  });

  it('ends the gold phase after a fixed time when the local track is missing', () => {
    phases.update(0.05, BOSS1_SCORE);
    phases.bossDefeated();
    run(1.2, 1500);
    run(MIN_SILVER_SECONDS + 0.1, BOSS2_SCORE);
    phases.bossDefeated();
    run(1.2, 3100);
    phases.goldLimit = GOLD_FALLBACK_SECONDS;
    expect(run(GOLD_FALLBACK_SECONDS - 2, 3500, 0.5)).toEqual([]);
    expect(run(3, 3600, 0.5)).toEqual(['after']);
  });

  it('resets every phase flag for a new run', () => {
    phases.update(0.05, BOSS1_SCORE);
    phases.bossDefeated();
    run(1.2, 1500);
    phases.reset();
    expect(phases.phase).toBe('normal');
    expect(phases.skin).toBe('normal');
    expect(phases.timeScale).toBe(1);
    expect(phases.smoking).toBeFalse();
    expect(phases.update(0.05, PRELOAD1_SCORE)).toEqual(['preload1']);
  });
});

describe('runner dev start', () => {
  it('reads ?runnerStart only in dev mode', () => {
    expect(readDevStart('?runnerStart=1250', true)).toBe(1250);
    expect(readDevStart('?runnerStart=1250', false)).toBe(0);
    expect(readDevStart('?runnerStart=abc', true)).toBe(0);
    expect(readDevStart('?runnerStart=-5', true)).toBe(0);
    expect(readDevStart('', true)).toBe(0);
    expect(readDevStart('?runnerStart=500000', true)).toBe(99999);
  });

  it('finds the elapsed time that produces a score', () => {
    for (const score of [1, 100, 1250, 2900, 5000]) {
      const elapsed = elapsedForScore(score);
      expect(scoreAfter(elapsed)).toBeGreaterThanOrEqual(score);
      expect(scoreAfter(elapsed - 0.05)).toBeLessThanOrEqual(score);
    }
  });
});
