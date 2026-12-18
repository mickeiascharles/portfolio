import { Injectable, InjectionToken, OnDestroy, computed, inject, signal } from '@angular/core';
import { RankingBackend, RankingEntry, loadFirestoreBackend } from './ranking-firestore';

export type { RankingEntry } from './ranking-firestore';
export type RankingState = 'idle' | 'loading' | 'ready' | 'unavailable';
export type NameError = 'length' | 'invalid';

export const RANKING_BACKEND = new InjectionToken<() => Promise<RankingBackend | null>>('RANKING_BACKEND', {
  providedIn: 'root',
  factory: () => () => loadFirestoreBackend(),
});

export const RANKING_SIZE = 10;
export const NAME_KEY = 'portfolio-runner-name';
export const PLAYER_KEY = 'portfolio-runner-player';
export const SEND_GAP_MS = 11000;
export const SEND_DEBOUNCE_MS = 600;
const MAX_SCORE = 99999;

const BLOCKED_WORDS = [
  'porra', 'caralh', 'bucet', 'putaria', 'merda', 'foda', 'fodase', 'viado', 'arrombad',
  'cacete', 'piroca', 'cuzao', 'bosta', 'vagabund', 'desgraca', 'xoxota', 'xota', 'punheta', 'boquete',
  'corno', 'otario', 'babaca', 'retardad', 'fuck', 'shit', 'bitch', 'cunt', 'pussy', 'asshole',
  'bastard', 'slut', 'whore', 'nigg', 'fagg', 'retard', 'porn', 'nazi', 'hitler', 'penis',
];
const BLOCKED_TOKENS = ['cu', 'pau', 'pica', 'rola', 'puta', 'puto', 'putas', 'putos', 'fag', 'ass', 'cock', 'dick', 'sex', 'kkk'];
const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i' };

export const sanitizeName = (raw: string) => raw.normalize('NFC').replace(/\s+/g, ' ').trim();

export function isOffensive(name: string) {
  const plain = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[013457@$!]/g, (char) => LEET[char]);
  const tokens = plain.split(/[^a-z]+/).filter(Boolean);
  const joined = tokens.join('');
  return BLOCKED_WORDS.some((word) => joined.includes(word)) || tokens.some((token) => BLOCKED_TOKENS.includes(token));
}

export function validateName(raw: string): NameError | null {
  if (/[\p{Cc}\p{Cf}]/u.test(raw.replace(/[\t\n\r]/g, ' '))) return 'invalid';
  const name = sanitizeName(raw);
  if (name.length < 2 || name.length > 16) return 'length';
  return isOffensive(name) ? 'invalid' : null;
}

export function scoreAfter(seconds: number) {
  const speed = Math.min(520, 265 + seconds * 7);
  return Math.floor(seconds * (12 + (speed - 265) / 70));
}

export const maxPlausibleScore = (seconds: number) => Math.min(MAX_SCORE, scoreAfter(Math.max(0, seconds) + 1));

export const isPlausibleScore = (score: number, seconds: number) =>
  Number.isInteger(score) && score > 0 && score <= maxPlausibleScore(seconds);

const readStorage = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const writeStorage = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {}
};

function createPlayerId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

@Injectable({ providedIn: 'root' })
export class RunnerRanking implements OnDestroy {
  private readonly loadBackend = inject(RANKING_BACKEND);
  private backend: RankingBackend | null = null;
  private unsubscribe: (() => void) | undefined;
  private session = 0;
  private lastSentAt = Number.NEGATIVE_INFINITY;
  private pendingScore = 0;
  private sendTimer: ReturnType<typeof setTimeout> | undefined;
  private lookupScore = 0;

  readonly state = signal<RankingState>('idle');
  readonly top = signal<RankingEntry[]>([]);
  readonly name = signal(sanitizeName(readStorage(NAME_KEY) ?? ''));
  readonly remotePosition = signal<number | null>(null);
  readonly playerId = this.resolvePlayerId();
  readonly position = computed(() => {
    const index = this.top().findIndex((entry) => entry.id === this.playerId);
    return index >= 0 ? index + 1 : this.remotePosition();
  });

  async connect() {
    if (this.state() !== 'idle') return;
    const session = ++this.session;
    this.state.set('loading');
    let backend: RankingBackend | null = null;
    try {
      backend = await this.loadBackend();
    } catch {
      backend = null;
    }
    if (session !== this.session) return;
    if (!backend) {
      this.state.set('unavailable');
      return;
    }
    this.backend = backend;
    try {
      this.unsubscribe = backend.watchTop(
        RANKING_SIZE,
        (rows) => {
          if (session !== this.session) return;
          this.top.set(rows);
          this.state.set('ready');
        },
        () => {
          if (session === this.session) this.state.set('unavailable');
        },
      );
    } catch {
      this.state.set('unavailable');
    }
  }

  disconnect() {
    this.session++;
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    if (this.sendTimer && this.backend && this.pendingScore > 0 && Date.now() >= this.lastSentAt + SEND_GAP_MS) {
      this.lastSentAt = Date.now();
      this.backend.save(this.playerId, this.name(), this.pendingScore).catch(() => undefined);
    }
    clearTimeout(this.sendTimer);
    this.sendTimer = undefined;
    this.backend = null;
    this.pendingScore = 0;
    this.state.set('idle');
    this.top.set([]);
    this.remotePosition.set(null);
  }

  ngOnDestroy() {
    this.disconnect();
  }

  saveName(raw: string) {
    const name = sanitizeName(raw);
    if (validateName(name)) return false;
    this.name.set(name);
    writeStorage(NAME_KEY, name);
    return true;
  }

  submit(score: number, seconds: number) {
    if (!this.backend || !this.name() || validateName(this.name()) || !isPlausibleScore(score, seconds)) return false;
    this.pendingScore = Math.max(this.pendingScore, score);
    clearTimeout(this.sendTimer);
    const wait = Math.max(SEND_DEBOUNCE_MS, this.lastSentAt + SEND_GAP_MS - Date.now());
    this.sendTimer = setTimeout(() => this.flush(), wait);
    return true;
  }

  async locate(score: number) {
    this.lookupScore = score;
    const backend = this.backend;
    if (!backend || score <= 0 || this.top().some((entry) => entry.id === this.playerId)) return;
    try {
      const above = await backend.countAbove(score);
      if (backend === this.backend && this.lookupScore === score) this.remotePosition.set(above + 1);
    } catch {
      if (backend === this.backend) this.remotePosition.set(null);
    }
  }

  private async flush() {
    this.sendTimer = undefined;
    const backend = this.backend;
    const score = this.pendingScore;
    if (!backend || score <= 0) return;
    this.pendingScore = 0;
    this.lastSentAt = Date.now();
    try {
      await backend.save(this.playerId, this.name(), score);
      if (backend === this.backend) this.locate(score);
    } catch {}
  }

  private resolvePlayerId() {
    const stored = readStorage(PLAYER_KEY);
    if (stored && /^[A-Za-z0-9-]{16,40}$/.test(stored)) return stored;
    const id = createPlayerId();
    writeStorage(PLAYER_KEY, id);
    return id;
  }
}
