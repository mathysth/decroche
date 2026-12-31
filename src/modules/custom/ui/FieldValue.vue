<script setup lang="ts">
/** Une valeur telle qu'elle se lit. Tout s'affiche en texte ; seule une adresse http(s) devient un lien. */
import { computed } from 'vue';

import { copyContact, displayPhone, formatShortCents, hostOf, safeUrl, tr } from '../../../sdk/ui';

import type { CustomField } from '../shared/definition';
import { isLinkedValue, type EntryValue } from '../shared/entries';
import { colorOf, dayText, numberText } from './modules';

const props = defineProps<{
  field: CustomField;
  value: EntryValue | undefined;
  /** Dans une ligne ou une carte qui mène déjà quelque part : du texte seul, sur une ligne */
  short?: boolean;
}>();

const choice = computed(() =>
  props.field.type === 'choice'
    ? props.field.choices?.find(({ id }) => id === props.value)
    : undefined,
);
const href = computed(() =>
  props.field.type === 'link' && !props.short ? safeUrl(String(props.value)) : null,
);
const text = computed(() => {
  const { value, field } = props;
  if (value === undefined) return '';
  if (isLinkedValue(value)) return value.name;
  if (typeof value === 'boolean') return value ? tr('Oui') : tr('Non');
  if (field.type === 'amount') return formatShortCents(Number(value));
  if (typeof value === 'number') return numberText(value);
  if (field.type === 'date') return dayText(value);
  if (field.type === 'phone') return displayPhone(value);
  if (field.type === 'link' && props.short) return hostOf(value) ?? value;
  return value;
});
const contact = computed(() =>
  !props.short && (props.field.type === 'email' || props.field.type === 'phone')
    ? props.field.type
    : null,
);
</script>

<template>
  <span v-if="value === undefined" class="muted" aria-hidden="true">{{ short ? '' : '—' }}</span>
  <span v-else-if="choice" class="choice">
    <span class="status-dot" :style="{ background: colorOf(choice) }"></span
    ><span :class="{ ellipsis: short }">{{ choice.label }}</span>
  </span>
  <a v-else-if="href" :href="href" class="link" target="_blank" rel="noopener noreferrer">{{
    text
  }}</a>
  <RouterLink
    v-else-if="field.type === 'client' && isLinkedValue(value) && !short"
    :to="`/clients/${value.id}`"
    class="link"
    >{{ text }}</RouterLink
  >
  <button
    v-else-if="contact"
    type="button"
    class="link"
    :title="tr('Copier')"
    @click="copyContact(contact, text)"
  >
    {{ text }}
  </button>
  <span v-else :class="{ long: !short, ellipsis: short }">{{ text }}</span>
</template>

<style scoped>
.choice {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: 100%;
  min-width: 0;
}

.long {
  white-space: pre-line;
}

a,
button,
.long {
  overflow-wrap: anywhere;
  text-align: left;
}
</style>
