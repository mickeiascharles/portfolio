import { scoreAfter } from './runner-ranking';
import { SkinId } from './runner-skins';

export type PhaseId = 'normal' | 'boss1' | 'silver' | 'boss2' | 'gold' | 'after';
export type MusicId = 'normal' | 'dark' | 'silver' | 'gold';
export type PhaseEvent = 'preload1' | 'preload2' | 'boss1' | 'boss2' | 'silver' | 'gold' | 'after';

export const BOSS1_SCORE = 950;
export const BOSS2_SCORE = 2900;
export const PRELOAD1_SCORE = 750;
export const PRELOAD2_SCORE = 2700;
export const SMOKE_DURATION = 0.6;
export const SHINE_DURATION = 1.2;
export const SHINE_INTERVAL = 4.5;
export const VICTORY_DURATION = 0.9;
export const SLOW_MOTION = 0.8;
export const SLOW_MOTION_SCALE = 0.35;
export const MIN_SILVER_SECONDS = 8;
export const GOLD_FALLBACK_SECONDS = 60;
export const REST_SECONDS = 4;

export function readDevStart(search: string, dev: boolean) {
  if (!dev) return 0;
  const value = Number(new URLSearchParams(search).get('runnerStart'));
  return Number.isFinite(value) && value > 0 ? Math.min(99999, Math.floor(value)) : 0;
}

export function elapsedForScore(score: number) {
  let low = 0;
  let high = 7000;
  for (let index = 0; index < 40; index++) {
    const mid = (low + high) / 2;
    if (scoreAfter(mid) < score) low = mid;
    else high = mid;
  }
  return high;
}

const MUSIC: Record<PhaseId, MusicId> = {
  normal: 'normal',
  boss1: 'dark',
  silver: 'silver',
  boss2: 'dark',
  gold: 'gold',
  after: 'normal',
};

export class RunnerPhases {
  phase: PhaseId = 'normal';
  skin: SkinId = 'normal';
  phaseTime = 0;
  smokeAge = Number.POSITIVE_INFINITY;
  shineAge = Number.POSITIVE_INFINITY;
  victoryAge = Number.POSITIVE_INFINITY;
  goldLimit = Number.POSITIVE_INFINITY;
  private pendingSkin: SkinId | null = null;
  private preloaded = 0;
  private goldEnded = false;

  get music(): MusicId {
    return MUSIC[this.phase];
  }

  get isBossPhase() {
    return this.phase === 'boss1' || this.phase === 'boss2';
  }

  get bossLevel(): 0 | 1 | 2 {
    return this.phase === 'boss1' ? 1 : this.phase === 'boss2' ? 2 : 0;
  }

  get spawnsObstacles() {
    if (this.phase === 'boss1' || this.inVictory) return false;
    return !((this.phase === 'silver' || this.phase === 'gold') && this.phaseTime < REST_SECONDS);
  }

  get hasGuardian() {
    return (this.phase === 'silver' || this.phase === 'gold') && this.pendingSkin === null;
  }

  get inVictory() {
    return this.victoryAge < VICTORY_DURATION;
  }

  get timeScale() {
    return this.victoryAge < SLOW_MOTION ? SLOW_MOTION_SCALE : 1;
  }

  get smoking() {
    return this.smokeAge < SMOKE_DURATION;
  }

  reset() {
    this.phase = 'normal';
    this.skin = 'normal';
    this.phaseTime = 0;
    this.smokeAge = this.shineAge = this.victoryAge = this.goldLimit = Number.POSITIVE_INFINITY;
    this.pendingSkin = null;
    this.preloaded = 0;
    this.goldEnded = false;
  }

  skipToSilver() {
    this.phase = 'silver';
    this.skin = 'silver';
    this.phaseTime = MIN_SILVER_SECONDS;
    this.preloaded = 1;
  }

  bossDefeated() {
    if (this.isBossPhase && !this.inVictory) this.victoryAge = 0;
  }

  endGold() {
    if (this.phase === 'gold') this.goldEnded = true;
  }

  update(dt: number, score: number): PhaseEvent[] {
    const events: PhaseEvent[] = [];
    this.phaseTime += dt;
    this.smokeAge += dt;
    this.shineAge += dt;
    if (this.pendingSkin && this.smokeAge >= SMOKE_DURATION / 2) {
      this.skin = this.pendingSkin;
      this.pendingSkin = null;
      if (this.skin === 'silver' || this.skin === 'gold') this.shineAge = 0;
    }
    if ((this.skin === 'silver' || this.skin === 'gold') && this.shineAge >= SHINE_INTERVAL) this.shineAge = 0;
    if (this.victoryAge !== Number.POSITIVE_INFINITY) {
      this.victoryAge += dt;
      if (this.victoryAge >= VICTORY_DURATION) {
        this.victoryAge = Number.POSITIVE_INFINITY;
        events.push(this.enter(this.phase === 'boss1' ? 'silver' : 'gold'));
      }
      return events;
    }
    if (this.preloaded < 1 && score >= PRELOAD1_SCORE) {
      this.preloaded = 1;
      events.push('preload1');
    }
    if (this.preloaded < 2 && score >= PRELOAD2_SCORE && this.phase !== 'normal' && this.phase !== 'after') {
      this.preloaded = 2;
      events.push('preload2');
    }
    if (this.phase === 'normal' && score >= BOSS1_SCORE) events.push(this.enter('boss1'));
    else if (this.phase === 'silver' && score >= BOSS2_SCORE && this.phaseTime >= MIN_SILVER_SECONDS) {
      if (this.preloaded < 2) {
        this.preloaded = 2;
        events.push('preload2');
      }
      events.push(this.enter('boss2'));
    } else if (this.phase === 'gold' && (this.goldEnded || this.phaseTime >= this.goldLimit)) {
      events.push(this.enter('after'));
    }
    return events;
  }

  private enter(phase: Exclude<PhaseId, 'normal'>): PhaseEvent {
    this.phase = phase;
    this.phaseTime = 0;
    this.smokeAge = 0;
    this.pendingSkin = phase === 'silver' || phase === 'gold' ? phase : phase === 'after' ? 'normal' : 'armor';
    if (phase === 'gold') {
      this.goldEnded = false;
      this.goldLimit = Number.POSITIVE_INFINITY;
    }
    return phase;
  }
}
