/** In-memory queue, two tasks at a time. Pure (no dependency on the database), tested in queue.spec.ts. */
import { AsyncResource } from 'node:async_hooks';

export type Task = () => Promise<void>;

export class TaskQueue {
  private readonly waiting: { key: string; task: Task }[] = [];
  private readonly active = new Set<string>();

  constructor(
    private readonly concurrency: number,
    private readonly onError: (key: string, error: unknown) => void = () => undefined,
  ) {}

  /** Adds a task; ignored if the same key is already waiting or running. Returns false in that case. */
  push(key: string, task: Task): boolean {
    if (this.has(key)) return false;
    // The task runs in the context of whoever added it (the request's account), not in that of the previous task that
    // launches it when finishing
    this.waiting.push({ key, task: AsyncResource.bind(task) });
    this.pump();
    return true;
  }

  has(key: string): boolean {
    return this.active.has(key) || this.waiting.some((item) => item.key === key);
  }

  get running(): number {
    return this.active.size;
  }

  get queued(): number {
    return this.waiting.length;
  }

  /** Waits for the queue to be empty (tests, restore) */
  async idle(): Promise<void> {
    while (this.active.size > 0 || this.waiting.length > 0) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }

  private pump(): void {
    while (this.active.size < this.concurrency && this.waiting.length > 0) {
      const { key, task } = this.waiting.shift()!;
      this.active.add(key);
      void task()
        .catch((error: unknown) => this.onError(key, error))
        .finally(() => {
          this.active.delete(key);
          this.pump();
        });
    }
  }
}
