<script setup lang="ts">
/** “Reach them”: their number and email, whether they work, and a way to add what is missing */
import { computed, nextTick, onBeforeUnmount, ref } from 'vue';

import { Icon } from '../../../../sdk/components';
import {
  api,
  copyContact,
  copyText,
  displayPhone,
  errorMessage,
  instagramHref,
  safeUrl,
  toast,
  tr,
} from '../../../../sdk/ui';

import type { DiscoveryItem } from '../../shared/types';
import { contactText, emailOf, phoneOf } from './candidate';
import { emailLine, phoneLine } from './checks';
import ToneMark from './ToneMark.vue';

const props = defineProps<{ item: DiscoveryItem; replace: (item: DiscoveryItem) => void }>();

const phone = computed(() => displayPhone(phoneOf(props.item)));
const email = computed(() => emailOf(props.item));
const contacts = computed(() =>
  [
    {
      kind: 'phone' as const,
      value: phone.value,
      found: props.item.phone,
      state: phoneLine(props.item.checks?.phone),
      add: tr('Ajouter un numéro'),
    },
    {
      kind: 'email' as const,
      value: email.value,
      found: props.item.email,
      state: emailLine(props.item.checks?.email),
      add: tr('Ajouter un e-mail'),
    },
  ].map((contact) => ({
    ...contact,
    canAdd: !contact.value && props.item.status === 'pending',
  })),
);
const instagram = computed(() => instagramHref(props.item.instagram));
const maps = computed(() => safeUrl(props.item.googleMapsUrl));

/* ---- Add what is missing: what is typed also counts when moving on to something else without pressing “Add” ------------ */
const adding = ref<'phone' | 'email' | null>(null);
const typed = ref('');
const saving = ref(false);
const field = ref<HTMLInputElement[]>([]);
async function open(kind: 'phone' | 'email'): Promise<void> {
  typed.value = '';
  adding.value = kind;
  await nextTick();
  field.value[0]?.focus();
}
function close(): void {
  typed.value = '';
  adding.value = null;
}
async function save(): Promise<void> {
  const kind = adding.value;
  const value = typed.value.trim();
  if (!kind || !value || saving.value) return;
  saving.value = true;
  try {
    const item = await api.post<DiscoveryItem>(`/modules/find/items/${props.item.id}/contact`, {
      phone: null,
      email: null,
      [kind]: value,
    });
    close();
    toast(kind === 'phone' ? tr('Numéro ajouté') : tr('E-mail ajouté'));
    props.replace(item);
  } catch (e) {
    toast(errorMessage(e), 'danger');
  } finally {
    saving.value = false;
  }
}
function onLeave(event: FocusEvent): void {
  // We've gone to look for the number in another tab: the field waits
  if (document.activeElement === event.target) return;
  if (typed.value.trim()) void save();
  else close();
}
onBeforeUnmount(save);
</script>

<template>
  <section>
    <h3>
      {{ tr('Le joindre') }}
      <button
        type="button"
        class="btn ghost icon sm"
        :aria-label="tr('Copier ses coordonnées')"
        :title="tr('Copier ses coordonnées')"
        @click="copyText(contactText(item), tr('Coordonnées copiées'))"
      >
        <Icon name="copy" :size="16" />
      </button>
    </h3>
    <ul class="list-plain">
      <li v-for="contact in contacts" :key="contact.kind">
        <button
          v-if="contact.value"
          type="button"
          class="value"
          :class="contact.kind"
          :title="tr('Cliquer pour copier')"
          @click="copyContact(contact.kind, contact.value)"
        >
          {{ contact.value }}
        </button>
        <s v-else-if="contact.found" class="muted">{{ contact.found }}</s>
        <p v-if="contact.found" class="state">
          <ToneMark :tone="contact.state.tone" :size="15" />{{ contact.state.text }}
        </p>

        <form v-if="adding === contact.kind" @submit.prevent="save" @keydown.esc="close">
          <input
            ref="field"
            v-model="typed"
            :type="contact.kind === 'phone' ? 'tel' : 'email'"
            maxlength="200"
            required
            autocomplete="off"
            :aria-label="contact.add"
            :placeholder="contact.kind === 'phone' ? tr('Son numéro') : tr('Son e-mail')"
            @blur="onLeave"
          />
          <button type="submit" class="btn" :disabled="saving || !typed.trim()">
            {{ tr('Ajouter') }}
          </button>
        </form>
        <button
          v-else-if="contact.canAdd"
          type="button"
          class="link add"
          @click="open(contact.kind)"
        >
          {{ contact.add }}
        </button>
        <span v-else-if="!contact.found" class="muted">{{ contact.state.text }}</span>
      </li>
    </ul>
    <p v-if="instagram || maps" class="links">
      <a v-if="instagram" :href="instagram" target="_blank" rel="noopener noreferrer">{{
        tr('Instagram')
      }}</a>
      <a v-if="maps" :href="maps" target="_blank" rel="noopener noreferrer">{{
        tr('Google Maps')
      }}</a>
    </p>
    <p v-if="item.address" class="address">{{ item.address }}</p>
  </section>
</template>

<style scoped>
h3 {
  display: flex;
  align-items: center;
  gap: 4px;
  min-height: 34px;
  margin: -7px 0 3px;
}

ul {
  display: grid;
  gap: var(--s3);
}

.value {
  max-width: 100%;
  padding: 0;
  border: 0;
  border-radius: var(--r-xs);
  background: none;
  color: inherit;
  font: inherit;
  font-weight: 500;
  text-align: left;
  overflow-wrap: anywhere;
  cursor: copy;
}

.value.phone {
  font-size: var(--fs-18);
  font-weight: 600;
}

.value:hover {
  text-decoration: underline;
  text-decoration-color: var(--line-strong);
  text-underline-offset: 3px;
}

.state {
  display: flex;
  gap: 5px;
  color: var(--muted);
  font-size: var(--fs-14);
  line-height: 1.4;
}

.state > .tone {
  margin-top: 2px;
}

form {
  display: flex;
  gap: var(--s2);
}

form input {
  flex: 1;
}

/* On touch: 44 px, without spreading the lines apart */
@media (max-width: 860px) {
  .value,
  .add {
    position: relative;
  }

  .value::after,
  .add::after {
    content: '';
    position: absolute;
    inset: 50% 0 auto;
    height: 44px;
    transform: translateY(-50%);
  }
}

.links {
  display: flex;
  flex-wrap: wrap;
  gap: 4px var(--s4);
  margin-top: var(--s3);
}

.address {
  margin-top: var(--s2);
  color: var(--text-2);
  font-size: var(--fs-14);
}
</style>
