/**
 * The AI's code comes in bursts: a hundred letters, a pause, thirty more. It is typed on screen at an even pace, always a
 * little behind what has arrived.
 */
import type { ShallowRef } from 'vue';

import type { AppFiles } from '../../shared/app';

/** How far behind it stays, in ms: long enough to hide the pauses between two bursts */
const BEHIND = 450;
/** How slowly the pace changes, in ms */
const STEADY = 250;
/** A tab left in the background draws nothing: coming back must not count as one long frame */
const LONGEST_FRAME = 100;

interface Passage {
  path: string;
  from: number;
  /** null: to the end of the file */
  to: number | null;
  text: string;
  complete: boolean;
}

/** What is left of the old text under the new one, which replaces it line by line: nothing empties, nothing jumps */
export function leftUnder(old: string, text: string): string {
  let at = old.indexOf('\n');
  for (const char of text) {
    if (at < 0) return '';
    if (char === '\n') at = old.indexOf('\n', at + 1);
  }
  return at < 0 ? '' : old.slice(at);
}

/** `place`: the file being typed and how far; null once nothing is */
export function useTyping(
  files: ShallowRef<AppFiles>,
  place: (at: { path: string; at: number } | null) => void,
) {
  /** The one on screen first, then those that arrived meanwhile */
  let passages: Passage[] = [];
  let around: { before: string; old: string; after: string } | null = null;
  let shown = 0;
  let pace = 0;
  /** Parts of a letter: a slow pace is less than one per frame */
  let owed = 0;
  let frame = 0;
  let last = 0;

  /** Returns false once everything that arrived is on screen */
  function draw(letters: number): boolean {
    for (;;) {
      const passage = passages[0];
      if (!passage) return false;
      const { path, from, to, text, complete } = passage;
      if (!around) {
        const whole = files.value[path] ?? '';
        const end = to ?? whole.length;
        around = {
          before: whole.slice(0, from),
          old: whole.slice(from, end),
          after: whole.slice(end),
        };
      }
      const next = Math.min(text.length, shown + letters);
      letters -= next - shown;
      shown = next;
      const done = complete && shown === text.length;
      const typed = text.slice(0, shown);
      files.value = {
        ...files.value,
        [path]: around.before + typed + (done ? '' : leftUnder(around.old, typed)) + around.after,
      };
      place({ path, at: around.before.length + shown });
      if (!done) return shown < text.length;
      passages.shift();
      around = null;
      shown = 0;
    }
  }
  function tick(now: number): void {
    const elapsed = Math.min(now - last, LONGEST_FRAME);
    last = now;
    const waiting = passages.reduce((sum, { text }) => sum + text.length, -shown);
    pace += (waiting / BEHIND - pace) * Math.min(1, elapsed / STEADY);
    owed += pace * elapsed;
    const letters = Math.floor(owed);
    owed -= letters;
    frame = draw(letters) ? requestAnimationFrame(tick) : 0;
  }
  function wake(): void {
    if (frame) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  return {
    start(path: string, from: number, to: number | null): void {
      passages.push({ path, from, to, text: '', complete: false });
      wake();
    },
    add(text: string): void {
      const passage = passages.at(-1);
      if (!passage || passage.complete) return;
      passage.text += text;
      wake();
    },
    complete(): void {
      const passage = passages.at(-1);
      if (passage) passage.complete = true;
      wake();
    },
    /** The server's files take over */
    stop(): void {
      cancelAnimationFrame(frame);
      frame = 0;
      passages = [];
      around = null;
      shown = pace = owed = 0;
      place(null);
    },
  };
}
