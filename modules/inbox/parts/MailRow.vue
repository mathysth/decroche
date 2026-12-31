<script setup>
/** Un message dans la liste : gras tant qu'il n'est pas lu, et sa dernière ligne dit où il en est */
import { t } from 'decroche';

import { stamp } from '../words.js';

defineProps({
  to: { type: String, required: true },
  name: { type: String, required: true },
  subject: { type: String, required: true },
  /** Absent : pas encore parti */
  at: { type: String, default: '' },
  current: Boolean,
  /** Messages reçus dans ce fil */
  count: { type: Number, default: 1 },
  /** On sait déjà de qui il s'agit */
  faceless: Boolean,
  unread: Boolean,
  hasFiles: Boolean,
  answered: Boolean,
  note: { type: String, default: '' },
  noteIcon: { type: String, default: '' },
  /** `seen` : il l'a ouvert ; `failed` : à reprendre */
  tone: { type: String, default: null },
});
</script>

<template>
  <li>
    <Link :to="to" class="mail" :class="{ unread }" :aria-current="current || undefined">
      <Face v-if="!faceless" :name="name" :size="42" />
      <span class="text">
        <span class="name"
          ><span class="ellipsis">{{ name }}</span
          ><span v-if="count > 1" class="count"
            >{{ count }}<span class="sr-only"> {{ t('messages') }}</span></span
          ></span
        >
        <time v-if="at" :datetime="at">{{ stamp(at) }}</time>
        <span class="ellipsis subject">{{ subject }}</span>
        <span class="marks">
          <template v-if="hasFiles"
            ><Icon name="paperclip" :size="15" /><span class="sr-only">{{
              t('Pièce jointe')
            }}</span></template
          >
          <template v-if="answered"
            ><Icon name="undo" :size="15" /><span class="sr-only">{{
              t('Tu as répondu')
            }}</span></template
          >
          <span v-if="unread" class="dot"
            ><span class="sr-only">{{ t('Non lu') }}</span></span
          >
        </span>
        <span v-if="note" class="note" :class="tone"
          ><Icon v-if="noteIcon" :name="noteIcon" :size="15" /><span class="ellipsis">{{
            note
          }}</span></span
        >
      </span>
    </Link>
  </li>
</template>

<style scoped>
li {
  content-visibility: auto;
  contain-intrinsic-size: auto 64px;
}

.mail {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px;
  border-radius: 16px;
}

.mail:hover {
  background: var(--hover);
}

.mail[aria-current] {
  background: var(--sunken);
}

.mail:focus-visible {
  outline-offset: -2px;
}

.text {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 1px 12px;
  align-items: center;
  min-width: 0;
  line-height: 1.4;
}

time,
.subject,
.marks {
  color: var(--muted);
  font-size: var(--fs-14);
}

time {
  font-size: var(--fs-13);
}

.name {
  display: flex;
  gap: 6px;
  min-width: 0;
}

.count {
  color: var(--muted);
  font-weight: 400;
}

.name:not(:has(+ time)),
.note {
  grid-column: 1 / -1;
}

.note {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: var(--muted);
  font-size: var(--fs-13);
}

.note svg {
  flex: none;
}

.note.seen {
  color: var(--text);
  font-weight: 600;
}

.note.failed {
  color: var(--danger);
}

.marks {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
}

.unread .name {
  font-weight: 650;
}

.unread .subject {
  color: var(--text);
  font-weight: 550;
}

.dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--text);
}
</style>
