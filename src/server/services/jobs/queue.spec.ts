import { describe, expect, it } from 'vitest';

import { TaskQueue } from './queue.js';

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

describe('TaskQueue', () => {
  it('lance au plus deux tâches à la fois', async () => {
    const queue = new TaskQueue(2);
    let active = 0;
    let max = 0;
    const task = () => async () => {
      active += 1;
      max = Math.max(max, active);
      await wait(10);
      active -= 1;
    };
    queue.push('a', task());
    queue.push('b', task());
    queue.push('c', task());
    expect(queue.running).toBe(2);
    expect(queue.queued).toBe(1);
    await queue.idle();
    expect(max).toBe(2);
    expect(queue.running).toBe(0);
  });

  it('ignore une tâche dont la clé attend ou tourne déjà', async () => {
    const queue = new TaskQueue(1);
    expect(queue.push('a', () => wait(5))).toBe(true);
    expect(queue.push('a', () => wait(5))).toBe(false);
    await queue.idle();
    expect(queue.push('a', () => wait(1))).toBe(true);
    await queue.idle();
  });

  it('remonte les erreurs et continue', async () => {
    const errors: string[] = [];
    const queue = new TaskQueue(1, (key, error) =>
      errors.push(`${key}:${(error as Error).message}`),
    );
    let ran = false;
    queue.push('x', async () => {
      throw new Error('boum');
    });
    queue.push('y', async () => {
      ran = true;
    });
    await queue.idle();
    expect(errors).toEqual(['x:boum']);
    expect(ran).toBe(true);
  });
});
