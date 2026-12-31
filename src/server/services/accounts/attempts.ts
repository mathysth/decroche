/**
 * Essais de mot de passe : comptés AVANT le calcul (sinon des essais lancés en même temps passent tous sous la limite),
 * rendus s'ils réussissent. Le nombre de calculs simultanés est borné : chacun prend 32 Mo et un fil d'exécution.
 */
import { FAILURE_WINDOW_MS, MAX_FAILURES } from '../../auth.js';

const MAX_KEYS = 10_000;

interface LimiterOptions {
  max?: number;
  windowMs?: number;
  now?: () => number;
}

/** Au plus `max` essais par clé et par fenêtre, comptée depuis le premier essai */
export class AttemptLimiter {
  private readonly entries = new Map<string, { count: number; since: number }>();
  private readonly max: number;
  private readonly windowMs: number;
  private readonly now: () => number;

  constructor(options: LimiterOptions = {}) {
    this.max = options.max ?? MAX_FAILURES;
    this.windowMs = options.windowMs ?? FAILURE_WINDOW_MS;
    this.now = options.now ?? Date.now;
  }

  private current(key: string): { count: number; since: number } | undefined {
    const entry = this.entries.get(key);
    if (!entry || this.now() - entry.since <= this.windowMs) return entry;
    this.entries.delete(key);
    return undefined;
  }

  /** Compte un essai. Renvoie 0 s'il est permis, sinon les secondes à attendre (il n'est alors pas compté). */
  take(key: string): number {
    const entry = this.current(key);
    if (!entry) {
      this.entries.set(key, { count: 1, since: this.now() });
      this.trim();
      return 0;
    }
    if (entry.count >= this.max)
      return Math.max(1, Math.ceil((entry.since + this.windowMs - this.now()) / 1000));
    entry.count += 1;
    return 0;
  }

  /** Rend un essai qui n'était pas un échec */
  giveBack(key: string): void {
    const entry = this.current(key);
    if (!entry) return;
    entry.count -= 1;
    if (entry.count <= 0) this.entries.delete(key);
  }

  reset(key: string): void {
    this.entries.delete(key);
  }

  clear(): void {
    this.entries.clear();
  }

  /** Mémoire bornée : les clés expirées d'abord, puis les plus anciennes (jamais tout, ce qui débloquerait une clé) */
  private trim(): void {
    if (this.entries.size <= MAX_KEYS) return;
    for (const key of [...this.entries.keys()]) this.current(key);
    for (const oldest of this.entries.keys()) {
      if (this.entries.size <= MAX_KEYS) break;
      this.entries.delete(oldest);
    }
  }
}

/** Au plus `concurrency` tâches à la fois ; au-delà de `maxWaiting` en attente, `run` renvoie null sans rien lancer */
export class Slots {
  private active = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(
    private readonly concurrency: number,
    private readonly maxWaiting: number,
  ) {}

  async run<T>(task: () => Promise<T>): Promise<T | null> {
    if (this.active < this.concurrency) this.active += 1;
    else if (this.waiting.length >= this.maxWaiting) return null;
    // La place est transmise telle quelle par la tâche qui se termine
    else await new Promise<void>((resolve) => this.waiting.push(resolve));
    try {
      return await task();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.active -= 1;
    }
  }
}
