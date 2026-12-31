<script setup lang="ts">
/** Un message dans la liste : gras tant qu'il n'est pas lu, et sa dernière ligne dit où il en est */
import { Face, Icon, type IconName } from '../../../sdk/components';
import { tr } from '../../../sdk/ui';

import { stamp } from './mail';

defineProps<{
  to: string;
  name: string;
  photo?: string | null;
  subject: string;
  /** Absent : pas encore parti */
  at?: string;
  current?: boolean;
  /** Messages reçus dans ce fil */
  count?: number;
  /** Sans photo : on sait déjà de qui il s'agit */
  faceless?: boolean;
  unread?: boolean;
  hasFiles?: boolean;
  answered?: boolean;
  note?: string;
  /** `seen` : il l'a ouvert ; `failed` : à reprendre */
  tone?: 'seen' | 'failed' | null;
  noteIcon?: IconName;
}>();
</script>

<template>
  <li>
    <RouterLink :to="to" :class="{ unread }" :aria-current="current || undefined">
      <Face v-if="!faceless" :src="photo" :name="name" :size="42" />
      <span class="text">
        <span class="name"
          ><span class="ellipsis">{{ name }}</span
          ><span v-if="count && count > 1" class="count"
            >{{ count }}<span class="sr-only"> {{ tr('messages') }}</span></span
          ></span
        >
        <time v-if="at" :datetime="at">{{ stamp(at) }}</time>
        <span class="ellipsis subject">{{ subject }}</span>
        <span class="marks">
          <Icon v-if="hasFiles" name="paperclip" :size="15" /><span
            v-if="hasFiles"
            class="sr-only"
            >{{ tr('Pièce jointe') }}</span
          >
          <Icon v-if="answered" name="undo" :size="15" /><span v-if="answered" class="sr-only">{{
            tr('Tu as répondu')
          }}</span>
          <span v-if="unread" class="dot"
            ><span class="sr-only">{{ tr('Non lu') }}</span></span
          >
        </span>
        <span v-if="note" class="note" :class="tone"
          ><Icon v-if="noteIcon" :name="noteIcon" :size="15" /><span class="ellipsis">{{
            note
          }}</span></span
        >
      </span>
    </RouterLink>
  </li>
</template>

<style scoped>
li {
  content-visibility: auto;
  contain-intrinsic-size: auto 64px;
}

a {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px;
  border-radius: 16px;
}

a:hover {
  background: var(--hover);
}

a[aria-current] {
  background: var(--sunken);
}

a:focus-visible {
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
