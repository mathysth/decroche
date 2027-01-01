<script setup lang="ts">
/** Un fichier dans CodeMirror. Chargé seulement quand on ouvre le code : il pèse lourd. */
import { css } from '@codemirror/lang-css';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { vue } from '@codemirror/lang-vue';
import { HighlightStyle, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { Compartment, EditorState, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { basicSetup } from 'codemirror';
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';

const props = defineProps<{
  path: string;
  modelValue: string;
  readonly: boolean;
  /** Où aller quand on clique une erreur ; un objet neuf à chaque clic */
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
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'var(--hover)' },
});

const root = ref<HTMLElement | null>(null);
const locked = new Compartment();
let view: EditorView | null = null;
/** L'historique d'annulation suit le fichier : en changer n'annule pas l'autre */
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
      EditorView.updateListener.of((update) => {
        if (update.docChanged && !receiving) emit('update:modelValue', update.state.doc.toString());
      }),
    ],
  });
let receiving = false;
/** Ce que l'IA ou une autre personne vient d'écrire */
function receive(text: string): void {
  if (!view) return;
  const old = view.state.doc.toString();
  if (old !== text) {
    // Only what differs: the rest keeps its colours, its folds and the cursor
    const most = Math.min(old.length, text.length);
    let same = 0;
    while (same < most && old[same] === text[same]) same += 1;
    let tail = 0;
    while (tail < most - same && old.at(-1 - tail) === text.at(-1 - tail)) tail += 1;
    receiving = true;
    view.dispatch({
      changes: {
        from: same,
        to: old.length - tail,
        insert: text.slice(same, text.length - tail),
      },
    });
    receiving = false;
  }
  if (typeof props.follow === 'number')
    view.dispatch({
      effects: EditorView.scrollIntoView(Math.min(props.follow, view.state.doc.length), {
        y: 'end',
        yMargin: 28,
      }),
    });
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
  if (props.jump) goTo(props.jump.line);
});
onBeforeUnmount(() => view?.destroy());
watch(
  () => props.path,
  (path, before) => {
    if (!view) return;
    states.set(before, view.state);
    view.setState(states.get(path) ?? fresh());
    view.dispatch({ effects: locked.reconfigure(lock()) });
    receive(props.modelValue);
  },
);
watch(() => props.modelValue, receive, { flush: 'post' });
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

<template><div ref="root" class="code"></div></template>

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
</style>
