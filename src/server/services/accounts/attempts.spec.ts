import { describe, expect, it } from 'vitest';

import { AttemptLimiter, Slots } from './attempts.js';

describe('AttemptLimiter', () => {
  it('counts before the result, blocks at the maximum, then reopens at the end of the window', () => {
    let now = 0;
    const limiter = new AttemptLimiter({ max: 2, windowMs: 10_000, now: () => now });
    expect(limiter.take('a')).toBe(0);
    now = 4_000;
    expect(limiter.take('a')).toBe(0);
    expect(limiter.take('a')).toBe(6);
    expect(limiter.take('b')).toBe(0);
    now = 10_001;
    expect(limiter.take('a')).toBe(0);
  });

  it('gives back a successful attempt without erasing the failures', () => {
    const limiter = new AttemptLimiter({ max: 2 });
    limiter.take('a');
    limiter.take('a');
    limiter.giveBack('a');
    expect(limiter.take('a')).toBe(0);
    expect(limiter.take('a')).toBeGreaterThan(0);
  });
});

describe('Slots', () => {
  it('limits concurrent tasks and the queue, even after an error', async () => {
    const slots = new Slots(2, 2);
    let active = 0;
    let most = 0;
    const task = async () => {
      active += 1;
      most = Math.max(most, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      return 'ok';
    };
    const failing = slots.run(() => Promise.reject(new Error('panne')));
    const rest = [slots.run(task), slots.run(task), slots.run(task), slots.run(task)];
    await expect(failing).rejects.toThrow('panne');
    expect(await Promise.all(rest)).toEqual(['ok', 'ok', 'ok', null]);
    expect(most).toBe(2);
    expect(await slots.run(task)).toBe('ok');
  });
});
