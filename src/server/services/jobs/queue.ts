/**
 * File d'attente en mémoire, deux tâches à la fois. Pure (aucune dépendance à la base), testée dans queue.spec.ts.
 */
import { AsyncResource } from 'node:async_hooks';

export type Task = () => Promise<void>;

export class TaskQueue {
  private readonly waiting: { key: string; task: Task }[] = [];
  private readonly active = new Set<string>();

  constructor(
    private readonly concurrency: number,
    private readonly onError: (key: string, error: unknown) => void = () => undefined,
  ) {}

  /** Ajoute une tâche ; ignorée si la même clé attend ou tourne déjà. Renvoie false dans ce cas. */
  push(key: string, task: Task): boolean {
    if (this.has(key)) return false;
    // La tâche tourne dans le contexte de qui l'a ajoutée (compte de la requête), pas dans celui de la tâche
    // précédente qui la lance en se terminant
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

  /** Attend que la file soit vide (tests, restauration) */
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
