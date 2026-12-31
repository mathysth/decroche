<script setup lang="ts">
/** La signature d'une boîte : collée depuis une autre messagerie avec sa mise en page, écrite ici, ou importée en HTML */
import { nextTick, onMounted, ref } from 'vue';

import type { MailboxSignature } from '../../../shared/outbox';
import { tr } from '../../../shared/i18n';
import { api, errorMessage } from '../../api';
import Icon from '../../components/Icon.vue';
import { toast } from '../../feedback';
import { useUnsaved } from '../../unsaved';
import { cleanSignature, logoHtml, looksLikeHtml } from './signature';

const props = defineProps<{ mailboxId: number }>();

const paper = ref<HTMLElement | null>(null);
const picker = ref<HTMLInputElement | null>(null);
const filePicker = ref<HTMLInputElement | null>(null);
const codeField = ref<HTMLTextAreaElement | null>(null);
/** Le HTML pendant qu'on le modifie ; null : on voit le rendu */
const code = ref<string | null>(null);
const saved = ref('');
const changed = ref(false);
const empty = ref(true);
const ready = ref(false);
const saving = ref(false);
const error = ref('');
useUnsaved(() => changed.value);

const written = () => cleanSignature(code.value ?? paper.value!.innerHTML);
function look(): void {
  const { html } = written();
  empty.value = !html;
  changed.value = html !== saved.value;
}

const LOST = tr('Une image n’a pas pu suivre : ajoute-la avec « Ajouter une image ».');
async function editCode(): Promise<void> {
  code.value = written().html;
  look();
  await nextTick();
  codeField.value?.focus();
}
function seeResult(): void {
  const { html, lostImages } = written();
  paper.value!.innerHTML = html;
  code.value = null;
  look();
  if (lostImages) toast(LOST, 'danger');
}
async function onFile(): Promise<void> {
  const file = filePicker.value?.files?.[0];
  if (!file) return;
  code.value = await file.text();
  filePicker.value!.value = '';
  seeResult();
}

onMounted(async () => {
  try {
    const { html } = await api.get<MailboxSignature>(`/outbox/signatures/${props.mailboxId}`);
    paper.value!.innerHTML = cleanSignature(html).html;
    // Le navigateur peut réécrire le HTML : on compare à ce qu'il en a fait
    saved.value = cleanSignature(paper.value!.innerHTML).html;
    ready.value = true;
    look();
  } catch (e) {
    error.value = errorMessage(e);
  }
});

function insert(html: string): void {
  const selection = window.getSelection();
  let range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  if (!range || !paper.value!.contains(range.commonAncestorContainer)) {
    range = document.createRange();
    range.selectNodeContents(paper.value!);
    range.collapse(false);
  }
  range.deleteContents();
  const piece = range.createContextualFragment(html);
  range.insertNode(piece);
  range.collapse(false);
  selection?.removeAllRanges();
  selection?.addRange(range);
  look();
}

function onPaste(event: ClipboardEvent): void {
  const text = event.clipboardData?.getData('text/plain') ?? '';
  // Copié d'un éditeur de code, il arrive aussi en texte coloré : c'est le code qu'on veut
  const html = looksLikeHtml(text) ? text : event.clipboardData?.getData('text/html');
  const image = [...(event.clipboardData?.files ?? [])].find(({ type }) =>
    type.startsWith('image/'),
  );
  if (!html && !image) return;
  event.preventDefault();
  if (!html) return void addLogo(image!);
  const cleaned = cleanSignature(html);
  insert(cleaned.html);
  if (cleaned.lostImages) toast(LOST, 'danger');
}

async function addLogo(file: File): Promise<void> {
  try {
    insert(await logoHtml(file));
  } catch {
    toast(tr('Je n’arrive pas à lire cette image.'), 'danger');
  }
}
function onPick(): void {
  const file = picker.value?.files?.[0];
  if (file) void addLogo(file);
  picker.value!.value = '';
}

async function save(): Promise<void> {
  saving.value = true;
  error.value = '';
  try {
    if (code.value !== null) seeResult();
    const { html } = written();
    await api.patch(`/outbox/mailboxes/${props.mailboxId}`, { signature: html });
    saved.value = html;
    look();
    toast(tr('C’est noté'));
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="cell column">
    <p class="muted">
      {{
        tr(
          'Ajoutée en bas de chaque e-mail envoyé de cette adresse. Pour reprendre celle que tu as déjà : ouvre un de tes e-mails envoyés, copie la signature, colle-la ici. Son code HTML marche aussi.',
        )
      }}
    </p>
    <textarea
      v-if="code !== null"
      ref="codeField"
      v-model="code"
      class="code"
      rows="12"
      spellcheck="false"
      :aria-label="tr('Signature en HTML')"
      :placeholder="tr('Colle le HTML de ta signature')"
      @input="look"
    ></textarea>
    <div v-show="code === null" class="sheet">
      <div
        ref="paper"
        class="paper"
        role="textbox"
        aria-multiline="true"
        :aria-label="tr('Signature')"
        :contenteditable="ready"
        @input="look"
        @paste="onPaste"
        @drop.prevent
      ></div>
      <p v-if="ready && empty" class="hint" aria-hidden="true">
        {{ tr('Colle ou écris ta signature') }}
      </p>
    </div>
    <p v-if="error" class="danger-text" role="alert">{{ error }}</p>
    <div class="row">
      <button type="button" class="btn" :disabled="!changed || saving" @click="save">
        {{ tr('Enregistrer la signature') }}
      </button>
      <template v-if="code === null">
        <button type="button" class="btn ghost" :disabled="!ready" @click="editCode()">
          {{ tr('Modifier en HTML') }}
        </button>
        <button type="button" class="btn ghost" :disabled="!ready" @click="picker?.click()">
          <Icon name="image" :size="18" />{{ tr('Ajouter une image') }}
        </button>
      </template>
      <template v-else>
        <button type="button" class="btn ghost" @click="seeResult">
          <Icon name="eye" :size="18" />{{ tr('Voir le rendu') }}
        </button>
        <button type="button" class="btn ghost" @click="filePicker?.click()">
          <Icon name="upload" :size="18" />{{ tr('Choisir un fichier HTML') }}
        </button>
      </template>
      <input ref="filePicker" type="file" accept=".html,.htm,text/html" hidden @change="onFile" />
      <input
        ref="picker"
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        hidden
        @change="onPick"
      />
    </div>
  </div>
</template>

<style scoped>
.sheet {
  position: relative;
  width: 100%;
}

.code {
  width: 100%;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--fs-13);
  resize: vertical;
}

/* Comme dans l'e-mail : papier blanc et police de messagerie, quel que soit le thème */
.paper {
  min-height: 120px;
  padding: 14px 16px;
  overflow-x: auto;
  border-radius: var(--r);
  background: #fff;
  color: #1f2328;
  font:
    15px/1.5 Arial,
    Helvetica,
    sans-serif;
  cursor: text;
}

.paper:focus {
  outline: 2px solid var(--text);
  outline-offset: -2px;
}

.hint {
  position: absolute;
  inset: 14px 16px auto;
  margin: 0;
  color: #6b7280;
  pointer-events: none;
}
</style>
