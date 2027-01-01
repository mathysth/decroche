/**
 * Password attempts: counted BEFORE the computation (otherwise attempts started at the same time all slip under the
 * limit), given back if they succeed. The number of simultaneous computations is bounded: each one takes 32 MB and a
 * thread.
 */
import { FAILURE_WINDOW_MS, MAX_FAILURES } from '../../auth.js';

const MAX_KEYS = 10_000;

interface LimiterOptions {
  max?: number;
  windowMs?: number;
  now?: () => number;
}

/** At most `max` attempts per key and per window, counted from the first attempt */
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

  /** Counts an attempt. Returns 0 if it is allowed, otherwise the seconds to wait (it is then not counted). */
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

  /** Gives back an attempt that was not a failure */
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

  /** Bounded memory: expired keys first, then the oldest (never everything, which would unblock a key) */
  private trim(): void {
    if (this.entries.size <= MAX_KEYS) return;
    for (const key of [...this.entries.keys()]) this.current(key);
    for (const oldest of this.entries.keys()) {
      if (this.entries.size <= MAX_KEYS) break;
      this.entries.delete(oldest);
    }
  }
}

/** At most `concurrency` tasks at once; beyond `maxWaiting` queued, `run` returns null without starting anything */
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
    // The slot is handed over as is by the finishing task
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
