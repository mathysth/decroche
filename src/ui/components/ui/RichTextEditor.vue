<script setup lang="ts">
/**
 * Champ de texte long, à la place des zones de texte : il grandit avec le texte et montre la mise en forme
 * comme elle sera lue. La valeur reste du texte brut (voir shared/rich-text). `bare` : le texte se lit comme une page et
 * se modifie en cliquant dedans.
 */
import type { JSONContent } from '@tiptap/core';
import { Extension } from '@tiptap/core';
import { ListItem } from '@tiptap/extension-list';
import StarterKit from '@tiptap/starter-kit';
import { EditorContent, useEditor } from '@tiptap/vue-3';
import { computed, ref, watch } from 'vue';

import {
  parseRichText,
  writeRichText,
  type RichBlock,
  type RichSpan,
  type RichTextMode,
} from '../../../shared/rich-text';
import Icon, { type IconName } from '../Icon.vue';
import { tr } from '../../../shared/i18n';

const props = withDefaults(
  defineProps<{
    modelValue: string;
    label: string;
    mode?: RichTextMode;
    placeholder?: string;
    maxlength?: number;
    /** Hauteur de départ, en lignes */
    rows?: number;
    bare?: boolean;
    disabled?: boolean;
  }>(),
  { mode: 'rich', placeholder: '', maxlength: undefined, rows: 3 },
);
const emit = defineEmits<{ 'update:modelValue': [value: string]; blur: [value: string] }>();

/* ---- Texte brut ↔ document de l'éditeur ------------------------------------------------------------------- */
const inline = (spans: RichSpan[]): JSONContent[] =>
  spans.map(({ text, bold, italic }) => ({
    type: 'text',
    text,
    marks: [...(bold ? [{ type: 'bold' }] : []), ...(italic ? [{ type: 'italic' }] : [])],
  }));
const listItems = (items: RichSpan[][]): JSONContent[] =>
  items.map((spans) => ({
    type: 'listItem',
    content: [{ type: 'paragraph', content: inline(spans) }],
  }));
function toDoc(value: string): JSONContent {
  return {
    type: 'doc',
    content: parseRichText(value, props.mode).map((block): JSONContent => {
      if (block.type === 'heading')
        return { type: 'heading', attrs: { level: block.level }, content: inline(block.spans) };
      if (block.type === 'bullets') return { type: 'bulletList', content: listItems(block.items) };
      if (block.type === 'numbers')
        return {
          type: 'orderedList',
          attrs: { start: block.start },
          content: listItems(block.items),
        };
      return { type: 'paragraph', content: inline(block.spans) };
    }),
  };
}

const spansOf = (node: JSONContent): RichSpan[] =>
  (node.content ?? []).map((child) => ({
    text: child.text ?? '',
    bold: !!child.marks?.some((mark) => mark.type === 'bold'),
    italic: !!child.marks?.some((mark) => mark.type === 'italic'),
  }));
const itemsOf = (node: JSONContent) =>
  (node.content ?? []).map((item) => spansOf(item.content?.[0] ?? {}));
function fromDoc(doc: JSONContent): string {
  return writeRichText(
    (doc.content ?? []).map((node): RichBlock => {
      if (node.type === 'heading')
        return {
          type: 'heading',
          level: Number(node.attrs?.level ?? 2),
          spans: spansOf(node),
        };
      if (node.type === 'bulletList') return { type: 'bullets', items: itemsOf(node) };
      if (node.type === 'orderedList')
        return { type: 'numbers', start: Number(node.attrs?.start ?? 1), items: itemsOf(node) };
      return { type: 'paragraph', spans: spansOf(node) };
    }),
  );
}

/* ---- Éditeur ---------------------------------------------------------------------------------------------- */
const blocks = props.mode !== 'plain';
const marks = props.mode === 'rich';

/** Maj+Entrée va à la ligne comme Entrée : le format n'a pas de saut de ligne dans un paragraphe */
const LineBreak = Extension.create({
  name: 'lineBreak',
  addKeyboardShortcuts() {
    return {
      'Shift-Enter': ({ editor }) =>
        (blocks && editor.commands.splitListItem('listItem')) || editor.commands.splitBlock(),
    };
  },
});

/** Dernière valeur écrite par l'éditeur : ne pas la recharger quand le parent la renvoie */
const written = ref(props.modelValue);
const focused = ref(false);

const editor = useEditor({
  editable: !props.disabled,
  content: toDoc(props.modelValue),
  extensions: [
    StarterKit.configure({
      heading: blocks ? { levels: [1, 2, 3] } : false,
      bulletList: blocks ? {} : false,
      orderedList: blocks ? {} : false,
      bold: marks ? {} : false,
      italic: marks ? {} : false,
      listItem: false,
      blockquote: false,
      code: false,
      codeBlock: false,
      hardBreak: false,
      horizontalRule: false,
      link: false,
      strike: false,
      underline: false,
      trailingNode: false,
    }),
    // Listes à un seul niveau, comme le format enregistré
    ...(blocks ? [ListItem.extend({ content: 'paragraph' })] : []),
    LineBreak,
  ],
  editorProps: {
    attributes: () => ({
      class: 'rich-text',
      role: 'textbox',
      'aria-multiline': 'true',
      'aria-label': props.label,
    }),
  },
  onUpdate: ({ editor: current }) => {
    written.value = fromDoc(current.getJSON());
    emit('update:modelValue', written.value);
  },
  onFocus: () => (focused.value = true),
  onBlur: () => {
    focused.value = false;
    emit('blur', written.value);
  },
});

watch(
  () => props.modelValue,
  (value) => {
    if (value === written.value) return;
    written.value = value;
    editor.value?.commands.setContent(toDoc(value), { emitUpdate: false });
  },
);
watch(
  () => props.disabled,
  (disabled) => editor.value?.setEditable(!disabled, false),
);

const tools = computed(() => {
  const current = editor.value;
  if (!current || !blocks) return [];
  const chain = () => current.chain().focus();
  const all: { icon: IconName; label: string; active: boolean; run: () => void; mark?: true }[] = [
    {
      icon: 'bold',
      label: tr('Gras'),
      mark: true,
      active: current.isActive('bold'),
      run: () => chain().toggleBold().run(),
    },
    {
      icon: 'italic',
      label: tr('Italique'),
      mark: true,
      active: current.isActive('italic'),
      run: () => chain().toggleItalic().run(),
    },
    {
      icon: 'heading',
      label: tr('Titre'),
      active: current.isActive('heading'),
      run: () => chain().toggleHeading({ level: 2 }).run(),
    },
    {
      icon: 'list',
      label: tr('Liste à puces'),
      active: current.isActive('bulletList'),
      run: () => chain().toggleBulletList().run(),
    },
    {
      icon: 'listOrdered',
      label: tr('Liste numérotée'),
      active: current.isActive('orderedList'),
      run: () => chain().toggleOrderedList().run(),
    },
  ];
  return marks ? all : all.filter((tool) => !tool.mark);
});

/** Un seul arrêt de Tab pour toute la barre : les flèches vont d'un outil à l'autre */
function onToolKey(event: KeyboardEvent): void {
  const move = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
  if (!move) return;
  const buttons = [...(event.currentTarget as HTMLElement).querySelectorAll('button')];
  const at = buttons.indexOf(event.target as HTMLButtonElement) + move;
  buttons.at(at % buttons.length)?.focus();
  event.preventDefault();
  event.stopPropagation();
}

const length = computed(() => written.value.length);
const nearLimit = computed(() => !!props.maxlength && length.value > props.maxlength * 0.9);

defineExpose({ focus: () => editor.value?.commands.focus('end') });
</script>

<template>
  <div
    class="rich-editor"
    :class="{ bare, focused, disabled }"
    :style="{ '--rows': rows }"
    @click.self="editor?.commands.focus('end')"
  >
    <div
      v-if="tools.length && !disabled"
      class="tools"
      role="toolbar"
      :aria-label="tr('Mise en forme : {label}', { label })"
      @keydown="onToolKey"
    >
      <button
        v-for="(tool, index) in tools"
        :key="tool.icon"
        type="button"
        class="tool"
        :tabindex="index ? -1 : 0"
        :class="{ on: tool.active }"
        :aria-pressed="tool.active"
        :aria-label="tool.label"
        :title="tool.label"
        @mousedown.prevent
        @click="tool.run"
      >
        <Icon :name="tool.icon" :size="14" />
      </button>
    </div>
    <div class="body">
      <EditorContent :editor="editor" />
      <p v-if="editor?.isEmpty && placeholder" class="ghost" aria-hidden="true">
        {{ placeholder }}
      </p>
    </div>
    <p
      v-if="nearLimit"
      class="xsmall num limit"
      :class="length > maxlength! ? 'danger-text' : 'muted'"
    >
      {{ length }} / {{ maxlength }}
    </p>
  </div>
</template>

<style scoped>
.rich-editor {
  position: relative;
  width: 100%;
  min-width: 0;
  border-radius: var(--r);
  background: var(--field-bg);
  color: var(--text);
  cursor: text;
}

.rich-editor.focused {
  outline: 2px solid var(--text);
  outline-offset: -2px;
}

.rich-editor.disabled {
  color: var(--muted);
  opacity: 0.7;
  cursor: default;
}

.body {
  position: relative;
}

.body :deep(.ProseMirror) {
  min-height: calc(var(--rows) * 1lh + 20px);
  max-height: 60vh;
  padding: 10px 14px;
  overflow-y: auto;
  outline: none;
  line-height: var(--lh);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.ghost {
  position: absolute;
  inset: 10px 14px auto;
  margin: 0;
  color: var(--muted);
  line-height: var(--lh);
  pointer-events: none;
}

.tools {
  display: flex;
  gap: 2px;
  padding: 6px 8px 0;
}

.tool {
  display: grid;
  place-items: center;
  width: 32px;
  height: 30px;
  padding: 0;
  border: 0;
  border-radius: 10px;
  background: none;
  color: var(--text-2);
  cursor: pointer;
}

.tool:hover {
  background: var(--btn-hover);
}

.tool.on {
  background: var(--primary);
  color: var(--on-primary);
}

.limit {
  margin: 0;
  padding: 0 14px 8px;
  text-align: right;
}

/* Texte posé sur la page : le fond et les outils n'apparaissent qu'en modifiant */
.bare {
  width: calc(100% + 28px);
  margin: 0 -14px;
  background: transparent;
}

.bare .tools {
  position: absolute;
  z-index: 2;
  right: 8px;
  bottom: calc(100% + 2px);
  padding: 4px;
  border-radius: var(--r);
  background: var(--surface);
  box-shadow: var(--shadow-pop);
  opacity: 0;
  pointer-events: none;
}

.bare:focus-within .tools {
  opacity: 1;
  pointer-events: auto;
}

.bare .body :deep(.ProseMirror) {
  max-height: none;
}

@media (max-width: 860px) {
  .tool {
    width: 44px;
    height: 44px;
  }
}
</style>
