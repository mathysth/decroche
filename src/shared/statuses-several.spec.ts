import { describe, expect, it } from 'vitest';

import { addStatus, keptBeside, removeStatus, type StatusRole } from './statuses.js';

const roleOf = (key: string) => key as StatusRole;

describe('several statuses on a client', () => {
  it('keeps “Not interested” when “Contacted by email” is added, both ways', () => {
    const both = ['not_interested', 'emailed'];
    expect(addStatus(['not_interested'], 'emailed', roleOf)).toEqual(both);
    expect(addStatus(['emailed'], 'not_interested', roleOf)).toEqual(both);
  });

  it('keeps only one opinion at a time', () => {
    expect(addStatus(['interested', 'emailed'], 'not_interested', roleOf)).toEqual([
      'not_interested',
      'emailed',
    ]);
  });

  it('clears “To call” as soon as something has happened, and starts over when it is checked again', () => {
    expect(addStatus(['to_call'], 'call_back', roleOf)).toEqual(['call_back']);
    expect(addStatus(['interested', 'emailed'], 'to_call', roleOf)).toEqual(['to_call']);
  });

  it('always leaves a status when one is unchecked', () => {
    expect(removeStatus(['not_interested', 'emailed'], 'not_interested', 'to_call')).toEqual([
      'emailed',
    ]);
    expect(removeStatus(['call_back'], 'call_back', 'to_call')).toEqual(['to_call']);
  });

  it('keeps the email after a call, but not the opinion being reversed', () => {
    expect(keptBeside(['emailed'], 'not_interested', roleOf)).toEqual(['emailed']);
    expect(keptBeside(['interested', 'call_back'], 'emailed', roleOf)).toEqual(['call_back']);
    expect(keptBeside(['interested', 'emailed'], 'to_call', roleOf)).toEqual([]);
  });
});
