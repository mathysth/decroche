<script setup lang="ts">
/** A file in CodeMirror. Loaded only when the code is opened: it is heavy. */
import { css } from '@codemirror/lang-css';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { vue } from '@codemirror/lang-vue';
import { HighlightStyle, indentUnit, syntaxHighlighting } from '@codemirror/language';
import {
  Compartment,
  EditorState,
  StateEffect,
  StateField,
  type Extension,
} from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { basicSetup } from 'codemirror';
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';

const props = defineProps<{
  path: string;
  modelValue: string;
  readonly: boolean;
  /** Where to go when an error is clicked; a new object on every click */
  jump: { line: number } | null;
  /** While the AI writes: the place to keep in sight */
  follow?: number | null;
}>();
const emit = defineEmits<{ 'update:modelValue': [text: string] }>();

const LANGUAGES: Record<string, () => Extension> = {
  vue: () => vue(),
  js: () => javascript(),
  ts: () => javascript({ typescript: true }),
  json: () => json(),
  css: () => css(),
};
const colors = syntaxHighlighting(
  HighlightStyle.define([
    { tag: [tags.keyword, tags.modifier, tags.operatorKeyword], color: 'var(--code-keyword)' },
    { tag: [tags.string, tags.special(tags.string)], color: 'var(--code-string)' },
    { tag: [tags.number, tags.bool, tags.null], color: 'var(--code-value)' },
    { tag: [tags.tagName, tags.angleBracket], color: 'var(--code-tag)' },
    { tag: [tags.attributeName, tags.propertyName], color: 'var(--code-name)' },
    { tag: tags.comment, color: 'var(--muted)', fontStyle: 'italic' },
  ]),
);
const look = EditorView.theme({
  '&': { height: '100%', fontSize: '13px', backgroundColor: 'transparent' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', lineHeight: 1.6 },
  '.cm-gutters': { backgroundColor: 'transparent', border: 'none', color: 'var(--muted)' },
  // Room for three digits from the start: the code does not shift at lines 10 and 100
  '.cm-lineNumbers .cm-gutterElement': { minWidth: 'calc(3ch + 8px)' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'var(--hover)' },
});

/* ---- While the AI writes: a cursor where it is, and what follows in grey. Half a line changes the colours of everything below. */
const setPlace = StateEffect.define<number | null>();
const cursor = Decoration.widget({
  widget: new (class extends WidgetType {
    override eq(): boolean {
      return true;
    }
    toDOM(): HTMLElement {
      const dom = document.createElement('span');
      dom.className = 'ai-cursor';
      return dom;
    }
  })(),
});
const below = Decoration.mark({ class: 'ai-below' });
const placeMarks = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, { changes, effects, state }) {
    let next = marks.map(changes);
    for (const effect of effects) {
      if (!effect.is(setPlace)) continue;
      const at = effect.value;
      if (at === null) next = Decoration.none;
      else
        next = Decoration.set([
          cursor.range(at),
          ...(at < state.doc.length ? [below.range(at, state.doc.length)] : []),
        ]);
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

const root = ref<HTMLElement | null>(null);
const locked = new Compartment();
let view: EditorView | null = null;
/** The undo history follows the file: switching files does not undo the other one */
const states = new Map<string, EditorState>();

const lock = () => [
  EditorState.readOnly.of(props.readonly),
  EditorView.editable.of(!props.readonly),
];
const fresh = (): EditorState =>
  EditorState.create({
    doc: props.modelValue,
    extensions: [
      basicSetup,
      indentUnit.of('  '),
      LANGUAGES[props.path.split('.').at(-1)!]?.() ?? [],
      colors,
      look,
      EditorView.lineWrapping,
      locked.of(lock()),
      placeMarks,
      EditorView.updateListener.of((update) => {
        if (update.docChanged && !receiving) emit('update:modelValue', update.state.doc.toString());
      }),
    ],
  });
let receiving = false;
/** What the AI or another person has just written */
function receive(text: string): void {
  if (!view) return;
  const old = view.state.doc.toString();
  // Only what differs: the rest keeps its colours, its folds and the cursor
  const most = Math.min(old.length, text.length);
  let same = 0;
  while (same < most && old[same] === text[same]) same += 1;
  let tail = 0;
  while (tail < most - same && old.at(-1 - tail) === text.at(-1 - tail)) tail += 1;
  receiving = true;
  view.dispatch({
    ...(old === text
      ? {}
      : {
          changes: {
            from: same,
            to: old.length - tail,
            insert: text.slice(same, text.length - tail),
          },
        }),
    effects: setPlace.of(
      typeof props.follow === 'number' ? Math.min(props.follow, text.length) : null,
    ),
  });
  receiving = false;
  if (typeof props.follow === 'number') gliding ||= requestAnimationFrame(glide);
}

/* ---- The view glides after the AI, unless you scrolled to read something else ----- */
/** Empty space kept under the line being written */
const ROOM = 70;
const GLIDE = 140;
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
let gliding = 0;
let lastGlide = 0;
/** The exact position: the browser rounds its own, and a slow move would stop */
let top = 0;
/** You scrolled away; coming back down to the line being written follows it again */
let away = false;
/** Where the view was on the previous frame */
let was = 0;
function leave(event: Event): void {
  // A click in the text is not a scroll; one on the box itself is its scrollbar
  away ||=
    event instanceof WheelEvent
      ? event.deltaY < 0
      : event.type === 'touchmove' || event.target === view?.scrollDOM;
}
function glide(now: number): void {
  gliding = 0;
  if (!view || typeof props.follow !== 'number') return;
  const elapsed = Math.min(now - lastGlide, 50);
  lastGlide = now;
  const { scrollDOM: box, documentPadding: padding, state } = view;
  const line = view.lineBlockAt(Math.min(props.follow, state.doc.length));
  const start = line.top + padding.top;
  const end = line.bottom + padding.top;
  const seen = end > box.scrollTop && start < box.scrollTop + box.clientHeight;
  if (seen && box.scrollTop > was) away = false;
  if (!away) {
    if (Math.abs(top - box.scrollTop) > 1) top = box.scrollTop;
    const lowest = end + ROOM - box.clientHeight;
    const goal = Math.min(
      Math.max(0, top < lowest ? lowest : Math.min(top, start - ROOM)),
      box.scrollHeight - box.clientHeight,
    );
    const left = goal - top;
    top =
      calm.matches || Math.abs(left) < 0.5 ? goal : top + left * (1 - Math.exp(-elapsed / GLIDE));
    if (left) box.scrollTop = top;
  }
  was = box.scrollTop;
  gliding = requestAnimationFrame(glide);
}
function goTo(line: number): void {
  if (!view) return;
  const { from } = view.state.doc.line(Math.min(Math.max(line, 1), view.state.doc.lines));
  view.dispatch({
    selection: { anchor: from },
    effects: EditorView.scrollIntoView(from, { y: 'center' }),
  });
  view.focus();
}

onMounted(() => {
  view = new EditorView({ state: fresh(), parent: root.value! });
  for (const event of ['wheel', 'touchmove', 'pointerdown'] as const)
    view.scrollDOM.addEventListener(event, leave, { passive: true });
  receive(props.modelValue);
  if (props.jump) goTo(props.jump.line);
});
onBeforeUnmount(() => {
  cancelAnimationFrame(gliding);
  view?.destroy();
});
watch(
  () => props.path,
  (path, before) => {
    if (!view) return;
    states.set(before, view.state);
    away = false;
    view.setState(states.get(path) ?? fresh());
    view.dispatch({ effects: locked.reconfigure(lock()) });
    receive(props.modelValue);
  },
);
watch([() => props.modelValue, () => props.follow], ([text]) => receive(text), { flush: 'post' });
watch(
  () => props.readonly,
  () => view?.dispatch({ effects: locked.reconfigure(lock()) }),
);
watch(
  () => props.jump,
  (jump) => jump && goTo(jump.line),
  { flush: 'post' },
);
</script>

<template>
  <div ref="root" class="code" :class="{ followed: typeof follow === 'number' }"></div>
</template>

<style scoped>
.code {
  --code-keyword: #7a4fb5;
  --code-string: #17662b;
  --code-value: #a3541a;
  --code-tag: #1f5fa8;
  --code-name: #45564c;
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

.code :deep(.ai-below),
.code :deep(.ai-below *) {
  color: var(--muted) !important;
}

/* Takes no room: the letters around it do not move */
.code :deep(.ai-cursor) {
  position: relative;
}

.code :deep(.ai-cursor)::after {
  position: absolute;
  top: 0.05em;
  left: 0;
  width: 2px;
  height: 1.15em;
  border-radius: 1px;
  background: var(--code-tag);
  content: '';
}

/* They come and go with every half-written line */
.code.followed :deep(.cm-foldGutter span) {
  visibility: hidden;
}

.code.followed :deep(.cm-content) {
  padding-bottom: 70px;
}

.code.followed :deep(.cm-activeLine),
.code.followed :deep(.cm-activeLineGutter) {
  background: none;
}
</style>
